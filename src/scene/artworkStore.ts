// 전시 작품 9점 스토어 (관리자 "전시 작품" 탭에서 편집)
//  - 정보(제목·연도·재료·크기·작가의 한마디): localStorage
//  - 사진: PNG/JPG → 브라우저에서 WebP 로 변환 → IndexedDB (localStorage 용량 한계 때문)
//  - 3단계에서 Supabase(테이블 + Storage)로 교체
// 사진을 바꾸면 이미지 비율에 맞춰 캔버스 크기(긴 변 cm 유지)를 다시 계산하고, 전시실이 바로 반영한다.

import { DEFAULT_ARTWORKS, type Artwork } from "./artworks";

const META_KEY = "atelier.artworks";
const DB_NAME = "atelier";
const STORE = "images";
/** 업로드 사진의 긴 변 최대 픽셀 */
export const MAX_IMAGE_PX = 2048;

interface StoredMeta extends Omit<Artwork, "image"> {
  /** IndexedDB 에 저장한 사진 키 (없으면 기본 이미지) */
  imageKey?: string;
}

type Listener = (list: Artwork[]) => void;

// ── IndexedDB ──
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

// ── 이미지 변환 ──
export interface ConvertedImage {
  blob: Blob;
  width: number;
  height: number;
  format: "webp" | "jpeg";
}

/** PNG/JPG 등 → WebP (긴 변 MAX_IMAGE_PX 이하). WebP 인코딩을 못 하는 브라우저는 JPEG */
export async function convertToWebp(file: Blob): Promise<ConvertedImage> {
  const bm = await createImageBitmap(file);
  const s = Math.min(1, MAX_IMAGE_PX / Math.max(bm.width, bm.height));
  const w = Math.max(1, Math.round(bm.width * s));
  const h = Math.max(1, Math.round(bm.height * s));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bm, 0, 0, w, h);
  bm.close();
  const toBlob = (type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  const webp = await toBlob("image/webp", 0.9);
  if (webp && webp.type === "image/webp") return { blob: webp, width: w, height: h, format: "webp" };
  const jpeg = await toBlob("image/jpeg", 0.9);
  if (!jpeg) throw new Error("이미지를 변환하지 못했습니다.");
  return { blob: jpeg, width: w, height: h, format: "jpeg" };
}

/** 긴 변(cm)은 유지하고 이미지 비율대로 짧은 변을 계산 */
export function sizeForAspect(longCm: number, aspect: number): { widthCm: number; heightCm: number } {
  const r = (v: number) => Math.round(v * 10) / 10;
  return aspect >= 1 ? { widthCm: r(longCm), heightCm: r(longCm / aspect) } : { widthCm: r(longCm * aspect), heightCm: r(longCm) };
}

class ArtworkStore {
  private list: Artwork[] = DEFAULT_ARTWORKS.map((a) => ({ ...a }));
  private meta: StoredMeta[] = DEFAULT_ARTWORKS.map(({ image: _image, ...m }) => ({ ...m }));
  private urls = new Map<string, string>();
  private listeners = new Set<Listener>();
  private loading: Promise<void> | null = null;

  get(): Artwork[] {
    return this.list;
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private emit() {
    this.list = this.meta.map((m, i) => {
      const { imageKey, ...rest } = m;
      return { ...rest, image: (imageKey && this.urls.get(imageKey)) || DEFAULT_ARTWORKS[i].image };
    });
    this.listeners.forEach((l) => l(this.list));
  }

  private persist() {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(this.meta));
    } catch {
      /* 저장 공간 부족 */
    }
  }

  /** 저장된 정보와 사진을 불러온다 (여러 번 불러도 한 번만 실행) */
  load(): Promise<void> {
    if (typeof window === "undefined") return Promise.resolve();
    this.loading ??= (async () => {
      try {
        const raw = localStorage.getItem(META_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as StoredMeta[];
          this.meta = DEFAULT_ARTWORKS.map(({ image: _image, ...d }, i) => ({ ...d, ...(saved[i] ?? {}), id: d.id }));
        }
        for (const m of this.meta) {
          if (!m.imageKey) continue;
          const blob = await idb<Blob | undefined>("readonly", (s) => s.get(m.imageKey!)).catch(() => undefined);
          if (blob) this.urls.set(m.imageKey, URL.createObjectURL(blob));
          else delete m.imageKey; // 사진이 사라졌으면 기본 이미지로
        }
      } catch {
        /* 손상된 값은 무시 */
      }
      this.emit();
    })();
    return this.loading;
  }

  /** 정보 수정 (제목·연도·재료·크기·작가의 한마디) */
  update(i: number, patch: Partial<Omit<Artwork, "id" | "image">>) {
    this.meta = this.meta.map((m, k) => (k === i ? { ...m, ...patch } : m));
    this.persist();
    this.emit();
  }

  /** 사진 교체: WebP 변환 → IndexedDB 저장 → 비율에 맞춰 캔버스 크기 갱신 */
  async setImage(i: number, file: Blob): Promise<ConvertedImage> {
    const img = await convertToWebp(file);
    const key = `${this.meta[i].id}-${Date.now().toString(36)}`;
    await idb("readwrite", (s) => s.put(img.blob, key));
    const old = this.meta[i].imageKey;
    if (old) await this.dropImage(old);
    this.urls.set(key, URL.createObjectURL(img.blob));
    const m = this.meta[i];
    const size = sizeForAspect(Math.max(m.widthCm, m.heightCm), img.width / img.height);
    this.meta = this.meta.map((x, k) => (k === i ? { ...x, ...size, imageKey: key } : x));
    this.persist();
    this.emit();
    return img;
  }

  /** 기본 이미지·정보로 되돌리기 */
  async reset(i: number) {
    const old = this.meta[i].imageKey;
    if (old) await this.dropImage(old);
    const { image: _image, ...d } = DEFAULT_ARTWORKS[i];
    this.meta = this.meta.map((x, k) => (k === i ? { ...d } : x));
    this.persist();
    this.emit();
  }

  private async dropImage(key: string) {
    const url = this.urls.get(key);
    if (url) URL.revokeObjectURL(url);
    this.urls.delete(key);
    await idb("readwrite", (s) => s.delete(key)).catch(() => undefined);
  }
}

export const artworkStore = new ArtworkStore();
