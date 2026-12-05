"use client";
// 서버가 읽은(캐시된) 렌더링 설정·프리셋·전시 작품·아틀리에 작품 목록을 브라우저 스토어에 넣고 자식(3D 화면)을 그린다.
// 자식보다 먼저 실행돼야 첫 화면부터 저장된 설정으로 그려진다 → children 을 감싸는 형태.

import type { ReactNode } from "react";
import type { Artwork } from "@/scene/artworks";
import { artworkStore } from "@/scene/artworkStore";
import { heroArtworkStore } from "@/scene/heroArtworks";
import { hydratePresets } from "@/scene/presets";
import { settingsStore } from "@/scene/settings";

export interface SiteDataValue {
  settings: { scene: unknown | null; presets: { hero: unknown | null; gallery: unknown | null }; heroArtworks?: unknown | null };
  artworks?: Artwork[];
}

let presetsDone = false;

export default function SiteData({ value, children }: { value: SiteDataValue; children: ReactNode }) {
  // 프리셋 → 설정 순서 (저장된 설정이 없으면 ★ 프리셋을 쓰므로)
  if (typeof window === "undefined" || !presetsDone) {
    hydratePresets(value.settings.presets);
    if (typeof window !== "undefined") presetsDone = true;
  }
  settingsStore.hydrate(value.settings.scene);
  heroArtworkStore.hydrate(value.settings.heroArtworks ?? null);
  artworkStore.hydrate(value.artworks);
  return <>{children}</>;
}
