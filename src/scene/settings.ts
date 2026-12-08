// 조명 / 그림자 / 반사 / 렌더 설정 (Unity Light · Quality 인스펙터 구조를 따름)
// 관리자 페이지에서 수정하고, 히어로·전시실 렌더러가 구독한다.
// 저장: Supabase 연결 시 site_settings('scene') — 모든 방문자에게 적용. 목업 모드는 이 브라우저 localStorage.
// 값 순서: 관리자가 저장한 값 → 「배포 기본」(★) 프리셋 → 코드 초기값.

import type { float3 } from "@/math/types";
import { ARTWORK_COUNT } from "./artworks";
import { GALLERY, HERO_TARGET, paintingCenter } from "./layout";
import { supabaseConfigured } from "@/lib/env/public";
import { publishedScene, stable } from "./presets";
import { defaultAnimation, migrateLightAnimation, type LightAnimation } from "./lightCurve";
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
  kind: "directional" | "spot";
  enabled: boolean;
  color: string; // sRGB hex
  useTemperature: boolean;
  temperature: number; // K
  intensity: number;
  position: float3; // spot 전용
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
  /** Directional: 회전 스플라인 애니메이션 (Rotation X · Y 곡선, 절대 각도). 켜져 있으면 rotation 대신 곡선 값 */
  animation?: LightAnimation;
}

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

export const SETTINGS_VERSION = 10;

const DEG = Math.PI / 180;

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
  if (parsed.version === 4) return migrateV9(migrateV7(migrateV6(migrateV5(migrateV4(parsed)))));
  if (parsed.version === 5) return migrateV9(migrateV7(migrateV6(migrateV5(parsed))));
  if (parsed.version === 6) return migrateV9(migrateV7(migrateV6(parsed)));
  if (parsed.version === 7 || parsed.version === 8) return migrateV9(migrateV7(parsed));
  if (parsed.version === 9) return migrateV9(parsed);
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
