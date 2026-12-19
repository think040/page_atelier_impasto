const DEG = Math.PI / 180;

// 조명 / 그림자 / 반사 / 렌더 설정 (Unity Light · Quality 인스펙터 구조를 따름)
// 관리자 페이지에서 수정하고, 히어로·전시실 렌더러가 구독한다.
// 저장: Supabase 연결 시 site_settings('scene') — 모든 방문자에게 적용. 목업 모드는 이 브라우저 localStorage.
// 값 순서: 관리자가 저장한 값 → 「배포 기본」(★) 프리셋 → 코드 초기값.

import type { float3 } from "@/math/types";
import { ARTWORK_COUNT } from "./artworks";
import { GALLERY, HERO, HERO_TARGET, paintingCenter } from "./layout";
import { supabaseConfigured } from "@/lib/env/public";
import { publishedScene, stable } from "./presets";
import { defaultAnimation, defaultOrbitAnimation, holdCurve, migrateLightAnimation, type LightAnimation } from "./lightCurve";
import { reportRemote } from "@/data/remoteSync";

export type ShadowType = "none" | "hard" | "soft";
export type ShadowResolution = 512 | 1024 | 2048 | 4096;
export type WireframeMode = "off" | "overlay" | "only";
export type QualitySetting = "auto" | "low" | "medium" | "high";
export type ReflectionScale = 0.25 | 0.5 | 0.75 | 1 | 1.5 | 2;
export const REFLECTION_SCALES: [ReflectionScale, string][] = [
  [0.25, "1/4"],
  [0.5, "1/2"],
  [0.75, "3/4"],
  [1, "1x"],
  [1.5, "1.5x (고해상도)"],
  [2, "2x (고해상도)"],
];

/** Unity Light 컴포넌트 */
export interface LightSettings {
  id: string;
  name: string;
  kind: "directional" | "spot" | "point";
  enabled: boolean;
  color: string; // sRGB hex
  useTemperature: boolean;
  temperature: number; // K
  intensity: number;
  position: float3; // spot · point (orbit 이 있으면 orbit 에서 계산)
  /** 오일러 회전(도). x = pitch(아래가 +), y = yaw */
  rotation: { x: number; y: number };
  range: number;
  spotAngle: number; // 외곽 전체 각
  innerSpotAngle: number; // 내부 전체 각
  shadowType: ShadowType;
  shadowStrength: number;
  bias: number; // 섀도우맵 텍셀 단위
  normalBias: number;
  nearPlane: number;
  softness: number; // 0..1 (광원 크기 → 반그림자 폭)
  /** 그리드(마지막 공개) 조명: reveal 에 따라 밝아진다 */
  revealOnly?: boolean;
  /**
   * 스플라인 애니메이션. Directional = Rotation X · Y, Point = Radius · θ · φ, Spot = Radius · θ · φ + Rotation X · Y + Range.
   * 켜진 곡선이 Transform 값 대신 쓰인다 (lightCurve.ts)
   */
  animation?: LightAnimation;
  /** 히어로 Point · Spot: 작품 중심 기준 구좌표 위치. 있으면 position 대신 (벽·바닥·천장 안쪽으로 제한) */
  orbit?: LightOrbit;
  /** Spot: 작품 향하기 — 켜면 위치가 바뀌어도 작품 중심을 비춘다 (rotation 무시) */
  aim?: boolean;
  /** 이 조명의 그림자 맵 해상도. 없으면 장면 공통(shadows.resolution) */
  shadowResolution?: ShadowResolution;
}

/**
 * 구좌표 (원점 = 히어로 작품 앞면 중심, 기준 축 = axis. 없거나 (0°, 0°) 이면 기준축 = 작품 평면에 수직인 정면 방향(관람자 쪽))
 *  - radius: 작품 중심 → 조명 거리 (m)
 *  - theta: 기준 축에서 벌어진 각 (도). 같은 θ = 원뿔면. 0 = 축 위, ORBIT_LIMITS.thetaMax 까지
 *  - phi: 기준 축을 도는 각 (도). 같은 φ = 반원. 0 = 위(+Y 를 축에 수직인 면에 투영한 쪽), 90 = 그 오른쪽, ±180 = 아래
 *  - axis: (Spot) 임의 축 — 기준축에서 θ(원뿔면, 0 ~ ORBIT_LIMITS.thetaMax) · φ(평면, 0 위 · 90 오른쪽) 만큼 돌린 방향.
 *    X·Y·Z 벡터는 입력받지 않고 orbitAxisVector 로 계산해 보여 주기만 한다
 * 어느 축이든 작품 뒤(벽 속)로 가는 방향은 작품 앞쪽 경계(벽면에서 ORBIT_LIMITS.frontMin°)로 밀어낸다.
 */
export interface LightOrbit {
  radius: number;
  theta: number;
  phi: number;
  axis?: OrbitAxis;
}

/** 임의 축 (도) — 기준축(작품 정면) 기준 θ · φ */
export interface OrbitAxis {
  theta: number;
  phi: number;
}

export const ORBIT_LIMITS = {
  radiusMin: 0.2,
  thetaMax: 85,
  /** 벽·바닥·천장에서 이만큼 안쪽까지만 (m) */
  wallMargin: 0.1,
  /** 작품 벽면과 조명 방향 사이 최소 각 (도) — 작품 뒤로 못 감 */
  frontMin: 5,
} as const;

/** Spot Angle 범위 (도) — 곡선·슬라이더 공통. 이보다 넓으면 그림자 품질이 크게 떨어진다 */
export const SPOT_ANGLE_LIMITS = { min: 10, max: 120 } as const;

/** 구좌표 원점 (히어로 작품 앞면 중심) */
export const ORBIT_ORIGIN: float3 = HERO_TARGET;

/** 작품 정면 (월드, 관람자 쪽) */
const FRONT: float3 = [0, 0, -1];

function normalize3(v: float3): float3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l < 1e-9 ? [0, 0, 0] : [v[0] / l, v[1] / l, v[2] / l];
}

/** 저장값의 축 → θ · φ. 예전(v12) X·Y·Z 배열이 프리셋 등에 남아 있어도 같은 방향으로 읽는다 */
function asAxis(a: unknown): OrbitAxis | undefined {
  if (Array.isArray(a)) return axisFromVector(a as float3);
  if (!a || typeof a !== "object") return undefined;
  const o = a as Partial<OrbitAxis>;
  return { theta: Number.isFinite(o.theta) ? o.theta! : 0, phi: Number.isFinite(o.phi) ? o.phi! : 0 };
}

/** 임의 축 범위 안으로 (θ 0 ~ thetaMax, φ -180 ~ 180) */
export function clampAxis(axis: OrbitAxis): OrbitAxis {
  const a = asAxis(axis) ?? { theta: 0, phi: 0 };
  return { theta: Math.min(Math.max(a.theta, 0), ORBIT_LIMITS.thetaMax), phi: ((((a.phi + 180) % 360) + 360) % 360) - 180 };
}

/** 임의 축이 기준축과 같은가 (없음 · θ 0) */
export function isFrontAxis(axis?: OrbitAxis): boolean {
  const a = asAxis(axis);
  return !a || Math.abs(a.theta) < 1e-6;
}

/** 임의 축 θ · φ → 월드 단위 방향. 없음 · θ 0 = 작품 정면 */
export function orbitAxisWorld(axis?: OrbitAxis): float3 {
  if (isFrontAxis(axis)) return FRONT;
  const c = clampAxis(axis!);
  const t = c.theta * DEG;
  const p = c.phi * DEG;
  return [Math.sin(t) * Math.sin(p), Math.sin(t) * Math.cos(p), -Math.cos(t)];
}

/** 표시용: 임의 축 → 길이 1 벡터 (+X 오른쪽 · +Y 위 · +Z 작품 정면 쪽). 기준축 = (0, 0, 1) */
export function orbitAxisVector(axis?: OrbitAxis): float3 {
  const a = orbitAxisWorld(axis);
  return [a[0], a[1], -a[2]];
}

/** (예전 v12) X·Y·Z 축 입력값 → 같은 방향의 θ · φ. (0,0,0) = 기준축 */
function axisFromVector(v: float3): OrbitAxis {
  const a = normalize3([v[0], v[1], -v[2]]);
  if (a[0] === 0 && a[1] === 0 && a[2] === 0) return { theta: 0, phi: 0 };
  const theta = Math.acos(Math.min(1, Math.max(-1, -a[2]))) / DEG;
  if (theta < 1e-4) return { theta: 0, phi: 0 };
  const r = (v: number) => Math.round(v * 10) / 10;
  return clampAxis({ theta: r(theta), phi: r(Math.atan2(a[0], a[1]) / DEG) });
}

/** 기준 축의 φ 기준 방향: e0 = φ 0 (위), e90 = φ 90 (오른쪽) */
function orbitFrame(a: float3): [float3, float3] {
  // 축에 수직인 면에 +Y 를 투영. 축이 거의 위·아래면 작품 정면을 φ 0 으로
  const ref: float3 = Math.abs(a[1]) > 0.995 ? FRONT : [0, 1, 0];
  const k = ref[0] * a[0] + ref[1] * a[1] + ref[2] * a[2];
  const e0 = normalize3([ref[0] - k * a[0], ref[1] - k * a[1], ref[2] - k * a[2]]);
  // e90 = a × e0 (정면 축이면 +x = 오른쪽)
  const e90: float3 = [a[1] * e0[2] - a[2] * e0[1], a[2] * e0[0] - a[0] * e0[2], a[0] * e0[1] - a[1] * e0[0]];
  return [e0, e90];
}

/** 작품 뒤(벽 속)로 가는 방향을 앞쪽 경계로 */
function keepFront(d: float3): float3 {
  const sMin = Math.sin(ORBIT_LIMITS.frontMin * DEG);
  if (-d[2] >= sMin) return d;
  let h = normalize3([d[0], d[1], 0]);
  if (h[0] === 0 && h[1] === 0) h = [0, 1, 0];
  const c = Math.cos(ORBIT_LIMITS.frontMin * DEG);
  return [h[0] * c, h[1] * c, -sMin];
}

/** 임의 축의 단위 방향과 φ 0 (위) · φ 90 (오른쪽) 방향 — 기즈모용 */
export function orbitBasis(axis?: OrbitAxis): [float3, float3, float3] {
  const a = orbitAxisWorld(axis);
  const [e0, e90] = orbitFrame(a);
  return [a, e0, e90];
}

/**
 * θ · φ (도) [+ 기준 축] → 원점에서 조명 쪽 단위 방향 (작품 뒤로 가지 않게 제한).
 * free (디버그 「벽 통과」) 면 제한 없이 그대로
 */
export function orbitDirection(theta: number, phi: number, axis?: OrbitAxis, free = false): float3 {
  const t = theta * DEG;
  const p = phi * DEG;
  const a = orbitAxisWorld(axis);
  const [e0, e90] = orbitFrame(a);
  const ct = Math.cos(t);
  const st = Math.sin(t);
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const d: float3 = [
    a[0] * ct + (e0[0] * cp + e90[0] * sp) * st,
    a[1] * ct + (e0[1] * cp + e90[1] * sp) * st,
    a[2] * ct + (e0[2] * cp + e90[2] * sp) * st,
  ];
  return free ? d : keepFront(d);
}

/** 디버그 「벽 통과」 범위: θ 0 ~ 180, 반지름 radiusMin ~ freeRadiusMax */
export const ORBIT_FREE_LIMITS = { thetaMax: 180, radiusMax: 12 } as const;

/**
 * 이 방향으로 갈 수 있는 최대 반지름 — 히어로 방(벽 4면 · 바닥 · 천장)에서 wallMargin 안쪽까지.
 * free (디버그 「벽 통과」) 면 ORBIT_FREE_LIMITS.radiusMax
 */
export function orbitMaxRadius(theta: number, phi: number, axis?: OrbitAxis, free = false): number {
  if (free) return ORBIT_FREE_LIMITS.radiusMax;
  return orbitWallRadius(Math.min(Math.max(theta, 0), ORBIT_LIMITS.thetaMax), phi, axis, false);
}

/** 이 방향(제한 적용 여부 free)으로 벽·바닥·천장(wallMargin 안쪽)까지 거리. 방 밖을 향하면 0 */
export function orbitWallRadius(theta: number, phi: number, axis?: OrbitAxis, free = false): number {
  const d = orbitDirection(theta, phi, axis, free);
  const m = ORBIT_LIMITS.wallMargin;
  const lo: float3 = [-HERO.wallHalfW + m, m, -HERO.floorDepth + m];
  const hi: float3 = [HERO.wallHalfW - m, HERO.height - m, -m];
  let t = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-6) continue;
    const bound = d[i] > 0 ? hi[i] : lo[i];
    t = Math.min(t, (bound - ORBIT_ORIGIN[i]) / d[i]);
  }
  return free ? Math.max(0, t) : Math.max(ORBIT_LIMITS.radiusMin, t);
}

/** 범위 안으로 (θ 0 ~ thetaMax, φ -180 ~ 180, 반지름 radiusMin ~ 이 방향 최대). free = 디버그 「벽 통과」 */
export function clampOrbit(o: LightOrbit, free = false): LightOrbit {
  const theta = Math.min(Math.max(o.theta, 0), free ? ORBIT_FREE_LIMITS.thetaMax : ORBIT_LIMITS.thetaMax);
  const phi = ((((o.phi + 180) % 360) + 360) % 360) - 180;
  const radius = Math.min(Math.max(o.radius, ORBIT_LIMITS.radiusMin), orbitMaxRadius(theta, phi, o.axis, free));
  return o.axis ? { radius, theta, phi, axis: clampAxis(o.axis) } : { radius, theta, phi };
}

/** 구좌표 → 월드 위치 (범위 제한 적용. free = 디버그 「벽 통과」 — 벽·작품 뒤 제한 없음) */
export function orbitPosition(o: LightOrbit, free = false): float3 {
  const c = clampOrbit(o, free);
  const d = orbitDirection(c.theta, c.phi, c.axis, free);
  return [ORBIT_ORIGIN[0] + d[0] * c.radius, ORBIT_ORIGIN[1] + d[1] * c.radius, ORBIT_ORIGIN[2] + d[2] * c.radius];
}

export const SHADOW_RESOLUTIONS: ShadowResolution[] = [512, 1024, 2048, 4096];

export interface ShadowQuality {
  resolution: ShadowResolution;
  pcfSamples: 8 | 12 | 16;
}

export interface ReflectionSettings {
  enabled: boolean;
  strength: number; // 0..1
  /** 렌더 해상도 대비 반사 텍스처 배율. 1.5·2 는 고해상도(선명한 반사), 기기 품질에 따라 상한 적용 */
  resolutionScale: ReflectionScale;
  blurRadius: number; // px (반사 텍스처 기준)
  fresnel: number; // 0 = 각도와 무관, 1 = 비스듬할수록 강함
  fade: number; // 바닥에서 1m 멀어질 때의 감쇠 지수
  distortion: number; // 마루 결에 따른 일렁임
}

export interface RenderSettings {
  quality: QualitySetting;
  msaa: 1 | 4;
  renderScale: number; // 0.5 ~ 1.5 (렌더 타깃 배율)
  wireframe: WireframeMode;
  exposure: number;
  ambient: number;
  emissive: number; // 조명 기구 발광 세기
  showGizmos: boolean;
  vignette: number;
  /** PBR 셰이딩 (Unreal·Filament 방식 Metallic-Roughness + Clear Coat). 끄면 이전 셰이딩 그대로 */
  pbr: boolean;
  // 히어로 임파스토
  heightScale: number; // mm
  microShadow: boolean;
  aoStrength: number;
  /**
   * 히어로: 위 Paint Surface 3항목(heightScale·aoStrength·microShadow)을 모든 작품에 통일해서 쓴다.
   * 끄면(없으면 끔) 작품별 값(HeroArtwork.paint)이 있는 항목은 그 값을, 없는 항목은 위 값을 쓴다 — src/scene/paintSurface.ts
   */
  paintUnified?: boolean;
  /** 디버그: 화면에 fps 표시 */
  showFps: boolean;
  /** 전시실 작품 절두체 컬링 (compute → 간접 그리기). 없으면 켬 */
  culling?: boolean;
}

/** SSAO (Screen Space Ambient Occlusion) — 깊이·노멀 사전 패스 + compute */
export interface SsaoSettings {
  enabled: boolean;
  radius: number; // m (월드 반경 — 클수록 모서리 음영이 넓게 퍼진다)
  intensity: number; // 지수
  samples: 8 | 16 | 24 | 32;
  bias: number; // m
  blurRadius: number; // px (AO 텍스처 기준)
  resolutionScale: 0.5 | 0.75 | 1;
  /** 직접광(스포트)에도 AO 를 곱하는 비율. 0 = 환경광에만 */
  directInfluence: number;
  /** 디버그: AO 만 보기 */
  debugView: boolean;
}

/**
 * PBR 재질 (Unreal / Filament Standard + Clear Coat 와 같은 의미)
 *  - color: 기본색(Base Color)에 곱하는 색 (sRGB hex, #ffffff = 그대로)
 *  - specular: 비금속 반사율. F0 = 0.16 × specular² (0.5 → 0.04, 일반 유전체)
 *  - normal: 표면 요철(노멀) 세기 배율 (1 = 기본)
 *  - clearCoat / clearCoatRoughness: 바니시·도장처럼 위에 덮인 투명 층 (F0 0.04)
 * PBR 을 끄면 캔버스 roughness 만 쓰이고(이전 Gloss) 나머지는 무시된다.
 */
export interface MaterialSettings {
  color: string;
  roughness: number;
  metallic: number;
  specular: number;
  normal: number;
  clearCoat: number;
  clearCoatRoughness: number;
}

export type MaterialKey = "wall" | "ceiling" | "floor" | "canvas";
export const MATERIAL_KEYS: MaterialKey[] = ["wall", "ceiling", "floor", "canvas"];
export const MATERIAL_LABEL: Record<MaterialKey, string> = { wall: "벽", ceiling: "천장", floor: "바닥", canvas: "캔버스" };
export type MaterialSet = Record<MaterialKey, MaterialSettings>;

/** 이전 Gloss(0..1) → 물감 표면 roughness (셰이더의 옛 paintRoughness 와 같은 식) */
export function roughnessFromGloss(gloss: number): number {
  return 0.85 + (0.22 - 0.85) * gloss;
}

function material(p: Partial<MaterialSettings>): MaterialSettings {
  return { color: "#ffffff", roughness: 0.9, metallic: 0, specular: 0.5, normal: 1, clearCoat: 0, clearCoatRoughness: 0.1, ...p };
}

export function defaultMaterials(scene: "hero" | "gallery", gloss = scene === "hero" ? 0.55 : 0.45): MaterialSet {
  return {
    // 회반죽 벽 · 무광 천장: 거친 유전체
    wall: material({ roughness: 0.92 }),
    ceiling: material({ roughness: 0.95 }),
    // 원목 마루 + 우레탄 도장(Clear Coat). 히어로는 짙은 원목에 광택이 조금 더 있다
    floor: scene === "hero" ? material({ roughness: 0.55, clearCoat: 1, clearCoatRoughness: 0.08 }) : material({ roughness: 0.6, clearCoat: 1, clearCoatRoughness: 0.1 }),
    // 유화 물감층 + 바니시(Clear Coat)
    canvas: material({ roughness: roughnessFromGloss(gloss), clearCoat: 0.6, clearCoatRoughness: 0.25 }),
  };
}

export interface CameraSettings {
  fov: number; // 수직 FOV(도)
  moveSpeed: number; // m/s
  lookSpeed: number; // 도/px
  /** 기본 시점 — 전시실: 카메라 위치 / 아틀리에(히어로): 회전 중심 */
  position: float3;
  yaw: number; // 도 (0 = +z)
  pitch: number; // 도 (아래가 +)
  /** 아틀리에 전용: 회전 중심 → 카메라 거리 (m). 작품 크기 맞춤이 켜져 있으면 기준 작품(90 × 90cm) 거리 */
  distance: number;
  /** 아틀리에 전용: 기본 시점 거리를 걸린 작품 크기·화면 비율에 맞춘다 (없으면 켬) */
  fitArtwork?: boolean;
}

export interface SceneSettings {
  lights: LightSettings[];
  shadows: ShadowQuality;
  reflection: ReflectionSettings;
  ssao: SsaoSettings;
  render: RenderSettings;
  camera: CameraSettings;
  materials: MaterialSet;
  /** 관람(전시실 전용): 모아보기 기억 기간 · 강사용 디버그 패널 */
  tour: TourSettings;
}

export type DurationUnit = "minute" | "hour" | "day";
export const DURATION_UNITS: [DurationUnit, string][] = [
  ["minute", "분"],
  ["hour", "시간"],
  ["day", "일"],
];
const UNIT_MS: Record<DurationUnit, number> = { minute: 60_000, hour: 3_600_000, day: 86_400_000 };

export interface TourSettings {
  /** 모아보기(9점 감상 → 그리드 공개) 성공을 이 브라우저에 기억하는 기간. 0 = 기억하지 않음 */
  rememberValue: number;
  rememberUnit: DurationUnit;
  /** 강사로 로그인했을 때만 전시실에 디버그 패널(그리드 보기 · 기록 지우기) 표시 */
  debugPanel: boolean;
  /** 모아보기/처음 위치 패널 배경 불투명도 0..1 (글자·버튼은 그대로) */
  panelOpacity: number;
}

export function defaultTour(): TourSettings {
  return { rememberValue: 24, rememberUnit: "hour", debugPanel: false, panelOpacity: 0.7 };
}

/** 기억 기간(ms). 0 이하 = 기억하지 않음 */
export function rememberMs(t: TourSettings | undefined): number {
  if (!t || !(t.rememberValue > 0)) return 0;
  return t.rememberValue * UNIT_MS[t.rememberUnit];
}

export interface SiteSettings {
  version: number;
  hero: SceneSettings;
  gallery: SceneSettings;
}

export const SETTINGS_VERSION = 13;

/** 빛이 진행하는 방향: Unity 오일러 (pitch, yaw) → forward. EulerZXY(x, y, 0) * (0,0,1) 와 같다 */
export function dirFromRotation(r: { x: number; y: number }): float3 {
  const p = r.x * DEG;
  const y = r.y * DEG;
  return [Math.cos(p) * Math.sin(y), -Math.sin(p), Math.cos(p) * Math.cos(y)];
}

/** from → to 를 바라보는 회전(도) */
export function aimRotation(from: float3, to: float3): { x: number; y: number } {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len = Math.hypot(d[0], d[1], d[2]) || 1;
  const pitch = Math.asin(Math.max(-1, Math.min(1, -d[1] / len)));
  const yaw = Math.atan2(d[0] / len, d[2] / len);
  return { x: Math.round((pitch / DEG) * 10) / 10, y: Math.round((yaw / DEG) * 10) / 10 };
}

function baseLight(partial: Partial<LightSettings> & Pick<LightSettings, "id" | "name" | "kind">): LightSettings {
  return {
    enabled: true,
    color: "#ffffff",
    useTemperature: true,
    temperature: 3400,
    intensity: 2,
    position: [0, 0, 0],
    rotation: { x: 50, y: 0 },
    range: 6,
    spotAngle: 46,
    innerSpotAngle: 26,
    shadowType: "soft",
    shadowStrength: 0.92,
    bias: 1,
    normalBias: 1.5,
    nearPlane: 0.1,
    softness: 0.3,
    ...partial,
  };
}

function defaultGalleryLights(): LightSettings[] {
  const { width, height, length } = GALLERY;
  const lights: LightSettings[] = Array.from({ length: ARTWORK_COUNT }, (_, i) => {
    const c = paintingCenter(i);
    // 천장 레일(작품이 걸린 왼쪽 벽 쪽)에서 작품 중심을 약 30° 각도로 비추는 미술관 표준 배치
    const pos: float3 = [-width / 2 + 1.25, height - 0.08, c[2] - 0.35];
    return baseLight({
      id: `spot-${i + 1}`,
      name: `작품 조명 ${i + 1}`,
      kind: "spot",
      position: pos,
      rotation: aimRotation(pos, [c[0], c[1] - 0.05, c[2]]),
      intensity: 2.3,
      range: 4.6,
      spotAngle: 44,
      innerSpotAngle: 24,
      temperature: 3300,
    });
  });
  // 끝 벽 3x3 그리드 조명 (모든 작품을 본 뒤 켜진다)
  const gridY = GALLERY.gridCenterY;
  for (const [k, x] of [-1.05, 0, 1.05].entries()) {
    const pos: float3 = [x, height - 0.08, length - 1.7];
    lights.push(
      baseLight({
        id: `grid-${k + 1}`,
        name: `그리드 조명 ${k + 1}`,
        kind: "spot",
        position: pos,
        rotation: aimRotation(pos, [x * 0.9, gridY, length]),
        intensity: 2.0,
        range: 4.8,
        spotAngle: 50,
        innerSpotAngle: 28,
        temperature: 3500,
        revealOnly: true,
      }),
    );
  }
  // 복도 전체 은은한 채움광 (그림자 없음)
  lights.push(
    baseLight({
      id: "fill",
      name: "복도 채움광",
      kind: "directional",
      rotation: { x: 70, y: -30 },
      intensity: 0.05,
      temperature: 4800,
      shadowType: "none",
    }),
  );
  return lights;
}

export function defaultGallerySettings(): SceneSettings {
  return {
    lights: defaultGalleryLights(),
    shadows: { resolution: 1024, pcfSamples: 16 },
    reflection: {
      enabled: true,
      strength: 0.4,
      resolutionScale: 1,
      blurRadius: 1,
      fresnel: 0.5,
      fade: 0.45,
      distortion: 0.0006,
    },
    ssao: {
      enabled: true,
      radius: 0.3,
      intensity: 2.6,
      samples: 16,
      bias: 0.03,
      blurRadius: 6,
      resolutionScale: 0.5,
      directInfluence: 0.6,
      debugView: false,
    },
    render: {
      quality: "auto",
      msaa: 4,
      renderScale: 1,
      wireframe: "off",
      exposure: 1.05,
      ambient: 0.16,
      emissive: 6,
      showGizmos: false,
      vignette: 0.35,
      pbr: false,
      heightScale: 3.2,
      microShadow: false,
      aoStrength: 0.6,
      showFps: false,
      culling: true,
    },
    camera: { fov: 50, moveSpeed: 2.2, lookSpeed: 0.18, position: [0, GALLERY.eyeY, GALLERY.startZ], yaw: 0, pitch: 0, distance: 0 },
    materials: defaultMaterials("gallery"),
    tour: defaultTour(),
  };
}

/**
 * 히어로 Point · Spot (처음엔 꺼짐 — 관리자가 켜기 전까지 화면은 그대로).
 * Point: 왼쪽 위에서 따뜻한 빛 · Spot: 오른쪽 위에서 작품을 향함
 */
export function heroOrbitLights(): LightSettings[] {
  const pointOrbit: LightOrbit = { radius: 1.2, theta: 45, phi: -55 };
  const spotOrbit: LightOrbit = { radius: 1.7, theta: 38, phi: 35, axis: { theta: 0, phi: 0 } };
  const spotPos = orbitPosition(spotOrbit);
  const spotRot = aimRotation(spotPos, ORBIT_ORIGIN);
  return [
    baseLight({
      id: "hero-point",
      name: "Point Light",
      kind: "point",
      enabled: false,
      color: "#ffffff",
      useTemperature: true,
      temperature: 3200,
      intensity: 1.5,
      range: 4,
      orbit: pointOrbit,
      position: orbitPosition(pointOrbit),
      shadowType: "soft",
      shadowStrength: 0.9,
      nearPlane: 0.05,
      softness: 0.35,
      shadowResolution: 1024,
      animation: defaultOrbitAnimation("point", pointOrbit, { x: 0, y: 0 }, 40),
    }),
    baseLight({
      id: "hero-spot",
      name: "Spot Light",
      kind: "spot",
      enabled: false,
      color: "#ffffff",
      useTemperature: true,
      temperature: 4300,
      intensity: 3,
      range: 4,
      spotAngle: 40,
      innerSpotAngle: 24,
      orbit: spotOrbit,
      aim: true,
      position: spotPos,
      rotation: spotRot,
      shadowType: "soft",
      shadowStrength: 0.95,
      nearPlane: 0.1,
      softness: 0.25,
      shadowResolution: 2048,
      animation: defaultOrbitAnimation("spot", spotOrbit, spotRot, 40),
    }),
  ];
}

/** def 에 있는데 cur 에 없는 조명(id 기준)을 뒤에 채운다 — 새 조명이 생긴 뒤의 예전 저장값 · 프리셋 */
export function fillMissingLights(cur: SceneSettings, def: SceneSettings): SceneSettings {
  const missing = def.lights.filter((d) => !cur.lights.some((l) => l.id === d.id));
  return missing.length ? { ...cur, lights: [...cur.lights, ...missing] } : cur;
}

export function defaultHeroSettings(): SceneSettings {
  return {
    lights: [
      baseLight({
        id: "sun",
        name: "Directional Light",
        kind: "directional",
        color: "#fff1dc",
        useTemperature: false,
        temperature: 5200,
        intensity: 1.55,
        // 왼쪽 위에서 비스듬히 스치는 레이킹 라이트 → 물감 결 강조
        rotation: { x: 48, y: 72 },
        shadowType: "soft",
        shadowStrength: 1,
        softness: 0.2,
        animation: defaultAnimation({ x: 48, y: 72 }),
      }),
      ...heroOrbitLights(),
    ],
    shadows: { resolution: 2048, pcfSamples: 16 },
    reflection: {
      enabled: true,
      strength: 0.55,
      resolutionScale: 1,
      blurRadius: 1.5,
      fresnel: 0.45,
      fade: 0.55,
      distortion: 0.0006,
    },
    ssao: {
      enabled: false,
      radius: 0.25,
      intensity: 1.2,
      samples: 16,
      bias: 0.01,
      blurRadius: 3,
      resolutionScale: 0.5,
      directInfluence: 0.2,
      debugView: false,
    },
    render: {
      quality: "auto",
      msaa: 4,
      renderScale: 1,
      wireframe: "off",
      exposure: 1.0,
      ambient: 0.22,
      emissive: 0,
      showGizmos: false,
      vignette: 0.45,
      pbr: false,
      heightScale: 3.2,
      microShadow: true,
      aoStrength: 0.65,
      showFps: false,
      culling: true,
    },
    // 왼손 좌표계라 <참고1>의 yaw 14° 는 -14°
    camera: { fov: 38, moveSpeed: 1, lookSpeed: 0.25, position: [HERO_TARGET[0], HERO_TARGET[1], HERO_TARGET[2]], yaw: -14, pitch: 4, distance: 1.75 },
    materials: defaultMaterials("hero"),
    tour: defaultTour(),
  };
}

/** 코드에 정한 초기값 (관리자 「초기값(코드)」) */
export function defaultSettings(): SiteSettings {
  return { version: SETTINGS_VERSION, hero: defaultHeroSettings(), gallery: defaultGallerySettings() };
}

/** 「배포 기본」 프리셋이 적용된 값 — 이 브라우저에 저장된 설정이 없을 때 쓴다 (presets.ts) */
export function publishedSettings(): SiteSettings {
  return {
    version: SETTINGS_VERSION,
    hero: publishedScene("hero", defaultHeroSettings()),
    gallery: publishedScene("gallery", defaultGallerySettings()),
  };
}

/**
 * v4 → v5: 관리자가 저장한 다른 값은 유지하고 이번 변경분만 갱신
 *  - 전시실 작품 조명: 작품이 왼쪽 벽으로 옮겨졌으므로 위치·방향만 새 기본값
 *  - 반사: 고해상도 기본값(해상도·블러·일렁임)
 *  - SSAO 반경 0.3
 */
function migrateV4(s: SiteSettings): SiteSettings {
  const d = defaultSettings();
  const refl = (cur: ReflectionSettings, def: ReflectionSettings): ReflectionSettings => ({
    ...cur,
    resolutionScale: def.resolutionScale,
    blurRadius: def.blurRadius,
    distortion: def.distortion,
  });
  const lights = s.gallery.lights.map((l) => {
    const def = d.gallery.lights.find((x) => x.id === l.id);
    return def && l.id.startsWith("spot-") ? { ...l, position: def.position, rotation: def.rotation } : l;
  });
  return {
    version: 5,
    hero: { ...s.hero, reflection: refl(s.hero.reflection, d.hero.reflection) },
    gallery: {
      ...s.gallery,
      lights,
      reflection: refl(s.gallery.reflection, d.gallery.reflection),
      ssao: { ...s.gallery.ssao, radius: d.gallery.ssao.radius },
    },
  };
}

/**
 * v5 → v6: 기본 시점(위치·회전·거리)과 fps 표시 항목 추가. 저장된 다른 값(FOV 포함)은 그대로.
 */
function migrateV5(s: SiteSettings): SiteSettings {
  const d = defaultSettings();
  const fill = (cur: SceneSettings, def: SceneSettings): SceneSettings => ({
    ...cur,
    render: { ...def.render, ...cur.render, showFps: cur.render.showFps ?? false },
    camera: { ...def.camera, ...cur.camera },
  });
  return { version: 6, hero: fill(s.hero, d.hero), gallery: fill(s.gallery, d.gallery) };
}

/**
 * v6 → v7: PBR 토글(기본 꺼짐)과 재질(벽·천장·바닥·캔버스) 추가.
 * 이전 Gloss 는 캔버스 roughness 로 옮긴다 (같은 식이라 PBR 꺼짐 화면은 그대로).
 */
function migrateV6(s: SiteSettings): SiteSettings {
  const fill = (cur: SceneSettings, scene: "hero" | "gallery"): SceneSettings => {
    const { gloss, ...render } = cur.render as RenderSettings & { gloss?: number };
    return { ...cur, render: { ...render, pbr: false }, materials: cur.materials ?? defaultMaterials(scene, gloss) };
  };
  return { version: 7, hero: fill(s.hero, "hero"), gallery: fill(s.gallery, "gallery") };
}

/** v7 → v8 → v9: 관람 설정(모아보기 기억 기간 · 디버그 패널 · 패널 불투명도) 추가. 없는 항목만 기본값으로 채운다 */
function migrateV7(s: SiteSettings): SiteSettings {
  const fill = (cur: SceneSettings): SceneSettings => ({ ...cur, tour: { ...defaultTour(), ...cur.tour } });
  return { version: 9, hero: fill(s.hero), gallery: fill(s.gallery) };
}

/**
 * v9 → v10: Directional 「Auto Rotate」(도/초) → 회전 스플라인 애니메이션.
 * 0 이 아니던 값은 같은 속도의 「한 바퀴 회전」 곡선(켜짐)으로, 0 이면 기본 곡선(꺼짐). 다른 값은 그대로.
 */
function migrateV9(s: SiteSettings): SiteSettings {
  const fill = (cur: SceneSettings): SceneSettings => ({ ...cur, lights: cur.lights.map((l) => migrateLightAnimation(l)) });
  return { version: 10, hero: fill(s.hero), gallery: fill(s.gallery) };
}

/** v10 → v11: 히어로 Point · Spot 조명 추가 (꺼짐). 다른 값은 그대로 */
function migrateV10(s: SiteSettings): SiteSettings {
  return { version: 11, hero: fillMissingLights(s.hero, defaultHeroSettings()), gallery: s.gallery };
}

/**
 * v11 → v12: Spot 구좌표에 기준 축(axis, (0,0,0) = 지금과 같은 정면 축) 추가,
 * Spot Range 곡선 → Spot Angle 곡선(지금 각도에 고정 · 꺼짐). Range 는 고정값으로 남는다
 */
function migrateV11(s: SiteSettings): SiteSettings {
  const fixLight = (l: LightSettings): LightSettings => {
    if (l.kind !== "spot") return l;
    const next: LightSettings = { ...l };
    if (l.orbit && !l.orbit.axis) next.orbit = { ...l.orbit, axis: [0, 0, 0] as unknown as OrbitAxis };
    if (l.animation) {
      const { range: _range, ...rest } = l.animation as LightAnimation & { range?: unknown };
      void _range;
      next.animation = rest.angle ? rest : { ...rest, angle: holdCurve(l.spotAngle) };
    }
    return next;
  };
  const fill = (cur: SceneSettings): SceneSettings => ({ ...cur, lights: cur.lights.map(fixLight) });
  return { version: 12, hero: fill(s.hero), gallery: fill(s.gallery) };
}

/** v12 → v13: Spot 임의 축 X·Y·Z 입력값 → 같은 방향의 θ · φ (X·Y·Z 는 저장하지 않음 — 표시만) */
function migrateV12(s: SiteSettings): SiteSettings {
  const fixLight = (l: LightSettings): LightSettings => {
    const ax = l.orbit?.axis as unknown;
    if (!l.orbit || !Array.isArray(ax)) return l;
    return { ...l, orbit: { ...l.orbit, axis: axisFromVector(ax as float3) } };
  };
  const fill = (cur: SceneSettings): SceneSettings => ({ ...cur, lights: cur.lights.map(fixLight) });
  return { version: SETTINGS_VERSION, hero: fill(s.hero), gallery: fill(s.gallery) };
}

// ── 스토어 ───────────────────────────────────────────────────
type Listener = (s: SiteSettings) => void;
const STORAGE_KEY = "atelier.settings";

export type SaveResult = { ok: true } | { ok: false; error: string };

/** 저장된 JSON → 현재 버전 (예전 버전은 단계별로 변환). 알 수 없는 값이면 null */
function parseStored(raw: unknown): SiteSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as SiteSettings;
  if (parsed.version === 4) return migrateV12(migrateV11(migrateV10(migrateV9(migrateV7(migrateV6(migrateV5(migrateV4(parsed))))))));
  if (parsed.version === 5) return migrateV12(migrateV11(migrateV10(migrateV9(migrateV7(migrateV6(migrateV5(parsed)))))));
  if (parsed.version === 6) return migrateV12(migrateV11(migrateV10(migrateV9(migrateV7(migrateV6(parsed))))));
  if (parsed.version === 7 || parsed.version === 8) return migrateV12(migrateV11(migrateV10(migrateV9(migrateV7(parsed)))));
  if (parsed.version === 9) return migrateV12(migrateV11(migrateV10(migrateV9(parsed))));
  if (parsed.version === 10) return migrateV12(migrateV11(migrateV10(parsed)));
  if (parsed.version === 11) return migrateV12(migrateV11(parsed));
  if (parsed.version === 12) return migrateV12(parsed);
  return parsed.version === SETTINGS_VERSION ? parsed : null;
}

class SettingsStore {
  private state: SiteSettings = publishedSettings();
  /** 마지막으로 저장(또는 서버에서 받은) 값 — 「되돌리기」용 */
  private savedState: SiteSettings = this.state;
  private hydrated = false;
  private listeners = new Set<Listener>();
  private loaded = false;
  /** 마지막으로 저장(또는 불러온) 값 — 저장 안 된 변경 표시용 */
  private saved: Record<"hero" | "gallery", string> = { hero: "", gallery: "" };
  private dirtyCache: { state: SiteSettings | null; value: { hero: boolean; gallery: boolean } } = { state: null, value: { hero: false, gallery: false } };

  get(): SiteSettings {
    this.ensureLoaded();
    return this.state;
  }

  set(next: SiteSettings) {
    this.state = next;
    this.listeners.forEach((l) => l(next));
  }

  update(scene: "hero" | "gallery", fn: (s: SceneSettings) => SceneSettings) {
    const cur = this.get();
    this.set({ ...cur, [scene]: fn(cur[scene]) });
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /**
   * 서버가 넘겨준 DB 값으로 시작한다 (Supabase 모드). 브라우저에서는 처음 한 번만 —
   * 이후 페이지 이동 때는 이미 가진 값(관리자가 방금 저장·편집한 값 포함)을 유지한다.
   * 서버 렌더링에서도 같은 값을 써야 화면이 어긋나지 않으므로 서버에서는 매번 넣는다.
   */
  hydrate(remote: unknown) {
    if (!supabaseConfigured) return;
    const onServer = typeof window === "undefined";
    if (!onServer && this.hydrated) return;
    this.state = parseStored(remote) ?? publishedSettings();
    this.hydrated = !onServer;
    this.loaded = !onServer;
    this.markSaved();
  }

  /** 관리자가 '저장'을 누를 때 */
  async save(): Promise<SaveResult> {
    if (typeof window === "undefined") return { ok: false, error: "브라우저에서만 저장할 수 있어요." };
    const snapshot = this.state;
    if (supabaseConfigured) {
      const { saveSceneSettings } = await import("@/app/admin/actions");
      const r = await saveSceneSettings(snapshot);
      if (!r.ok) return { ok: false, error: r.error };
      reportRemote(r.remote);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    }
    this.markSaved(snapshot);
    this.listeners.forEach((l) => l(this.state));
    return { ok: true };
  }

  private markSaved(st: SiteSettings = this.state) {
    this.savedState = st;
    this.saved = { hero: stable(st.hero), gallery: stable(st.gallery) };
    this.dirtyCache.state = null;
  }

  /** 저장한 값과 다른지 (장면별). 상태가 바뀔 때만 다시 비교한다 */
  dirty(): { hero: boolean; gallery: boolean } {
    const st = this.get();
    if (this.dirtyCache.state !== st) {
      this.dirtyCache = {
        state: st,
        // 키 순서와 무관하게 비교 (프리셋을 불러오면 키 순서가 바뀔 수 있다)
        value: { hero: stable(st.hero) !== this.saved.hero, gallery: stable(st.gallery) !== this.saved.gallery },
      };
    }
    return this.dirtyCache.value;
  }

  /** 저장된 값으로 되돌리기 */
  reload() {
    if (supabaseConfigured) {
      this.state = this.savedState;
      this.markSaved();
      this.set(this.state);
      return;
    }
    this.loaded = false;
    this.state = this.readStored() ?? publishedSettings();
    this.markSaved();
    this.loaded = true;
    this.set(this.state);
  }

  /** 코드 초기값으로 (FPS 표시 · 디버그 패널 같은 개인 항목은 그대로) */
  reset(scene: "hero" | "gallery") {
    const cur = this.get()[scene];
    const d = defaultSettings()[scene];
    this.update(scene, () => ({
      ...d,
      render: { ...d.render, showFps: cur.render.showFps },
      tour: { ...d.tour, debugPanel: cur.tour.debugPanel },
    }));
  }

  private readStored(): SiteSettings | null {
    if (typeof window === "undefined" || supabaseConfigured) return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? parseStored(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  private ensureLoaded() {
    if (this.loaded || typeof window === "undefined") return;
    this.loaded = true;
    // Supabase 모드: 값은 서버가 hydrate 로 넣어 준다 (없으면 ★ 프리셋 → 코드 초기값)
    if (supabaseConfigured) {
      this.markSaved();
      return;
    }
    const stored = this.readStored();
    if (stored) this.state = stored;
    this.markSaved();
    // 다른 탭(관리자 페이지)에서 저장하면 즉시 반영
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY) {
        const s = this.readStored();
        if (s) {
          this.state = s;
          this.markSaved();
          this.set(s);
        }
      }
    });
  }
}

// 한 페이지에 스토어는 하나: 개발 중 프리셋 JSON 저장으로 이 모듈이 다시 실행돼도(HMR) 같은 인스턴스를 쓴다
const g = globalThis as { __atelierSettingsStore?: SettingsStore };
// 개발 서버는 코드를 고쳐도 프로세스를 유지하므로 globalThis 에 남은 '예전 클래스'의 인스턴스가 재사용된다.
// → 새 메서드(예: hydrate)가 없어 "is not a function" 오류. 값·구독자는 그대로 두고 새 클래스로 갈아 끼운다.
if (g.__atelierSettingsStore && Object.getPrototypeOf(g.__atelierSettingsStore) !== SettingsStore.prototype) {
  const old = g.__atelierSettingsStore as unknown as Record<string, unknown>;
  Object.setPrototypeOf(old, SettingsStore.prototype);
  old.savedState ??= old.state; // 예전 인스턴스에 없던 필드
  old.hydrated ??= false;
}
export const settingsStore = (g.__atelierSettingsStore ??= new SettingsStore());

// ── 색 변환 ──
function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function hexToLinear(hex: string): float3 {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
  return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
}

/** 색온도(K) → 선형 RGB (Tanner Helland 근사, 최대 성분 1) */
export function kelvinToLinear(kelvin: number): float3 {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const lin = [r, g, b].map((v) => srgbToLinear(Math.min(255, Math.max(0, v)) / 255));
  const m = Math.max(lin[0], lin[1], lin[2]) || 1;
  return [lin[0] / m, lin[1] / m, lin[2] / m];
}

export function lightColor(l: LightSettings): float3 {
  const c = hexToLinear(l.color);
  if (!l.useTemperature) return c;
  const k = kelvinToLinear(l.temperature);
  return [c[0] * k[0], c[1] * k[1], c[2] * k[2]];
}

export function cssColorOfLight(l: LightSettings): string {
  const c = lightColor(l);
  const toS = (v: number) => {
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, s)) * 255);
  };
  return `rgb(${toS(c[0])}, ${toS(c[1])}, ${toS(c[2])})`;
}
