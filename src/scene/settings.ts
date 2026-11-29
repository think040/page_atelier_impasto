// 조명 / 그림자 / 반사 / 렌더 설정 (Unity Light · Quality 인스펙터 구조를 따름)
// 관리자 페이지에서 수정하고, 히어로·전시실 렌더러가 구독한다.
// 1단계: localStorage 저장. 3단계에서 Supabase(site_settings 테이블)로 교체.

import type { float3 } from "@/math/types";
import { ARTWORK_COUNT } from "./artworks";
import { GALLERY, HERO_TARGET, paintingCenter } from "./layout";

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
  /** Directional: yaw 자동 회전 (도/초) */
  autoRotate: number;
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
  // 히어로 임파스토
  gloss: number;
  heightScale: number; // mm
  microShadow: boolean;
  aoStrength: number;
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

export interface CameraSettings {
  fov: number; // 수직 FOV(도)
  moveSpeed: number; // m/s
  lookSpeed: number; // 도/px
  /** 기본 시점 — 전시실: 카메라 위치 / 아틀리에(히어로): 회전 중심 */
  position: float3;
  yaw: number; // 도 (0 = +z)
  pitch: number; // 도 (아래가 +)
  /** 아틀리에 전용: 회전 중심 → 카메라 거리 (m) */
  distance: number;
}

export interface SceneSettings {
  lights: LightSettings[];
  shadows: ShadowQuality;
  reflection: ReflectionSettings;
  ssao: SsaoSettings;
  render: RenderSettings;
  camera: CameraSettings;
}

export interface SiteSettings {
  version: number;
  hero: SceneSettings;
  gallery: SceneSettings;
}

export const SETTINGS_VERSION = 6;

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
    autoRotate: 0,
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
      gloss: 0.45,
      heightScale: 3.2,
      microShadow: false,
      aoStrength: 0.6,
      showFps: false,
      culling: true,
    },
    camera: { fov: 50, moveSpeed: 2.2, lookSpeed: 0.18, position: [0, GALLERY.eyeY, GALLERY.startZ], yaw: 0, pitch: 0, distance: 0 },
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
      gloss: 0.55,
      heightScale: 3.2,
      microShadow: true,
      aoStrength: 0.65,
      showFps: false,
      culling: true,
    },
    // 왼손 좌표계라 <참고1>의 yaw 14° 는 -14°
    camera: { fov: 38, moveSpeed: 1, lookSpeed: 0.25, position: [HERO_TARGET[0], HERO_TARGET[1], HERO_TARGET[2]], yaw: -14, pitch: 4, distance: 1.75 },
  };
}

export function defaultSettings(): SiteSettings {
  return { version: SETTINGS_VERSION, hero: defaultHeroSettings(), gallery: defaultGallerySettings() };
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
  return { version: SETTINGS_VERSION, hero: fill(s.hero, d.hero), gallery: fill(s.gallery, d.gallery) };
}

// ── 스토어 ───────────────────────────────────────────────────
type Listener = (s: SiteSettings) => void;
const STORAGE_KEY = "atelier.settings";

class SettingsStore {
  private state: SiteSettings = defaultSettings();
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

  /** 관리자가 '저장'을 누를 때 */
  save() {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    this.markSaved();
    this.listeners.forEach((l) => l(this.state));
  }

  private markSaved() {
    this.saved = { hero: JSON.stringify(this.state.hero), gallery: JSON.stringify(this.state.gallery) };
    this.dirtyCache.state = null;
  }

  /** 저장한 값과 다른지 (장면별). 상태가 바뀔 때만 다시 비교한다 */
  dirty(): { hero: boolean; gallery: boolean } {
    const st = this.get();
    if (this.dirtyCache.state !== st) {
      this.dirtyCache = {
        state: st,
        value: { hero: JSON.stringify(st.hero) !== this.saved.hero, gallery: JSON.stringify(st.gallery) !== this.saved.gallery },
      };
    }
    return this.dirtyCache.value;
  }

  /** 저장된 값으로 되돌리기 */
  reload() {
    this.loaded = false;
    this.state = this.readStored() ?? defaultSettings();
    this.markSaved();
    this.loaded = true;
    this.set(this.state);
  }

  reset(scene: "hero" | "gallery") {
    const d = defaultSettings();
    this.set({ ...this.get(), [scene]: d[scene] });
  }

  private readStored(): SiteSettings | null {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SiteSettings;
      if (parsed.version === 4) return migrateV5(migrateV4(parsed));
      if (parsed.version === 5) return migrateV5(parsed);
      return parsed.version === SETTINGS_VERSION ? parsed : null;
    } catch {
      return null;
    }
  }

  private ensureLoaded() {
    if (this.loaded || typeof window === "undefined") return;
    this.loaded = true;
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

export const settingsStore = new SettingsStore();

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
