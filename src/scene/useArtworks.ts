"use client";

import { useEffect, useSyncExternalStore } from "react";
import { DEFAULT_ARTWORKS, type Artwork } from "./artworks";
import { artworkStore } from "./artworkStore";

/** 전시 작품 9점 (관리자 편집값 반영). 처음 호출 시 IndexedDB 에서 사진을 불러온다 */
export function useArtworks(): Artwork[] {
  useEffect(() => {
    artworkStore.load();
  }, []);
  return useSyncExternalStore(
    (l) => artworkStore.subscribe(l),
    () => artworkStore.get(),
    () => DEFAULT_ARTWORKS,
  );
}
