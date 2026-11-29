"use client";

import { useSyncExternalStore } from "react";
import { settingsStore, type SiteSettings } from "./settings";

/** 사이트 설정 (관리자 렌더링) 구독 */
export function useSiteSettings(): SiteSettings {
  return useSyncExternalStore(
    (l) => settingsStore.subscribe(l),
    () => settingsStore.get(),
    () => settingsStore.get(),
  );
}
