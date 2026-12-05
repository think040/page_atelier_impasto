"use client";
// 관리자 이미지 업로드: 브라우저에서 WebP 로 줄인 뒤 Supabase Storage(site-images)에 올리고 공개 주소를 돌려준다.
// 목업 모드에서는 data URL (이 브라우저에만 저장).
// 이전 사진 파일은 지우지 않는다 (다른 곳에서 같은 주소를 쓰고 있을 수 있어서) — 정리는 Storage 화면에서.

import { authMode } from "@/data/session";
import { convertToWebp, type ConvertedImage } from "@/scene/artworkStore";

export const BUCKET = "site-images";
export type UploadFolder = "courses" | "kits" | "works" | "artworks" | "hero";

export interface Uploaded extends ConvertedImage {
  url: string;
}

const rand = () => Math.random().toString(36).slice(2, 10);

export async function uploadImage(file: Blob, folder: UploadFolder, maxPx = 1600): Promise<Uploaded> {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error("PNG · JPG · WebP 이미지만 올릴 수 있어요.");
  const img = await convertToWebp(file, maxPx);

  if (authMode === "mock") {
    const url = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(img.blob);
    });
    return { ...img, url };
  }

  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const ext = img.format === "webp" ? "webp" : "jpg";
  const path = `${folder}/${new Date().toISOString().slice(0, 10)}-${rand()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, img.blob, {
    contentType: img.format === "webp" ? "image/webp" : "image/jpeg",
    cacheControl: "31536000", // 파일 이름이 매번 달라 오래 캐시해도 안전
    upsert: false,
  });
  if (error) {
    console.error("[upload] 실패", error);
    throw new Error("사진을 올리지 못했어요. (강사 계정인지, 10MB 이하인지 확인해 주세요)");
  }
  return { ...img, url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl };
}

// ── 아틀리에(히어로) 작품: Color + Height 한 쌍 ─────────────────────────
export interface HeroUpload {
  color: string;
  height: string;
  /** Color 사진 가로 / 세로 */
  aspect: number;
  width: number;
  heightPx: number;
  colorFormat: "webp" | "jpeg";
  /** 하이트맵 저장 형식 — 무손실 WebP 를 못 만드는 브라우저(Safari 등)는 무손실 PNG */
  heightFormat: "webp-lossless" | "png";
  colorBytes: number;
  heightBytes: number;
  /** Color 와 Height 원본 비율이 2% 넘게 다르면 안내 문구 */
  warning?: string;
}

const isImage = (f: Blob) => /^image\/(png|jpe?g|webp)$/.test(f.type);

/** RIFF....WEBPVP8L → 무손실 WebP 인지 */
async function isLosslessWebp(b: Blob): Promise<boolean> {
  const head = new Uint8Array(await b.slice(0, 16).arrayBuffer());
  const s = String.fromCharCode(...head);
  return s.startsWith("RIFF") && s.slice(8, 16) === "WEBPVP8L";
}

/**
 * 하이트맵 → 회색조 무손실 이미지 (w × h, Color 와 같은 크기).
 * 색 공간 변환 없이 원래 값 그대로 읽고(createImageBitmap colorSpaceConversion none), 밝기(Rec.709)로 회색조.
 * 손실 압축은 높이에 계단 무늬를 만들기 때문에 무손실 WebP — 지원하지 않으면 무손실 PNG.
 * 16비트 PNG 도 브라우저 캔버스가 8비트라 8비트로 저장된다(지금 하이트맵과 같은 정밀도).
 */
export async function convertHeightMap(file: Blob, w: number, h: number): Promise<{ blob: Blob; format: "webp-lossless" | "png"; srcAspect: number }> {
  const bm = await createImageBitmap(file, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const srcAspect = bm.width / bm.height;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bm, 0, 0, w, h);
  bm.close();
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const toBlob = (type: string, q?: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  // 브라우저 캔버스의 WebP 는 품질 1.0 이어도 손실 압축(VP8)이라 쓰지 않는다 → libwebp(wasm, @jsquash/webp)의 무손실 모드(VP8L).
  // 인코더는 관리자가 올릴 때만 불러온다. 실패하면(wasm 을 못 받는 등) 무손실 PNG
  try {
    const { default: encodeWebp } = await import("@jsquash/webp/encode.js");
    // lossless: quality = 압축 노력(높을수록 작고 느림), exact = 색 값을 그대로 보존
    const buf = await encodeWebp(img, { lossless: 1, quality: 75, method: 4, exact: 1 });
    const webp = new Blob([buf], { type: "image/webp" });
    if (await isLosslessWebp(webp)) return { blob: webp, format: "webp-lossless", srcAspect };
  } catch (e) {
    console.warn("[upload] 무손실 WebP 인코딩 실패 → PNG", e);
  }
  const png = await toBlob("image/png");
  if (!png) throw new Error("하이트맵을 변환하지 못했어요.");
  return { blob: png, format: "png", srcAspect };
}

async function toDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

/** Color·Height 이미지 → 변환 → Storage(site-images/hero) 에 올리고 주소를 돌려준다 */
export async function uploadHeroArtwork(colorFile: Blob, heightFile: Blob, maxPx = 2048): Promise<HeroUpload> {
  if (!isImage(colorFile) || !isImage(heightFile)) throw new Error("PNG · JPG · WebP 이미지만 올릴 수 있어요.");
  const color = await convertToWebp(colorFile, maxPx);
  const height = await convertHeightMap(heightFile, color.width, color.height);
  const aspect = color.width / color.height;
  const diff = Math.abs(height.srcAspect / aspect - 1);
  const warning =
    diff > 0.02
      ? `Color(${aspect.toFixed(3)})와 Height(${height.srcAspect.toFixed(3)}) 비율이 ${(diff * 100).toFixed(1)}% 달라요. Height 를 Color 크기에 맞춰 늘였어요 — 결이 어긋나 보이면 같은 비율의 이미지를 올려 주세요.`
      : undefined;
  const base = {
    aspect,
    width: color.width,
    heightPx: color.height,
    colorFormat: color.format,
    heightFormat: height.format,
    colorBytes: color.blob.size,
    heightBytes: height.blob.size,
    warning,
  };

  if (authMode === "mock") {
    return { ...base, color: await toDataUrl(color.blob), height: await toDataUrl(height.blob) };
  }

  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const stem = `hero/${new Date().toISOString().slice(0, 10)}-${rand()}`;
  const put = async (blob: Blob, path: string, contentType: string) => {
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType, cacheControl: "31536000", upsert: false });
    if (error) {
      console.error("[upload] 실패", error);
      throw new Error("이미지를 올리지 못했어요. (강사 계정인지, 10MB 이하인지 확인해 주세요)");
    }
    return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  };
  const colorPath = `${stem}-color.${color.format === "webp" ? "webp" : "jpg"}`;
  const heightPath = `${stem}-height.${height.format === "png" ? "png" : "webp"}`;
  const colorUrl = await put(color.blob, colorPath, color.format === "webp" ? "image/webp" : "image/jpeg");
  let heightUrl: string;
  try {
    heightUrl = await put(height.blob, heightPath, height.format === "png" ? "image/png" : "image/webp");
  } catch (e) {
    await deleteUploaded([colorUrl]);
    throw e;
  }
  return { ...base, color: colorUrl, height: heightUrl };
}

/** 이 사이트 Storage(site-images)에 올린 파일 삭제. 다른 주소(/art/… 기본 이미지 등)는 건너뛴다. 실패해도 조용히 */
export async function deleteUploaded(urls: string[]): Promise<void> {
  if (authMode === "mock") return;
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const paths = urls
    .map((u) => {
      const i = u.indexOf(marker);
      return i >= 0 ? decodeURIComponent(u.slice(i + marker.length).split("?")[0]) : null;
    })
    .filter((p): p is string => !!p);
  if (!paths.length) return;
  try {
    const { createClient } = await import("@/lib/supabase/client");
    const { error } = await createClient().storage.from(BUCKET).remove(paths);
    if (error) console.warn("[upload] 삭제 실패", error);
  } catch (e) {
    console.warn("[upload] 삭제 실패", e);
  }
}
