"use client";
// 관리자 이미지 업로드: 브라우저에서 WebP 로 줄인 뒤 Supabase Storage(site-images)에 올리고 공개 주소를 돌려준다.
// 목업 모드에서는 data URL (이 브라우저에만 저장).
// 이전 사진 파일은 지우지 않는다 (다른 곳에서 같은 주소를 쓰고 있을 수 있어서) — 정리는 Storage 화면에서.

import { authMode } from "@/data/session";
import { convertToWebp, type ConvertedImage } from "@/scene/artworkStore";

export const BUCKET = "site-images";
export type UploadFolder = "courses" | "kits" | "works" | "artworks";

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
