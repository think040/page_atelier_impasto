// 홈 「빛」 섹션의 작은 WebGPU 렌더러 — 작품 한 장(Color + Height)을 시각에 맞는 빛으로 다시 비춘다.
//  - 장치는 히어로 엔진과 공유 (src/gpu/device.ts)
//  - 작품을 받을 때 한 번만 하이트맵 전처리 (히어로와 같은 preprocess.wgsl) + 컬러 밉맵
//  - 그리기는 요청이 있을 때만 (시각이 바뀔 때). 가만히 있으면 GPU 일 0
import fullscreenWGSL from "./shaders/fullscreen.wgsl";
import preprocessWGSL from "./shaders/preprocess.wgsl";
import relightWGSL from "./shaders/relight.wgsl";
import { acquireDevice } from "./device";
import { fetchBitmap, MipGenerator, textureFromBitmap } from "./textures";
import type { Daylight } from "@/scene/daylight";

export interface RelightArtwork {
  color: string;
  height: string;
  /** 가로 / 세로 */
  aspect: number;
  /** 그림 크기 (m) */
  sizeM: [number, number];
}

const TEX_LONG = 1536;
/** 걸음 수: 끄는 동안(가볍게) · 멈춘 뒤(정확하게) */
export const RELIGHT_STEPS = { fast: 12, full: 32 } as const;

async function compile(device: GPUDevice, label: string, code: string) {
  const module = device.createShaderModule({ label, code });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === "error");
  if (errors.length) throw new Error(`WGSL 컴파일 오류 (${label}):\n` + errors.map((e) => `  ${e.lineNum}:${e.linePos} ${e.message}`).join("\n"));
  return module;
}

export class Relighter {
  private disposed = false;
  private raf = 0;
  private pending: { light: Daylight; steps: number } | null = null;
  private tex: { color: GPUTexture; height: GPUTexture; normal: GPUTexture; bind: GPUBindGroup } | null = null;
  private art: RelightArtwork | null = null;
  private loadSeq = 0;
  /** 실제로 GPU 에 제출한 프레임 수 (검증용) */
  frames = 0;

  private constructor(
    private canvas: HTMLCanvasElement,
    readonly device: GPUDevice,
    private release: () => void,
    private context: GPUCanvasContext,
    private format: GPUTextureFormat,
    private pipeline: GPURenderPipeline,
    private pre: { smooth: GPUComputePipeline; normal: GPUComputePipeline },
    private uniform: GPUBuffer,
    private sampler: GPUSampler,
    private mips: MipGenerator,
  ) {}

  static async create(canvas: HTMLCanvasElement): Promise<Relighter> {
    const lease = await acquireDevice();
    const d = lease.device;
    try {
      const context = canvas.getContext("webgpu");
      if (!context) throw new Error("WebGPU 캔버스 컨텍스트를 만들 수 없습니다.");
      const format = navigator.gpu.getPreferredCanvasFormat();
      context.configure({ device: d, format, alphaMode: "opaque" });
      const [mod, preMod] = await Promise.all([
        compile(d, "relight", fullscreenWGSL + relightWGSL),
        compile(d, "preprocess", preprocessWGSL),
      ]);
      const pipeline = d.createRenderPipeline({
        label: "relight",
        layout: "auto",
        vertex: { module: mod, entryPoint: "vsFullscreen" },
        fragment: { module: mod, entryPoint: "fsRelight", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });
      const pre = {
        smooth: d.createComputePipeline({ layout: "auto", compute: { module: preMod, entryPoint: "smoothHeight" } }),
        normal: d.createComputePipeline({ layout: "auto", compute: { module: preMod, entryPoint: "buildNormal" } }),
      };
      const uniform = d.createBuffer({ label: "relight", size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const sampler = d.createSampler({ minFilter: "linear", magFilter: "linear", mipmapFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
      return new Relighter(canvas, d, lease.release, context, format, pipeline, pre, uniform, sampler, new MipGenerator(d));
    } catch (e) {
      lease.release();
      throw e;
    }
  }

  /** 작품을 받아 전처리. 같은 작품이면 아무것도 안 함. heightScaleMm: 히어로 렌더링 설정과 같은 값 */
  async setArtwork(art: RelightArtwork, heightScaleMm: number): Promise<void> {
    if (
      this.art &&
      this.art.color === art.color &&
      this.art.height === art.height &&
      this.art.sizeM[0] === art.sizeM[0] &&
      this.art.sizeM[1] === art.sizeM[1] &&
      this.heightMm === heightScaleMm
    )
      return;
    const seq = ++this.loadSeq;
    const a = art.aspect > 0 && Number.isFinite(art.aspect) ? art.aspect : 1;
    const dims: [number, number] = a >= 1 ? [TEX_LONG, Math.max(8, Math.round(TEX_LONG / a))] : [Math.max(8, Math.round(TEX_LONG * a)), TEX_LONG];
    const [colorBm, heightBm] = await Promise.all([fetchBitmap(art.color, { resize: dims }), fetchBitmap(art.height, { resize: dims, raw: true })]);
    if (this.disposed || seq !== this.loadSeq) {
      colorBm.close();
      heightBm.close();
      return;
    }
    const d = this.device;
    const [tw, th] = dims;
    const color = d.createTexture({
      label: "relight color",
      size: [tw, th],
      format: "rgba8unorm-srgb",
      mipLevelCount: Math.floor(Math.log2(Math.max(tw, th))) + 1,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    d.queue.copyExternalImageToTexture({ source: colorBm }, { texture: color }, [tw, th]);
    const src = textureFromBitmap(d, heightBm, "rgba8unorm", "relight height src");
    colorBm.close();
    heightBm.close();
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING;
    const height = d.createTexture({ label: "relight height", size: [tw, th], format: "rgba16float", usage });
    const normal = d.createTexture({ label: "relight normal", size: [tw, th], format: "rgba16float", usage });
    const params = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(params, 0, new Float32Array([art.sizeM[0] / tw, art.sizeM[1] / th, heightScaleMm / 1000, 16]));

    const enc = d.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(this.pre.smooth);
    pass.setBindGroup(
      0,
      d.createBindGroup({
        layout: this.pre.smooth.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: src.createView() },
          { binding: 1, resource: height.createView() },
        ],
      }),
    );
    pass.dispatchWorkgroups(Math.ceil(tw / 8), Math.ceil(th / 8));
    pass.setPipeline(this.pre.normal);
    pass.setBindGroup(
      0,
      d.createBindGroup({
        layout: this.pre.normal.getBindGroupLayout(0),
        entries: [
          { binding: 2, resource: height.createView() },
          { binding: 3, resource: normal.createView() },
          { binding: 4, resource: { buffer: params } },
        ],
      }),
    );
    pass.dispatchWorkgroups(Math.ceil(tw / 8), Math.ceil(th / 8));
    pass.end();
    this.mips.generate(enc, color);
    d.queue.submit([enc.finish()]);
    src.destroy();
    params.destroy();

    const bind = d.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: this.sampler },
        { binding: 2, resource: color.createView() },
        { binding: 3, resource: height.createView() },
        { binding: 4, resource: normal.createView() },
      ],
    });
    const old = this.tex;
    this.tex = { color, height, normal, bind };
    this.art = { ...art, sizeM: [...art.sizeM] };
    this.heightMm = heightScaleMm;
    if (old) void d.queue.onSubmittedWorkDone().then(() => [old.color, old.height, old.normal].forEach((t) => t.destroy()));
    if (this.last) this.request(this.last.light, this.last.steps);
  }

  private heightMm = 0;
  private last: { light: Daylight; steps: number } | null = null;

  get ready(): boolean {
    return !!this.tex;
  }

  /** 다음 애니메이션 프레임에 한 번 그린다 (여러 번 불러도 한 번) */
  request(light: Daylight, steps: number) {
    this.last = { light, steps };
    if (!this.tex || this.disposed) return;
    this.pending = this.last;
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      const p = this.pending;
      this.pending = null;
      if (p) this.draw(p.light, p.steps);
    });
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.max(1, Math.round(r.width * dpr));
    let h = Math.max(1, Math.round(r.height * dpr));
    // 텍스처보다 크게 그릴 필요 없음
    const s = Math.min(1, TEX_LONG / Math.max(w, h));
    w = Math.max(1, Math.round(w * s));
    h = Math.max(1, Math.round(h * s));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  private draw(light: Daylight, steps: number) {
    if (!this.tex || !this.art || this.disposed) return;
    this.resize();
    const d = this.device;
    const u = new Float32Array(20);
    u.set([...light.dir, 24], 0);
    u.set([...light.radiance, 1], 4);
    u.set([...light.ambient, 0.85], 8);
    u.set([this.art.sizeM[0], this.art.sizeM[1], this.heightMm / 1000, steps], 12);
    u.set([light.gradDir[0], light.gradDir[1], light.grad, light.exposure], 16);
    d.queue.writeBuffer(this.uniform, 0, u);
    const enc = d.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: this.context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.tex.bind);
    pass.draw(3);
    pass.end();
    d.queue.submit([enc.finish()]);
    this.frames++;
  }

  /** 화면 크기가 바뀌었을 때 마지막 빛으로 다시 그림 */
  redraw() {
    if (this.last) this.request(this.last.light, this.last.steps);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    if (this.tex) [this.tex.color, this.tex.height, this.tex.normal].forEach((t) => t.destroy());
    this.tex = null;
    this.uniform.destroy();
    // context.unconfigure() 는 하지 않는다 (engine.ts dispose 와 같은 이유 — 늦게 도는 dispose 가 새 연결을 풀어 버림)
    this.release();
  }
}
