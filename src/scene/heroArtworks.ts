// 아틀리에(히어로) 작품 목록 · 재생 목록 (관리자 › 렌더링 › 아틀리에 › Artworks)
//  - 작품 = Color 이미지 + Height(하이트맵) 이미지 한 쌍 + 제목·연도·재료 + 긴 변 길이(cm). 비율은 Color 사진을 따른다
//  - 재생 목록: 목록에서 고른 작품들의 순서. 첫 작품 = 대표 작품(방문자가 처음 보는 작품 · 「빛」 섹션 사진)
//  - 자동 전환: 주기(초)마다 다음 작품으로 (차례대로 / 무작위). 방문자 화면에서 히어로가 보일 때만 시간을 센다
//  - 저장: Supabase 연결 시 site_settings('hero.artworks') — 입력이 멈추고 0.7초 뒤 자동 저장(렌더링 「저장」 버튼과 별개).
//          사진은 Storage(site-images/hero). 목업 모드는 이 브라우저 localStorage.
//  - 서버가 넘겨준 값으로 시작(hydrate): 서버 렌더에서는 매번, 브라우저에서는 처음 한 번.

import { supabaseConfigured } from "@/lib/env/public";
import { HERO_ARTWORK } from "./artworks";
import { CANVAS, HERO } from "./layout";
import { stable } from "./presets";
import { parsePaintOverride, type PaintOverride } from "./paintSurface";
import { reportRemote } from "@/data/remoteSync";

export interface HeroArtwork {
  id: string;
  title: string;
  year: number;
  medium: string;
  /** Color 이미지 주소 (WebP) */
  color: string;
  /** Height(하이트맵) 이미지 주소 (무손실 WebP, 회색조) */
  height: string;
  /** 사진 가로 / 세로 */
  aspect: number;
  /** 긴 변 실제 길이 (cm). 짧은 변은 비율대로 */
  longCm: number;
  /** Paint Surface 작품별 값 (들어 있는 항목만 Settings 값을 덮음, 「기본값 따름」 항목은 없음) — paintSurface.ts */
  paint?: PaintOverride;
  /** 작품 설명 (히어로 「작품 설명」 카드). 여러 줄 */
  description?: string;
  /** 원작 표기 — 예: 빈센트 반 고흐, 「별이 빛나는 밤」, 1889 */
  credit?: string;
  /** 출처 링크 (http · https) */
  sourceUrl?: string;
  /** 코드에 들어 있는 기본 작품 (사진 파일을 지우지 않는다) */
  builtIn?: boolean;
}

export type HeroOrder = "sequence" | "shuffle";

export interface HeroGallery {
  version: 1;
  items: HeroArtwork[];
  /** 재생 목록 (작품 id 순서). 첫 작품 = 대표 작품 */
  playlist: string[];
  autoplay: boolean;
  /** 전환 주기 (초) */
  intervalSec: number;
  order: HeroOrder;
  /** 히어로 재생 컨트롤(Play 버튼 — PC · 모바일 3D 조작 중) 표시 — 켜면 순서는 「차례대로」 (무작위면 늘 끔). 없음 = 끔 */
  player?: boolean;
  /** 히어로에 「작품 설명」 버튼 표시 (없음 = 켬) */
  showInfo?: boolean;
  /** 홈 위쪽 사이트 안내 배너 표시 (없음 = 켬) */
  showNotice?: boolean;
}

/** 긴 변 범위 (cm) — 180cm 여도 아래 끝이 바닥에서 55cm 위 (중심 1.45m) */
export const HERO_LONG_CM: [number, number] = [30, 180];
/** 자동 전환 최소 주기 (초) — 전환마다 방문자가 작품 사진(1~3MB)을 받으므로 */
export const HERO_MIN_INTERVAL = 10;
export const HERO_MAX_ITEMS = 24;
/** 작품 설명 · 원작 표기 · 출처 링크 최대 길이 */
export const HERO_INFO_MAX = { description: 1200, credit: 160, sourceUrl: 500 } as const;

/** 출처 링크로 쓸 수 있는 주소인가 (http · https 만) */
export function isSourceUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** 모든 작품 설명 아래에 붙는 안내 (작품마다 따로 적지 않는다) */
/** 사이트 안내 배너를 본 시각 (이 브라우저 localStorage) — 7일 동안 다시 안 나옴 */
export const SITE_NOTICE_KEY = "atelier.siteNoticeSeenAt";

/** 이 브라우저에서 배너를 다시 보이게 (관리자 「배너 다시 보기」) */
export function resetSiteNotice(): void {
  try {
    localStorage.removeItem(SITE_NOTICE_KEY);
  } catch {
    /* 저장소를 못 쓰면 원래 매번 보임 */
  }
}

export const ARTWORK_NOTICE =
  "이 작품은 실존하지 않는 가상 공방의 샘플 홈페이지에 전시용으로만 쓰였으며, 어떠한 형태의 상업적 목적으로도 사용되지 않습니다. 원저작권자께서 동의하지 않으시면 확인 즉시 내리겠습니다.";

export const DEFAULT_HERO_ARTWORK: HeroArtwork = {
  id: "hero-default",
  title: HERO_ARTWORK.title,
  year: HERO_ARTWORK.year,
  medium: HERO_ARTWORK.medium,
  color: HERO_ARTWORK.color,
  height: HERO_ARTWORK.height,
  aspect: 1,
  longCm: Math.round(HERO.paintW * 100),
  builtIn: true,
};

export function defaultHeroGallery(): HeroGallery {
  return { version: 1, items: [{ ...DEFAULT_HERO_ARTWORK }], playlist: [DEFAULT_HERO_ARTWORK.id], autoplay: false, intervalSec: 60, order: "sequence" };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 캔버스 크기 (m): 긴 변 = longCm, 짧은 변 = 비율대로. 베벨보다 작아지지 않게 */
export function heroCanvasSize(a: Pick<HeroArtwork, "aspect" | "longCm">): [number, number] {
  const long = clamp(a.longCm, HERO_LONG_CM[0], HERO_LONG_CM[1]) / 100;
  const aspect = a.aspect > 0 && Number.isFinite(a.aspect) ? a.aspect : 1;
  const min = CANVAS.bevel * 4;
  const w = aspect >= 1 ? long : Math.max(min, long * aspect);
  const h = aspect >= 1 ? Math.max(min, long / aspect) : long;
  return [Math.round(w * 1000) / 1000, Math.round(h * 1000) / 1000];
}

/** 작품 크기 표시 (cm) */
export function heroSizeCm(a: Pick<HeroArtwork, "aspect" | "longCm">): { w: number; h: number } {
  const [w, h] = heroCanvasSize(a);
  return { w: Math.round(w * 1000) / 10, h: Math.round(h * 1000) / 10 };
}

/** 저장된 값 → 현재 형식 (알 수 없는 값은 버리고 기본값으로) */
export function parseHeroGallery(raw: unknown): HeroGallery | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<HeroGallery>;
  if (!Array.isArray(r.items)) return null;
  const items = r.items
    .filter((a): a is HeroArtwork => !!a && typeof a === "object" && typeof a.id === "string" && typeof a.color === "string" && typeof a.height === "string")
    .map((a) => ({
      ...a,
      title: String(a.title ?? ""),
      year: Number(a.year) || new Date().getFullYear(),
      medium: String(a.medium ?? ""),
      aspect: Number(a.aspect) > 0 ? Number(a.aspect) : 1,
      longCm: clamp(Number(a.longCm) || 90, HERO_LONG_CM[0], HERO_LONG_CM[1]),
      paint: parsePaintOverride(a.paint),
      description: typeof a.description === "string" && a.description.trim() ? a.description.slice(0, HERO_INFO_MAX.description) : undefined,
      credit: typeof a.credit === "string" && a.credit.trim() ? a.credit.slice(0, HERO_INFO_MAX.credit) : undefined,
      sourceUrl: typeof a.sourceUrl === "string" && isSourceUrl(a.sourceUrl) ? a.sourceUrl.slice(0, HERO_INFO_MAX.sourceUrl) : undefined,
    }));
  if (!items.length) return null;
  const ids = new Set(items.map((a) => a.id));
  const playlist = (Array.isArray(r.playlist) ? r.playlist : []).filter((id): id is string => typeof id === "string" && ids.has(id));
  return {
    version: 1,
    items,
    playlist: [...new Set(playlist)],
    autoplay: !!r.autoplay,
    intervalSec: Math.max(HERO_MIN_INTERVAL, Math.round(Number(r.intervalSec) || 60)),
    order: r.order === "shuffle" ? "shuffle" : "sequence",
    player: !!r.player && r.order !== "shuffle",
    showInfo: r.showInfo !== false,
    showNotice: r.showNotice !== false,
  };
}

/** 재생 목록의 작품들 (없는 id 는 건너뜀). 비어 있으면 목록 첫 작품 하나 */
export function playlistItems(g: HeroGallery): HeroArtwork[] {
  const byId = new Map(g.items.map((a) => [a.id, a]));
  const list = g.playlist.map((id) => byId.get(id)).filter((a): a is HeroArtwork => !!a);
  return list.length ? list : [g.items[0] ?? DEFAULT_HERO_ARTWORK];
}

/** 대표 작품 = 재생 목록 첫 작품 */
export function featuredArtwork(g: HeroGallery): HeroArtwork {
  return playlistItems(g)[0];
}

export type HeroSaveStatus = { state: "saving" | "saved" } | { state: "error"; message: string };

type Listener = () => void;
const STORAGE_KEY = "atelier.heroArtworks";
const SAVE_DELAY_MS = 700;

class HeroArtworkStore {
  private state: HeroGallery = defaultHeroGallery();
  private hydrated = false;
  private loaded = false;
  private listeners = new Set<Listener>();
  /** 관리자 미리보기에서 「지금 이 작품 보기」로 고른 작품 (저장 안 함) */
  private preview: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private status: HeroSaveStatus | null = null;
  private savedJson = stable(this.state);

  /** 서버가 넘겨준 DB 값으로 시작 (Supabase 모드) */
  hydrate(remote: unknown) {
    if (!supabaseConfigured) return;
    const onServer = typeof window === "undefined";
    if (!onServer && this.hydrated) return;
    this.state = parseHeroGallery(remote) ?? defaultHeroGallery();
    this.savedJson = stable(this.state);
    this.hydrated = !onServer;
    this.loaded = !onServer;
  }

  get(): HeroGallery {
    this.ensureLoaded();
    return this.state;
  }

  private serverDefault: HeroGallery | null = null;
  /**
   * 하이드레이션용 값 (useSyncExternalStore getServerSnapshot) — 서버 HTML 과 같아야 한다.
   * Supabase 모드: 서버가 넘겨준 값(hydrate) 그대로. 목업 모드: 서버는 localStorage 를 모르므로 기본 작품.
   */
  serverSnapshot(): HeroGallery {
    if (supabaseConfigured) return this.state;
    return (this.serverDefault ??= defaultHeroGallery());
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  previewId(): string | null {
    return this.preview;
  }

  /** 관리자 미리보기에 띄울 작품 (null = 대표 작품) */
  setPreview(id: string | null) {
    this.preview = id;
    this.emit();
  }

  /** 지금 미리보기 / 처음 화면에 걸 작품 */
  initial(): HeroArtwork {
    const g = this.get();
    return (this.preview && g.items.find((a) => a.id === this.preview)) || featuredArtwork(g);
  }

  statusOf(): HeroSaveStatus | null {
    return this.status;
  }

  // ── 편집 (자동 저장) ──
  private commit(next: HeroGallery) {
    this.state = next;
    this.emit();
    this.scheduleSave();
  }

  addItem(item: HeroArtwork, addToPlaylist = true) {
    const g = this.get();
    if (g.items.length >= HERO_MAX_ITEMS) throw new Error(`작품은 ${HERO_MAX_ITEMS}점까지 둘 수 있어요.`);
    this.commit({ ...g, items: [...g.items, item], playlist: addToPlaylist ? [...g.playlist, item.id] : g.playlist });
  }

  updateItem(id: string, patch: Partial<Omit<HeroArtwork, "id" | "builtIn">>) {
    const g = this.get();
    this.commit({ ...g, items: g.items.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  }

  /** 목록에서 삭제 (재생 목록에서도 빠짐). 올린 사진 파일도 지운다 — 기본 작품은 삭제 불가 */
  async removeItem(id: string) {
    const g = this.get();
    const item = g.items.find((a) => a.id === id);
    if (!item || item.builtIn) return;
    if (g.items.length <= 1) throw new Error("작품이 하나는 있어야 해요.");
    if (this.preview === id) this.preview = null;
    this.commit({ ...g, items: g.items.filter((a) => a.id !== id), playlist: g.playlist.filter((x) => x !== id) });
    if (supabaseConfigured) {
      const { deleteUploaded } = await import("@/lib/upload");
      await deleteUploaded([item.color, item.height]);
    }
  }

  setPlaylist(ids: string[]) {
    const g = this.get();
    const valid = new Set(g.items.map((a) => a.id));
    const next = { ...g, playlist: [...new Set(ids.filter((id) => valid.has(id)))] };
    // 대표 작품이 바뀌면 미리보기에 걸어 둔 작품(더블클릭 · 「지금 이 작품 보기」)을 풀어 새 대표 작품이 바로 보이게.
    // (안 풀면 미리보기 작품이 계속 걸려 있어 「대표를 바꿨는데 안 바뀐다」 — 미리보기를 걸어 둔 적이 있을 때만 생겨 간헐적으로 보였다)
    if (featuredArtwork(next).id !== featuredArtwork(g).id) this.preview = null;
    this.commit(next);
  }

  togglePlaylist(id: string, on: boolean) {
    const g = this.get();
    const has = g.playlist.includes(id);
    if (on === has) return;
    this.setPlaylist(on ? [...g.playlist, id] : g.playlist.filter((x) => x !== id));
  }

  setPlayback(patch: Partial<Pick<HeroGallery, "autoplay" | "intervalSec" | "order" | "showInfo" | "showNotice" | "player">>) {
    const g = this.get();
    const next = { ...g, ...patch };
    // 재생 컨트롤은 차례대로 전환에서만: 켜면 차례대로, 무작위로 바꾸면 끔
    if (patch.player) next.order = "sequence";
    if (patch.order === "shuffle") next.player = false;
    next.intervalSec = Math.max(HERO_MIN_INTERVAL, Math.round(next.intervalSec));
    this.commit(next);
  }

  // ── 저장 ──
  private scheduleSave() {
    if (typeof window === "undefined") return;
    if (this.timer) clearTimeout(this.timer);
    this.status = { state: "saving" };
    this.timer = setTimeout(() => void this.saveNow(), SAVE_DELAY_MS);
  }

  private async saveNow() {
    this.timer = null;
    const snapshot = this.state;
    const json = stable(snapshot);
    if (json === this.savedJson) {
      this.status = { state: "saved" };
      this.emit();
      return;
    }
    let error: string | null = null;
    if (supabaseConfigured) {
      const { saveHeroArtworks } = await import("@/app/admin/actions");
      const r = await saveHeroArtworks(snapshot);
      if (r.ok) reportRemote(r.remote);
      if (!r.ok) error = r.error;
    } else {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      } catch {
        error = "이 브라우저 저장 공간이 부족해요 (목업 모드는 사진을 브라우저에 저장합니다).";
      }
    }
    if (this.timer) return; // 저장 중에 또 고쳤으면 그 저장이 상태를 정한다
    if (error) this.status = { state: "error", message: error };
    else {
      this.savedJson = json;
      this.status = { state: "saved" };
    }
    this.emit();
  }

  private ensureLoaded() {
    if (this.loaded || typeof window === "undefined") return;
    this.loaded = true;
    if (supabaseConfigured) return; // 값은 서버가 hydrate 로 넣어 준다
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? parseHeroGallery(JSON.parse(raw)) : null;
      if (parsed) {
        this.state = parsed;
        this.savedJson = stable(parsed);
      }
    } catch {
      /* 손상된 값은 무시 */
    }
  }
}

// 개발 서버 HMR 로 모듈이 다시 실행돼도 같은 인스턴스 (설정 스토어와 같은 이유)
const g = globalThis as { __atelierHeroArtworks?: HeroArtworkStore };
if (g.__atelierHeroArtworks && Object.getPrototypeOf(g.__atelierHeroArtworks) !== HeroArtworkStore.prototype) {
  Object.setPrototypeOf(g.__atelierHeroArtworks, HeroArtworkStore.prototype);
}
export const heroArtworkStore = (g.__atelierHeroArtworks ??= new HeroArtworkStore());
