// 사이트 기본 공유 이미지 = 아틀리에 대표 작품 (재생 목록 첫 작품, 관리자 › 렌더링 › 아틀리에 › Artworks).
// 루트 파일이라 홈 · 개인정보 등 openGraph 를 따로 안 쓰는 페이지는 자동으로, 전시실 · 클래스 목록 · 수강생 갤러리는
// lib/seo.ts og() 의 OG_DEFAULT_IMAGE(= /opengraph-image)로 이 이미지를 쓴다.
// 클래스 · 키트 상세는 각 폴더의 opengraph-image 가 썸네일로 덮어쓴다.
// 대표 작품을 바꿔 저장하면 settings 태그가 갱신되어 이 이미지도 다시 만들어진다. 못 읽으면 public/og-default.jpg.

import { cacheLife, cacheTag } from "next/cache";
import { getSiteSettings, TAG } from "@/lib/queries/public";
import { jpegResponse, ogJpegBytes } from "@/lib/og-image";
import { OG_DEFAULT_IMAGE, SITE } from "@/lib/seo";
import { HERO_ARTWORK } from "@/scene/artworks";

export const alt = OG_DEFAULT_IMAGE.alt;
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";

/**
 * 저장된 hero.artworks 에서 대표 작품의 Color 이미지 주소.
 * 규칙은 scene/heroArtworks.ts featuredArtwork 와 같음(재생 목록 첫 작품 → 없으면 목록 첫 작품 → 기본 작품).
 * heroArtworks.ts 는 클라이언트 전용 모듈(useSyncExternalStore)을 함께 불러와 서버 라우트에서 import 할 수 없어 여기서 직접 읽는다.
 */
function featuredColor(raw: unknown): string {
  type Item = { id?: unknown; color?: unknown };
  const r = (raw && typeof raw === "object" ? raw : {}) as { items?: unknown; playlist?: unknown };
  const items = (Array.isArray(r.items) ? (r.items as Item[]) : []).filter(
    (a): a is { id: string; color: string } => !!a && typeof a.id === "string" && typeof a.color === "string" && !!a.color,
  );
  const byId = new Map(items.map((a) => [a.id, a]));
  const playlist = Array.isArray(r.playlist) ? r.playlist : [];
  const first = playlist.map((id) => (typeof id === "string" ? byId.get(id) : undefined)).find(Boolean);
  return (first ?? items[0])?.color ?? HERO_ARTWORK.color;
}

async function featuredOgImage(): Promise<Uint8Array<ArrayBuffer>> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.settings);
  let src: string = SITE.ogImage;
  try {
    src = featuredColor((await getSiteSettings()).heroArtworks);
  } catch (e) {
    console.error("[og] 대표 작품 조회 실패 — 기본 공유 이미지 사용", e);
  }
  return ogJpegBytes(src);
}

export default async function Image() {
  return jpegResponse(await featuredOgImage());
}
