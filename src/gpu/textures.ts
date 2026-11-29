import fullscreenWGSL from "./shaders/fullscreen.wgsl";
import mipmapWGSL from "./shaders/mipmap.wgsl";

/** 다운로드 진행률을 보고하면서 이미지를 ImageBitmap 으로 디코드 */
export async function fetchBitmap(
  url: string,
  opts: { onProgress?: (loaded: number, total: number) => void; resize?: [number, number]; raw?: boolean } = {},
): Promise<ImageBitmap> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} 로드 실패 (${res.status})`);
  const total = Number(res.headers.get("content-length")) || 0;
  let blob: Blob;
  if (res.body && opts.onProgress) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      opts.onProgress(loaded, total || loaded);
    }
    blob = new Blob(chunks as BlobPart[], { type: res.headers.get("content-type") ?? "" });
  } else {
    blob = await res.blob();
  }
  const options: ImageBitmapOptions = opts.raw ? { colorSpaceConversion: "none", premultiplyAlpha: "none" } : {};
  if (opts.resize) {
    return createImageBitmap(blob, {
      ...options,
      resizeWidth: opts.resize[0],
      resizeHeight: opts.resize[1],
      resizeQuality: "high",
    });
  }
  return createImageBitmap(blob, options);
}

export function mipLevelCount(w: number, h: number): number {
  return Math.floor(Math.log2(Math.max(w, h))) + 1;
}

/** 2D 배열 텍스처 생성 후 비트맵을 레이어별로 복사 (모든 비트맵은 같은 크기) */
export function textureArrayFromBitmaps(
  device: GPUDevice,
  bitmaps: ImageBitmap[],
  format: GPUTextureFormat,
  label: string,
): GPUTexture {
  const w = bitmaps[0].width;
  const h = bitmaps[0].height;
  const texture = device.createTexture({
    label,
    size: [w, h, bitmaps.length],
    dimension: "2d",
    format,
    mipLevelCount: mipLevelCount(w, h),
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  bitmaps.forEach((bm, i) => {
    device.queue.copyExternalImageToTexture({ source: bm }, { texture, origin: [0, 0, i] }, [w, h]);
  });
  return texture;
}

export function textureFromBitmap(device: GPUDevice, bitmap: ImageBitmap, format: GPUTextureFormat, label: string): GPUTexture {
  const texture = device.createTexture({
    label,
    size: [bitmap.width, bitmap.height],
    format,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  device.queue.copyExternalImageToTexture({ source: bitmap }, { texture }, [bitmap.width, bitmap.height]);
  return texture;
}

/** 렌더 패스 기반 밉맵 생성기 (포맷별 파이프라인 캐시, 배열 레이어 지원) */
export class MipGenerator {
  private module: GPUShaderModule;
  private sampler: GPUSampler;
  private pipelines = new Map<GPUTextureFormat, GPURenderPipeline>();

  constructor(private device: GPUDevice) {
    this.module = device.createShaderModule({ label: "mipmap", code: fullscreenWGSL + mipmapWGSL });
    this.sampler = device.createSampler({ minFilter: "linear", magFilter: "linear" });
  }

  private pipeline(format: GPUTextureFormat): GPURenderPipeline {
    let p = this.pipelines.get(format);
    if (!p) {
      p = this.device.createRenderPipeline({
        label: `mipmap ${format}`,
        layout: "auto",
        vertex: { module: this.module, entryPoint: "vsFullscreen" },
        fragment: { module: this.module, entryPoint: "fsMip", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });
      this.pipelines.set(format, p);
    }
    return p;
  }

  /** layers 를 주면 그 레이어만 다시 만든다 (작품 사진 교체 시) */
  generate(encoder: GPUCommandEncoder, texture: GPUTexture, layers?: number[]): void {
    const pipeline = this.pipeline(texture.format);
    const list = layers ?? Array.from({ length: texture.depthOrArrayLayers }, (_, i) => i);
    for (const layer of list) {
      for (let level = 1; level < texture.mipLevelCount; level++) {
        const view = (lv: number) =>
          texture.createView({ dimension: "2d", baseMipLevel: lv, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 });
        const bindGroup = this.device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: this.sampler },
            { binding: 1, resource: view(level - 1) },
          ],
        });
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view: view(level), loadOp: "clear", storeOp: "store" }],
        });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
        pass.draw(3);
        pass.end();
      }
    }
  }
}
