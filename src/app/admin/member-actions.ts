"use server";

// 관리자 › 회원관리 (Server Action). 강사 확인 → service role 로 읽기·쓰기
//  - 최근 접속(profiles.last_seen_at)·마지막 로그인(auth.users)은 브라우저 권한으로 읽을 수 없어 서버에서만
//  - 주문은 화면이 주문 탭과 같은 목록(useAdminOrders, 강사 RLS)을 함께 쓴다 → 여기서는 읽지 않음

import { z } from "zod";
import { expireAndSync, type RemoteSync } from "@/lib/cacheSync";
import { getCurrentUser } from "@/lib/auth/server";
import { TAG } from "@/lib/queries/public";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Enrollment, Profile } from "@/data/types";

export interface MemberRow {
  id: string;
  name: string;
  avatar?: string;
  role: Profile["role"];
  provider: string;
  createdAt: string;
  /** 최근 접속 (사이트를 연 시각, 6시간 단위) */
  lastSeenAt: string | null;
  /** 마지막 로그인 (카카오 로그인 시각) */
  lastSignInAt: string | null;
  likes: number;
  comments: number;
  lessonsDone: number;
  enrollments: Enrollment[];
}

type Result<T = undefined> = { ok: true; data?: T; remote?: RemoteSync } | { ok: false; error: string };

const PAGE = 1000;
const MAX = 20_000;

async function instructor() {
  const user = await getCurrentUser();
  if (!user) return { error: "로그인이 필요해요." } as const;
  if (user.role !== "instructor") return { error: "강사 계정만 쓸 수 있어요." } as const;
  return { user, admin: createAdminClient() } as const;
}

/** 끝까지 나눠 읽기 (Supabase 기본 최대 1,000행) */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < MAX; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < PAGE) break;
  }
  return out;
}

const countBy = (rows: { user_id: string }[]) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.user_id, (m.get(r.user_id) ?? 0) + 1);
  return m;
};

/** 회원 목록 + 활동 수 + 수강 등록 */
export async function listMembers(): Promise<Result<MemberRow[]>> {
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { admin } = ctx;
  try {
    type P = { id: string; name: string; avatar_url: string | null; role: string; provider: string; created_at: string; last_seen_at: string | null };
    type E = { user_id: string; course_id: string; lesson_id: string | null; expires_at: string | null; source: string; order_id: string | null; note: string | null; created_at: string };
    const [profiles, enrollments, likes, comments, progress, signIns] = await Promise.all([
      readAll<P>((a, b) => admin.from("profiles").select("id, name, avatar_url, role, provider, created_at, last_seen_at").order("created_at").range(a, b)),
      readAll<E>((a, b) => admin.from("enrollments").select("user_id, course_id, lesson_id, expires_at, source, order_id, note, created_at").order("created_at").range(a, b)),
      readAll<{ user_id: string }>((a, b) => admin.from("work_likes").select("user_id").range(a, b)),
      readAll<{ user_id: string }>((a, b) => admin.from("work_comments").select("user_id").range(a, b)),
      readAll<{ user_id: string }>((a, b) => admin.from("lesson_progress").select("user_id").eq("done", true).range(a, b)),
      lastSignIns(admin),
    ]);
    const L = countBy(likes);
    const C = countBy(comments);
    const D = countBy(progress);
    const byUser = new Map<string, Enrollment[]>();
    for (const e of enrollments) {
      const list = byUser.get(e.user_id) ?? [];
      list.push({
        userId: e.user_id,
        courseId: e.course_id,
        lessonId: e.lesson_id ?? undefined,
        expiresAt: e.expires_at,
        source: e.source === "admin" ? "admin" : "order",
        orderId: e.order_id,
        note: e.note,
        createdAt: e.created_at,
      });
      byUser.set(e.user_id, list);
    }
    return {
      ok: true,
      data: profiles.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar_url ?? undefined,
        role: p.role === "instructor" ? "instructor" : "student",
        provider: p.provider,
        createdAt: p.created_at,
        lastSeenAt: p.last_seen_at,
        lastSignInAt: signIns.get(p.id) ?? null,
        likes: L.get(p.id) ?? 0,
        comments: C.get(p.id) ?? 0,
        lessonsDone: D.get(p.id) ?? 0,
        enrollments: byUser.get(p.id) ?? [],
      })),
    };
  } catch (e) {
    console.error("[members] 목록 조회 실패", e);
    const msg = String((e as Error).message ?? "");
    if (msg.includes("last_seen_at") || msg.includes("expires_at")) {
      return { ok: false, error: "DB 에 회원관리 열이 없어요. Supabase SQL Editor 에서 supabase/migrations/20261211000000_members.sql 을 실행해 주세요." };
    }
    return { ok: false, error: "회원 목록을 불러오지 못했어요." };
  }
}

async function lastSignIns(admin: ReturnType<typeof createAdminClient>): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let page = 1; page <= MAX / PAGE; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) {
      console.error("[members] 로그인 기록 조회 실패", error);
      break;
    }
    for (const u of data.users) if (u.last_sign_in_at) out.set(u.id, u.last_sign_in_at);
    if (data.users.length < PAGE) break;
  }
  return out;
}

// ── 수강권 부여 · 회수 ──
const uuid = z.string().uuid();
const idStr = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const grantSchema = z.object({
  userId: uuid,
  courseId: idStr,
  lessonId: idStr.optional(),
  /** 만료일 (YYYY-MM-DD, 그날 끝까지 = 한국 시간 23:59:59). 없으면 제한 없음 */
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  note: z.string().max(200).optional(),
});

/** 그날 끝 (한국 시간) */
const endOfDayKst = (d: string) => new Date(`${d}T23:59:59+09:00`).toISOString();

export async function grantEnrollment(input: unknown): Promise<Result> {
  const p = grantSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "입력값을 확인해 주세요." };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { admin } = ctx;
  const g = p.data;

  const [{ data: course }, { data: member }] = await Promise.all([
    admin.from("courses").select("id, type, lessons(id)").eq("id", g.courseId).maybeSingle(),
    admin.from("profiles").select("id").eq("id", g.userId).maybeSingle(),
  ]);
  if (!course) return { ok: false, error: "클래스를 찾을 수 없어요." };
  if (!member) return { ok: false, error: "회원을 찾을 수 없어요." };
  const online = course.type === "online";
  if (g.lessonId && !(course.lessons as { id: string }[]).some((l) => l.id === g.lessonId)) return { ok: false, error: "회차를 찾을 수 없어요." };
  const expires = online && g.until ? endOfDayKst(g.until) : null;
  if (expires && new Date(expires).getTime() <= Date.now()) return { ok: false, error: "만료일은 오늘 이후로 정해 주세요." };

  const { data: cur } = await admin.from("enrollments").select("source").eq("user_id", g.userId).eq("course_id", g.courseId).maybeSingle();
  const row = { expires_at: expires, lesson_id: online ? null : (g.lessonId ?? null), note: g.note?.trim() || null };
  // 이미 있으면(결제·부여·만료 모두) 기간·회차만 바꾼다 — 결제로 생긴 수강은 결제 연결을 그대로 둠
  const { error } = cur
    ? await admin.from("enrollments").update(row).eq("user_id", g.userId).eq("course_id", g.courseId)
    : await admin.from("enrollments").insert({ user_id: g.userId, course_id: g.courseId, source: "admin", ...row });
  if (error) {
    console.error("[members] 수강권 부여 실패", error);
    return { ok: false, error: "수강권을 부여하지 못했어요." };
  }
  return { ok: true, remote: await expireAndSync(TAG.seats) };
}

export async function revokeEnrollment(userId: string, courseId: string): Promise<Result> {
  if (!uuid.safeParse(userId).success || !idStr.safeParse(courseId).success) return { ok: false, error: "잘못된 요청이에요." };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.admin.from("enrollments").delete().eq("user_id", userId).eq("course_id", courseId);
  if (error) {
    console.error("[members] 수강권 회수 실패", error);
    return { ok: false, error: "수강권을 회수하지 못했어요." };
  }
  return { ok: true, remote: await expireAndSync(TAG.seats) };
}

// ── 회원 삭제 ──
/** 계정·프로필·좋아요·댓글·진도·수강 삭제. 주문은 남고(주문자 이름 보관) 회원 연결만 끊긴다 */
export async function deleteMember(userId: string): Promise<Result> {
  if (!uuid.safeParse(userId).success) return { ok: false, error: "잘못된 요청이에요." };
  const ctx = await instructor();
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  if (userId === ctx.user.id) return { ok: false, error: "지금 로그인한 강사 계정은 지울 수 없어요." };
  const { data: p } = await ctx.admin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (p?.role === "instructor") return { ok: false, error: "강사 계정은 여기서 지울 수 없어요. (SQL 로 역할을 바꾼 뒤 삭제)" };

  const { error } = await ctx.admin.auth.admin.deleteUser(userId);
  if (error) {
    console.error("[members] 회원 삭제 실패", error);
    const m = error.message ?? "";
    return { ok: false, error: m.includes("foreign key") || m.includes("violates") ? "주문 기록 보관 설정(마이그레이션)이 아직이라 지울 수 없어요. 20261211000000_members.sql 을 실행해 주세요." : "회원을 지우지 못했어요." };
  }
  return { ok: true, remote: await expireAndSync(TAG.community, TAG.seats) };
}
