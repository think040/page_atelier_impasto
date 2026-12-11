"use client";
// 관리자 화면 데이터: Supabase 모드면 DB(강사 권한 → 비공개 포함 전체), 목업 모드면 localStorage DB.
// 읽기는 브라우저에서 바로(항상 최신), 쓰기는 Server Action(검사 + 캐시 갱신)을 거친다.

import { useCallback, useEffect, useState } from "react";
import * as actions from "@/app/admin/actions";
import { courseEnded, todayKst } from "@/lib/courseStatus";
import { DEFAULT_SITE_INFO, type SiteInfo } from "@/lib/siteInfo";
import { siteInfoStore } from "./siteInfoStore";
import * as memberActions from "@/app/admin/member-actions";
import type { MemberRow } from "@/app/admin/member-actions";
import { manualRefundOrder, refundOrder } from "@/app/admin/order-actions";
import { courses as mockCourses, getDb, kits as mockKits, mockAdmin, useDb, works as mockWorks } from "./db";
import { COURSE_SELECT, KIT_SELECT, WORK_SELECT, toCourse, toKit, toWork, type Row } from "./mappers";
import { authMode } from "./session";
import type { Course, Enrollment, Kit, Order, StudentWork } from "./types";
import { reportRemote } from "./remoteSync";
import type { RemoteSync } from "@/lib/cacheSync";

export type Result = { ok: true } | { ok: false; error: string };
const OK: Result = { ok: true };
const live = () => authMode === "supabase";

async function sb() {
  const { createClient } = await import("@/lib/supabase/client");
  return createClient();
}

// ── 읽기 ──
interface Remote<T> {
  list: T;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

function useRemote<T>(initial: T, load: () => Promise<T>, mock: T): Remote<T> {
  const [state, setState] = useState<{ list: T; loading: boolean; error: string | null }>({ list: initial, loading: live(), error: null });
  const reload = useCallback(async () => {
    if (!live()) return;
    try {
      const list = await load();
      setState({ list, loading: false, error: null });
    } catch (e) {
      console.error("[admin] 불러오기 실패", e);
      setState((s) => ({ ...s, loading: false, error: "목록을 불러오지 못했어요." }));
    }
    // load 는 모듈 함수라 바뀌지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return live() ? { ...state, reload } : { list: mock, loading: false, error: null, reload };
}

async function loadCourses(): Promise<Course[]> {
  const { data, error } = await (await sb()).from("courses").select(COURSE_SELECT).order("sort_order").order("created_at");
  if (error) throw error;
  return (data as unknown as Row[]).map(toCourse);
}
async function loadKits(): Promise<Kit[]> {
  const { data, error } = await (await sb()).from("kits").select(KIT_SELECT).order("sort_order");
  if (error) throw error;
  return (data as unknown as Row[]).map(toKit);
}
async function loadWorks(): Promise<StudentWork[]> {
  const { data, error } = await (await sb()).from("student_works").select(WORK_SELECT).order("created_at", { ascending: false });
  if (error) throw error;
  return (data as unknown as Row[]).map(toWork);
}
/** 한 번에 읽는 주문 수 (Supabase 기본 최대 행 수와 같음) · 안전 상한 */
const ORDER_PAGE = 1000;
const ORDER_MAX = 20_000;

/** 주문 전체 — 관리자 화면이 브라우저에서 검색·필터·정렬·묶어보기를 하므로 끝까지 나눠 읽는다 */
async function loadOrders(): Promise<Order[]> {
  const client = await sb();
  const rows: Row[] = [];
  for (let from = 0; from < ORDER_MAX; from += ORDER_PAGE) {
    const { data, error } = await client
      .from("orders")
      .select("id, order_no, user_id, items, amount, status, created_at, order_name, shipping, method, failure_message, buyer_name, refund_method, cancel_reason, canceled_at, profiles(name)")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }) // 같은 시각 주문이 페이지 경계에서 겹치거나 빠지지 않게
      .range(from, from + ORDER_PAGE - 1);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (data.length < ORDER_PAGE) break;
  }
  return rows.map((o) => ({
    id: String(o.order_no ?? o.id),
    userId: o.user_id ? String(o.user_id) : "",
    items: (o.items as Order["items"]) ?? [],
    amount: Number(o.amount),
    status: (["paid", "canceled", "failed"].includes(String(o.status)) ? o.status : "ready") as Order["status"],
    createdAt: String(o.created_at),
    orderName: String(o.order_name ?? ""),
    shipping: (o.shipping as Order["shipping"]) ?? null,
    method: (o.method as string | null) ?? null,
    failureMessage: (o.failure_message as string | null) ?? null,
    // 지금 이름(회원) → 주문 당시 이름(탈퇴·삭제한 회원)
    buyerName: String((o.profiles as Row | null)?.name ?? o.buyer_name ?? ""),
    refundMethod: o.refund_method === "manual" ? "manual" : o.refund_method === "toss" ? "toss" : null,
    cancelReason: (o.cancel_reason as string | null) ?? null,
    canceledAt: (o.canceled_at as string | null) ?? null,
  }));
}

export function useAdminCourses() {
  return useRemote<Course[]>([], loadCourses, useDb((s) => s.courses));
}
export function useAdminKits() {
  return useRemote<Kit[]>([], loadKits, useDb((s) => s.kits));
}
export function useAdminWorks() {
  return useRemote<StudentWork[]>([], loadWorks, useDb((s) => s.works));
}
export function useAdminOrders() {
  return useRemote<Order[]>([], loadOrders, useDb((s) => s.orders));
}

async function loadMembers(): Promise<MemberRow[]> {
  const r = await memberActions.listMembers();
  if (!r.ok) throw new Error(r.error);
  return r.data ?? [];
}

/** 목업 회원: 체험 계정 2개 + 주문·수강에만 있는 회원 */
function mockMembers(s: ReturnType<typeof getDb>): MemberRow[] {
  const base: Record<string, { name: string; role: MemberRow["role"] }> = {
    "u-student": { name: "체험 수강생", role: "student" },
    "u-instructor": { name: "JSB (강사)", role: "instructor" },
  };
  const ids = new Set([...Object.keys(base), ...s.orders.map((o) => o.userId).filter(Boolean), ...s.enrollments.map((e) => e.userId)]);
  return [...ids].map((id) => ({
    id,
    name: base[id]?.name ?? s.orders.find((o) => o.userId === id)?.buyerName ?? id,
    role: base[id]?.role ?? "student",
    provider: "mock",
    createdAt: "2026-12-01T00:00:00Z",
    lastSeenAt: null,
    lastSignInAt: null,
    likes: s.works.filter((w) => w.likedBy.includes(id)).length,
    comments: s.works.reduce((n, w) => n + w.comments.filter((c) => c.userId === id).length, 0),
    lessonsDone: s.progress.filter((p) => p.userId === id && p.done).length,
    enrollments: s.enrollments.filter((e) => e.userId === id),
  }));
}

export function useAdminMembers() {
  const db = useDb((s) => s);
  return useRemote<MemberRow[]>([], loadMembers, mockMembers(db));
}
export type { MemberRow };

/** 「그날 끝까지」 (한국 시간) — 목업용 */
const endOfDayKst = (d: string) => new Date(`${d}T23:59:59+09:00`).toISOString();

// ── 쓰기 ──
const res = (r: { ok: boolean; error?: string; remote?: RemoteSync }): Result => (r.ok ? (reportRemote(r.remote), OK) : { ok: false, error: r.error ?? "저장하지 못했어요." });
const mock = (fn: () => void): Result => (fn(), OK);

export const adminApi = {
  saveCourse: async (c: Course) => (live() ? res(await actions.saveCourse(c)) : mock(() => mockCourses.upsert(c))),
  setCoursePublished: async (c: Course, on: boolean) =>
    live() ? res(await actions.setCoursePublished(c.id, on)) : mock(() => mockCourses.upsert({ ...c, published: on })),
  /** 삭제를 막는 수강 등록 수 (목업: 목업 DB 기준) */
  checkCourseDelete: async (c: Course): Promise<{ ok: true; data: actions.CourseBlockers } | { ok: false; error: string }> => {
    if (live()) {
      const r = await actions.checkCourseDelete(c.id);
      return r.ok ? { ok: true, data: r.data! } : r;
    }
    // 서버(courseBlockers)와 같은 규칙: 끝남 → 관리자 부여 → 결제 수강 순으로 한 번만 센다
    const now = Date.now();
    const offlineDone = courseEnded(c, todayKst(now));
    const b = { active: 0, granted: 0, done: 0 };
    for (const e of getDb().enrollments.filter((x) => x.courseId === c.id)) {
      if (offlineDone || (e.expiresAt && new Date(e.expiresAt).getTime() <= now)) b.done++;
      else if (e.source === "admin" || !e.orderId) b.granted++;
      else b.active++;
    }
    return { ok: true, data: b };
  },
  deleteCourse: async (c: Course, clear = false) =>
    live()
      ? res(await actions.deleteCourse(c.id, clear))
      : mock(() => {
          if (clear) for (const e of getDb().enrollments.filter((x) => x.courseId === c.id)) mockAdmin.revoke(e.userId, c.id);
          mockCourses.remove(c.id);
        }),

  saveKit: async (k: Kit) => (live() ? res(await actions.saveKit(k)) : mock(() => mockKits.upsert(k))),
  setKitPublished: async (k: Kit, on: boolean) => (live() ? res(await actions.setKitPublished(k.id, on)) : mock(() => mockKits.upsert({ ...k, published: on }))),
  checkKitDelete: async (k: Kit): Promise<{ ok: true; data: { paid: number } } | { ok: false; error: string }> => {
    if (live()) {
      const r = await actions.checkKitDelete(k.id);
      return r.ok ? { ok: true, data: r.data! } : r;
    }
    return { ok: true, data: { paid: getDb().orders.filter((o) => o.status === "paid" && o.items.some((i) => i.kind === "kit" && i.id === k.id)).length } };
  },
  deleteKit: async (k: Kit, force = false) => (live() ? res(await actions.deleteKit(k.id, force)) : mock(() => mockKits.remove(k.id))),

  // ── 회원 · 수강권 · 환불 ──
  grantEnrollment: async (g: { userId: string; courseId: string; lessonId?: string; until: string | null; note?: string }, course: Course) => {
    if (live()) return res(await memberActions.grantEnrollment(g));
    const cur = getDb().enrollments.find((e) => e.userId === g.userId && e.courseId === g.courseId);
    const e: Enrollment = {
      userId: g.userId,
      courseId: g.courseId,
      createdAt: cur?.createdAt ?? new Date().toISOString(),
      lessonId: course.type === "offline" ? g.lessonId : undefined,
      expiresAt: course.type === "online" && g.until ? endOfDayKst(g.until) : null,
      source: cur?.source ?? "admin",
      orderId: cur?.orderId ?? null,
      note: g.note?.trim() || null,
    };
    return mock(() => mockAdmin.grant(e));
  },
  revokeEnrollment: async (userId: string, courseId: string) =>
    live() ? res(await memberActions.revokeEnrollment(userId, courseId)) : mock(() => mockAdmin.revoke(userId, courseId)),
  deleteMember: async (userId: string) => (live() ? res(await memberActions.deleteMember(userId)) : mock(() => mockAdmin.removeMember(userId))),
  refundOrder: async (orderNo: string, reason: string) => (live() ? res(await refundOrder(orderNo, reason)) : mock(() => mockAdmin.refund(orderNo, reason, "toss"))),
  // ── 사이트 정보 (사이트 설정 탭) ──
  loadSiteInfo: async (): Promise<{ ok: true; data: SiteInfo } | { ok: false; error: string }> => {
    if (!live()) return { ok: true, data: siteInfoStore.get() ?? DEFAULT_SITE_INFO };
    const r = await actions.loadSiteInfo();
    return r.ok ? { ok: true, data: r.data! } : r;
  },
  saveSiteInfo: async (v: SiteInfo) => {
    const r = live() ? res(await actions.saveSiteInfo(v)) : OK;
    if (r.ok) siteInfoStore.set(v);
    return r;
  },
  manualRefundOrder: async (orderNo: string, reason: string) =>
    live() ? res(await manualRefundOrder(orderNo, reason)) : mock(() => mockAdmin.refund(orderNo, reason, "manual")),

  saveWork: async (w: StudentWork) => (live() ? res(await actions.saveWork(w)) : mock(() => mockWorks.upsert(w))),
  setWorkPublished: async (w: StudentWork, on: boolean) =>
    live() ? res(await actions.setWorkPublished(w.id, on)) : mock(() => mockWorks.upsert({ ...w, published: on })),
  deleteWork: async (w: StudentWork) => (live() ? res(await actions.deleteWork(w.id)) : mock(() => mockWorks.remove(w.id))),
  deleteComment: async (workId: string, commentId: string) => {
    if (!live()) return mock(() => mockWorks.removeComment(workId, commentId));
    const { deleteComment } = await import("@/app/community/actions");
    return res(await deleteComment(commentId));
  },
};

