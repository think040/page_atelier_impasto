"use client";
// 1단계 목업 로그인 세션. 3단계에서 Supabase Auth(카카오 OAuth) 세션으로 교체한다.

import { useSyncExternalStore } from "react";
import type { Profile } from "./types";

const KEY = "atelier.session";
let user: Profile | null = null;
let loaded = false;
const listeners = new Set<() => void>();
let snapshot: { user: Profile | null } = { user: null };
const empty = { user: null };

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    user = JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    user = null;
  }
  snapshot = { user };
}

function set(next: Profile | null) {
  user = next;
  snapshot = { user };
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

export function useSession(): { user: Profile | null } {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => {
      load();
      return snapshot;
    },
    () => empty,
  );
}

export function getUser(): Profile | null {
  load();
  return user;
}

/** 목업 카카오 로그인 */
export function signInMock(role: Profile["role"]) {
  set(
    role === "instructor"
      ? { id: "u-instructor", name: "한결 (강사)", role: "instructor", provider: "mock" }
      : { id: "u-student", name: "체험 수강생", role: "student", provider: "mock" },
  );
}

export function signOut() {
  set(null);
}
