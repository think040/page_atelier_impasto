"use client";
// 관리자 렌더링 화면의 표시 순서 (Hierarchy 그룹·항목, Inspector 패널)
// 화면 표시만 바꾸며 3D 장면·사이트 설정에는 영향이 없다. 브라우저(localStorage)에 기억한다.

import { useCallback, useMemo, useSyncExternalStore } from "react";

const PREFIX = "atelier.admin.order.";
const listeners = new Set<() => void>();
let cache: Record<string, string[]> | null = null;

function load(): Record<string, string[]> {
  if (cache) return cache;
  cache = {};
  if (typeof window === "undefined") return cache;
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (!k?.startsWith(PREFIX)) continue;
    try {
      const v = JSON.parse(window.localStorage.getItem(k) ?? "null");
      if (Array.isArray(v)) cache[k.slice(PREFIX.length)] = v.map(String);
    } catch {
      /* 무시 */
    }
  }
  return cache;
}

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** 저장된 순서를 기본 목록과 합친다: 없어진 항목은 빼고, 새 항목은 뒤에 붙인다 */
function merge(stored: string[] | undefined, defaults: string[]): string[] {
  if (!stored) return defaults;
  const set = new Set(defaults);
  const out = stored.filter((id) => set.has(id));
  for (const id of defaults) if (!out.includes(id)) out.push(id);
  return out;
}

/** from 의 항목을 to(그 앞에 끼워 넣을 위치, 0..n) 로 옮긴 새 배열 */
export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from < 0 || from >= arr.length) return arr;
  const t = Math.max(0, Math.min(arr.length, to));
  if (t === from || t === from + 1) return arr;
  const next = arr.slice();
  const [it] = next.splice(from, 1);
  next.splice(t > from ? t - 1 : t, 0, it);
  return next;
}

/**
 * key 별 표시 순서. defaults 는 기본 순서(항목 id).
 * 반환: [순서대로 정렬된 id, move(from, to)]
 */
export function useOrder(key: string, defaults: string[]): [string[], (from: number, to: number) => void] {
  const stored = useSyncExternalStore(
    subscribe,
    () => load()[key],
    () => undefined,
  );
  const defaultsKey = defaults.join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ordered = useMemo(() => merge(stored, defaults), [stored, defaultsKey]);
  const move = useCallback(
    (from: number, to: number) => {
      const next = moveItem(ordered, from, to);
      if (next === ordered) return;
      const c = load();
      cache = { ...c, [key]: next };
      window.localStorage.setItem(PREFIX + key, JSON.stringify(next));
      emit();
    },
    [ordered, key],
  );
  return [ordered, move];
}

/** 모든 표시 순서를 기본으로 */
export function resetOrders() {
  if (typeof window === "undefined") return;
  for (const k of Object.keys(load())) window.localStorage.removeItem(PREFIX + k);
  cache = {};
  emit();
}
