"use client";
// 내 수강 등록 (표시용 — 실제 재생·진도 권한은 서버/RLS 가 만료까지 확인한다)
//  - Supabase 모드: 내 enrollments 행을 페이지를 열 때 한 번만 읽어 모든 카드·상세·강의실이 같이 쓴다 (RLS 로 본인 것만)
//  - 목업 모드: localStorage DB

import { useEffect, useSyncExternalStore } from "react";
import { expiryOf } from "@/lib/courseStatus";
import { useNowMinute } from "@/lib/useToday";
import { useDb } from "./db";
import { authMode, useSession } from "./session";

export interface MyEnrollment {
  courseId: string;
  lessonId?: string;
  expiresAt?: string | null;
  source?: "order" | "admin";
  createdAt?: string;
}

// ── Supabase: 사용자별 한 번 읽기 ──
type Loaded = { uid: string; list: MyEnrollment[] } | null;
let loaded: Loaded = null;
let loading: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

async function load(uid: string) {
  if (loading === uid || loaded?.uid === uid) return;
  loading = uid;
  const { createClient } = await import("@/lib/supabase/client");
  const { data, error } = await createClient().from("enrollments").select("course_id, lesson_id, expires_at, source, created_at").eq("user_id", uid);
  if (error) console.error("[enrollment] 조회 실패", error);
  if (loading !== uid) return; // 그사이 로그아웃·다른 계정
  loading = null;
  loaded = {
    uid,
    list: (data ?? []).map((e) => ({
      courseId: e.course_id as string,
      lessonId: (e.lesson_id as string | null) ?? undefined,
      expiresAt: (e.expires_at as string | null) ?? null,
      source: e.source === "admin" ? "admin" : "order",
      createdAt: e.created_at as string,
    })),
  };
  emit();
}

/** 결제·부여 직후처럼 다시 읽어야 할 때 */
export function invalidateMyEnrollments() {
  loaded = null;
  loading = null;
  emit();
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
const NONE: MyEnrollment[] = [];

/** 내 수강 등록 전체 · 다 읽었는지 */
export function useMyEnrollments(): { ready: boolean; list: MyEnrollment[] } {
  const { user, ready: sessionReady } = useSession();
  const snap = useSyncExternalStore(subscribe, () => loaded, () => null);
  const mock = useDb((s) => s.enrollments);
  const uid = user?.id ?? null;

  useEffect(() => {
    if (authMode === "supabase" && uid) void load(uid);
  }, [uid]);

  if (!sessionReady) return { ready: false, list: NONE };
  if (!uid) return { ready: true, list: NONE };
  if (authMode === "mock") {
    return {
      ready: true,
      list: mock.filter((e) => e.userId === uid).map((e) => ({ courseId: e.courseId, lessonId: e.lessonId, expiresAt: e.expiresAt ?? null, source: e.source, createdAt: e.createdAt })),
    };
  }
  return snap?.uid === uid ? { ready: true, list: snap.list } : { ready: false, list: NONE };
}

export interface EnrollmentState {
  /** 확인이 끝났는지 */
  ready: boolean;
  /** 등록 행이 있음 (만료 포함) */
  has: boolean;
  /** 지금 수강 가능 (만료 전) */
  active: boolean;
  expired: boolean;
  expiresAt: string | null;
  daysLeft: number | null;
  lessonId?: string;
}

export function useEnrollment(courseId: string): EnrollmentState {
  const { ready, list } = useMyEnrollments();
  const now = useNowMinute();
  const e = list.find((x) => x.courseId === courseId);
  if (!e) return { ready, has: false, active: false, expired: false, expiresAt: null, daysLeft: null };
  // 서버 HTML 단계(now 없음)에서는 만료를 판단하지 않는다 — 브라우저에서 바로 다시 그림
  const { expired, daysLeft } = now === null ? { expired: false, daysLeft: null } : expiryOf(e.expiresAt, now);
  return { ready, has: true, active: !expired, expired, expiresAt: e.expiresAt ?? null, daysLeft, lessonId: e.lessonId };
}

/** 지금 수강 중인지 (만료되면 false) */
export function useEnrolled(courseId: string): boolean {
  return useEnrollment(courseId).active;
}
