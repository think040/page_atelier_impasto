// CPU → GPU 데이터 패킹. common.wgsl 의 Frame / Light / Instance 와 1:1 로 맞춘다.
import type { float3, quaternion } from "@/math/types";
import { DEG } from "@/math/types";
import type { WasmMath } from "@/math/wasm";
import { MATERIAL_KEYS, dirFromRotation, hexToLinear, lightColor, type SceneSettings, type ShadowType } from "@/scene/settings";

/** 조명 종류 (common.wgsl Light.kind) */
export const LIGHT_KIND = { directional: 0, spot: 1, point: 2 } as const;
/** Point 그림자 큐브 6면: 진행 방향 · 위쪽 */
export const CUBE_FACES: { dir: float3; up: float3 }[] = [
  { dir: [1, 0, 0], up: [0, 1, 0] },
  { dir: [-1, 0, 0], up: [0, 1, 0] },
  { dir: [0, 1, 0], up: [0, 0, 1] },
  { dir: [0, -1, 0], up: [0, 0, 1] },
  { dir: [0, 0, 1], up: [0, 1, 0] },
  { dir: [0, 0, -1], up: [0, 1, 0] },
];
/** 큐브 면 화각: 90° 보다 조금 넓게 (면 경계에서 PCF 표본이 면 밖으로 나가지 않게) */
const CUBE_TAN = 1.08;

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
  /** Point 그림자: 큐브 6면 행렬 (면 f = 레이어 shadowLayer + f). 0번은 viewProj 와 같다 */
  faces?: Float32Array[];
}

/** 애니메이션 · 구좌표가 정한 Point · Spot 의 지금 위치·방향·범위 (엔진이 계산) */
export interface LightPose {
  position: float3;
  direction: float3;
  range: number;
  /** Spot: 지금 Spot Angle · Inner (도). 없으면 설정 값 */
  spotAngle?: number;
  innerSpotAngle?: number;
}

function shadowTypeIndex(t: ShadowType): number {
  return t === "none" ? 0 : t === "hard" ? 1 : 2;
}

const upFor = (d: float3): float3 => (Math.abs(d[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);

export interface LightResolveOptions {
  /** 그리드 조명 밝기 (0..1) */
  reveal: number;
  shadowResolution: number;
  /** 기기 품질이 허용하는 최대 그림자 해상도 (조명별 해상도도 이 값을 넘지 않는다) */
  maxShadowResolution: number;
  /** 방향광 그림자 영역 중심 / 반폭 */
  dirShadowCenter: float3;
  dirShadowHalf: number;
  /** 방향광 진행 방향 덮어쓰기 (회전 애니메이션 — 엔진이 쿼터니언으로 계산). null = 설정 회전 그대로 */
  dirOverride?: (settingsIndex: number) => float3 | null;
  /** Point · Spot 위치·방향·범위 (구좌표 · 애니메이션). null = 설정 값 그대로 */
  poseOf?: (settingsIndex: number) => LightPose | null;
}

/** Directional 을 앞쪽에, Spot · Point 를 뒤쪽에 둔다 (Forward+ 컬링은 Spot · Point 만 대상) */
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
    const res = Math.min(l.shadowResolution ?? o.shadowResolution, o.maxShadowResolution);
    const need = l.kind === "point" ? 6 : 1;
    const wantsShadow = l.shadowType !== "none" && layer + need <= MAX_SHADOW_LAYERS;
    const shadowLayer = wantsShadow ? layer : -1;
    if (wantsShadow) layer += need;
    if (l.kind === "point") {
      const pose = o.poseOf?.(i);
      const pos = pose?.position ?? l.position;
      const range = Math.max(pose?.range ?? l.range, l.nearPlane + 0.05);
      const fov = 2 * Math.atan(CUBE_TAN);
      const proj = math.perspective(fov, 1, l.nearPlane, range);
      const faces = CUBE_FACES.map((f) => {
        const target: float3 = [pos[0] + f.dir[0], pos[1] + f.dir[1], pos[2] + f.dir[2]];
        return math.mul(proj, math.lookAt(pos, target, f.up));
      });
      out.push({
        settingsIndex: i,
        position: pos,
        kind: LIGHT_KIND.point,
        direction: [0, 0, 1],
        range,
        color: lightColor(l),
        intensity,
        cosInner: 1, // packLights 가 큐브 면 행렬 위치로 덮어쓴다
        cosOuter: -1,
        shadowLayer,
        shadowType: shadowTypeIndex(l.shadowType),
        shadowStrength: l.shadowStrength,
        bias: l.bias,
        normalBias: l.normalBias,
        softness: l.softness,
        texelWorld: (2 * CUBE_TAN) / res,
        shadowMapSize: res,
        nearPlane: l.nearPlane,
        depthRange: range - l.nearPlane,
        viewProj: faces[0],
        faces,
      });
      continue;
    }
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
        texelWorld: (2 * S) / res,
        shadowMapSize: res,
        nearPlane: 0.1,
        depthRange: 11.9,
        viewProj: math.mul(proj, view),
      });
    } else {
      const pose = o.poseOf?.(i);
      const dir = pose?.direction ?? dirFromRotation(l.rotation);
      const position = pose?.position ?? l.position;
      const range = Math.max(pose?.range ?? l.range, l.nearPlane + 0.05);
      const outer = Math.min(Math.max(pose?.spotAngle ?? l.spotAngle, 1), 170);
      const inner = Math.min(Math.max(pose?.innerSpotAngle ?? l.innerSpotAngle, 0), outer - 0.5);
      const fov = Math.min(outer + 6, 170) * DEG;
      const target: float3 = [position[0] + dir[0], position[1] + dir[1], position[2] + dir[2]];
      const view = math.lookAt(position, target, upFor(dir));
      const proj = math.perspective(fov, 1, l.nearPlane, range);
      const cosOuter = Math.cos((outer / 2) * DEG);
      out.push({
        settingsIndex: i,
        position,
        kind: LIGHT_KIND.spot,
        direction: dir,
        range,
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
        texelWorld: (2 * Math.tan(fov / 2)) / res,
        shadowMapSize: res,
        nearPlane: l.nearPlane,
        depthRange: range - l.nearPlane,
        viewProj: math.mul(proj, view),
      });
    }
  }
  return out;
}

/**
 * 조명 배열 → GPU. Point 의 큐브 면 1~5 행렬은 조명들 뒤의 빈 자리(lightCount 밖 — 셰이더가 조명으로 순회하지 않음)에
 * 행렬만 담고, Point 의 cosInner 에 그 첫 자리 번호를 적는다 (common.wgsl pointFaceMatrix)
 */
export function packLights(lights: GpuLight[], out: Float32Array) {
  out.fill(0);
  const capacity = out.length / LIGHT_FLOATS;
  let extra = lights.length;
  lights.forEach((l, i) => {
    const o = i * LIGHT_FLOATS;
    if (l.faces && l.shadowLayer >= 0) {
      if (extra + 5 <= capacity) {
        for (let f = 1; f < 6; f++) out.set(l.faces[f], (extra + f - 1) * LIGHT_FLOATS + 24);
        l = { ...l, cosInner: extra };
        extra += 5;
      } else {
        l = { ...l, shadowLayer: -1 };
      }
    }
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

// ── 기즈모 (관리자 미리보기 · 히어로 인스펙터) ──
/** 기즈모로 그릴 조명 하나 (엔진이 만든다) */
export interface GizmoLight {
  light: GpuLight;
  /** 지금 Spot Angle · Inner (도, 애니메이션 반영) */
  spotAngle: number;
  innerSpotAngle: number;
  /** 선 세기 0..1 — 선택한 조명 1, 나머지 옅게 */
  weight: number;
  /** 구좌표 조명 디버그 표시 */
  orbit?: {
    origin: float3;
    /** Spot 임의 축 끝점 (기준축이면 null) */
    axis: float3 | null;
    /** 지금 θ 로 φ 를 한 바퀴 돌 때 지나가는 실제 위치 (벽 제한 반영) */
    path: float3[];
    /** 지금 방향의 벽·바닥·천장 한계 지점 */
    wall: float3;
    /** 조명이 벽 밖에 있음 (벽 통과 디버그) */
    beyondWall: boolean;
  };
}

/**
 * 기즈모 (관리자 미리보기 · 히어로 인스펙터): 유니티 씬 뷰처럼
 *  - Point: Range 와이어 구(수직인 원 3개) + 중심 아이콘
 *  - Spot: Range 길이 원뿔(바깥 원 · 테두리 4줄 · Inner 원 옅게 · 진행 방향) + 꼭짓점 아이콘
 *  - Directional: 화살표 + 평행선
 *  - 구좌표: 원점 십자 · 원점→조명 반지름 선 · φ 궤도 · 벽 한계 표시(빨강) · Spot 임의 축(청록)
 * 꼭짓점마다 위치 3 + 색 3. 가려진 부분은 엔진이 옅게 한 번 더 그린다
 */
export function buildGizmoLines(items: GizmoLight[], center: float3): Float32Array {
  const out: number[] = [];
  const tint = (c: float3): float3 => {
    const m = Math.max(c[0], c[1], c[2]) || 1;
    return [c[0] / m, c[1] / m, c[2] / m];
  };
  const scale = (c: float3, k: number): float3 => [c[0] * k, c[1] * k, c[2] * k];
  const add = (p: float3, d: float3, k: number): float3 => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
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
  const ringPoint = (c: float3, u: float3, v: float3, r: number, a: number): float3 => [
    c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r,
    c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r,
    c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r,
  ];
  const circle = (c: float3, u: float3, v: float3, r: number, col: float3, seg = 24) => {
    for (let i = 0; i < seg; i++) line(ringPoint(c, u, v, r, (i / seg) * Math.PI * 2), ringPoint(c, u, v, r, ((i + 1) / seg) * Math.PI * 2), col);
  };
  const cross = (p: float3, s: number, col: float3) => {
    line([p[0] - s, p[1], p[2]], [p[0] + s, p[1], p[2]], col);
    line([p[0], p[1] - s, p[2]], [p[0], p[1] + s, p[2]], col);
    line([p[0], p[1], p[2] - s], [p[0], p[1], p[2] + s], col);
  };

  for (const it of items) {
    const l = it.light;
    const w = it.weight;
    const col = scale(tint(l.color), w);
    const faint = scale(col, 0.45);
    const [u, v] = basis(l.direction);

    if (l.kind === LIGHT_KIND.point) {
      const p = l.position;
      // 중심 아이콘 (작은 원 3개)
      circle(p, [1, 0, 0], [0, 1, 0], 0.08, col, 16);
      circle(p, [1, 0, 0], [0, 0, 1], 0.08, col, 16);
      circle(p, [0, 1, 0], [0, 0, 1], 0.08, col, 16);
      // Range 와이어 구
      circle(p, [1, 0, 0], [0, 1, 0], l.range, faint, 64);
      circle(p, [1, 0, 0], [0, 0, 1], l.range, faint, 64);
      circle(p, [0, 1, 0], [0, 0, 1], l.range, faint, 64);
    } else if (l.kind === LIGHT_KIND.directional) {
      const o = add(center, l.direction, -1.1);
      const tip = add(o, l.direction, 0.4);
      circle(o, u, v, 0.06, col, 16);
      line(o, tip, col);
      // 평행선 (태양처럼 같은 방향으로)
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const s = ringPoint(o, u, v, 0.06, a);
        line(s, add(s, l.direction, 0.28), faint);
      }
    } else {
      // Spot: Range 길이 원뿔
      const p = l.position;
      const len = l.range;
      const c = add(p, l.direction, len);
      const outer = Math.min(it.spotAngle, 170) / 2;
      const inner = Math.min(it.innerSpotAngle, it.spotAngle) / 2;
      const rOut = len * Math.tan(outer * DEG);
      const rIn = len * Math.tan(inner * DEG);
      circle(c, u, v, rOut, col, 48);
      if (rIn > 1e-3) circle(c, u, v, rIn, faint, 40);
      for (let k = 0; k < 4; k++) line(p, ringPoint(c, u, v, rOut, (k / 4) * Math.PI * 2), col);
      line(p, c, faint);
      circle(p, u, v, 0.06, col, 16);
    }

    const ob = it.orbit;
    if (ob) {
      const white = scale([0.85, 0.85, 0.85], w);
      cross(ob.origin, 0.05, white);
      // 원점 → 조명 (반지름)
      line(ob.origin, l.position, scale(col, 0.7));
      // φ 궤도 (지금 θ)
      for (let k = 0; k < ob.path.length; k++) line(ob.path[k], ob.path[(k + 1) % ob.path.length], faint);
      // 이 방향의 벽 한계 — 벽 밖에 있으면 원점→벽 구간을 빨갛게
      const red = scale([1, 0.32, 0.28], w);
      cross(ob.wall, 0.06, red);
      if (ob.beyondWall) line(ob.wall, l.position, red);
      // Spot 임의 축 (청록)
      if (ob.axis) line(ob.origin, ob.axis, scale([0.35, 0.9, 1], w));
    }
  }
  return new Float32Array(out);
}
