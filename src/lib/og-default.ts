import "server-only";

// 사이트 기본 공유 이미지 (= 아틀리에 대표 작품) — 주소에 「대표 작품 버전」을 붙인다.
// 공유 미리보기(Notion · 카카오톡 · 페이스북 …)는 이미지를 주소 단위로 오래 캐시하므로, 대표 작품이 바뀌면
// 주소(?v=)도 바뀌어야 새 그림을 다시 받아 간다. 이미지 본문은 app/og/route.ts.

import { createHash } from "node:crypto";
import { getSiteSettings } from "@/lib/queries/public";
import { SITE } from "@/lib/seo";
import { HERO_ARTWORK } from "@/scene/artworks";

/** 공유 이미지 경로 (쿼리 ?v= 는 캐시 구분용 — 서버는 읽지 않음) */
export const OG_DEFAULT_PATH = "/og";

export type OgImage = { url: string; width: number; height: number; type: string; alt: string };

/**
 * 저장된 hero.artworks 에서 대표 작품의 Color 이미지 주소.
 * 규칙은 scene/heroArtworks.ts featuredArtwork 와 같음(재생 목록 첫 작품 → 없으면 목록 첫 작품 → 기본 작품).
 * heroArtworks.ts 는 클라이언트 전용 모듈(useSyncExternalStore)을 함께 불러와 서버에서 import 할 수 없어 여기서 직접 읽는다.
 */
export function featuredColor(raw: unknown): string {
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

/** 대표 작품 사진 주소 (조회 실패면 null → 대체 이미지) */
export async function featuredOgSource(): Promise<string | null> {
  try {
    return featuredColor((await getSiteSettings()).heroArtworks);
  } catch (e) {
    console.error("[og] 대표 작품 조회 실패 — 대체 공유 이미지 사용", e);
    return null;
  }
}

/** 메타데이터에 넣을 기본 공유 이미지 — 주소에 대표 작품 버전(사진 주소의 짧은 해시) */
export async function ogDefaultImage(): Promise<OgImage> {
  const src = (await featuredOgSource()) ?? SITE.ogImage;
  const v = createHash("sha1").update(src).digest("hex").slice(0, 10);
  return {
    url: `${OG_DEFAULT_PATH}?v=${v}`,
    width: 1200,
    height: 630,
    type: "image/jpeg",
    alt: `${SITE.name} — 아틀리에 대표 작품 (임파스토 유화)`,
  };
}
