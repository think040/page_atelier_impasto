"use client";
// 장바구니 표시용 상품 정보. Supabase 모드는 DB 의 공개 클래스·키트(가격·재고·회차)를, 목업 모드는 localStorage DB 를 쓴다.
// 실제 결제 금액은 서버가 다시 계산한다 — 여기 값은 화면 표시용.

import { useEffect, useState } from "react";
import { useDb } from "./db";
import { COURSE_SELECT, KIT_SELECT, toCourse, toKit, type Row } from "./mappers";
import { authMode } from "./session";
import type { CartItem, Course, Kit } from "./types";

export function useCartCatalog(items: CartItem[]): { courses: Course[]; kits: Kit[]; ready: boolean } {
  const mock = useDb((s) => ({ courses: s.courses, kits: s.kits }));
  const [remote, setRemote] = useState<{ key: string; courses: Course[]; kits: Kit[] } | null>(null);
  const courseIds = [...new Set(items.filter((i) => i.kind === "course").map((i) => i.id))].sort();
  const kitIds = [...new Set(items.filter((i) => i.kind === "kit").map((i) => i.id))].sort();
  const key = `${courseIds.join(",")}|${kitIds.join(",")}`;

  useEffect(() => {
    if (authMode !== "supabase") return;
    let alive = true;
    void (async () => {
      const { createClient } = await import("@/lib/supabase/client");
      const sb = createClient();
      const [cs, ks] = await Promise.all([
        courseIds.length ? sb.from("courses").select(COURSE_SELECT).in("id", courseIds) : Promise.resolve({ data: [], error: null }),
        kitIds.length ? sb.from("kits").select(KIT_SELECT).in("id", kitIds) : Promise.resolve({ data: [], error: null }),
      ]);
      if (cs.error || ks.error) console.error("[cart] 상품 조회 실패", cs.error ?? ks.error);
      if (alive)
        setRemote({
          key,
          courses: ((cs.data ?? []) as unknown as Row[]).map(toCourse),
          kits: ((ks.data ?? []) as unknown as Row[]).map(toKit),
        });
    })();
    return () => {
      alive = false;
    };
    // key 가 ids 를 대표한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (authMode === "mock") return { ...mock, ready: true };
  return remote?.key === key ? { courses: remote.courses, kits: remote.kits, ready: true } : { courses: [], kits: [], ready: false };
}
