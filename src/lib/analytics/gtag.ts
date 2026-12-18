"use client";

// 브라우저 → GA4 (gtag.js). 공개 페이지에서 쓰는 이벤트 보내기.
//  - NEXT_PUBLIC_GA_ID(측정 ID G-…) 가 없으면 아무 것도 하지 않는다
//  - 개발 서버에서는 보내지 않는다 (NEXT_PUBLIC_GA_DEBUG=true 면 보내고 GA 「DebugView」에 표시)
//  - 강사 로그인 · /admin 은 ga-disable 플래그로 집계에서 뺀다 (GoogleAnalytics.tsx)
//  - GA 준비 전에 생긴 이벤트는 잠시 모아 두었다가 준비되면 보낸다

import type { KeyEventName } from "./types";

export const GA_ID = (process.env.NEXT_PUBLIC_GA_ID ?? "").trim();
export const GA_DEBUG = process.env.NEXT_PUBLIC_GA_DEBUG === "true";
/** 이 환경에서 GA 를 켜는지 */
export const gaEnabled = /^G-[A-Z0-9]+$/i.test(GA_ID) && (process.env.NODE_ENV === "production" || GA_DEBUG);

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

let ready = false;
const queue: unknown[][] = [];

/** gtag 초기화 (한 번만). 집계 제외 여부는 먼저 정해서 넘긴다 */
export function initGtag(excluded: boolean) {
  if (!gaEnabled || ready) return;
  setExcluded(excluded);
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag() {
    // gtag.js 는 배열이 아니라 arguments 객체를 기대한다
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", GA_ID, GA_DEBUG ? { debug_mode: true } : {});
  ready = true;
  for (const args of queue.splice(0)) window.gtag(...args);
}

/** 강사 · 관리자 페이지는 집계 제외 (GA 가 보낼 때마다 이 값을 확인한다) */
export function setExcluded(excluded: boolean) {
  if (!gaEnabled) return;
  (window as unknown as Record<string, boolean>)[`ga-disable-${GA_ID}`] = excluded;
}

/** 이벤트 보내기 (GA 가 꺼져 있으면 무시) */
export function track(name: KeyEventName, params: Record<string, unknown> = {}) {
  if (!gaEnabled || typeof window === "undefined") return;
  if (ready && window.gtag) window.gtag("event", name, params);
  else queue.push(["event", name, params]);
}
