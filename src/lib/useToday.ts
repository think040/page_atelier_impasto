"use client";

import { useSyncExternalStore } from "react";
import { todayKst } from "./courseStatus";

const noop = () => () => {};

/**
 * 한국 시간 오늘 (YYYY-MM-DD). 서버 HTML(캐시됨)에서는 null → 날짜에 따른 표시(종료 · 만료)는 브라우저에서만 그린다.
 * 캐시된 페이지가 하루를 넘겨도 지난 회차가 「신청 가능」으로 보이지 않게 하려는 것.
 */
export function useTodayKst(): string | null {
  return useSyncExternalStore(noop, () => todayKst(), () => null);
}

/** 지금 시각(ms) — 만료 계산용. 서버에서는 null. 페이지를 여는 동안 1분 단위로만 바뀐다 */
export function useNowMinute(): number | null {
  return useSyncExternalStore(noop, () => Math.floor(Date.now() / 60_000) * 60_000, () => null);
}
