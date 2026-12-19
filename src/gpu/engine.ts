// ─────────────────────────────────────────────────────────────
// WebGPU 렌더러 (히어로 감상실 / 전시실 공용)
//
// 프레임 순서
//  1) 섀도우 패스   : 그림자를 드리우는 조명마다 depth texture array 레이어에 캔버스 깊이 렌더 (변경 시에만)
//  1.5) 사전 패스   : 깊이·뷰공간 노멀 (저해상도) → SSAO(compute) + 타일 깊이 범위
//  2) 타일 컬링     : compute — 16px 타일별 Spot 조명 목록 (Forward+, 사전 패스 깊이로 2.5D 컬링)
//  3) 반사 패스     : 바닥 평면에 대해 뒤집은 카메라로 저해상도 렌더 → compute 가우시안 블러
//  4) 메인 패스     : MSAA HDR, Forward+ 셰이딩, 바닥에 반사 합성, (선택) 와이어프레임
//  5) 톤매핑        : ACES + sRGB, 렌더 타깃 배율에 맞춰 리샘플
// 장면이 정적이므로 카메라/설정/애니메이션이 바뀔 때만 다시 그린다.
// ─────────────────────────────────────────────────────────────

import type { float3, quaternion } from "@/math/types";
import { DEG, f3 } from "@/math/types";
import { loadMath, type WasmMath } from "@/math/wasm";
import type { QualityProfile } from "@/scene/quality";
import type { SceneSettings } from "@/scene/settings";
import { paintSig, withPaint, type PaintOverride } from "@/scene/paintSurface";
import { requestGeometry } from "./geometryClient";
import { VERTEX_STRIDE, heroPaintRect, type CanvasRange, type FixtureSpec, type GeometryRequest } from "./geometry";
import {
  F,
  FRAME_FLOATS,
  INSTANCE_FLOATS,
  LIGHT_FLOATS,
  MAX_INSTANCES,
  MAX_LIGHTS,
  buildGizmoLines,
  packInstances,
  packLights,
  packMaterials,
  resolveLights,
  type GizmoLight,
  type GpuLight,
  type LightPose,
  type InstanceData,
} from "./packing";
import { MipGenerator, fetchBitmap, textureArrayFromBitmaps, textureFromBitmap } from "./textures";
import { ANIM_AXES, animActive, animatedRotation, animatedValue, curveOf, curveStep, type AnimLightKind } from "@/scene/lightCurve";
import {
  aimRotation,
  dirFromRotation,
  isFrontAxis,
  orbitAxisWorld,
  orbitDirection,
  orbitMaxRadius,
  orbitPosition,
  orbitWallRadius,
  ORBIT_FREE_LIMITS,
  ORBIT_LIMITS,
  ORBIT_ORIGIN,
  SPOT_ANGLE_LIMITS,
  type LightOrbit,
} from "@/scene/settings";
import { lightDebug } from "@/scene/lightDebug";

import mathWGSL from "./shaders/math.wgsl";
import commonWGSL from "./shaders/common.wgsl";
import sceneWGSL from "./shaders/scene.wgsl";
import shadowWGSL from "./shaders/shadow.wgsl";
import cullWGSL from "./shaders/cull.wgsl";
import blurWGSL from "./shaders/blur.wgsl";
import fullscreenWGSL from "./shaders/fullscreen.wgsl";
import tonemapWGSL from "./shaders/tonemap.wgsl";
import preprocessWGSL from "./shaders/preprocess.wgsl";
import { acquireDevice } from "./device";
import ssaoWGSL from "./shaders/ssao.wgsl";
import objcullWGSL from "./shaders/objcull.wgsl";
import { GpuProfiler, type GpuTimings } from "./profiler";
import { CANVAS } from "@/scene/layout";

const HDR_FORMAT: GPUTextureFormat = "rgba16float";
const DEPTH_FORMAT: GPUTextureFormat = "depth24plus";
const SHADOW_FORMAT: GPUTextureFormat = "depth32float";
/** 관리자 화면 표시용: 지금 그리는 Point · Spot 의 값 */
export interface LiveLightPose {
  radius: number;
  theta: number;
  phi: number;
  /** 지금 방향(θ · φ)에서 갈 수 있는 최대 반지름 (벽·바닥·천장 안쪽. 벽 통과 중이면 ORBIT_FREE_LIMITS.radiusMax) */
  maxRadius: number;
  /** 디버그 「벽 통과」 중 */
  free: boolean;
  rotation: { x: number; y: number };
  /** Spot Angle · Inner Spot Angle (도) — Spot Angle 곡선이 켜져 있으면 곡선 값, Inner 는 비율 유지 */
  spotAngle: number;
  innerSpotAngle: number;
  position: float3;
}

/** 애니메이션 곡선 종류 */
function animKind(l: { kind: string }): AnimLightKind {
  return l.kind === "point" ? "point" : l.kind === "spot" ? "spot" : "directional";
}

const SHADOW_SLOT = 256; // dynamic offset 정렬
const TILE = 16;
const TILE_STRIDE = 32;
const MAX_GIZMO_VERTS = 16384;
const FLOOR_Y = 0;

export type SceneKind = "hero" | "gallery";

export interface CameraState {
  position: float3;
  rotation: quaternion;
  fovY: number; // 도
  /** 화면 가로 렌즈 이동 (NDC, + = 오른쪽). 카메라·회전 중심은 그대로 두고 그림만 옆으로 민다 (히어로: 왼쪽 글과 균형) */
  shiftX?: number;
  /** 화면 세로 렌즈 이동 (NDC, + = 위). 모바일 히어로: 소개글이 위로 올라가면 그림을 아래로 */
  shiftY?: number;
}

export interface Controller {
  camera: CameraState;
  /** true 를 돌려주면 계속 다시 그린다 (애니메이션 중) */
  update(dt: number): boolean;
}

export interface CanvasSpec {
  instance: InstanceData;
  /** 표시용 메시 앞면 포함 여부 */
  withFront: boolean;
}

export interface SceneSetup {
  kind: SceneKind;
  /** 작품 이미지 (갤러리: 레이어 순서) */
  images: string[];
  heroHeight?: string;
  canvases: CanvasSpec[];
  dirShadowCenter: float3;
  dirShadowHalf: number;
  clearColor: GPUColor;
  zFar: number;
}

/** 컬링 시점 최대 수: 메인 + 반사 + 그림자 레이어 */
const MAX_CULL_VIEWS = 34;

export interface EngineStats {
  fps: number;
  rtWidth: number;
  rtHeight: number;
  msaa: number;
  lights: number;
  shadowLayers: number;
  tiles: number;
  geometryThread: "worker" | "main";
  geometryMs: number;
  /** 작품 절두체 컬링 (전시실). null = 꺼짐/해당 없음 */
  /** total = 지금 그릴 수 있는 작품 수(공개 전 그리드 제외). 그림자 분모 = total × shadowViews */
  cull: { main: number; refl: number; shadow: number; shadowViews: number; total: number } | null;
  /** 컬링을 쓸 수 있는 기기인지 (indirect-first-instance) */
  cullSupported: boolean;
  /** GPU 패스별 시간 (timestamp-query 지원 시) */
  gpu: GpuTimings | null;
}

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  setup: SceneSetup;
  settings: SceneSettings;
  quality: QualityProfile;
  onProgress?: (ratio: number, label: string) => void;
  onStats?: (s: EngineStats) => void;
  onError?: (message: string) => void;
}

async function compile(device: GPUDevice, label: string, code: string): Promise<GPUShaderModule> {
  const module = device.createShaderModule({ label, code });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === "error");
  if (errors.length) {
    throw new Error(`WGSL 컴파일 오류 (${label}):\n` + errors.map((e) => `  ${e.lineNum}:${e.linePos} ${e.message}`).join("\n"));
  }
  return module;
}

interface DrawRange extends CanvasRange {
  instance: number;
}

/**
 * 개발 서버 전용: 이 모듈(또는 이 모듈이 가져오는 lightCurve · 셰이더 · 기하 등)이 바뀌어 다시 실행될 때마다 새 값.
 * 이미 만들어진 엔진은 예전 코드로 계속 돌기 때문에(HMR 은 인스턴스를 바꾸지 않는다) useSceneEngine 이 이 값을 보고 엔진을 다시 만든다.
 * 배포(production)에서는 늘 0.
 */
export const ENGINE_CODE_VERSION = process.env.NODE_ENV === "production" ? 0 : Math.random();

export class Engine {
  readonly math: WasmMath;
  controller: Controller | null = null;

  private device: GPUDevice;
  private context: GPUCanvasContext;
  private canvasFormat: GPUTextureFormat;
  private canvas: HTMLCanvasElement;
  private setup: SceneSetup;
  private settings: SceneSettings;
  /** 받은 설정 그대로 (settings = 여기에 작품별 Paint Surface 값을 덮은 것) */
  private baseSettings: SceneSettings;
  /** 히어로 작품별 Paint Surface 값 (null = Settings 값 그대로) — scene/paintSurface.ts */
  private paint: PaintOverride | null = null;
  private quality: QualityProfile;
  private opts: EngineOptions;
  private disposed = false;
  private raf = 0;
  private visible = true;
  private dirty = true;
  private shadowDirty = true;
  private lightsDirty = true;
  private instancesDirty = true;
  private lastTime = 0;
  private frameCount = 0;
  /** 디버그: 지금까지 렌더한 프레임 수 */
  renderedFrames = 0;
  private fpsTime = 0;
  private fps = 0;
  /** 마지막으로 그린 시각 — 쉬다가 다시 그릴 때 쉰 시간이 fps 계산에 섞이지 않게 */
  private lastRenderAt = 0;
  private resizeObserver?: ResizeObserver;
  private intersection?: IntersectionObserver;
  private geometryThread: "worker" | "main" = "main";
  private geometryMs = 0;

  // 상태
  private reveal = 0;
  // 조명 회전 애니메이션 (스플라인 곡선)
  /** 애니메이션 시계 (초) */
  private animTime = 0;
  private animPaused = false;
  /** 방문자가 「동작 줄이기」를 켰거나 체험 패널에서 끄면 false */
  private animAllowed = true;
  /** 설정 인덱스 → 이번 프레임 조명 회전 (쿼터니언에서 되돌린 오일러, 도). 애니메이션 중인 조명만 */
  private animEuler = new Map<number, { x: number; y: number }>();
  private instances: InstanceData[];
  private gpuLights: GpuLight[] = [];
  private shadowLayerCount = 0;
  private shadowSize = 0;

  // 리소스
  private frameMain!: GPUBuffer;
  private frameRefl!: GPUBuffer;
  private frameData = new Float32Array(FRAME_FLOATS);
  private lightBuffer!: GPUBuffer;
  private lightData = new Float32Array(MAX_LIGHTS * LIGHT_FLOATS);
  private instanceBuffer!: GPUBuffer;
  private instanceData = new Float32Array(MAX_INSTANCES * INSTANCE_FLOATS);
  private tileBuffer?: GPUBuffer;
  private shadowViewBuffer!: GPUBuffer;
  private postBuffer!: GPUBuffer;
  private blurParams!: [GPUBuffer, GPUBuffer];
  private ssaoParams!: [GPUBuffer, GPUBuffer, GPUBuffer];
  private ssaoData = new Float32Array(48);

  private roomVB!: GPUBuffer;
  private roomIB!: GPUBuffer;
  private roomEB!: GPUBuffer;
  private roomCount = 0;
  private roomEdges = 0;
  private canvasVB!: GPUBuffer;
  private canvasIB!: GPUBuffer;
  private canvasEB!: GPUBuffer;
  private drawRanges: DrawRange[] = [];
  private shadowRanges: DrawRange[] = [];
  private gridVB?: GPUBuffer;
  private gridIB?: GPUBuffer;
  private gridCount = 0;
  private wireGridVB?: GPUBuffer;
  private wireGridIB?: GPUBuffer;
  private wireGridCount = 0;
  private gizmoVB!: GPUBuffer;
  private gizmoCount = 0;

  private artTex!: GPUTexture;
  private heightTex!: GPUTexture;
  private normalTex!: GPUTexture;
  private dummyTex!: GPUTexture;
  /** 흰색 1x1 (AO 없음) */
  private whiteTex!: GPUTexture;
  private heroNormal?: { pipeline: GPUComputePipeline; bindGroup: GPUBindGroup; params: GPUBuffer; width: number; height: number };
  private linearSampler!: GPUSampler;
  private clampSampler!: GPUSampler;
  private shadowSampler!: GPUSampler;
  private shadowTex?: GPUTexture;

  private hdrMsaa?: GPUTexture;
  private hdrResolve?: GPUTexture;
  private depthTex?: GPUTexture;
  private reflTex?: GPUTexture;
  private reflTmp?: GPUTexture;
  private reflBlur?: GPUTexture;
  private reflDepth?: GPUTexture;
  private prepassTex?: GPUTexture;
  private prepassDepth?: GPUTexture;
  private aoRaw?: GPUTexture;
  private aoTmp?: GPUTexture;
  private aoBlur?: GPUTexture;
  private aoW = 1;
  private aoH = 1;
  private rtW = 1;
  private rtH = 1;
  private reflW = 1;
  private reflH = 1;
  private tilesX = 1;
  private tilesY = 1;
  private sizeKey = "";

  // 파이프라인
  private sceneModule!: GPUShaderModule;
  private sceneBGL!: GPUBindGroupLayout;
  private sceneLayout!: GPUPipelineLayout;
  private pipes: {
    msaa: number;
    pcf: number;
    static: GPURenderPipeline;
    canvas: GPURenderPipeline;
    hero?: GPURenderPipeline;
    reflStatic: GPURenderPipeline;
    reflCanvas: GPURenderPipeline;
    reflHero?: GPURenderPipeline;
    wireStatic: GPURenderPipeline;
    wireCanvas: GPURenderPipeline;
    wireHero?: GPURenderPipeline;
    gizmo: GPURenderPipeline;
    gizmoHidden: GPURenderPipeline;
    preStatic: GPURenderPipeline;
    preCanvas: GPURenderPipeline;
    preHero?: GPURenderPipeline;
  } | null = null;
  private ssaoPipeline!: GPUComputePipeline;
  private ssaoBlurPipeline!: GPUComputePipeline;
  private ssaoBGs?: GPUBindGroup[];
  private shadowPipeline!: GPURenderPipeline;
  private shadowBG!: GPUBindGroup;
  private cullPipeline!: GPUComputePipeline;
  private blurPipeline!: GPUComputePipeline;
  private tonemapPipeline!: GPURenderPipeline;
  private bgMain?: GPUBindGroup;
  private bgRefl?: GPUBindGroup;
  private cullBG?: GPUBindGroup;
  private blurBGs?: [GPUBindGroup, GPUBindGroup];
  private tonemapBG?: GPUBindGroup;

  // 작품 절두체 컬링 (compute → drawIndexedIndirect)
  private objCull?: {
    pipeline: GPUComputePipeline;
    params: GPUBuffer;
    views: GPUBuffer;
    visible: GPUBuffer;
    visibleRead: GPUBuffer;
    draws?: GPUBuffer;
    args?: GPUBuffer;
    bg?: GPUBindGroup;
    n: number;
    readBusy: boolean;
    lastRead: number;
    counts: number[] | null;
    viewCount: number;
  };
  private cullThisFrame = false;
  private profiler!: GpuProfiler;

  // 카메라 행렬 (최근 프레임)
  view = new Float32Array(16);
  proj = new Float32Array(16);
  viewProj = new Float32Array(16);
  private aspect = 1;
  /** 공유 장치 반납 (src/gpu/device.ts) */
  private releaseDevice?: () => void;

  private constructor(opts: EngineOptions, device: GPUDevice, context: GPUCanvasContext, format: GPUTextureFormat, math: WasmMath) {
    this.opts = opts;
    this.canvas = opts.canvas;
    this.setup = opts.setup;
    this.settings = opts.settings;
    this.baseSettings = opts.settings;
    this.quality = opts.quality;
    this.device = device;
    this.context = context;
    this.canvasFormat = format;
    this.math = math;
    this.instances = opts.setup.canvases.map((c) => ({ ...c.instance }));
    // 조명 디버그(벽 통과 · 기즈모 선택)가 바뀌면 조명·기즈모를 다시
    this.unsubDebug = lightDebug.subscribe(() => {
      this.lightsDirty = true;
      this.shadowDirty = true;
      this.requestRender();
    });
  }
  private unsubDebug: () => void;

  static async create(opts: EngineOptions): Promise<Engine> {
    // 페이지 공유 장치 (홈의 「빛」 섹션과 같이 씀 — src/gpu/device.ts). dispose 에서 release
    const lease = await acquireDevice();
    const device = lease.device;
    let engine: Engine | undefined;
    try {
      const context = opts.canvas.getContext("webgpu");
      if (!context) throw new Error("WebGPU 캔버스 컨텍스트를 만들 수 없습니다.");
      const format = navigator.gpu.getPreferredCanvasFormat();
      context.configure({
        device,
        format,
        alphaMode: "opaque",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      const math = await loadMath();
      const e = (engine = new Engine(opts, device, context, format, math));
      e.releaseDevice = lease.release;
      device.lost.then((info) => {
        if (!e.disposed) opts.onError?.(`GPU 장치가 해제되었습니다: ${info.message}`);
      });
      await e.init();
      return e;
    } catch (err) {
      if (engine) engine.dispose();
      else lease.release();
      throw err;
    }
  }

  // ── 초기화 ────────────────────────────────────────────────
  private async init() {
    const d = this.device;
    const report = this.opts.onProgress ?? (() => {});
    report(0.05, "셰이더 준비");

    const sceneCode = mathWGSL + commonWGSL + sceneWGSL;
    const objCullOn = this.setup.kind === "gallery" && d.features.has("indirect-first-instance");
    const objCullModule = objCullOn ? compile(d, "objcull", mathWGSL + commonWGSL + objcullWGSL) : null;
    this.profiler = new GpuProfiler(d);
    const [sceneModule, shadowModule, cullModule, blurModule, tonemapModule, ssaoModule] = await Promise.all([
      compile(d, "scene", sceneCode),
      compile(d, "shadow", mathWGSL + commonWGSL + shadowWGSL),
      compile(d, "cull", mathWGSL + commonWGSL + cullWGSL),
      compile(d, "blur", blurWGSL),
      compile(d, "tonemap", fullscreenWGSL + tonemapWGSL),
      compile(d, "ssao", mathWGSL + ssaoWGSL),
    ]);
    this.sceneModule = sceneModule;

    // 버퍼
    const U = GPUBufferUsage;
    this.frameMain = d.createBuffer({ label: "frame main", size: FRAME_FLOATS * 4, usage: U.UNIFORM | U.COPY_DST });
    this.frameRefl = d.createBuffer({ label: "frame refl", size: FRAME_FLOATS * 4, usage: U.UNIFORM | U.COPY_DST });
    this.lightBuffer = d.createBuffer({ label: "lights", size: this.lightData.byteLength, usage: U.STORAGE | U.COPY_DST });
    this.instanceBuffer = d.createBuffer({ label: "instances", size: this.instanceData.byteLength, usage: U.STORAGE | U.COPY_DST });
    this.shadowViewBuffer = d.createBuffer({ label: "shadow views", size: SHADOW_SLOT * 16, usage: U.UNIFORM | U.COPY_DST });
    this.postBuffer = d.createBuffer({ label: "post", size: 16, usage: U.UNIFORM | U.COPY_DST });
    this.blurParams = [0, 1].map((i) => {
      const b = d.createBuffer({ label: `blur ${i}`, size: 16, usage: U.UNIFORM | U.COPY_DST });
      return b;
    }) as [GPUBuffer, GPUBuffer];
    this.ssaoParams = [0, 1, 2].map((i) =>
      d.createBuffer({ label: `ssao ${i}`, size: this.ssaoData.byteLength, usage: U.UNIFORM | U.COPY_DST }),
    ) as [GPUBuffer, GPUBuffer, GPUBuffer];
    this.gizmoVB = d.createBuffer({ label: "gizmo", size: MAX_GIZMO_VERTS * 24, usage: U.VERTEX | U.COPY_DST });

    // 샘플러
    this.linearSampler = d.createSampler({
      minFilter: "linear",
      magFilter: "linear",
      mipmapFilter: "linear",
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
      maxAnisotropy: 8,
    });
    this.clampSampler = d.createSampler({ minFilter: "linear", magFilter: "linear" });
    this.shadowSampler = d.createSampler({ compare: "less", minFilter: "linear", magFilter: "linear" });
    this.dummyTex = d.createTexture({ size: [1, 1], format: HDR_FORMAT, usage: GPUTextureUsage.TEXTURE_BINDING });
    this.whiteTex = d.createTexture({ size: [1, 1], format: HDR_FORMAT, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    // half float 1.0 = 0x3C00
    d.queue.writeTexture({ texture: this.whiteTex }, new Uint16Array([0x3c00, 0x3c00, 0x3c00, 0x3c00]), { bytesPerRow: 8 }, [1, 1]);

    // 지오메트리 (워커) + 텍스처 동시 로드
    report(0.1, "작품 불러오는 중");
    const geoPromise = requestGeometry(this.geometryRequest());
    await this.loadTextures(report);
    report(0.85, "공간 구성");
    const geo = await geoPromise;
    this.geometryThread = geo.thread;
    this.geometryMs = geo.ms;
    this.uploadGeometry(geo);

    // 레이아웃 / 파이프라인
    this.sceneBGL = d.createBindGroupLayout({
      label: "scene",
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } },
        { binding: 3, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } },
        { binding: 4, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float", viewDimension: "2d-array" } },
        { binding: 6, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
        { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
        { binding: 8, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "comparison" } },
        { binding: 9, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "depth", viewDimension: "2d-array" } },
        { binding: 10, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
        { binding: 11, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
      ],
    });
    this.sceneLayout = d.createPipelineLayout({ bindGroupLayouts: [this.sceneBGL] });

    const shadowBGL = d.createBindGroupLayout({
      label: "shadow",
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "uniform", hasDynamicOffset: true, minBindingSize: 80 } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
      ],
    });
    this.shadowPipeline = d.createRenderPipeline({
      label: "shadow",
      layout: d.createPipelineLayout({ bindGroupLayouts: [shadowBGL] }),
      vertex: {
        module: shadowModule,
        entryPoint: "vsShadowCanvas",
        buffers: [{ arrayStride: VERTEX_STRIDE, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }] }],
      },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: SHADOW_FORMAT, depthWriteEnabled: true, depthCompare: "less" },
    });
    this.shadowBG = d.createBindGroup({
      layout: shadowBGL,
      entries: [
        { binding: 0, resource: { buffer: this.shadowViewBuffer, size: 80 } },
        { binding: 1, resource: { buffer: this.instanceBuffer } },
      ],
    });
    this.cullPipeline = d.createComputePipeline({ label: "cull", layout: "auto", compute: { module: cullModule, entryPoint: "cullTiles" } });
    this.blurPipeline = d.createComputePipeline({ label: "blur", layout: "auto", compute: { module: blurModule, entryPoint: "blur" } });
    this.ssaoPipeline = d.createComputePipeline({ label: "ssao", layout: "auto", compute: { module: ssaoModule, entryPoint: "ssao" } });
    this.ssaoBlurPipeline = d.createComputePipeline({ label: "ssao blur", layout: "auto", compute: { module: ssaoModule, entryPoint: "ssaoBlur" } });
    this.tonemapPipeline = d.createRenderPipeline({
      label: "tonemap",
      layout: "auto",
      vertex: { module: tonemapModule, entryPoint: "vsFullscreen" },
      fragment: { module: tonemapModule, entryPoint: "fsTonemap", targets: [{ format: this.canvasFormat }] },
      primitive: { topology: "triangle-list" },
    });
    this.buildScenePipelines();
    if (objCullModule) this.setupObjCull(await objCullModule);

    report(1, "완료");
    this.observe();
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  /** 작품 절두체 컬링 리소스 (전시실, indirect-first-instance 지원 시) */
  private setupObjCull(module: GPUShaderModule) {
    const d = this.device;
    const U = GPUBufferUsage;
    this.objCull = {
      pipeline: d.createComputePipeline({ label: "object cull", layout: "auto", compute: { module, entryPoint: "cullObjects" } }),
      params: d.createBuffer({ label: "cull params", size: 16, usage: U.UNIFORM | U.COPY_DST }),
      views: d.createBuffer({ label: "cull views", size: MAX_CULL_VIEWS * 64, usage: U.STORAGE | U.COPY_DST }),
      visible: d.createBuffer({ label: "cull visible", size: MAX_CULL_VIEWS * 4, usage: U.STORAGE | U.COPY_DST | U.COPY_SRC }),
      visibleRead: d.createBuffer({ label: "cull visible read", size: MAX_CULL_VIEWS * 4, usage: U.MAP_READ | U.COPY_DST }),
      n: 0,
      readBusy: false,
      lastRead: 0,
      counts: null,
      viewCount: 0,
    };
    this.writeCullDraws();
  }

  /** 작품별 그리기 범위 + 로컬 경계(OBB 반 크기, 중심 z). 작품 크기·메시가 바뀔 때마다 */
  private writeCullDraws() {
    const oc = this.objCull;
    if (!oc) return;
    const d = this.device;
    const n = this.drawRanges.length;
    const data = new ArrayBuffer(Math.max(1, n) * 32);
    const u32 = new Uint32Array(data);
    const i32 = new Int32Array(data);
    const f32 = new Float32Array(data);
    this.drawRanges.forEach((r, i) => {
      const [w, h] = this.setup.canvases[r.instance].instance.size;
      const o = i * 8;
      u32[o] = r.indexCount;
      u32[o + 1] = r.firstIndex;
      i32[o + 2] = r.baseVertex;
      u32[o + 3] = r.instance;
      // 캔버스 로컬: x ±w/2, y ±h/2, z ∈ [-depth, 0] (+ 앞면 물감 여유 2mm)
      f32[o + 4] = w / 2;
      f32[o + 5] = h / 2;
      f32[o + 6] = CANVAS.depth / 2 + 0.002;
      f32[o + 7] = -CANVAS.depth / 2;
    });
    if (!oc.draws || oc.n !== n) {
      oc.draws?.destroy();
      oc.args?.destroy();
      oc.draws = d.createBuffer({ label: "cull draws", size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      oc.args = d.createBuffer({
        label: "cull indirect args",
        size: Math.max(1, n) * MAX_CULL_VIEWS * 20,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT,
      });
      oc.n = n;
      oc.bg = d.createBindGroup({
        layout: oc.pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: oc.params } },
          { binding: 1, resource: { buffer: oc.views } },
          { binding: 2, resource: { buffer: this.instanceBuffer } },
          { binding: 3, resource: { buffer: oc.draws } },
          { binding: 4, resource: { buffer: oc.args } },
          { binding: 5, resource: { buffer: oc.visible } },
        ],
      });
    }
    d.queue.writeBuffer(oc.draws!, 0, data);
  }

  private geometryRequest(): GeometryRequest {
    return this.geometryRequestFor(this.setup);
  }

  private geometryRequestFor(setup: SceneSetup): GeometryRequest {
    const s = this.settings;
    const fixtures: FixtureSpec[] =
      setup.kind === "gallery"
        ? s.lights.filter((l) => l.kind === "spot").map((l) => ({ position: l.position, direction: dirFromRotation(l.rotation) }))
        : [];
    // 표시용 캔버스 + (히어로) 그림자용 앞면 포함 캔버스
    const canvases: [number, number][] = [];
    const withFront: boolean[] = [];
    for (const c of setup.canvases) {
      canvases.push(c.instance.size);
      withFront.push(c.withFront);
    }
    if (setup.kind === "hero") {
      canvases.push(setup.canvases[0].instance.size);
      withFront.push(true);
    }
    return {
      kind: setup.kind,
      canvases,
      withFront,
      fixtures,
      heroGridSegments: this.quality.heroGridSegments,
      heroWireSegments: 40,
    };
  }

  private uploadGeometry(geo: Awaited<ReturnType<typeof requestGeometry>>) {
    const d = this.device;
    const make = (label: string, data: ArrayBufferView, usage: number) => {
      const b = d.createBuffer({ label, size: Math.max(16, (data.byteLength + 3) & ~3), usage: usage | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
      return b;
    };
    const V = GPUBufferUsage.VERTEX;
    const I = GPUBufferUsage.INDEX;
    this.roomVB?.destroy();
    this.roomIB?.destroy();
    this.roomEB?.destroy();
    this.roomVB = make("room vb", geo.room.vertices, V);
    this.roomIB = make("room ib", geo.room.indices, I);
    this.roomEB = make("room edges", geo.room.edges, I);
    this.roomCount = geo.room.indices.length;
    this.roomEdges = geo.room.edges.length;

    // 캔버스 메시는 작품 크기(비율)가 바뀌면 다시 만든다
    this.canvasVB?.destroy();
    this.canvasIB?.destroy();
    this.canvasEB?.destroy();
    this.canvasVB = make("canvas vb", geo.canvas.vertices, V);
    this.canvasIB = make("canvas ib", geo.canvas.indices, I);
    this.canvasEB = make("canvas edges", geo.canvas.edges, I);
    const n = this.setup.canvases.length;
    this.drawRanges = geo.canvas.ranges.slice(0, n).map((r, i) => ({ ...r, instance: i }));
    this.shadowRanges =
      this.setup.kind === "hero" ? [{ ...geo.canvas.ranges[n], instance: 0 }] : this.drawRanges.slice();
    this.writeCullDraws();
    if (geo.heroGrid) {
      // 작품 비율이 바뀌면 그림 면 격자(가로·세로 칸 수)도 바뀐다
      this.gridVB?.destroy();
      this.gridIB?.destroy();
      this.wireGridVB?.destroy();
      this.wireGridIB?.destroy();
      this.gridVB = make("grid vb", geo.heroGrid.uvs, V);
      this.gridIB = make("grid ib", geo.heroGrid.indices, I);
      this.gridCount = geo.heroGrid.indices.length;
      this.wireGridVB = make("wire grid vb", geo.heroGrid.wireUvs, V);
      this.wireGridIB = make("wire grid ib", geo.heroGrid.wireIndices, I);
      this.wireGridCount = geo.heroGrid.wireIndices.length;
    }
  }

  private mips?: MipGenerator;
  /** 작품 텍스처 배열의 레이어별 이미지 URL (바뀐 레이어만 다시 올린다) */
  private loadedImages: string[] = [];
  private artworkUpdate: Promise<void> = Promise.resolve();

  /**
   * 작품 정보·사진이 바뀌었을 때 (관리자 "전시 작품" 탭): 캔버스 크기·배치, 메시, 바뀐 레이어 텍스처만 갱신.
   * 연속 호출은 순서대로 처리한다.
   */
  updateArtworks(setup: SceneSetup): Promise<void> {
    this.artworkUpdate = this.artworkUpdate.then(async () => {
      if (this.disposed || this.setup.kind !== "gallery") return;
      const prevHighlight = this.instances.map((x) => x.highlight);
      this.setup = setup;
      this.instances = setup.canvases.map((c, i) => ({ ...c.instance, highlight: prevHighlight[i] ?? 0 }));
      this.instancesDirty = true;
      const geo = await requestGeometry(this.geometryRequest());
      if (this.disposed) return;
      this.uploadGeometry(geo);
      const d = this.device;
      const size = this.artTex.width;
      const changed = setup.images.map((u, i) => (u !== this.loadedImages[i] ? i : -1)).filter((i) => i >= 0);
      if (changed.length) {
        const bitmaps = await Promise.all(changed.map((i) => fetchBitmap(setup.images[i], { resize: [size, size] })));
        if (this.disposed) return;
        changed.forEach((layer, k) => {
          d.queue.copyExternalImageToTexture({ source: bitmaps[k] }, { texture: this.artTex, origin: [0, 0, layer] }, [size, size]);
          bitmaps[k].close();
          this.loadedImages[layer] = setup.images[layer];
        });
        const enc = d.createCommandEncoder();
        this.mips!.generate(enc, this.artTex, changed);
        d.queue.submit([enc.finish()]);
      }
      this.shadowDirty = true;
      this.requestRender();
    });
    return this.artworkUpdate;
  }

  /**
   * 히어로 작품 교체 (관리자 작품 목록 · 재생 목록 자동 전환) — 캔버스 크기(비율)·메시·그림 면 격자·텍스처·하이트맵 전처리.
   * fade: 사진을 먼저 받아 둔 뒤 0.3초 어두워졌다가 바꾸고 0.3초 밝아진다(받는 동안은 이전 작품이 그대로 보임).
   * 사진은 같고 크기만 바뀌면(Scale 슬라이더) 텍스처는 그대로 두고 메시와 노멀·AO 만 다시 만든다.
   * 연속 호출은 순서대로 처리한다.
   */
  setHeroArtwork(setup: SceneSetup, opts: { fade?: boolean; paint?: PaintOverride | null } = {}): Promise<void> {
    this.artworkUpdate = this.artworkUpdate.then(async () => {
      if (this.disposed || this.setup.kind !== "hero" || setup.kind !== "hero") return;
      const prev = this.setup;
      const sameImages = prev.images[0] === setup.images[0] && prev.heroHeight === setup.heroHeight;
      const sameSize = prev.canvases[0].instance.size.every((v, i) => v === setup.canvases[0].instance.size[i]);
      if (sameImages && sameSize) {
        if ("paint" in opts) this.setPaint(opts.paint ?? null);
        return;
      }
      try {
        let bitmaps: [ImageBitmap, ImageBitmap] | null = null;
        if (!sameImages) {
          const S = this.quality.heroTextureSize;
          const [w, h] = setup.canvases[0].instance.size;
          const dims: [number, number] = w >= h ? [S, Math.max(8, Math.round((S * h) / w))] : [Math.max(8, Math.round((S * w) / h)), S];
          bitmaps = await Promise.all([
            fetchBitmap(setup.images[0], { resize: dims }),
            fetchBitmap(setup.heroHeight!, { resize: dims, raw: true }),
          ]);
        }
        const geoPromise = requestGeometry(this.geometryRequestFor(setup));
        const geo = await geoPromise;
        if (this.disposed) {
          bitmaps?.forEach((b) => b.close());
          return;
        }
        const fade = !!opts.fade && !sameImages;
        if (fade) await this.fadeTo(0, 0.3);
        this.setup = setup;
        this.instances = setup.canvases.map((c) => ({ ...c.instance }));
        this.instancesDirty = true;
        this.lightsDirty = true; // 그림자 범위(작품 크기)
        this.uploadGeometry(geo);
        // 새 작품의 Paint Surface 값 — 전처리(노멀·AO)가 새 두께로 한 번만 돌도록 텍스처 반영 전에 바꾼다
        if ("paint" in opts) {
          this.paint = opts.paint ?? null;
          this.settings = withPaint(this.baseSettings, this.paint);
        }
        if (bitmaps) await this.applyHeroTextures(bitmaps[0], bitmaps[1]);
        else this.rebuildHeroNormals();
        this.loadedImages = setup.images.slice();
        this.shadowDirty = true;
        this.requestRender();
        if (fade) await this.fadeTo(1, 0.3);
      } catch (err) {
        console.error("[hero] 작품 교체 실패", err);
        this.fadeMul = 1;
        this.requestRender();
      }
    });
    return this.artworkUpdate;
  }

  // ── 화면 페이드 (작품 전환) ──
  private fadeMul = 1;
  private fade: { from: number; to: number; t: number; dur: number; done: () => void } | null = null;

  private fadeTo(to: number, dur: number): Promise<void> {
    this.fade?.done();
    // 화면에 보이지 않으면 기다리지 않는다 (렌더 루프가 쉬는 중)
    if (!this.visible || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.fade = null;
      this.fadeMul = to;
      this.requestRender();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.fade = { from: this.fadeMul, to, t: 0, dur, done: resolve };
      this.requestRender();
    });
  }

  /** true = 페이드 진행 중 */
  private stepFade(dt: number): boolean {
    const f = this.fade;
    if (!f) return false;
    f.t += dt;
    const k = Math.min(1, f.t / f.dur);
    const e = k * k * (3 - 2 * k);
    this.fadeMul = f.from + (f.to - f.from) * e;
    if (k >= 1) {
      this.fade = null;
      f.done();
    }
    return true; // 마지막 값으로도 한 번 그린다
  }

  private async loadTextures(report: (r: number, label: string) => void) {
    const d = this.device;
    const mips = (this.mips = new MipGenerator(d));
    this.loadedImages = this.setup.images.slice();
    if (this.setup.kind === "gallery") {
      const size = this.quality.artTextureSize;
      let done = 0;
      const bitmaps = await Promise.all(
        this.setup.images.map(async (url) => {
          const bm = await fetchBitmap(url, { resize: [size, size] });
          done++;
          report(0.1 + 0.7 * (done / this.setup.images.length), `작품 불러오는 중 ${done}/${this.setup.images.length}`);
          return bm;
        }),
      );
      this.artTex = textureArrayFromBitmaps(d, bitmaps, "rgba8unorm-srgb", "artworks");
      bitmaps.forEach((b) => b.close());
      const enc = d.createCommandEncoder();
      mips.generate(enc, this.artTex);
      d.queue.submit([enc.finish()]);
      this.heightTex = d.createTexture({ size: [1, 1], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING });
      this.normalTex = this.heightTex;
      return;
    }

    // 히어로: 컬러 + 하이트맵 → compute 전처리 (스무딩, 노멀, AO). 텍스처는 작품 비율대로 (긴 변 = 품질 설정 크기)
    const dims = this.heroTexDims();
    const progress = [0, 0];
    const upd = () => report(0.1 + 0.7 * ((progress[0] + progress[1]) / 2), "작품 불러오는 중");
    const [colorBm, heightBm] = await Promise.all([
      fetchBitmap(this.setup.images[0], { resize: dims, onProgress: (l, t) => ((progress[0] = l / t), upd()) }),
      fetchBitmap(this.setup.heroHeight!, { resize: dims, raw: true, onProgress: (l, t) => ((progress[1] = l / t), upd()) }),
    ]);
    await this.applyHeroTextures(colorBm, heightBm);
  }

  /** 히어로 텍스처 크기 [가로, 세로] — 긴 변 = 품질 설정 크기, 짧은 변은 캔버스 비율대로 (텍셀이 정사각형) */
  private heroTexDims(): [number, number] {
    const S = this.quality.heroTextureSize;
    const [w, h] = this.setup.canvases[0].instance.size;
    const a = w / h;
    return a >= 1 ? [S, Math.max(8, Math.round(S / a))] : [Math.max(8, Math.round(S * a)), S];
  }

  /** 히어로 그림 면 영역 (지금 작품 크기) */
  private heroRect() {
    return heroPaintRect(this.setup.kind === "hero" ? this.setup.canvases[0].instance.size : undefined);
  }

  private prePipes?: { smooth: GPUComputePipeline; normal: GPUComputePipeline };

  /** 컬러·하이트맵 비트맵 → 텍스처 + 하이트맵 전처리. 작품을 바꿀 때도 쓴다 (이전 텍스처는 정리) */
  private async applyHeroTextures(colorBm: ImageBitmap, heightBm: ImageBitmap) {
    const d = this.device;
    const mips = (this.mips ??= new MipGenerator(d));
    if (!this.prePipes) {
      const pre = await compile(d, "preprocess", preprocessWGSL);
      this.prePipes = {
        smooth: d.createComputePipeline({ layout: "auto", compute: { module: pre, entryPoint: "smoothHeight" } }),
        normal: d.createComputePipeline({ layout: "auto", compute: { module: pre, entryPoint: "buildNormal" } }),
      };
    }
    if (this.disposed) {
      colorBm.close();
      heightBm.close();
      return;
    }
    const { smooth, normal } = this.prePipes;
    const old = [this.artTex, this.heightTex, this.normalTex].filter((t): t is GPUTexture => !!t && t !== this.dummyTex);
    this.artTex = textureArrayFromBitmaps(d, [colorBm], "rgba8unorm-srgb", "hero color");
    const srcHeight = textureFromBitmap(d, heightBm, "rgba8unorm", "hero height src");
    const tw = heightBm.width;
    const th = heightBm.height;
    colorBm.close();
    heightBm.close();

    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING;
    this.heightTex = d.createTexture({ label: "height", size: [tw, th], format: "rgba16float", usage });
    this.normalTex = d.createTexture({ label: "normal", size: [tw, th], format: "rgba16float", usage });
    const params = this.heroNormal?.params ?? d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const rect = this.heroRect();
    d.queue.writeBuffer(params, 0, new Float32Array([rect.size[0] / tw, rect.size[1] / th, this.settings.render.heightScale / 1000, 16]));
    const enc = d.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(smooth);
    pass.setBindGroup(
      0,
      d.createBindGroup({
        layout: smooth.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: srcHeight.createView() },
          { binding: 1, resource: this.heightTex.createView() },
        ],
      }),
    );
    pass.dispatchWorkgroups(Math.ceil(tw / 8), Math.ceil(th / 8));
    const normalBG = d.createBindGroup({
      layout: normal.getBindGroupLayout(0),
      entries: [
        { binding: 2, resource: this.heightTex.createView() },
        { binding: 3, resource: this.normalTex.createView() },
        { binding: 4, resource: { buffer: params } },
      ],
    });
    pass.setPipeline(normal);
    pass.setBindGroup(0, normalBG);
    pass.dispatchWorkgroups(Math.ceil(tw / 8), Math.ceil(th / 8));
    pass.end();
    this.heroNormal = { pipeline: normal, params, width: tw, height: th, bindGroup: normalBG };
    mips.generate(enc, this.artTex);
    d.queue.submit([enc.finish()]);
    srcHeight.destroy();
    // 이전 작품 텍스처: 이미 제출된 프레임이 끝난 뒤 정리
    if (old.length) void d.queue.onSubmittedWorkDone().then(() => old.forEach((t) => t.destroy()));
    this.bgMain = undefined;
    this.shadowDirty = true;
    this.requestRender();
  }

  private buildScenePipelines() {
    const d = this.device;
    const msaa = Math.min(this.settings.render.msaa, this.quality.msaa);
    const pcf = Math.min(this.settings.shadows.pcfSamples, this.quality.pcfSamples);
    if (this.pipes && this.pipes.msaa === msaa && this.pipes.pcf === pcf) return;

    const full: GPUVertexBufferLayout = {
      arrayStride: VERTEX_STRIDE,
      attributes: [
        { shaderLocation: 0, offset: 0, format: "float32x3" },
        { shaderLocation: 1, offset: 12, format: "float32x3" },
        { shaderLocation: 2, offset: 24, format: "float32x2" },
        { shaderLocation: 3, offset: 32, format: "float32" },
        { shaderLocation: 4, offset: 36, format: "float32" },
      ],
    };
    const posOnly: GPUVertexBufferLayout = {
      arrayStride: VERTEX_STRIDE,
      attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }],
    };
    const uvOnly: GPUVertexBufferLayout = { arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x2" }] };
    const gizmo: GPUVertexBufferLayout = {
      arrayStride: 24,
      attributes: [
        { shaderLocation: 0, offset: 0, format: "float32x3" },
        { shaderLocation: 1, offset: 12, format: "float32x3" },
      ],
    };
    const constants = { PCF_SAMPLES: pcf };
    const make = (
      label: string,
      vs: string,
      fs: string,
      buffers: GPUVertexBufferLayout[],
      samples: number,
      topology: GPUPrimitiveTopology,
      depthWrite = true,
      depthCompare: GPUCompareFunction = "less-equal",
    ) =>
      d.createRenderPipeline({
        label,
        layout: this.sceneLayout,
        vertex: { module: this.sceneModule, entryPoint: vs, buffers, constants: {} },
        fragment: { module: this.sceneModule, entryPoint: fs, targets: [{ format: HDR_FORMAT }], constants },
        primitive: { topology, cullMode: "none" },
        depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: depthWrite, depthCompare },
        multisample: { count: samples },
      });
    const hero = this.setup.kind === "hero";
    this.pipes = {
      msaa,
      pcf,
      static: make("static", "vsStatic", "fsMain", [full], msaa, "triangle-list"),
      canvas: make("canvas", "vsCanvas", "fsMain", [full], msaa, "triangle-list"),
      hero: hero ? make("hero", "vsHeroPaint", "fsMain", [uvOnly], msaa, "triangle-list") : undefined,
      reflStatic: make("refl static", "vsStatic", "fsMain", [full], 1, "triangle-list"),
      reflCanvas: make("refl canvas", "vsCanvas", "fsMain", [full], 1, "triangle-list"),
      reflHero: hero ? make("refl hero", "vsHeroPaint", "fsMain", [uvOnly], 1, "triangle-list") : undefined,
      wireStatic: make("wire static", "vsWireStatic", "fsWire", [posOnly], msaa, "line-list", false),
      wireCanvas: make("wire canvas", "vsWireCanvas", "fsWire", [posOnly], msaa, "line-list", false),
      wireHero: hero ? make("wire hero", "vsWireHero", "fsWire", [uvOnly], msaa, "line-list", false) : undefined,
      gizmo: make("gizmo", "vsGizmo", "fsGizmo", [gizmo], msaa, "line-list", false),
      // 벽·작품에 가려진 기즈모 선은 옅게 (유니티 씬 뷰처럼 가려져도 보인다)
      gizmoHidden: make("gizmo hidden", "vsGizmo", "fsGizmoHidden", [gizmo], msaa, "line-list", false, "greater"),
      preStatic: make("pre static", "vsStatic", "fsPrepass", [full], 1, "triangle-list"),
      preCanvas: make("pre canvas", "vsCanvas", "fsPrepass", [full], 1, "triangle-list"),
      preHero: hero ? make("pre hero", "vsHeroPaint", "fsPrepass", [uvOnly], 1, "triangle-list") : undefined,
    };
    this.sizeKey = ""; // MSAA 타깃 재생성
  }

  // ── 관찰 / 루프 ───────────────────────────────────────────
  private observe() {
    this.resizeObserver = new ResizeObserver(() => this.requestRender());
    this.resizeObserver.observe(this.canvas);
    this.intersection = new IntersectionObserver((entries) => {
      this.visible = entries.some((e) => e.isIntersecting);
      if (this.visible) this.requestRender();
    });
    this.intersection.observe(this.canvas);
  }

  requestRender() {
    this.dirty = true;
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (!this.visible || document.hidden) {
      // 보이지 않는 동안 페이드는 기다리지 않고 끝낸다 (작품 전환이 멈추지 않게)
      if (this.fade) {
        const f = this.fade;
        this.fade = null;
        this.fadeMul = f.to;
        this.dirty = true;
        f.done();
      }
      return;
    }
    let animating = this.controller ? this.controller.update(dt) : false;
    // Directional 회전 애니메이션 (스플라인 곡선). 빛이 바뀌면 그림자도 다시 그린다.
    // 계단 간격(stepMs)이 있으면 계단이 바뀔 때만 다시 그린다 — 그 사이 프레임은 (카메라 조작 등이 없으면) 아예 건너뜀
    if (this.lightAnimating()) {
      if (!this.animPaused) {
        this.animTime += dt;
        const k = this.animStepKey();
        if (k !== this.lastAnimStep) {
          this.lastAnimStep = k;
          this.lightsDirty = true;
          this.shadowDirty = true;
          animating = true;
        }
      }
    }
    if (this.fade) animating = this.stepFade(dt) || animating;
    if (!animating && !this.dirty) return;
    this.dirty = false;
    try {
      this.render(now / 1000);
    } catch (err) {
      this.opts.onError?.(err instanceof Error ? err.message : String(err));
      this.disposed = true;
      return;
    }
    if (now - this.lastRenderAt > 1000) {
      this.frameCount = 0;
      this.fpsTime = now;
    }
    this.lastRenderAt = now;
    this.frameCount++;
    this.renderedFrames++;
    if (now - this.fpsTime > 500) {
      this.fps = (this.frameCount * 1000) / (now - this.fpsTime);
      this.frameCount = 0;
      this.fpsTime = now;
      this.opts.onStats?.({
        fps: this.fps,
        rtWidth: this.rtW,
        rtHeight: this.rtH,
        msaa: this.pipes?.msaa ?? 1,
        lights: this.gpuLights.length,
        shadowLayers: this.shadowLayerCount,
        tiles: this.tilesX * this.tilesY,
        geometryThread: this.geometryThread,
        geometryMs: this.geometryMs,
        cull: this.cullStats(),
        cullSupported: !!this.objCull,
        gpu: this.profiler?.last ?? null,
      });
    }
  };

  // ── 외부 API ──────────────────────────────────────────────
  setSettings(next: SceneSettings) {
    this.baseSettings = next;
    this.applySettings(withPaint(next, this.paint));
  }

  /** 히어로 작품별 Paint Surface 값 (지금 걸린 작품). 같으면 아무것도 안 함 */
  setPaint(p: PaintOverride | null) {
    if (paintSig(p) === paintSig(this.paint)) return;
    this.paint = p;
    this.applySettings(withPaint(this.baseSettings, p));
  }

  private applySettings(next: SceneSettings) {
    const prev = this.settings;
    this.settings = next;
    const lightsChanged = prev.lights !== next.lights;
    if (lightsChanged || prev.shadows !== next.shadows) {
      this.lightsDirty = true;
      this.shadowDirty = true;
    }
    // 기즈모 선은 조명을 다시 묶을 때 만든다
    if (prev.render.showGizmos !== next.render.showGizmos) this.lightsDirty = true;
    if (prev.render.msaa !== next.render.msaa || prev.shadows.pcfSamples !== next.shadows.pcfSamples) {
      this.buildScenePipelines();
    }
    if (
      prev.render.renderScale !== next.render.renderScale ||
      prev.reflection.resolutionScale !== next.reflection.resolutionScale ||
      prev.ssao?.resolutionScale !== next.ssao?.resolutionScale
    ) {
      this.sizeKey = "";
    }
    if (prev.render.heightScale !== next.render.heightScale) this.rebuildHeroNormals();
    // 조명 기구 위치가 바뀌면 복도 메시를 워커에서 다시 만든다
    if (lightsChanged && this.setup.kind === "gallery") {
      const moved = prev.lights.length !== next.lights.length || prev.lights.some((l, i) => {
        const n = next.lights[i];
        return l.position.some((v, k) => v !== n.position[k]) || l.rotation.x !== n.rotation.x || l.rotation.y !== n.rotation.y;
      });
      if (moved) this.rebuildRoom();
    }
    this.requestRender();
  }

  /** 물감 두께가 바뀌면 노멀·AO 를 다시 계산 (하이트맵은 GPU 에 남아 있다) */
  private rebuildHeroNormals() {
    const h = this.heroNormal;
    if (!h) return;
    const rect = this.heroRect();
    this.device.queue.writeBuffer(h.params, 0, new Float32Array([rect.size[0] / h.width, rect.size[1] / h.height, this.settings.render.heightScale / 1000, 16]));
    const enc = this.device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(h.pipeline);
    pass.setBindGroup(0, h.bindGroup);
    pass.dispatchWorkgroups(Math.ceil(h.width / 8), Math.ceil(h.height / 8));
    pass.end();
    this.device.queue.submit([enc.finish()]);
  }

  private rebuildTimer = 0;
  private rebuildRoom() {
    clearTimeout(this.rebuildTimer);
    this.rebuildTimer = window.setTimeout(async () => {
      const geo = await requestGeometry(this.geometryRequest());
      if (this.disposed) return;
      this.geometryThread = geo.thread;
      this.geometryMs = geo.ms;
      this.uploadGeometry(geo);
      this.requestRender();
    }, 120);
  }

  /** 3x3 그리드 공개 정도 (0..1) */
  setReveal(v: number) {
    if (v === this.reveal) return;
    this.reveal = v;
    this.lightsDirty = true;
    this.shadowDirty = true;
    this.requestRender();
  }

  getReveal() {
    return this.reveal;
  }

  // ── 조명 회전 애니메이션 ──
  /** 애니메이션이 켜진 Directional 조명이 있는가 (재생 허용 시) */
  lightAnimating(): boolean {
    return this.animAllowed && this.settings.lights.some((l) => l.enabled && animActive(l.animation, animKind(l)));
  }

  private lastAnimStep = "";
  /**
   * 지금 애니메이션 계단 — 켜진 조명의 켜진 곡선(X·Y)마다 floor(시간 × 초당 횟수). 이 값이 바뀔 때만 빛이 달라진다.
   * 계단을 안 쓰는 곡선이 하나라도 있으면 매 프레임 바뀐다 (지금 시간 그대로). X·Y 가 같은 순간에 바뀌면 한 번만 그림
   */
  private animStepKey(): string {
    let key = "";
    this.settings.lights.forEach((l, i) => {
      const kind = animKind(l);
      if (!l.enabled || !animActive(l.animation, kind)) return;
      const a = l.animation!;
      for (const axis of ANIM_AXES[kind]) {
        // 작품 향하기가 켜진 Spot 은 회전 곡선을 쓰지 않는다
        if ((axis === "x" || axis === "y") && kind === "spot" && l.aim) continue;
        const c = curveOf(a, axis);
        if (!c.enabled || !c.keys.length) continue;
        const step = curveStep(a, axis).sec;
        key += `${i}${axis}:${step > 0 ? Math.floor(this.animTime / step + 1e-9) : this.animTime};`;
      }
    });
    return key;
  }

  getAnimTime(): number {
    return this.animTime;
  }

  /** 재생 위치 이동 (관리자 곡선 편집기의 시간 끌기) */
  setAnimTime(t: number) {
    this.animTime = Math.max(0, t);
    this.lightsDirty = true;
    this.shadowDirty = true;
    this.requestRender();
  }

  isAnimPaused(): boolean {
    return this.animPaused;
  }

  setAnimPaused(paused: boolean) {
    this.animPaused = paused;
    this.requestRender();
  }

  /** false 면 곡선을 무시하고 Transform 회전으로 그린다 (동작 줄이기 · 체험 패널 끄기) */
  setAnimAllowed(allowed: boolean) {
    if (this.animAllowed === allowed) return;
    this.animAllowed = allowed;
    this.lightsDirty = true;
    this.shadowDirty = true;
    this.requestRender();
  }

  /**
   * 지금 그리는 조명 회전 (도) — 곡선 값 → 쿼터니언(EulerZXY) → 다시 오일러(quat_to_euler_zxy).
   * 애니메이션 중이 아니면 null (설정 값 그대로).
   */
  getLightRotation(settingsIndex: number): { x: number; y: number } | null {
    return this.animEuler.get(settingsIndex) ?? null;
  }

  /** 지금 그리는 Point · Spot 의 구좌표 · 회전 · 범위 (애니메이션 · 작품 향하기 반영). 구좌표가 없는 조명이면 null */
  getLightPose(settingsIndex: number): LiveLightPose | null {
    return this.livePose.get(settingsIndex) ?? null;
  }
  private livePose = new Map<number, LiveLightPose>();

  /**
   * Point · Spot 위치·방향·범위. 구좌표(orbit)가 있으면 orbit(+애니메이션)으로 위치를 정하고 방 안으로 제한,
   * Spot 은 작품 향하기면 작품 중심 쪽, 아니면 회전(+애니메이션). 그 밖의 조명은 null (설정 값 그대로)
   */
  private lightPose = (i: number): LightPose | null => {
    const l = this.settings.lights[i];
    if (!l || l.kind === "directional" || !l.orbit) return null;
    const kind = animKind(l);
    const a = this.animAllowed && animActive(l.animation, kind) ? l.animation! : null;
    const t = this.animTime;
    const o: LightOrbit = a
      ? {
          radius: animatedValue(a, "r", l.orbit.radius, t),
          theta: animatedValue(a, "theta", l.orbit.theta, t),
          phi: animatedValue(a, "phi", l.orbit.phi, t),
          axis: l.orbit.axis,
        }
      : l.orbit;
    const free = lightDebug.wallPass(l.id);
    const theta = Math.min(Math.max(o.theta, 0), free ? ORBIT_FREE_LIMITS.thetaMax : ORBIT_LIMITS.thetaMax);
    const maxR = orbitMaxRadius(theta, o.phi, o.axis, free);
    const position = orbitPosition(o, free);
    let spotAngle = l.spotAngle;
    let innerSpotAngle = l.innerSpotAngle;
    if (a && kind === "spot" && curveOf(a, "angle").enabled) {
      spotAngle = Math.min(Math.max(animatedValue(a, "angle", l.spotAngle, t), SPOT_ANGLE_LIMITS.min), SPOT_ANGLE_LIMITS.max);
      innerSpotAngle = l.spotAngle > 0 ? (l.innerSpotAngle / l.spotAngle) * spotAngle : innerSpotAngle;
    }
    let rot = l.rotation;
    if (kind === "spot") {
      if (l.aim) rot = aimRotation(position, ORBIT_ORIGIN);
      else if (a) rot = { x: animatedValue(a, "x", l.rotation.x, t), y: animatedValue(a, "y", l.rotation.y, t) };
    }
    const radius = Math.min(Math.max(o.radius, ORBIT_LIMITS.radiusMin), maxR);
    const phi = ((((o.phi + 180) % 360) + 360) % 360) - 180;
    this.livePose.set(i, { radius, theta, phi, maxRadius: maxR, free, rotation: rot, spotAngle, innerSpotAngle, position });
    return { position, direction: dirFromRotation(rot), range: l.range, spotAngle, innerSpotAngle };
  };

  /**
   * 기즈모로 그릴 조명들 (유니티 씬 뷰처럼). 선택한 조명(lightDebug.selected)은 진하게, 나머지는 옅게.
   * 구좌표 조명은 원점 · 반지름 선 · φ 궤도(지금 θ) · 이 방향 벽 한계 · 임의 축도 같이
   */
  private gizmoItems(): GizmoLight[] {
    const sel = lightDebug.selected();
    return this.gpuLights.map((g) => {
      const l = this.settings.lights[g.settingsIndex];
      const pose = this.livePose.get(g.settingsIndex);
      const item: GizmoLight = {
        light: g,
        spotAngle: pose?.spotAngle ?? l.spotAngle,
        innerSpotAngle: pose?.innerSpotAngle ?? l.innerSpotAngle,
        weight: sel === null || sel === l.id ? 1 : 0.4,
      };
      if (l.orbit && pose) {
        const ax = l.orbit.axis;
        const path: float3[] = [];
        for (let k = 0; k < 64; k++) path.push(orbitPosition({ radius: pose.radius, theta: pose.theta, phi: -180 + (k / 64) * 360, axis: ax }, pose.free));
        const d = orbitDirection(pose.theta, pose.phi, ax, pose.free);
        const w = orbitWallRadius(pose.theta, pose.phi, ax, pose.free);
        const o = ORBIT_ORIGIN;
        const a = orbitAxisWorld(ax);
        item.orbit = {
          origin: o,
          axis: l.kind === "spot" && !isFrontAxis(ax) ? [o[0] + a[0] * 1.2, o[1] + a[1] * 1.2, o[2] + a[2] * 1.2] : null,
          path,
          wall: [o[0] + d[0] * w, o[1] + d[1] * w, o[2] + d[2] * w],
          beyondWall: pose.radius > w + 1e-3,
        };
      }
      return item;
    });
  }

  /** 곡선 값 → 쿼터니언 → 빛 방향. 표시용 오일러도 쿼터니언에서 되돌려 둔다 */
  private animatedDirection = (i: number): float3 | null => {
    const l = this.settings.lights[i];
    if (!l || l.kind !== "directional" || !this.animAllowed || !animActive(l.animation)) {
      this.animEuler.delete(i);
      return null;
    }
    const r = animatedRotation(l.animation!, l.rotation, this.animTime);
    const q = this.math.eulerZXY(r.x * DEG, r.y * DEG, 0);
    const e = this.math.toEulerZXY(q);
    this.animEuler.set(i, { x: e[0] / DEG, y: e[1] / DEG });
    return this.math.forward(q);
  };

  setHighlight(index: number) {
    let changed = false;
    this.instances.forEach((inst, i) => {
      const h = i === index ? 1 : 0;
      if (inst.highlight !== h) {
        inst.highlight = h;
        changed = true;
      }
    });
    if (changed) {
      this.instancesDirty = true;
      this.requestRender();
    }
  }

  canvasAspect(): number {
    const r = this.canvas.getBoundingClientRect();
    return r.width / Math.max(1, r.height);
  }

  getInstances(): readonly InstanceData[] {
    return this.instances;
  }

  /** 화면 좌표(-1..1) → 월드 광선 */
  screenRay(ndcX: number, ndcY: number): { origin: float3; dir: float3 } | null {
    const cam = this.controller?.camera;
    if (!cam) return null;
    const t = Math.tan((cam.fovY * DEG) / 2);
    const local: float3 = [(ndcX - (cam.shiftX ?? 0)) * t * this.aspect, (ndcY - (cam.shiftY ?? 0)) * t, 1];
    return { origin: cam.position, dir: f3.normalize(this.math.rotate(cam.rotation, local)) };
  }

  /** 클릭한 캔버스 인스턴스 (앞면 사각형과 광선 교차) */
  pick(ndcX: number, ndcY: number): number | null {
    const ray = this.screenRay(ndcX, ndcY);
    if (!ray) return null;
    let best: number | null = null;
    let bestT = Infinity;
    const depth = 0.038;
    this.instances.forEach((inst, i) => {
      if (inst.kind === 1 && this.reveal < 0.5) return;
      const s = inst.kind === 1 ? Math.max(this.reveal, 1e-3) : 1;
      const n = this.math.rotate(inst.rotation, [0, 0, -1]);
      const right = this.math.rotate(inst.rotation, [1, 0, 0]);
      const up = this.math.rotate(inst.rotation, [0, 1, 0]);
      const c = f3.add(inst.position, f3.scale(n, depth * s));
      const denom = f3.dot(ray.dir, n);
      if (denom > -1e-4) return;
      const tt = f3.dot(f3.sub(c, ray.origin), n) / denom;
      if (tt <= 0 || tt >= bestT) return;
      const p = f3.add(ray.origin, f3.scale(ray.dir, tt));
      const dpos = f3.sub(p, c);
      if (Math.abs(f3.dot(dpos, right)) <= (inst.size[0] / 2) * s && Math.abs(f3.dot(dpos, up)) <= (inst.size[1] / 2) * s) {
        best = i;
        bestT = tt;
      }
    });
    return best;
  }

  /** 월드 점 → 화면 CSS 픽셀 */
  projectToScreen(p: float3): [number, number] | null {
    const c = this.math.mulVector4(this.viewProj, [p[0], p[1], p[2], 1]);
    if (c[3] <= 0) return null;
    const r = this.canvas.getBoundingClientRect();
    return [(c[0] / c[3] * 0.5 + 0.5) * r.width, (1 - (c[1] / c[3] * 0.5 + 0.5)) * r.height];
  }

  dispose() {
    this.disposed = true;
    this.unsubDebug();
    cancelAnimationFrame(this.raf);
    clearTimeout(this.rebuildTimer);
    this.resizeObserver?.disconnect();
    this.intersection?.disconnect();
    // 공유 장치: 마지막 사용자면 device.destroy() (예전과 같음). 장치가 남는 경우를 위해 큰 텍스처는 여기서 바로 정리
    const texs = [
      this.artTex, this.heightTex, this.normalTex, this.dummyTex, this.whiteTex, this.shadowTex,
      this.hdrMsaa, this.hdrResolve, this.depthTex, this.reflTex, this.reflTmp, this.reflBlur, this.reflDepth,
      this.prepassTex, this.prepassDepth, this.aoRaw, this.aoTmp, this.aoBlur,
    ];
    for (const t of new Set(texs)) t?.destroy();
    // context.unconfigure() 는 하지 않는다: 개발 모드(StrictMode)에서 같은 캔버스에 두 번째 엔진이 먼저 configure 한 뒤
    // 첫 엔진의 dispose 가 늦게 돌면 그 연결까지 풀어 「context is not configured」로 3D 가 실패한다
    this.releaseDevice?.();
    this.releaseDevice = undefined;
  }

  // ── 렌더 타깃 ─────────────────────────────────────────────
  private ensureTargets() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.maxDpr);
    const rect = this.canvas.getBoundingClientRect();
    const cw = Math.max(1, Math.round(rect.width * dpr));
    const ch = Math.max(1, Math.round(rect.height * dpr));
    const maxDim = this.device.limits.maxTextureDimension2D;
    const scale = Math.min(1.5, Math.max(0.5, this.settings.render.renderScale));
    const rw = Math.min(maxDim, Math.max(1, Math.round(cw * scale)));
    const rh = Math.min(maxDim, Math.max(1, Math.round(ch * scale)));
    const reflScale = Math.min(this.settings.reflection.resolutionScale, this.quality.maxReflectionScale);
    const key = `${cw}x${ch}/${rw}x${rh}/${reflScale}/${this.pipes?.msaa}`;
    if (key === this.sizeKey) return;
    this.sizeKey = key;
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    this.rtW = rw;
    this.rtH = rh;
    this.aspect = rw / rh;
    const d = this.device;
    const T = GPUTextureUsage;
    const msaa = this.pipes!.msaa;
    for (const t of [this.hdrMsaa, this.hdrResolve, this.depthTex, this.reflTex, this.reflTmp, this.reflBlur, this.reflDepth, this.prepassTex, this.prepassDepth, this.aoRaw, this.aoTmp, this.aoBlur]) t?.destroy();
    this.hdrResolve = d.createTexture({ label: "hdr", size: [rw, rh], format: HDR_FORMAT, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
    this.hdrMsaa = msaa > 1 ? d.createTexture({ label: "hdr msaa", size: [rw, rh], format: HDR_FORMAT, sampleCount: msaa, usage: T.RENDER_ATTACHMENT }) : undefined;
    this.depthTex = d.createTexture({ label: "depth", size: [rw, rh], format: DEPTH_FORMAT, sampleCount: msaa, usage: T.RENDER_ATTACHMENT });

    this.reflW = Math.min(maxDim, Math.max(1, Math.round(rw * reflScale)));
    this.reflH = Math.min(maxDim, Math.max(1, Math.round(rh * reflScale)));
    this.reflTex = d.createTexture({ label: "refl", size: [this.reflW, this.reflH], format: HDR_FORMAT, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
    this.reflTmp = d.createTexture({ label: "refl tmp", size: [this.reflW, this.reflH], format: HDR_FORMAT, usage: T.STORAGE_BINDING | T.TEXTURE_BINDING });
    this.reflBlur = d.createTexture({ label: "refl blur", size: [this.reflW, this.reflH], format: HDR_FORMAT, usage: T.STORAGE_BINDING | T.TEXTURE_BINDING });
    this.reflDepth = d.createTexture({ label: "refl depth", size: [this.reflW, this.reflH], format: DEPTH_FORMAT, usage: T.RENDER_ATTACHMENT });

    // 깊이·노멀 사전 패스 / SSAO (저해상도)
    const aoScale = this.settings.ssao?.resolutionScale ?? 0.5;
    this.aoW = Math.max(1, Math.round(rw * aoScale));
    this.aoH = Math.max(1, Math.round(rh * aoScale));
    this.prepassTex = d.createTexture({ label: "prepass", size: [this.aoW, this.aoH], format: HDR_FORMAT, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
    this.prepassDepth = d.createTexture({ label: "prepass depth", size: [this.aoW, this.aoH], format: DEPTH_FORMAT, usage: T.RENDER_ATTACHMENT });
    this.aoRaw = d.createTexture({ label: "ao raw", size: [this.aoW, this.aoH], format: HDR_FORMAT, usage: T.STORAGE_BINDING | T.TEXTURE_BINDING });
    this.aoTmp = d.createTexture({ label: "ao tmp", size: [this.aoW, this.aoH], format: HDR_FORMAT, usage: T.STORAGE_BINDING | T.TEXTURE_BINDING });
    this.aoBlur = d.createTexture({ label: "ao blur", size: [this.aoW, this.aoH], format: HDR_FORMAT, usage: T.STORAGE_BINDING | T.TEXTURE_BINDING });
    const ssaoBG = (i: number, src: GPUTexture, dst: GPUTexture, pipe: GPUComputePipeline) =>
      d.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.ssaoParams[i] } },
          { binding: 1, resource: src.createView() },
          { binding: 2, resource: dst.createView() },
        ],
      });
    this.ssaoBGs = [
      ssaoBG(0, this.prepassTex, this.aoRaw, this.ssaoPipeline),
      ssaoBG(1, this.aoRaw, this.aoTmp, this.ssaoBlurPipeline),
      ssaoBG(2, this.aoTmp, this.aoBlur, this.ssaoBlurPipeline),
    ];

    this.tilesX = Math.ceil(rw / TILE);
    this.tilesY = Math.ceil(rh / TILE);
    this.tileBuffer?.destroy();
    this.tileBuffer = d.createBuffer({ label: "tile lights", size: this.tilesX * this.tilesY * TILE_STRIDE * 4, usage: GPUBufferUsage.STORAGE });

    this.blurBGs = [
      d.createBindGroup({
        layout: this.blurPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.reflTex.createView() },
          { binding: 1, resource: this.reflTmp.createView() },
          { binding: 2, resource: { buffer: this.blurParams[0] } },
        ],
      }),
      d.createBindGroup({
        layout: this.blurPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.reflTmp.createView() },
          { binding: 1, resource: this.reflBlur.createView() },
          { binding: 2, resource: { buffer: this.blurParams[1] } },
        ],
      }),
    ];
    this.cullBG = d.createBindGroup({
      layout: this.cullPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.frameMain } },
        { binding: 1, resource: { buffer: this.lightBuffer } },
        { binding: 2, resource: { buffer: this.tileBuffer } },
        { binding: 3, resource: this.prepassTex.createView() },
      ],
    });
    this.tonemapBG = d.createBindGroup({
      layout: this.tonemapPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.postBuffer } },
        { binding: 1, resource: this.hdrResolve.createView() },
        { binding: 2, resource: this.clampSampler },
      ],
    });
    this.bgMain = undefined;
  }

  private shadowSizeWanted = 0;
  private ensureShadowMaps() {
    const layers = Math.max(1, this.shadowLayerCount);
    const size = this.shadowSizeWanted || Math.min(this.settings.shadows.resolution, this.quality.maxShadowResolution);
    if (this.shadowTex && this.shadowTex.depthOrArrayLayers === layers && this.shadowSize === size) return;
    this.shadowTex?.destroy();
    this.shadowTex = this.device.createTexture({
      label: "shadow maps",
      size: [size, size, layers],
      format: SHADOW_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.shadowSize = size;
    this.shadowDirty = true;
    this.bgMain = undefined;
  }

  private ensureBindGroups() {
    if (this.bgMain) return;
    const d = this.device;
    const common = (frame: GPUBuffer, refl: GPUTexture, ao: GPUTexture): GPUBindGroup =>
      d.createBindGroup({
        layout: this.sceneBGL,
        entries: [
          { binding: 0, resource: { buffer: frame } },
          { binding: 1, resource: { buffer: this.lightBuffer } },
          { binding: 2, resource: { buffer: this.tileBuffer! } },
          { binding: 3, resource: { buffer: this.instanceBuffer } },
          { binding: 4, resource: this.linearSampler },
          { binding: 5, resource: this.artTex.createView({ dimension: "2d-array" }) },
          { binding: 6, resource: this.heightTex.createView() },
          { binding: 7, resource: this.normalTex.createView() },
          { binding: 8, resource: this.shadowSampler },
          { binding: 9, resource: this.shadowTex!.createView({ dimension: "2d-array" }) },
          { binding: 10, resource: refl.createView() },
          { binding: 11, resource: ao.createView() },
        ],
      });
    this.bgMain = common(this.frameMain, this.reflBlur!, this.aoBlur!);
    this.bgRefl = common(this.frameRefl, this.dummyTex, this.whiteTex);
  }

  // ── 렌더 ─────────────────────────────────────────────────
  private updateLights() {
    if (!this.lightsDirty) return;
    this.lightsDirty = false;
    const res = Math.min(this.settings.shadows.resolution, this.quality.maxShadowResolution);
    this.animEuler.clear();
    this.livePose.clear();
    this.gpuLights = resolveLights(this.math, this.settings, {
      reveal: this.reveal,
      shadowResolution: res,
      maxShadowResolution: this.quality.maxShadowResolution,
      dirShadowCenter: this.setup.dirShadowCenter,
      dirShadowHalf: this.setup.dirShadowHalf,
      dirOverride: this.animatedDirection,
      poseOf: this.lightPose,
    });
    this.shadowLayerCount = this.gpuLights.reduce((n, l) => n + (l.shadowLayer < 0 ? 0 : l.faces ? 6 : 1), 0);
    // 그림자 텍스처 한 변 = 조명들이 고른 해상도 중 가장 큰 값 (작은 해상도 조명은 왼쪽 위 영역만 씀)
    this.shadowSizeWanted = this.gpuLights.reduce((m, l) => (l.shadowLayer >= 0 ? Math.max(m, l.shadowMapSize) : m), 0) || res;
    packLights(this.gpuLights, this.lightData);
    this.device.queue.writeBuffer(this.lightBuffer, 0, this.lightData);

    const gizmo = this.settings.render.showGizmos ? buildGizmoLines(this.gizmoItems(), this.setup.dirShadowCenter) : new Float32Array(0);
    this.gizmoCount = Math.min(MAX_GIZMO_VERTS, gizmo.length / 6);
    if (this.gizmoCount) this.device.queue.writeBuffer(this.gizmoVB, 0, gizmo, 0, this.gizmoCount * 6);
  }

  private writeFrame(buffer: GPUBuffer, view: Float32Array, viewProj: Float32Array, camPos: float3, isRefl: boolean, time: number) {
    const f = this.frameData;
    const s = this.settings;
    const r = s.render;
    f.set(viewProj, F.viewProj);
    f.set(view, F.view);
    f.set(this.proj, F.proj);
    f.set(this.math.inverse(this.proj), F.invProj);
    f[F.cameraPos] = camPos[0];
    f[F.cameraPos + 1] = camPos[1];
    f[F.cameraPos + 2] = camPos[2];
    f[F.time] = time;
    f[F.rtSize] = isRefl ? this.reflW : this.rtW;
    f[F.rtSize + 1] = isRefl ? this.reflH : this.rtH;
    f[F.tilesX] = this.tilesX;
    f[F.tilesY] = this.tilesY;
    f[F.lightCount] = this.gpuLights.length;
    f[F.dirCount] = this.gpuLights.filter((l) => l.kind === 0).length;
    f[F.ambient] = r.ambient;
    f[F.isReflection] = isRefl ? 1 : 0;
    f[F.floorY] = FLOOR_Y;
    const reflOn = s.reflection.enabled && r.wireframe !== "only";
    f[F.reflStrength] = reflOn ? s.reflection.strength : 0;
    f[F.reflFresnel] = s.reflection.fresnel;
    f[F.reflFade] = s.reflection.fade;
    f[F.heightScale] = r.heightScale / 1000;
    f[F.aoStrength] = r.aoStrength;
    f[F.microShadow] = r.microShadow ? 1 : 0;
    f[F.microSteps] = this.quality.level === "high" ? 32 : this.quality.level === "medium" ? 24 : 16;
    f[F.paintRough] = s.materials.canvas.roughness;
    f[F.reveal] = this.reveal;
    f[F.hover] = -1;
    f[F.sceneKind] = this.setup.kind === "hero" ? 0 : 1;
    const rect = this.heroRect();
    f[F.paintMin] = rect.min[0];
    f[F.paintMin + 1] = rect.min[1];
    f[F.paintSize] = rect.size[0];
    f[F.paintSize + 1] = rect.size[1];
    f[F.zNear] = 0.05;
    f[F.zFar] = this.setup.zFar;
    f[F.reflDistort] = s.reflection.distortion;
    f[F.wallTone] = this.setup.kind === "gallery" ? 1 : 0;
    f[F.paintFrontZ] = rect.frontZ;
    f[F.emissive] = r.emissive;
    const ssao = s.ssao;
    const ssaoOn = !isRefl && !!ssao?.enabled && r.wireframe !== "only";
    f[F.ssaoMode] = ssaoOn ? (ssao.debugView ? 2 : 1) : 0;
    f[F.aoDirect] = ssao?.directInfluence ?? 0;
    f[F.depthBounds] = !isRefl && this.prepassActive() ? 1 : 0;
    f[F.aoScale] = this.aoW / Math.max(1, this.rtW);
    f[F.pbr] = r.pbr ? 1 : 0;
    packMaterials(s, f, F.materials);
    this.device.queue.writeBuffer(buffer, 0, f);
  }

  /** 사전 패스가 필요한가: SSAO 또는 전시실 타일 깊이 범위 컬링 */
  private prepassActive(): boolean {
    return this.settings.render.wireframe !== "only" && (!!this.settings.ssao?.enabled || this.setup.kind === "gallery");
  }

  private writeSsaoParams() {
    const a = this.settings.ssao;
    const p = this.ssaoData;
    p.set(this.proj, 0);
    p.set(this.math.inverse(this.proj), 16);
    p[32] = this.aoW;
    p[33] = this.aoH;
    p[34] = a.radius;
    p[35] = a.intensity;
    p[36] = a.bias;
    p[37] = a.samples;
    const blur = a.blurRadius * (this.aoW / Math.max(1, this.rtW)) * 2;
    p[38] = 0; p[39] = 0; p[40] = 0;
    this.device.queue.writeBuffer(this.ssaoParams[0], 0, p);
    p[38] = 1; p[39] = 0; p[40] = blur;
    this.device.queue.writeBuffer(this.ssaoParams[1], 0, p);
    p[38] = 0; p[39] = 1; p[40] = blur;
    this.device.queue.writeBuffer(this.ssaoParams[2], 0, p);
  }

  private render(time: number) {
    const cam = this.controller?.camera;
    if (!cam || !this.pipes) return;
    this.ensureTargets();
    this.updateLights();
    this.ensureShadowMaps();
    this.ensureBindGroups();
    const d = this.device;
    const s = this.settings;
    const wire = s.render.wireframe;
    const pipes = this.pipes;

    if (this.instancesDirty) {
      this.instancesDirty = false;
      packInstances(this.instances, this.instanceData);
      d.queue.writeBuffer(this.instanceBuffer, 0, this.instanceData);
    }

    // 카메라 (wasm SIMD)
    this.math.view(cam.position, cam.rotation, this.view);
    this.math.perspective(cam.fovY * DEG, this.aspect, 0.05, this.setup.zFar, this.proj);
    // 렌즈 이동: clip.x += shiftX · clip.w (열 우선 행렬의 x 행에 w 행을 더함 — 원근·깊이는 그대로)
    const shift = cam.shiftX ?? 0;
    if (shift) for (let c = 0; c < 4; c++) this.proj[c * 4] += shift * this.proj[c * 4 + 3];
    // 세로도 같은 방식: clip.y += shiftY · clip.w
    const shiftY = cam.shiftY ?? 0;
    if (shiftY) for (let c = 0; c < 4; c++) this.proj[c * 4 + 1] += shiftY * this.proj[c * 4 + 3];
    this.math.mul(this.proj, this.view, this.viewProj);
    this.writeFrame(this.frameMain, this.view, this.viewProj, cam.position, false, time);

    // 반사 카메라: 바닥(y = FLOOR_Y)에 대한 거울 행렬 M 을 뷰 앞에 곱한다
    const reflOn = s.reflection.enabled && s.reflection.strength > 0 && wire !== "only";
    let reflViewProj: Float32Array | null = null;
    if (reflOn) {
      const mirror = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 2 * FLOOR_Y, 0, 1]);
      const rv = this.math.mul(this.view, mirror);
      const rvp = this.math.mul(this.proj, rv);
      reflViewProj = rvp;
      const rp: float3 = [cam.position[0], 2 * FLOOR_Y - cam.position[1], cam.position[2]];
      this.writeFrame(this.frameRefl, rv, rvp, rp, true, time);
    }
    const rawOut = !!s.ssao?.enabled && s.ssao.debugView && wire !== "only";
    d.queue.writeBuffer(this.postBuffer, 0, new Float32Array([s.render.exposure * this.fadeMul, s.render.vignette, rawOut ? 1 : 0, 0]));

    const enc = d.createCommandEncoder();
    this.profiler.begin();

    // 0) 작품 절두체 컬링 (compute) — 렌더링과 같은 viewProj 에서 평면을 뽑는다
    this.cullThisFrame = this.cullActive();
    if (this.cullThisFrame) this.encodeObjCull(enc, reflViewProj);

    // 1) 섀도우
    if (this.shadowDirty) {
      this.shadowDirty = false;
      // 레이어마다 (조명 · 행렬 · 해상도). Point 는 큐브 6면 = 6 레이어
      const views: { layer: number; m: Float32Array; size: number }[] = [];
      for (const l of this.gpuLights) {
        if (l.shadowLayer < 0) continue;
        const ms = l.faces ?? [l.viewProj];
        ms.forEach((m, f) => views.push({ layer: l.shadowLayer + f, m, size: l.shadowMapSize }));
      }
      const data = new Float32Array((SHADOW_SLOT / 4) * Math.max(1, this.shadowLayerCount));
      for (const v of views) {
        data.set(v.m, (v.layer * SHADOW_SLOT) / 4);
        data[(v.layer * SHADOW_SLOT) / 4 + 16] = this.reveal;
      }
      d.queue.writeBuffer(this.shadowViewBuffer, 0, data);
      for (const v of views) {
        const pass = enc.beginRenderPass({
          label: "shadow",
          timestampWrites: this.profiler.pass("shadow"),
          colorAttachments: [],
          depthStencilAttachment: {
            view: this.shadowTex!.createView({ dimension: "2d", baseArrayLayer: v.layer, arrayLayerCount: 1 }),
            depthClearValue: 1,
            depthLoadOp: "clear",
            depthStoreOp: "store",
          },
        });
        // 이 조명의 해상도만큼 왼쪽 위 영역에 그린다 (셰이더 shadowFactor 가 같은 영역을 읽음)
        const sz = Math.min(v.size, this.shadowSize);
        pass.setViewport(0, 0, sz, sz, 0, 1);
        pass.setPipeline(this.shadowPipeline);
        pass.setBindGroup(0, this.shadowBG, [v.layer * SHADOW_SLOT]);
        pass.setVertexBuffer(0, this.canvasVB);
        pass.setIndexBuffer(this.canvasIB, "uint32");
        this.drawCanvases(pass, this.shadowRanges, 2 + v.layer);
        pass.end();
      }
    }

    // 1.5) 깊이·노멀 사전 패스 → SSAO
    if (this.prepassActive()) {
      const pass = enc.beginRenderPass({
        label: "prepass",
        timestampWrites: this.profiler.pass("prepass"),
        colorAttachments: [{ view: this.prepassTex!.createView(), clearValue: { r: 0, g: 0, b: -1, a: 1e4 }, loadOp: "clear", storeOp: "store" }],
        depthStencilAttachment: { view: this.prepassDepth!.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" },
      });
      pass.setBindGroup(0, this.bgMain!);
      this.drawScene(pass, pipes.preStatic, pipes.preCanvas, pipes.preHero, 0);
      pass.end();
      if (s.ssao?.enabled) {
        this.writeSsaoParams();
        const cp = enc.beginComputePass({ label: "ssao", timestampWrites: this.profiler.pass("ssao") });
        const wg: [number, number] = [Math.ceil(this.aoW / 8), Math.ceil(this.aoH / 8)];
        cp.setPipeline(this.ssaoPipeline);
        cp.setBindGroup(0, this.ssaoBGs![0]);
        cp.dispatchWorkgroups(...wg);
        cp.setPipeline(this.ssaoBlurPipeline);
        cp.setBindGroup(0, this.ssaoBGs![1]);
        cp.dispatchWorkgroups(...wg);
        cp.setBindGroup(0, this.ssaoBGs![2]);
        cp.dispatchWorkgroups(...wg);
        cp.end();
      }
    }

    // 2) Forward+ 타일 컬링
    {
      const pass = enc.beginComputePass({ label: "cull", timestampWrites: this.profiler.pass("tile cull") });
      pass.setPipeline(this.cullPipeline);
      pass.setBindGroup(0, this.cullBG!);
      pass.dispatchWorkgroups(Math.ceil(this.tilesX / 8), Math.ceil(this.tilesY / 8));
      pass.end();
    }

    // 3) 반사
    if (reflOn) {
      const pass = enc.beginRenderPass({
        label: "reflection",
        timestampWrites: this.profiler.pass("reflection"),
        colorAttachments: [{ view: this.reflTex!.createView(), clearValue: { r: 0, g: 0, b: 0, a: 100 }, loadOp: "clear", storeOp: "store" }],
        depthStencilAttachment: { view: this.reflDepth!.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" },
      });
      pass.setBindGroup(0, this.bgRefl!);
      this.drawScene(pass, pipes.reflStatic, pipes.reflCanvas, pipes.reflHero, 1);
      pass.end();
      const radius = Math.max(0, s.reflection.blurRadius * (this.reflW / Math.max(1, this.rtW)) * 2);
      d.queue.writeBuffer(this.blurParams[0], 0, new Float32Array([1, 0, radius, 0]));
      d.queue.writeBuffer(this.blurParams[1], 0, new Float32Array([0, 1, radius, 0]));
      const cp = enc.beginComputePass({ label: "refl blur", timestampWrites: this.profiler.pass("refl blur") });
      cp.setPipeline(this.blurPipeline);
      for (const bg of this.blurBGs!) {
        cp.setBindGroup(0, bg);
        cp.dispatchWorkgroups(Math.ceil(this.reflW / 8), Math.ceil(this.reflH / 8));
      }
      cp.end();
    }

    // 4) 메인 패스
    {
      const msaa = pipes.msaa > 1;
      const clear = wire === "only" ? { r: 0.012, g: 0.014, b: 0.02, a: 1 } : this.setup.clearColor;
      const pass = enc.beginRenderPass({
        label: "main",
        timestampWrites: this.profiler.pass("main"),
        colorAttachments: [
          {
            view: msaa ? this.hdrMsaa!.createView() : this.hdrResolve!.createView(),
            resolveTarget: msaa ? this.hdrResolve!.createView() : undefined,
            clearValue: clear,
            loadOp: "clear",
            storeOp: msaa ? "discard" : "store",
          },
        ],
        depthStencilAttachment: { view: this.depthTex!.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" },
      });
      pass.setBindGroup(0, this.bgMain!);
      if (wire !== "only") this.drawScene(pass, pipes.static, pipes.canvas, pipes.hero, 0);
      if (wire !== "off") this.drawWire(pass);
      if (s.render.showGizmos && this.gizmoCount > 0) {
        pass.setVertexBuffer(0, this.gizmoVB);
        pass.setPipeline(pipes.gizmoHidden);
        pass.draw(this.gizmoCount);
        pass.setPipeline(pipes.gizmo);
        pass.draw(this.gizmoCount);
      }
      pass.end();
    }

    // 5) 톤매핑
    const outTex = this.context.getCurrentTexture();
    {
      const pass = enc.beginRenderPass({
        label: "tonemap",
        timestampWrites: this.profiler.pass("tonemap"),
        colorAttachments: [{ view: outTex.createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
      });
      pass.setPipeline(this.tonemapPipeline);
      pass.setBindGroup(0, this.tonemapBG!);
      pass.draw(3);
      pass.end();
    }

    // (선택) 프레임 캡처 — 디버그/썸네일용
    const cap = this.captureResolve;
    let capBuf: GPUBuffer | undefined;
    const bpr = Math.ceil((outTex.width * 4) / 256) * 256;
    if (cap) {
      this.captureResolve = null;
      capBuf = d.createBuffer({ size: bpr * outTex.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      enc.copyTextureToBuffer({ texture: outTex }, { buffer: capBuf, bytesPerRow: bpr }, [outTex.width, outTex.height]);
    }
    this.profiler.end(enc);
    const readCull = this.cullThisFrame && this.copyCullCounts(enc);
    d.queue.submit([enc.finish()]);
    void this.profiler.collect();
    if (readCull) this.readCullCounts();
    if (cap && capBuf) {
      const w = outTex.width;
      const h = outTex.height;
      const bgra = outTex.format.startsWith("bgra");
      capBuf.mapAsync(GPUMapMode.READ).then(async () => {
        const src = new Uint8Array(capBuf!.getMappedRange());
        const px = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const s = y * bpr + x * 4;
            const o = (y * w + x) * 4;
            px[o] = src[s + (bgra ? 2 : 0)];
            px[o + 1] = src[s + 1];
            px[o + 2] = src[s + (bgra ? 0 : 2)];
            px[o + 3] = 255;
          }
        }
        capBuf!.unmap();
        capBuf!.destroy();
        const oc = new OffscreenCanvas(w, h);
        oc.getContext("2d")!.putImageData(new ImageData(px, w, h), 0, 0);
        cap(await oc.convertToBlob({ type: "image/png" }));
      });
    }
  }

  private captureResolve: ((b: Blob) => void) | null = null;

  /** 다음 프레임을 PNG 로 캡처 */
  capture(): Promise<Blob> {
    return new Promise((resolve) => {
      this.captureResolve = resolve;
      // 탭이 가려져 루프가 멈춰 있어도 캡처되도록 즉시 그린다
      this.controller?.update(0);
      this.render(performance.now() / 1000);
    });
  }

  /** 컬링을 쓰는 프레임인지 (전시실 · 지원 기기 · 설정 켬) */
  private cullActive(): boolean {
    return !!this.objCull?.bg && this.setup.kind === "gallery" && this.settings.render.culling !== false;
  }

  private encodeObjCull(enc: GPUCommandEncoder, reflViewProj: Float32Array | null) {
    const oc = this.objCull!;
    const d = this.device;
    // 시점: 0 메인, 1 반사(꺼져 있으면 메인 값), 2 + L 그림자 레이어 L
    const viewCount = Math.min(MAX_CULL_VIEWS, 2 + this.shadowLayerCount);
    const views = new Float32Array(viewCount * 16);
    views.set(this.viewProj, 0);
    views.set(reflViewProj ?? this.viewProj, 16);
    for (const l of this.gpuLights) {
      if (l.shadowLayer < 0) continue;
      (l.faces ?? [l.viewProj]).forEach((m, f) => {
        if (2 + l.shadowLayer + f < viewCount) views.set(m, (2 + l.shadowLayer + f) * 16);
      });
    }
    d.queue.writeBuffer(oc.views, 0, views);
    const p = new ArrayBuffer(16);
    new Uint32Array(p, 0, 2).set([viewCount, oc.n]);
    new Float32Array(p, 8, 1)[0] = this.reveal;
    d.queue.writeBuffer(oc.params, 0, p);
    d.queue.writeBuffer(oc.visible, 0, new Uint32Array(MAX_CULL_VIEWS));
    oc.viewCount = viewCount;
    const cp = enc.beginComputePass({ label: "object cull", timestampWrites: this.profiler.pass("object cull") });
    cp.setPipeline(oc.pipeline);
    cp.setBindGroup(0, oc.bg!);
    cp.dispatchWorkgroups(Math.ceil((viewCount * oc.n) / 64));
    cp.end();
  }

  /** 보이는 수 읽기: 0.5초마다, 이전 읽기가 끝났을 때만 */
  private copyCullCounts(enc: GPUCommandEncoder): boolean {
    const oc = this.objCull!;
    const now = performance.now();
    if (oc.readBusy || now - oc.lastRead < 500) return false;
    oc.lastRead = now;
    enc.copyBufferToBuffer(oc.visible, 0, oc.visibleRead, 0, MAX_CULL_VIEWS * 4);
    return true;
  }

  private readCullCounts() {
    const oc = this.objCull!;
    oc.readBusy = true;
    const vc = oc.viewCount;
    oc.visibleRead
      .mapAsync(GPUMapMode.READ)
      .then(() => {
        oc.counts = Array.from(new Uint32Array(oc.visibleRead.getMappedRange().slice(0, vc * 4)));
        oc.visibleRead.unmap();
      })
      .catch(() => {})
      .finally(() => (oc.readBusy = false));
  }

  private cullStats(): EngineStats["cull"] {
    const oc = this.objCull;
    if (!oc || !this.cullActive() || !oc.counts) return null;
    const c = oc.counts;
    const shadowViews = Math.max(0, c.length - 2);
    // 분모: 지금 그릴 수 있는 작품만 (그리드 9점은 공개 전에는 그리지 않으므로 제외)
    const total = this.instances.filter((x) => !(x.kind === 1 && this.reveal <= 0.001)).length;
    return { main: c[0] ?? 0, refl: c[1] ?? 0, shadow: c.slice(2).reduce((a, b) => a + b, 0), shadowViews, total };
  }

  /** 작품 그리기: 컬링 중이면 compute 가 만든 간접 인자로(보이지 않으면 instanceCount 0), 아니면 직접 */
  private drawCanvases(pass: GPURenderPassEncoder, ranges: DrawRange[], view: number) {
    if (this.cullThisFrame && this.objCull?.args && view < this.objCull.viewCount) {
      const n = this.objCull.n;
      for (const r of ranges) pass.drawIndexedIndirect(this.objCull.args, (view * n + r.instance) * 20);
      return;
    }
    for (const r of ranges) {
      if (this.instances[r.instance].kind === 1 && this.reveal <= 0.001) continue;
      pass.drawIndexed(r.indexCount, 1, r.firstIndex, r.baseVertex, r.instance);
    }
  }

  /**
   * 개발용 측정: 같은 시점에서 frames 장을 연달아 그려 GPU 패스 시간(timestamp-query)과 CPU 기록 시간을 평균낸다.
   * culling 을 지정하면 그 상태로 잰 뒤 원래 설정으로 돌린다.
   */
  async benchmark(frames = 120, culling?: boolean) {
    const prev = this.settings.render.culling;
    if (culling !== undefined) this.settings = { ...this.settings, render: { ...this.settings.render, culling } };
    const gpu: Record<string, number> = {};
    let gpuSum = 0;
    let gpuSpan = 0;
    let gpuN = 0;
    let cpu = 0;
    for (let i = 0; i < frames + 5; i++) {
      this.shadowDirty = true; // 그림자 패스도 매번 포함해 비교
      const t0 = performance.now();
      this.render(t0 / 1000);
      const t1 = performance.now();
      await this.device.queue.onSubmittedWorkDone();
      const t = await this.profiler.collect();
      if (i < 5) continue; // 워밍업
      cpu += t1 - t0;
      if (t) {
        gpuN++;
        gpuSum += t.sum;
        gpuSpan += t.span;
        for (const [k, v] of Object.entries(t.passes)) gpu[k] = (gpu[k] ?? 0) + v;
      }
    }
    if (culling !== undefined) this.settings = { ...this.settings, render: { ...this.settings.render, culling: prev } };
    const avg = (v: number, n: number) => (n ? Math.round((v / n) * 1000) / 1000 : null);
    return {
      culling: culling ?? prev !== false,
      frames,
      cpuEncodeMs: avg(cpu, frames),
      gpuSupported: this.profiler.supported,
      gpuSumMs: avg(gpuSum, gpuN),
      gpuSpanMs: avg(gpuSpan, gpuN),
      passesMs: Object.fromEntries(Object.entries(gpu).map(([k, v]) => [k, avg(v, gpuN)])),
      visible: this.objCull?.counts ?? null,
    };
  }

  private drawScene(pass: GPURenderPassEncoder, pStatic: GPURenderPipeline, pCanvas: GPURenderPipeline, pHero?: GPURenderPipeline, view = 0) {
    pass.setPipeline(pStatic);
    pass.setVertexBuffer(0, this.roomVB);
    pass.setIndexBuffer(this.roomIB, "uint32");
    pass.drawIndexed(this.roomCount);

    pass.setPipeline(pCanvas);
    pass.setVertexBuffer(0, this.canvasVB);
    pass.setIndexBuffer(this.canvasIB, "uint32");
    this.drawCanvases(pass, this.drawRanges, view);

    if (pHero && this.gridVB && this.gridIB) {
      pass.setPipeline(pHero);
      pass.setVertexBuffer(0, this.gridVB);
      pass.setIndexBuffer(this.gridIB, "uint32");
      pass.drawIndexed(this.gridCount);
    }
  }

  private drawWire(pass: GPURenderPassEncoder) {
    const p = this.pipes!;
    pass.setPipeline(p.wireStatic);
    pass.setVertexBuffer(0, this.roomVB);
    pass.setIndexBuffer(this.roomEB, "uint32");
    pass.drawIndexed(this.roomEdges);

    pass.setPipeline(p.wireCanvas);
    pass.setVertexBuffer(0, this.canvasVB);
    pass.setIndexBuffer(this.canvasEB, "uint32");
    for (const r of this.drawRanges) {
      if (this.instances[r.instance].kind === 1 && this.reveal <= 0.001) continue;
      pass.drawIndexed(r.edgeCount, 1, r.firstEdge, r.baseVertex, r.instance);
    }
    if (p.wireHero && this.wireGridVB && this.wireGridIB) {
      pass.setPipeline(p.wireHero);
      pass.setVertexBuffer(0, this.wireGridVB);
      pass.setIndexBuffer(this.wireGridIB, "uint32");
      pass.drawIndexed(this.wireGridCount);
    }
  }
}
