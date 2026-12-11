"use client";
// 브라우저의 사이트 정보: 서버가 넘겨준(캐시된) 값 위에, 관리자가 방금 저장한 값 · 목업 모드에서 저장한 값을 덮어 보여 준다.
// 실제 모드: 저장하면 서버 캐시도 갱신되므로 다음 페이지 이동부터는 서버 값과 같다.

import { useSyncExternalStore } from "react";
import { normalizeSiteInfo, type SiteInfo } from "@/lib/siteInfo";
import { authMode } from "./session";

const KEY = "atelier.siteInfo";
let override: SiteInfo | null = null;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  if (authMode !== "mock") return;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) override = normalizeSiteInfo(JSON.parse(raw));
  } catch {
    /* 깨진 값은 무시 */
  }
}

export const siteInfoStore = {
  get(): SiteInfo | null {
    load();
    return override;
  },
  /** 저장 직후 화면 반영 (목업은 localStorage 에도) */
  set(v: SiteInfo) {
    override = v;
    if (authMode === "mock") localStorage.setItem(KEY, JSON.stringify(v));
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/** 서버 값(server) 기준, 브라우저에 덮어쓴 값이 있으면 그것 */
export function useSiteInfo(server: SiteInfo): SiteInfo {
  return useSyncExternalStore(
    siteInfoStore.subscribe,
    () => siteInfoStore.get() ?? server,
    () => server,
  );
}
