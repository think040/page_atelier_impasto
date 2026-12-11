"use client";
// 오프라인 신청 인원: Supabase 모드는 서버가 읽어 준 값(캐시, 결제·환불 때 만료), 목업 모드는 목업 DB 로 계산

import { toSeatMap, type SeatMap } from "@/lib/courseStatus";
import { useDb } from "./db";
import { authMode } from "./session";

export function useSeats(server: SeatMap | undefined): SeatMap {
  const enrollments = useDb((s) => s.enrollments);
  if (authMode === "supabase") return server ?? {};
  const counts = new Map<string, number>();
  for (const e of enrollments) {
    const k = `${e.courseId}\n${e.lessonId ?? ""}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return toSeatMap([...counts].map(([k, taken]) => {
    const [course_id, lesson_id] = k.split("\n");
    return { course_id, lesson_id: lesson_id || null, taken };
  }));
}
