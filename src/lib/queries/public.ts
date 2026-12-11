import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { SEED_COURSES, SEED_KITS, SEED_WORKS } from "@/data/seed";
import { COURSE_SELECT, KIT_SELECT, WORK_SELECT, ARTWORK_SELECT, toArtwork, toCourse, toKit, toWork, type Row } from "@/data/mappers";
import type { Course, Kit, StudentWork } from "@/data/types";
import { DEFAULT_ARTWORKS, type Artwork } from "@/scene/artworks";
import { supabaseConfigured } from "@/lib/env/public";
import { createPublicClient } from "@/lib/supabase/public";
import { toSeatMap, type SeatMap } from "@/lib/courseStatus";
import { DEFAULT_SITE_INFO, normalizeSiteInfo, type SiteInfo } from "@/lib/siteInfo";

// 공개 페이지용 서버 데이터 (anon 권한 · RLS 적용 → 공개된 것만 읽힘).
// 모두 `use cache` + 태그로 캐시하고, 관리자가 저장하거나 회원이 댓글을 달면 해당 태그만 무효화한다.
// Supabase 키가 없으면(목업 모드) 샘플 데이터를 그대로 돌려준다.

export const TAG = {
  courses: "courses",
  kits: "kits",
  community: "community",
  artworks: "artworks",
  settings: "settings",
  /** 오프라인 신청 인원 (결제 · 환불 · 수강권 부여/회수 · 회원 삭제 때 만료) */
  seats: "seats",
} as const;

export type CacheTag = (typeof TAG)[keyof typeof TAG];

function fail(what: string, error: unknown): never {
  console.error(`[queries] ${what} 조회 실패`, error);
  throw new Error(`${what}을(를) 불러오지 못했어요.`);
}

// ── 클래스 ──
export async function getCourses(): Promise<Course[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.courses);
  if (!supabaseConfigured) return SEED_COURSES.filter((c) => c.published);

  const { data, error } = await createPublicClient()
    .from("courses")
    .select(COURSE_SELECT)
    .eq("published", true)
    .order("sort_order")
    .order("created_at");
  if (error) fail("클래스 목록", error);
  return (data as unknown as Row[]).map(toCourse);
}

export async function getCourse(slug: string): Promise<Course | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.courses);
  if (!supabaseConfigured) return SEED_COURSES.find((c) => c.published && c.slug === slug) ?? null;

  const { data, error } = await createPublicClient()
    .from("courses")
    .select(COURSE_SELECT)
    .eq("published", true)
    .eq("slug", slug)
    .maybeSingle();
  if (error) fail("클래스", error);
  return data ? toCourse(data as unknown as Row) : null;
}

/** 공개 오프라인 클래스의 신청 인원 (숫자만 — DB 함수 offline_seat_counts). 목업 모드는 빈 값(브라우저가 목업 DB 로 계산) */
export async function getSeatCounts(): Promise<SeatMap> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.seats);
  if (!supabaseConfigured) return {};
  const { data, error } = await createPublicClient().rpc("offline_seat_counts");
  if (error) {
    // 마이그레이션 전(함수 없음)이어도 페이지는 그린다 — 인원 표시만 빠짐
    console.error("[queries] 신청 인원 조회 실패", error);
    return {};
  }
  return toSeatMap((data ?? []) as { course_id: string; lesson_id: string | null; taken: number }[]);
}

// ── DIY 키트 ──
export async function getKits(): Promise<Kit[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.kits);
  if (!supabaseConfigured) return SEED_KITS.filter((k) => k.published);

  const { data, error } = await createPublicClient()
    .from("kits")
    .select(KIT_SELECT)
    .eq("published", true)
    .order("sort_order");
  if (error) fail("키트 목록", error);
  return (data as unknown as Row[]).map(toKit);
}

export async function getKit(slug: string): Promise<Kit | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.kits);
  if (!supabaseConfigured) return SEED_KITS.find((k) => k.published && k.slug === slug) ?? null;

  const { data, error } = await createPublicClient()
    .from("kits")
    .select(KIT_SELECT)
    .eq("published", true)
    .eq("slug", slug)
    .maybeSingle();
  if (error) fail("키트", error);
  return data ? toKit(data as unknown as Row) : null;
}

// ── 수강생 갤러리 (작품 + 좋아요 수 + 댓글) ──
export async function getCommunityWorks(): Promise<StudentWork[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.community);
  if (!supabaseConfigured) return SEED_WORKS.filter((w) => w.published);

  const { data, error } = await createPublicClient()
    .from("student_works")
    .select(WORK_SELECT)
    .eq("published", true)
    .order("created_at", { ascending: false });
  if (error) fail("수강생 작품", error);
  return (data as unknown as Row[]).map(toWork);
}

// ── 전시실 작품 (검색·스크린 리더용 설명) ──
export async function getExhibitionArtworks(): Promise<Artwork[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.artworks);
  if (!supabaseConfigured) return DEFAULT_ARTWORKS;

  const { data, error } = await createPublicClient()
    .from("exhibition_artworks")
    .select(ARTWORK_SELECT)
    .order("position");
  if (error) fail("전시 작품", error);
  return (data as unknown as Row[]).map(toArtwork);
}

// ── 렌더링 설정 · 프리셋 (관리자 「렌더링」에서 저장, 아틀리에·전시실이 읽음) ──
export interface SiteSettingsRows {
  /** 관리자가 저장한 장면 설정 전체 (SiteSettings JSON). 없으면 ★ 프리셋 → 코드 기본값 */
  scene: unknown | null;
  /** 프리셋 파일 (없으면 저장소의 src/scene/presets/*.json) */
  presets: { hero: unknown | null; gallery: unknown | null };
  /** 아틀리에 작품 목록 · 재생 목록 (없으면 기본 작품 한 점) */
  heroArtworks: unknown | null;
}

/** 사이트 정보 (상호 · 대표/작가 · 주소 · 운영 시간 · 사업자 정보 · 히어로 설정) — 관리자 「사이트 설정」 저장 시 settings 태그로 갱신.
 *  조회에 실패해도 페이지(푸터 포함)가 깨지지 않게 기본값으로 */
export async function getSiteInfo(): Promise<SiteInfo> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.settings);
  if (!supabaseConfigured) return DEFAULT_SITE_INFO;
  const { data, error } = await createPublicClient().from("site_settings").select("value").eq("key", "site.info").maybeSingle();
  if (error) {
    console.error("[queries] 사이트 정보 조회 실패 — 기본값 사용", error);
    return DEFAULT_SITE_INFO;
  }
  return normalizeSiteInfo(data?.value);
}

export async function getSiteSettings(): Promise<SiteSettingsRows> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.settings);
  const empty: SiteSettingsRows = { scene: null, presets: { hero: null, gallery: null }, heroArtworks: null };
  if (!supabaseConfigured) return empty;

  const { data, error } = await createPublicClient()
    .from("site_settings")
    .select("key, value")
    .in("key", ["scene", "presets.hero", "presets.gallery", "hero.artworks"]);
  if (error) fail("사이트 설정", error);
  const get = (k: string) => (data as Row[]).find((r) => r.key === k)?.value ?? null;
  return {
    scene: get("scene"),
    presets: { hero: get("presets.hero"), gallery: get("presets.gallery") },
    heroArtworks: get("hero.artworks"),
  };
}
