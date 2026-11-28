"use client";
// 1단계 목업 저장소: localStorage 에 보관하는 작은 DB.
// 3단계에서 같은 함수 시그니처를 Supabase 쿼리로 바꾼다 (화면 코드는 그대로).

import { useSyncExternalStore } from "react";
import { SEED_COURSES, SEED_KITS, SEED_WORKS } from "./seed";
import type { CartItem, Comment, Course, Enrollment, Kit, LessonProgress, Order, StudentWork } from "./types";

export interface DbState {
  version: number;
  courses: Course[];
  kits: Kit[];
  works: StudentWork[];
  orders: Order[];
  enrollments: Enrollment[];
  progress: LessonProgress[];
  cart: CartItem[];
}

const KEY = "atelier.db";
const VERSION = 2;

function seed(): DbState {
  return {
    version: VERSION,
    courses: SEED_COURSES,
    kits: SEED_KITS,
    works: SEED_WORKS,
    orders: [],
    enrollments: [],
    progress: [],
    cart: [],
  };
}

let state: DbState = seed();
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DbState;
      if (parsed.version === VERSION) state = parsed;
    }
  } catch {
    /* 손상된 값은 무시하고 시드 사용 */
  }
  window.addEventListener("storage", (e) => {
    if (e.key === KEY && e.newValue) {
      state = JSON.parse(e.newValue);
      listeners.forEach((l) => l());
    }
  });
}

function commit(next: DbState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* 저장 공간 부족 등 */
  }
  listeners.forEach((l) => l());
}

export function getDb(): DbState {
  load();
  return state;
}

const serverSnapshot = seed();

export function useDb<T>(select: (s: DbState) => T): T {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getDb,
    () => serverSnapshot,
  );
  return select(s);
}

export function update(fn: (s: DbState) => DbState) {
  commit(fn(getDb()));
}

export function resetDb() {
  commit(seed());
}

export const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}`;

// ── 강의 ──
export const courses = {
  upsert(c: Course) {
    update((s) => ({ ...s, courses: s.courses.some((x) => x.id === c.id) ? s.courses.map((x) => (x.id === c.id ? c : x)) : [...s.courses, c] }));
  },
  remove(id: string) {
    update((s) => ({ ...s, courses: s.courses.filter((x) => x.id !== id) }));
  },
};

export const kits = {
  upsert(k: Kit) {
    update((s) => ({ ...s, kits: s.kits.some((x) => x.id === k.id) ? s.kits.map((x) => (x.id === k.id ? k : x)) : [...s.kits, k] }));
  },
  remove(id: string) {
    update((s) => ({ ...s, kits: s.kits.filter((x) => x.id !== id) }));
  },
};

// ── 수강생 작품 / 댓글 ──
export const works = {
  upsert(w: StudentWork) {
    update((s) => ({ ...s, works: s.works.some((x) => x.id === w.id) ? s.works.map((x) => (x.id === w.id ? w : x)) : [w, ...s.works] }));
  },
  remove(id: string) {
    update((s) => ({ ...s, works: s.works.filter((x) => x.id !== id) }));
  },
  addComment(workId: string, c: Comment) {
    update((s) => ({ ...s, works: s.works.map((w) => (w.id === workId ? { ...w, comments: [...w.comments, c] } : w)) }));
  },
  removeComment(workId: string, commentId: string) {
    update((s) => ({ ...s, works: s.works.map((w) => (w.id === workId ? { ...w, comments: w.comments.filter((c) => c.id !== commentId) } : w)) }));
  },
  toggleLike(workId: string, userId: string) {
    update((s) => ({
      ...s,
      works: s.works.map((w) => {
        if (w.id !== workId) return w;
        const liked = w.likedBy.includes(userId);
        return { ...w, likedBy: liked ? w.likedBy.filter((u) => u !== userId) : [...w.likedBy, userId], likes: w.likes + (liked ? -1 : 1) };
      }),
    }));
  },
};

// ── 장바구니 / 주문 ──
export const cart = {
  add(item: CartItem) {
    update((s) => {
      const i = s.cart.findIndex((c) => c.kind === item.kind && c.id === item.id && c.scheduleId === item.scheduleId);
      if (i >= 0) {
        if (item.kind === "course") return s;
        const next = s.cart.slice();
        next[i] = { ...next[i], qty: next[i].qty + item.qty };
        return { ...s, cart: next };
      }
      return { ...s, cart: [...s.cart, item] };
    });
  },
  setQty(index: number, qty: number) {
    update((s) => ({ ...s, cart: s.cart.map((c, i) => (i === index ? { ...c, qty: Math.max(1, qty) } : c)) }));
  },
  remove(index: number) {
    update((s) => ({ ...s, cart: s.cart.filter((_, i) => i !== index) }));
  },
  clear() {
    update((s) => ({ ...s, cart: [] }));
  },
};

export function priceOf(s: DbState, item: CartItem): number {
  if (item.kind === "course") return s.courses.find((c) => c.id === item.id)?.price ?? 0;
  return (s.kits.find((k) => k.id === item.id)?.price ?? 0) * item.qty;
}

/** 1단계: 결제 없이 주문 완료 처리 (3단계에서 Toss 승인 API 로 교체) */
export function completeMockOrder(userId: string): Order | null {
  const s = getDb();
  if (!s.cart.length) return null;
  const order: Order = {
    id: uid("ord"),
    userId,
    items: s.cart,
    amount: s.cart.reduce((n, it) => n + priceOf(s, it), 0),
    status: "paid",
    createdAt: new Date().toISOString(),
  };
  const enroll = s.cart
    .filter((c) => c.kind === "course" && !s.enrollments.some((e) => e.userId === userId && e.courseId === c.id))
    .map((c) => ({ userId, courseId: c.id, createdAt: order.createdAt }));
  commit({ ...s, orders: [order, ...s.orders], enrollments: [...s.enrollments, ...enroll], cart: [] });
  return order;
}

export function setLessonDone(userId: string, lessonId: string, done: boolean) {
  update((s) => ({
    ...s,
    progress: [...s.progress.filter((p) => !(p.userId === userId && p.lessonId === lessonId)), { userId, lessonId, done }],
  }));
}

export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
