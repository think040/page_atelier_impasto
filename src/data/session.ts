"use client";
// 로그인 세션 (브라우저).
//  - Supabase 키가 있으면: Supabase Auth(카카오) 세션 + profiles 행
//  - 없으면: 1단계 목업 (localStorage, 체험 계정 버튼)
// 화면 코드는 useSession() 만 쓰므로 두 경우 모두 그대로 동작한다.
// 권한은 화면이 아니라 서버(RLS·서버 코드)가 최종 판단한다 → 여기 값은 표시용.

import { useSyncExternalStore } from "react";
import { supabaseConfigured } from "@/lib/env/public";
import type { Profile } from "./types";

export const authMode: "supabase" | "mock" = supabaseConfigured ? "supabase" : "mock";

export interface SessionSnapshot {
  user: Profile | null;
  /** 세션 확인이 끝났는지 (false 동안은 "로그인 안 됨"으로 단정하지 말 것) */
  ready: boolean;
}

const KEY = "atelier.session";
let snapshot: SessionSnapshot = { user: null, ready: false };
let started = false;
const listeners = new Set<() => void>();
const serverSnapshot: SessionSnapshot = { user: null, ready: false };

function set(next: SessionSnapshot) {
  snapshot = next;
  listeners.forEach((l) => l());
}

// ── Supabase ──
async function loadSupabaseUser(userId: string | null): Promise<Profile | null> {
  if (!userId) return null;
  const { createClient } = await import("@/lib/supabase/client");
  const { data, error } = await createClient()
    .from("profiles")
    .select("id, name, avatar_url, role, provider")
    .eq("id", userId)
    .maybeSingle();
  if (error) console.error("[session] 프로필 조회 실패", error);
  return {
    id: userId,
    name: data?.name ?? "수강생",
    avatar: data?.avatar_url ?? undefined,
    role: data?.role === "instructor" ? "instructor" : "student",
    provider: data?.provider === "google" ? "google" : "kakao",
  };
}

async function startSupabase() {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  let seq = 0;
  const apply = async (userId: string | null) => {
    const mine = ++seq;
    const user = await loadSupabaseUser(userId);
    if (mine === seq) set({ user, ready: true });
  };
  // INITIAL_SESSION 이벤트가 처음 상태를 알려준다 (로그인·로그아웃·토큰 갱신도 같은 경로)
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "TOKEN_REFRESHED" && session?.user.id === snapshot.user?.id) return;
    // 콜백 안에서 Supabase 를 바로 호출하면 교착될 수 있어 다음 틱으로 미룬다
    setTimeout(() => void apply(session?.user.id ?? null), 0);
  });
}

// ── 목업 ──
function startMock() {
  let user: Profile | null = null;
  try {
    user = JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    user = null;
  }
  snapshot = { user, ready: true };
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  if (authMode === "supabase") void startSupabase();
  else startMock();
}

export function useSession(): SessionSnapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      start();
      return () => listeners.delete(l);
    },
    () => {
      start();
      return snapshot;
    },
    () => serverSnapshot,
  );
}

export function getUser(): Profile | null {
  start();
  return snapshot.user;
}

/** 목업 전용 체험 로그인 (Supabase 모드에서는 쓰지 않는다) */
export function signInMock(role: Profile["role"]) {
  if (authMode !== "mock") return;
  const user: Profile =
    role === "instructor"
      ? { id: "u-instructor", name: "JSB (강사)", role: "instructor", provider: "mock" }
      : { id: "u-student", name: "체험 수강생", role: "student", provider: "mock" };
  localStorage.setItem(KEY, JSON.stringify(user));
  set({ user, ready: true });
}

export async function signOut() {
  if (authMode === "supabase") {
    const { createClient } = await import("@/lib/supabase/client");
    const { error } = await createClient().auth.signOut();
    if (error) console.error("[session] 로그아웃 실패", error);
    set({ user: null, ready: true });
    return;
  }
  localStorage.removeItem(KEY);
  set({ user: null, ready: true });
}
