"use server";

// 관리자 저장 (Server Action). 순서: 입력 검사(zod) → 강사 확인 → 로그인 사용자 권한으로 쓰기(RLS 가 최종 판단)
// → 바뀐 데이터의 캐시 태그만 만료(expireAndSync = updateTag + 설정 시 배포 사이트 캐시도, 결과를 화면에 돌려줌) → 공개 페이지가 다음 요청부터 새 내용으로 다시 만들어진다.

import { expireAndSync, syncRemote, type RemoteSync } from "@/lib/cacheSync";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import { TAG, type CacheTag } from "@/lib/queries/public";
import { muxConfigured } from "@/lib/env/server";
import { deleteMuxAssetQuietly } from "@/lib/mux";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type AdminResult<T = undefined> = { ok: true; data?: T; remote?: RemoteSync } | { ok: false; error: string };

// ── 입력 검사 ──
/** 사이트 안 경로(/…) 또는 https 주소만 (javascript: 같은 주소 차단) */
const img = z.string().max(1024).refine((v) => v === "" || v.startsWith("/") || v.startsWith("https://"), "이미지 주소 형식이 올바르지 않아요");
const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "id 형식이 올바르지 않아요");
const slug = z.string().min(1).max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "주소(slug)는 영문 소문자·숫자·하이픈만 쓸 수 있어요");
const time = z.string().regex(/^\d{2}:\d{2}$/);

const lessonSchema = z.object({
  id,
  title: z.string().max(120),
  durationMin: z.number().int().min(0).max(100000),
  preview: z.boolean(),
  schedule: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start: time, end: time, place: z.string().max(120) }).optional(),
  note: z.string().max(500).optional(),
});
const courseSchema = z.object({
  id,
  slug,
  type: z.enum(["online", "offline"]),
  title: z.string().min(1, "제목을 입력해 주세요").max(100),
  subtitle: z.string().max(200),
  summary: z.string().max(4000),
  price: z.number().int().min(0).max(100_000_000),
  thumbnail: img,
  detailImages: z.array(img).max(30),
  level: z.enum(["입문", "초급", "중급"]),
  capacity: z.number().int().min(1).max(1000).optional(),
  place: z.string().max(120).optional(),
  kitIds: z.array(id).max(20),
  sections: z.array(z.object({ id, title: z.string().max(120), lessons: z.array(lessonSchema).max(200) })).max(50),
  published: z.boolean(),
});
const kitSchema = z.object({
  id,
  slug,
  name: z.string().min(1, "이름을 입력해 주세요").max(100),
  price: z.number().int().min(0).max(100_000_000),
  stock: z.number().int().min(0).max(1_000_000),
  thumbnail: img,
  detailImages: z.array(img).max(30),
  description: z.string().max(4000),
  contents: z.array(z.string().max(200)).max(50),
  published: z.boolean(),
});
const workSchema = z.object({
  id,
  image: img.refine((v) => v !== "", "작품 사진을 올려 주세요"),
  title: z.string().min(1, "제목을 입력해 주세요").max(100),
  studentName: z.string().min(1, "수강생 이름을 입력해 주세요").max(30),
  courseTitle: z.string().max(100),
  caption: z.string().max(1000),
  published: z.boolean(),
});
const artworkSchema = z.object({
  id,
  position: z.number().int().min(1).max(9),
  title: z.string().min(1).max(100),
  year: z.number().int().min(1900).max(2100),
  medium: z.string().max(120),
  widthCm: z.number().min(1).max(1000),
  heightCm: z.number().min(1).max(1000),
  image: img.refine((v) => v !== "", "사진이 없어요"),
  note: z.string().max(2000),
});

// ── 공통 ──
async function instructor() {
  const user = await getCurrentUser();
  if (!user) return { error: "로그인이 필요해요." } as const;
  if (user.role !== "instructor") return { error: "강사 계정만 저장할 수 있어요." } as const;
  return { supabase: await createClient(), user } as const;
}

function parse<T>(schema: z.ZodType<T>, input: unknown): { value: T } | { error: string } {
  const r = schema.safeParse(input);
  return r.success ? { value: r.data } : { error: r.error.issues[0]?.message ?? "입력값을 확인해 주세요." };
}

/** Postgres 오류 → 화면 문구 */
function dbError(what: string, error: { code?: string; message?: string }): AdminResult<never> {
  console.error(`[admin] ${what} 실패`, error);
  if (error.code === "23505") return { ok: false, error: "이미 쓰고 있는 주소(slug)예요. 다른 주소를 입력해 주세요." };
  if (error.code === "23503") return { ok: false, error: "다른 데이터(수강 등록·주문 등)가 연결돼 있어 지울 수 없어요. 대신 비공개로 바꿔 주세요." };
  if (error.code === "23514") return { ok: false, error: "허용되지 않는 값이 있어요 (음수·빈 값 등)." };
  if (error.code === "42501") return { ok: false, error: "권한이 없어요 (강사 계정인지 확인해 주세요)." };
  if (error.code === "PGRST202") return { ok: false, error: "DB 함수가 없어요. Supabase SQL Editor 에서 supabase/migrations/20261203000000_admin_save_course.sql 을 실행해 주세요." };
  return { ok: false, error: `${what}에 실패했어요.` };
}

// ── 클래스 ──
/** 이 클래스 레슨들의 Mux asset (지운 레슨의 영상을 Mux 에서도 지우려고) */
async function lessonAssets(courseId: string): Promise<Map<string, string>> {
  if (!muxConfigured().api) return new Map();
  const { data } = await createAdminClient().from("lessons").select("id, mux_asset_id").eq("course_id", courseId).not("mux_asset_id", "is", null);
  return new Map((data ?? []).map((r) => [r.id as string, r.mux_asset_id as string]));
}

export async function saveCourse(input: unknown): Promise<AdminResult> {
  const p = parse(courseSchema, input);
  if ("error" in p) return { ok: false, error: p.error };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const before = await lessonAssets(p.value.id);
  const { error } = await ctx.supabase.rpc("admin_save_course", { p: p.value });
  if (error) return dbError("클래스 저장", error);
  // 화면에서 지운 레슨의 영상 정리
  const kept = new Set(p.value.sections.flatMap((s) => s.lessons.map((l) => l.id)));
  await Promise.all([...before].filter(([id]) => !kept.has(id)).map(([, asset]) => deleteMuxAssetQuietly(asset)));
  return { ok: true, remote: await expireAndSync(TAG.courses) };
}

export async function setCoursePublished(courseId: string, published: boolean): Promise<AdminResult> {
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.supabase.from("courses").update({ published }).eq("id", courseId);
  if (error) return dbError("공개 설정", error);
  return { ok: true, remote: await expireAndSync(TAG.courses) };
}

export async function deleteCourse(courseId: string): Promise<AdminResult> {
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const assets = await lessonAssets(courseId);
  const { error } = await ctx.supabase.from("courses").delete().eq("id", courseId);
  if (error) return dbError("클래스 삭제", error);
  await Promise.all([...assets.values()].map((a) => deleteMuxAssetQuietly(a)));
  return { ok: true, remote: await expireAndSync(TAG.courses) };
}

// ── DIY 키트 ──
export async function saveKit(input: unknown): Promise<AdminResult> {
  const p = parse(kitSchema, input);
  if ("error" in p) return { ok: false, error: p.error };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const k = p.value;
  const row = {
    id: k.id,
    slug: k.slug,
    name: k.name,
    price: k.price,
    stock: k.stock,
    thumbnail: k.thumbnail,
    detail_images: k.detailImages,
    description: k.description,
    contents: k.contents,
    published: k.published,
  };
  const { data: exists } = await ctx.supabase.from("kits").select("id").eq("id", k.id).maybeSingle();
  let error;
  if (exists) {
    ({ error } = await ctx.supabase.from("kits").update(row).eq("id", k.id));
  } else {
    const { data: last } = await ctx.supabase.from("kits").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
    ({ error } = await ctx.supabase.from("kits").insert({ ...row, sort_order: (Number(last?.sort_order) || 0) + 1 }));
  }
  if (error) return dbError("키트 저장", error);
  return { ok: true, remote: await expireAndSync(TAG.kits) };
}

export async function setKitPublished(kitId: string, published: boolean): Promise<AdminResult> {
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.supabase.from("kits").update({ published }).eq("id", kitId);
  if (error) return dbError("공개 설정", error);
  return { ok: true, remote: await expireAndSync(TAG.kits) };
}

export async function deleteKit(kitId: string): Promise<AdminResult> {
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.supabase.from("kits").delete().eq("id", kitId);
  if (error) return dbError("키트 삭제", error);
  return { ok: true, remote: await expireAndSync(TAG.kits, TAG.courses) }; // 클래스의 「함께 쓰는 키트」 연결도 함께 사라짐
}

// ── 수강생 작품 ──
export async function saveWork(input: unknown): Promise<AdminResult> {
  const p = parse(workSchema, input);
  if ("error" in p) return { ok: false, error: p.error };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const w = p.value;
  const { error } = await ctx.supabase.from("student_works").upsert({
    id: w.id,
    image: w.image,
    title: w.title,
    student_name: w.studentName,
    course_title: w.courseTitle,
    caption: w.caption,
    published: w.published,
  });
  if (error) return dbError("작품 저장", error);
  return { ok: true, remote: await expireAndSync(TAG.community) };
}

export async function setWorkPublished(workId: string, published: boolean): Promise<AdminResult> {
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.supabase.from("student_works").update({ published }).eq("id", workId);
  if (error) return dbError("공개 설정", error);
  return { ok: true, remote: await expireAndSync(TAG.community) };
}

export async function deleteWork(workId: string): Promise<AdminResult> {
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.supabase.from("student_works").delete().eq("id", workId);
  if (error) return dbError("작품 삭제", error);
  return { ok: true, remote: await expireAndSync(TAG.community) };
}

// ── 전시 작품 ──
export async function saveArtwork(input: unknown): Promise<AdminResult> {
  const p = parse(artworkSchema, input);
  if ("error" in p) return { ok: false, error: p.error };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const a = p.value;
  const { error } = await ctx.supabase.from("exhibition_artworks").upsert({
    id: a.id,
    position: a.position,
    title: a.title,
    year: a.year,
    medium: a.medium,
    width_cm: a.widthCm,
    height_cm: a.heightCm,
    image: a.image,
    note: a.note,
  });
  if (error) return dbError("전시 작품 저장", error);
  return { ok: true, remote: await expireAndSync(TAG.artworks) };
}

// ── 렌더링 설정 · 프리셋 ──
/** 설정 JSON 은 구조가 크고 자주 바뀌어 모양만 확인한다 (크기 제한 + 버전 숫자) */
const settingsBlob = z
  .object({ version: z.number().int() })
  .passthrough()
  .refine((v) => JSON.stringify(v).length < 200_000, "설정이 너무 커요");

export async function saveSceneSettings(input: unknown): Promise<AdminResult> {
  const p = parse(settingsBlob, input);
  if ("error" in p) return { ok: false, error: p.error };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.supabase.from("site_settings").upsert({ key: "scene", value: p.value, updated_by: ctx.user.id });
  if (error) return dbError("렌더링 설정 저장", error);
  return { ok: true, remote: await expireAndSync(TAG.settings) };
}

// ── 아틀리에(히어로) 작품 목록 · 재생 목록 ──
const heroArtworkSchema = z.object({
  id,
  title: z.string().max(100),
  year: z.number().int().min(1900).max(2100),
  medium: z.string().max(120),
  color: img.refine((v) => v !== "", "Color 이미지가 없어요"),
  height: img.refine((v) => v !== "", "Height 이미지가 없어요"),
  aspect: z.number().min(0.05).max(20),
  longCm: z.number().min(30).max(180),
  builtIn: z.boolean().optional(),
  // Paint Surface 작품별 값 (들어 있는 항목만 Settings 값을 덮음)
  paint: z
    .object({
      heightScale: z.number().min(0).max(12).optional(),
      aoStrength: z.number().min(0).max(1).optional(),
      microShadow: z.boolean().optional(),
    })
    .optional(),
  // 작품 설명 · 원작 표기 · 출처 링크 (히어로 「작품 설명」 카드)
  description: z.string().max(1200).optional(),
  credit: z.string().max(160).optional(),
  sourceUrl: z
    .string()
    .max(500)
    .refine((v) => /^https?:\/\/\S+$/i.test(v), "출처 링크는 http:// 또는 https:// 로 시작해야 해요")
    .optional(),
});
const heroGallerySchema = z.object({
  version: z.literal(1),
  items: z.array(heroArtworkSchema).min(1).max(24),
  playlist: z.array(id).max(24),
  autoplay: z.boolean(),
  intervalSec: z.number().int().min(10).max(86_400),
  order: z.enum(["sequence", "shuffle"]),
  showInfo: z.boolean().optional(),
  player: z.boolean().optional(),
  showNotice: z.boolean().optional(),
});

export async function saveHeroArtworks(input: unknown): Promise<AdminResult> {
  const p = parse(heroGallerySchema, input);
  if ("error" in p) return { ok: false, error: p.error };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.supabase.from("site_settings").upsert({ key: "hero.artworks", value: p.value, updated_by: ctx.user.id });
  if (error) return dbError("아틀리에 작품 저장", error);
  return { ok: true, remote: await expireAndSync(TAG.settings) };
}

export async function savePresetFile(scene: "hero" | "gallery", input: unknown): Promise<AdminResult> {
  if (scene !== "hero" && scene !== "gallery") return { ok: false, error: "장면 이름이 올바르지 않아요." };
  const p = parse(settingsBlob, input);
  if ("error" in p) return { ok: false, error: p.error };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.supabase.from("site_settings").upsert({ key: `presets.${scene}`, value: p.value, updated_by: ctx.user.id });
  if (error) return dbError("프리셋 저장", error);
  return { ok: true, remote: await expireAndSync(TAG.settings) };
}

// ── 배포 사이트 캐시 다시 갱신 (관리자 「다시 시도」) — 데이터는 바꾸지 않고 캐시만 ──
const tagsSchema = z.array(z.enum(Object.values(TAG) as [CacheTag, ...CacheTag[]])).min(1).max(Object.values(TAG).length);

export async function retryRemoteSync(input: unknown): Promise<AdminResult> {
  const p = tagsSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "태그가 올바르지 않아요." };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const remote = await syncRemote([...new Set(p.data)]);
  return { ok: true, remote };
}
