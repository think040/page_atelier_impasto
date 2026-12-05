// CPU → GPU 데이터 패킹. common.wgsl 의 Frame / Light / Instance 와 1:1 로 맞춘다.
import type { float3, quaternion } from "@/math/types";
import { DEG } from "@/math/types";
import type { WasmMath } from "@/math/wasm";
import { MATERIAL_KEYS, dirFromRotation, hexToLinear, lightColor, type SceneSettings, type ShadowType } from "@/scene/settings";

export const FRAME_FLOATS = 152; // 608 B (기본 104 + 재질 4 × 12)
export const MATERIAL_FLOATS = 12; // 48 B — common.wgsl Material
export const LIGHT_FLOATS = 40; // 160 B
export const INSTANCE_FLOATS = 16; // 64 B
export const MAX_LIGHTS = 32;
export const MAX_SHADOW_LAYERS = 16;
export const MAX_INSTANCES = 32;

export const F = {
  viewProj: 0,
  view: 16,
  proj: 32,
  invProj: 48,
  cameraPos: 64,
  time: 67,
  rtSize: 68,
  tilesX: 70,
  tilesY: 71,
  lightCount: 72,
  dirCount: 73,
  ambient: 74,
  isReflection: 75,
  floorY: 76,
  reflStrength: 77,
  reflFresnel: 78,
  reflFade: 79,
  heightScale: 80,
  aoStrength: 81,
  microShadow: 82,
  microSteps: 83,
  paintRough: 84,
  reveal: 85,
  hover: 86,
  sceneKind: 87,
  paintMin: 88,
  paintSize: 90,
  zNear: 92,
  zFar: 93,
  reflDistort: 94,
  wallTone: 95,
  paintFrontZ: 96,
  emissive: 97,
  ssaoMode: 98,
  aoDirect: 99,
  depthBounds: 100,
  aoScale: 101,
  pbr: 102,
  materials: 104,
} as const;

export interface GpuLight {
  settingsIndex: number;
  position: float3;
  kind: number;
  direction: float3;
  range: number;
  color: float3;
  intensity: number;
  cosInner: number;
  cosOuter: number;
  shadowLayer: number;
  shadowType: number;
  shadowStrength: number;
  bias: number;
  normalBias: number;
  softness: number;
  texelWorld: number;
  shadowMapSize: number;
  nearPlane: number;
  depthRange: number;
  viewProj: Float32Array;
}

function shadowTypeIndex(t: ShadowType): number {
  return t === "none" ? 0 : t === "hard" ? 1 : 2;
}

const upFor = (d: float3): float3 => (Math.abs(d[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);

export interface LightResolveOptions {
  /** 그리드 조명 밝기 (0..1) */
  reveal: number;
  shadowResolution: number;
  /** 방향광 그림자 영역 중심 / 반폭 */
  dirShadowCenter: float3;
  dirShadowHalf: number;
  /** 방향광 진행 방향 덮어쓰기 (회전 애니메이션 — 엔진이 쿼터니언으로 계산). null = 설정 회전 그대로 */
  dirOverride?: (settingsIndex: number) => float3 | null;
}

/** Directional 을 앞쪽에, Spot 을 뒤쪽에 둔다 (Forward+ 컬링은 Spot 만 대상) */
export function resolveLights(math: WasmMath, s: SceneSettings, o: LightResolveOptions): GpuLight[] {
  const out: GpuLight[] = [];
  let layer = 0;
  const order = s.lights
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => l.enabled && l.intensity > 0 && (!l.revealOnly || o.reveal > 0.001))
    .sort((a, b) => (a.l.kind === b.l.kind ? 0 : a.l.kind === "directional" ? -1 : 1))
    .slice(0, MAX_LIGHTS);

  for (const { l, i } of order) {
    const intensity = l.intensity * (l.revealOnly ? o.reveal : 1);
    const wantsShadow = l.shadowType !== "none" && layer < MAX_SHADOW_LAYERS;
    const shadowLayer = wantsShadow ? layer++ : -1;
    if (l.kind === "directional") {
      const dir = o.dirOverride?.(i) ?? dirFromRotation(l.rotation);
      const c = o.dirShadowCenter;
      const eye: float3 = [c[0] - dir[0] * 6, c[1] - dir[1] * 6, c[2] - dir[2] * 6];
      const view = math.lookAt(eye, c, upFor(dir));
      const S = o.dirShadowHalf;
      const proj = math.ortho(-S, S, -S, S, 0.1, 12);
      out.push({
        settingsIndex: i,
        position: eye,
        kind: 0,
        direction: dir,
        range: 0,
        color: lightColor(l),
        intensity,
        cosInner: 1,
        cosOuter: 0,
        shadowLayer,
        shadowType: shadowTypeIndex(l.shadowType),
        shadowStrength: l.shadowStrength,
        bias: l.bias,
        normalBias: l.normalBias,
        softness: l.softness,
        texelWorld: (2 * S) / o.shadowResolution,
        shadowMapSize: o.shadowResolution,
        nearPlane: 0.1,
        depthRange: 11.9,
        viewProj: math.mul(proj, view),
      });
    } else {
      const dir = dirFromRotation(l.rotation);
      const outer = Math.min(Math.max(l.spotAngle, 1), 170);
      const inner = Math.min(Math.max(l.innerSpotAngle, 0), outer - 0.5);
      const fov = Math.min(outer + 6, 170) * DEG;
      const target: float3 = [l.position[0] + dir[0], l.position[1] + dir[1], l.position[2] + dir[2]];
      const view = math.lookAt(l.position, target, upFor(dir));
      const proj = math.perspective(fov, 1, l.nearPlane, l.range);
      const cosOuter = Math.cos((outer / 2) * DEG);
      out.push({
        settingsIndex: i,
        position: l.position,
        kind: 1,
        direction: dir,
        range: l.range,
        color: lightColor(l),
        intensity,
        cosInner: Math.max(Math.cos((inner / 2) * DEG), cosOuter + 1e-4),
        cosOuter,
        shadowLayer,
        shadowType: shadowTypeIndex(l.shadowType),
        shadowStrength: l.shadowStrength,
        bias: l.bias,
        normalBias: l.normalBias,
        softness: l.softness,
        texelWorld: (2 * Math.tan(fov / 2)) / o.shadowResolution,
        shadowMapSize: o.shadowResolution,
        nearPlane: l.nearPlane,
        depthRange: l.range - l.nearPlane,
        viewProj: math.mul(proj, view),
      });
    }
  }
  return out;
}

export function packLights(lights: GpuLight[], out: Float32Array) {
  out.fill(0);
  lights.forEach((l, i) => {
    const o = i * LIGHT_FLOATS;
    out.set(l.position, o);
    out[o + 3] = l.kind;
    out.set(l.direction, o + 4);
    out[o + 7] = l.range;
    out.set(l.color, o + 8);
    out[o + 11] = l.intensity;
    out[o + 12] = l.cosInner;
    out[o + 13] = l.cosOuter;
    out[o + 14] = l.shadowLayer;
    out[o + 15] = l.shadowType;
    out[o + 16] = l.shadowStrength;
    out[o + 17] = l.bias;
    out[o + 18] = l.normalBias;
    out[o + 19] = l.softness;
    out[o + 20] = l.texelWorld;
    out[o + 21] = l.shadowMapSize;
    out[o + 22] = l.nearPlane;
    out[o + 23] = l.depthRange;
    out.set(l.viewProj, o + 24);
  });
}

/** 재질 4종 (벽·천장·바닥·캔버스) → Frame.materials. 순서는 common.wgsl MATI_* 와 같다 */
export function packMaterials(s: SceneSettings, out: Float32Array, offset: number) {
  MATERIAL_KEYS.forEach((k, i) => {
    const m = s.materials[k];
    const o = offset + i * MATERIAL_FLOATS;
    out.set(hexToLinear(m.color), o);
    out[o + 3] = m.roughness;
    out[o + 4] = m.metallic;
    out[o + 5] = m.specular;
    out[o + 6] = m.normal;
    out[o + 7] = m.clearCoat;
    out[o + 8] = m.clearCoatRoughness;
    out[o + 9] = 0;
    out[o + 10] = 0;
    out[o + 11] = 0;
  });
}

export interface InstanceData {
  position: float3;
  rotation: quaternion;
  scale: float3;
  layer: number;
  kind: number; // 0 벽, 1 그리드, 2 히어로
  size: [number, number]; // 실제 캔버스 크기 (피킹용)
  highlight: number;
}

export function packInstances(list: InstanceData[], out: Float32Array) {
  out.fill(0);
  list.forEach((d, i) => {
    const o = i * INSTANCE_FLOATS;
    out.set(d.position, o);
    out[o + 3] = d.layer;
    out.set(d.rotation, o + 4);
    out.set(d.scale, o + 8);
    out[o + 11] = d.kind;
    out[o + 12] = d.highlight;
  });
}

// ── 기즈모 (관리자 미리보기): 조명 위치·방향을 선으로 ──
export function buildGizmoLines(lights: GpuLight[], spotAngles: number[], center: float3): Float32Array {
  const out: number[] = [];
  const tint = (c: float3): float3 => {
    const m = Math.max(c[0], c[1], c[2]) || 1;
    return [c[0] / m, c[1] / m, c[2] / m];
  };
  const line = (a: ArrayLike<number>, b: ArrayLike<number>, col: float3) =>
    out.push(a[0], a[1], a[2], col[0], col[1], col[2], b[0], b[1], b[2], col[0], col[1], col[2]);
  const basis = (d: float3): [float3, float3] => {
    const up = upFor(d);
    const u: float3 = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]];
    const ul = Math.hypot(...u) || 1;
    const un: float3 = [u[0] / ul, u[1] / ul, u[2] / ul];
    const v: float3 = [d[1] * un[2] - d[2] * un[1], d[2] * un[0] - d[0] * un[2], d[0] * un[1] - d[1] * un[0]];
    return [un, v];
  };
  const circle = (c: float3, u: float3, v: float3, r: number, col: float3, seg = 24) => {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a: number) => [
        c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r,
        c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r,
        c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r,
      ];
      line(p(a0), p(a1), col);
    }
  };
  lights.forEach((l, k) => {
    const col = tint(l.color);
    const [u, v] = basis(l.direction);
    if (l.kind === 0) {
      const o: float3 = [center[0] - l.direction[0] * 1.1, center[1] - l.direction[1] * 1.1, center[2] - l.direction[2] * 1.1];
      const tip: float3 = [o[0] + l.direction[0] * 0.4, o[1] + l.direction[1] * 0.4, o[2] + l.direction[2] * 0.4];
      circle(o, u, v, 0.06, col, 16);
      line(o, tip, col);
    } else {
      const len = Math.min(1.2, l.range * 0.4);
      const c: float3 = [l.position[0] + l.direction[0] * len, l.position[1] + l.direction[1] * len, l.position[2] + l.direction[2] * len];
      const rad = len * Math.tan((Math.min(spotAngles[k] ?? 40, 170) / 2) * DEG);
      circle(c, u, v, rad, col, 32);
      for (const a of [0, 1, 2, 3].map((i) => (i / 4) * Math.PI * 2)) {
        line(l.position, [c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * rad, c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * rad, c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * rad], col);
      }
    }
  });
  return new Float32Array(out);
}
