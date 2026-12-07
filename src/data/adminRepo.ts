"use client";
// 관리자 화면 데이터: Supabase 모드면 DB(강사 권한 → 비공개 포함 전체), 목업 모드면 localStorage DB.
// 읽기는 브라우저에서 바로(항상 최신), 쓰기는 Server Action(검사 + 캐시 갱신)을 거친다.

import { useCallback, useEffect, useState } from "react";
import * as actions from "@/app/admin/actions";
import { courses as mockCourses, kits as mockKits, useDb, works as mockWorks } from "./db";
import { COURSE_SELECT, KIT_SELECT, WORK_SELECT, toCourse, toKit, toWork, type Row } from "./mappers";
import { authMode } from "./session";
import type { Course, Kit, Order, StudentWork } from "./types";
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
      .select("id, order_no, user_id, items, amount, status, created_at, order_name, shipping, method, failure_message, profiles(name)")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }) // 같은 시각 주문이 페이지 경계에서 겹치거나 빠지지 않게
      .range(from, from + ORDER_PAGE - 1);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (data.length < ORDER_PAGE) break;
  }
  return rows.map((o) => ({
    id: String(o.order_no ?? o.id),
    userId: String(o.user_id),
    items: (o.items as Order["items"]) ?? [],
    amount: Number(o.amount),
    status: (["paid", "canceled", "failed"].includes(String(o.status)) ? o.status : "ready") as Order["status"],
    createdAt: String(o.created_at),
    orderName: String(o.order_name ?? ""),
    shipping: (o.shipping as Order["shipping"]) ?? null,
    method: (o.method as string | null) ?? null,
    failureMessage: (o.failure_message as string | null) ?? null,
    buyerName: String((o.profiles as Row | null)?.name ?? ""),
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

// ── 쓰기 ──
const res = (r: { ok: boolean; error?: string; remote?: RemoteSync }): Result => (r.ok ? (reportRemote(r.remote), OK) : { ok: false, error: r.error ?? "저장하지 못했어요." });
const mock = (fn: () => void): Result => (fn(), OK);

export const adminApi = {
  saveCourse: async (c: Course) => (live() ? res(await actions.saveCourse(c)) : mock(() => mockCourses.upsert(c))),
  setCoursePublished: async (c: Course, on: boolean) =>
    live() ? res(await actions.setCoursePublished(c.id, on)) : mock(() => mockCourses.upsert({ ...c, published: on })),
  deleteCourse: async (c: Course) => (live() ? res(await actions.deleteCourse(c.id)) : mock(() => mockCourses.remove(c.id))),

  saveKit: async (k: Kit) => (live() ? res(await actions.saveKit(k)) : mock(() => mockKits.upsert(k))),
  setKitPublished: async (k: Kit, on: boolean) => (live() ? res(await actions.setKitPublished(k.id, on)) : mock(() => mockKits.upsert({ ...k, published: on }))),
  deleteKit: async (k: Kit) => (live() ? res(await actions.deleteKit(k.id)) : mock(() => mockKits.remove(k.id))),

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

