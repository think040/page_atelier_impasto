import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { absUrl } from "@/lib/seo";

/**
 * 공유 미리보기 이미지 (1200×630 JPEG).
 * 썸네일은 WebP 인데 카카오톡·페이스북 등 일부 미리보기가 WebP 를 못 읽어 JPEG 로 바꿔 준다.
 * public/ 경로는 디스크에서(빌드 때), 없으면 사이트 주소·Storage URL 에서 받아온다.
 */
export async function ogJpeg(src: string): Promise<Response> {
  return jpegResponse(await ogJpegBytes(src));
}

/** 공유 이미지 응답 (Content-Type · 브라우저/CDN 캐시 헤더) */
export function jpegResponse(bytes: Uint8Array<ArrayBuffer>): Response {
  return new Response(bytes, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" },
  });
}

/** 1200×630 JPEG 바이트 ("use cache" 함수에 담아 캐시할 수 있게 Response 와 분리) */
export async function ogJpegBytes(src: string): Promise<Uint8Array<ArrayBuffer>> {
  let input: Buffer | null = null;
  if (src.startsWith("/")) {
    try {
      input = await readFile(path.join(process.cwd(), "public", decodeURIComponent(src)));
    } catch {
      input = null;
    }
  }
  if (!input) {
    try {
      const res = await fetch(absUrl(src));
      if (res.ok) input = Buffer.from(await res.arrayBuffer());
    } catch {
      input = null;
    }
  }
  if (!input) input = await readFile(path.join(process.cwd(), "public", "og-default.jpg"));

  const jpeg = await sharp(input)
    .resize(1200, 630, { fit: "cover", position: "attention" })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
  return new Uint8Array(jpeg);
}
