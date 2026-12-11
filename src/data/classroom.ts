"use client";
// 내 강의실 데이터: 수강 중인 클래스(+선택한 회차) · 완료한 레슨 · 주문 내역
//  - Supabase 모드: 본인 행만 읽힌다(RLS)
//  - 목업 모드: localStorage DB

import { useEffect, useState } from "react";
import { useDb } from "./db";
import { COURSE_SELECT, toCourse, type Row } from "./mappers";
import { authMode, useSession } from "./session";
import type { Course, Order } from "./types";

export interface Classroom {
  ready: boolean;
  error: string;
  items: { course: Course; lessonId?: string; expiresAt?: string | null }[];
  done: Set<string>;
  orders: Order[];
}

export function useClassroom(): Classroom {
  const { user } = useSession();
  const db = useDb((s) => s);
  const [remote, setRemote] = useState<(Classroom & { uid: string }) | null>(null);

  useEffect(() => {
    if (authMode !== "supabase" || !user) return;
    let alive = true;
    void (async () => {
      const { createClient } = await import("@/lib/supabase/client");
      const sb = createClient();
      const [en, pr, od] = await Promise.all([
        sb.from("enrollments").select("course_id, lesson_id, expires_at, created_at").eq("user_id", user.id).order("created_at", { ascending: false }),
        sb.from("lesson_progress").select("lesson_id").eq("user_id", user.id).eq("done", true),
        sb.from("orders").select("id, order_no, user_id, items, amount, status, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(50),
      ]);
      const ids = (en.data ?? []).map((e) => e.course_id as string);
      const cs = ids.length ? await sb.from("courses").select(COURSE_SELECT).in("id", ids) : { data: [], error: null };
      const err = en.error ?? pr.error ?? od.error ?? cs.error;
      if (err) console.error("[classroom] 조회 실패", err);
      const courses = new Map(((cs.data ?? []) as unknown as Row[]).map((r) => [String(r.id), toCourse(r)]));
      if (!alive) return;
      setRemote({
        uid: user.id,
        ready: true,
        error: err ? "일부 정보를 불러오지 못했어요." : "",
        items: (en.data ?? [])
          .map((e) => ({ course: courses.get(e.course_id as string)!, lessonId: (e.lesson_id as string | null) ?? undefined, expiresAt: (e.expires_at as string | null) ?? null }))
          .filter((x) => x.course),
        done: new Set((pr.data ?? []).map((p) => p.lesson_id as string)),
        orders: ((od.data ?? []) as Row[]).map((o) => ({
          id: String(o.order_no ?? o.id),
          userId: String(o.user_id),
          items: (o.items as Order["items"]) ?? [],
          amount: Number(o.amount),
          status: (o.status === "paid" || o.status === "canceled" ? o.status : "ready") as Order["status"],
          createdAt: String(o.created_at),
        })),
      });
    })();
    return () => {
      alive = false;
    };
  }, [user]);

  if (!user) return { ready: true, error: "", items: [], done: new Set(), orders: [] };
  if (authMode === "supabase") return remote?.uid === user.id ? remote : { ready: false, error: "", items: [], done: new Set(), orders: [] };

  const orders = db.orders.filter((o) => o.userId === user.id);
  return {
    ready: true,
    error: "",
    items: db.enrollments
      .filter((e) => e.userId === user.id)
      .map((e) => {
        const course = db.courses.find((c) => c.id === e.courseId)!;
        const sched = e.lessonId ?? orders.flatMap((o) => o.items).find((i) => i.id === e.courseId)?.scheduleId;
        return { course, lessonId: sched, expiresAt: e.expiresAt ?? null };
      })
      .filter((x) => x.course),
    done: new Set(db.progress.filter((p) => p.userId === user.id && p.done).map((p) => p.lessonId)),
    orders,
  };
}
