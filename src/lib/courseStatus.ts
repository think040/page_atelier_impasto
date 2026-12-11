// 클래스 상태 계산 (서버·브라우저 공용, 순수 함수)
//  - 오프라인: 회차 날짜가 지났는지 · 신청 인원/정원
//  - 온라인: 수강 기간 표시 · 회원별 만료
// 날짜는 한국 시간(KST) 기준 YYYY-MM-DD 문자열로 비교한다 (회차 날짜가 그 형식).

import type { Course, Lesson } from "@/data/types";

/** 한국 시간 오늘 (YYYY-MM-DD) */
export function todayKst(now: number = Date.now()): string {
  return new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 오프라인 신청 인원: 클래스 id → { total: 전체, byLesson: 회차 id → 인원 } (회차 없이 신청한 수강은 total 에만) */
export type SeatMap = Record<string, { total: number; byLesson: Record<string, number> }>;

export function toSeatMap(rows: { course_id: string; lesson_id: string | null; taken: number }[]): SeatMap {
  const map: SeatMap = {};
  for (const r of rows) {
    const m = (map[r.course_id] ??= { total: 0, byLesson: {} });
    m.total += r.taken;
    if (r.lesson_id) m.byLesson[r.lesson_id] = (m.byLesson[r.lesson_id] ?? 0) + r.taken;
  }
  return map;
}

export const allLessons = (c: Course): Lesson[] => c.sections.flatMap((s) => s.lessons);

/** 회차 날짜가 지났는지 (날짜가 없으면 지나지 않은 것으로 본다) */
export const lessonEnded = (l: Lesson, today: string) => Boolean(l.schedule?.date) && l.schedule!.date < today;

/** 오프라인 원데이처럼 회차를 하나 골라 신청하는 클래스 */
export const picksOneSession = (c: Course) => c.type === "offline" && c.sections.length === 1 && c.sections[0].lessons.length > 1;

/** 오프라인 클래스가 끝났는지: 날짜가 있는 회차가 있고 모두 지남
 *  - 원데이(회차 선택): 모든 회차가 지나면
 *  - 정규(전 회차 수강): 첫 회차가 지나면 신청 마감, 마지막 회차가 지나면 종료 → 여기서는 「종료」만 */
export function courseEnded(c: Course, today: string): boolean {
  if (c.type !== "offline") return false;
  const dated = allLessons(c).filter((l) => l.schedule?.date);
  return dated.length > 0 && dated.every((l) => lessonEnded(l, today));
}

/** 다가오는(오늘 포함) 회차 중 가장 이른 것 */
export function nextSession(c: Course, today: string | null): Lesson | undefined {
  const dated = allLessons(c)
    .filter((l) => l.schedule?.date)
    .sort((a, b) => (a.schedule!.date + a.schedule!.start).localeCompare(b.schedule!.date + b.schedule!.start));
  if (!today) return dated[0];
  return dated.find((l) => !lessonEnded(l, today));
}

/** 이 회차(없으면 클래스 전체)의 신청 인원 */
export function seatsTaken(seats: SeatMap | undefined, c: Course, lessonId?: string): number {
  const m = seats?.[c.id];
  if (!m) return 0;
  return lessonId ? (m.byLesson[lessonId] ?? 0) : m.total;
}

/** 수강 기간 문구 */
export function accessLabel(days?: number | null): string {
  if (!days) return "제한 없음";
  if (days % 365 === 0) return `결제일부터 ${days / 365}년`;
  if (days % 30 === 0 && days <= 330) return `결제일부터 ${days / 30}개월`;
  return `결제일부터 ${days}일`;
}

/** 회원 수강 만료 상태 */
export function expiryOf(expiresAt: string | null | undefined, now: number = Date.now()): { expired: boolean; daysLeft: number | null } {
  if (!expiresAt) return { expired: false, daysLeft: null };
  const t = new Date(expiresAt).getTime();
  if (!Number.isFinite(t)) return { expired: false, daysLeft: null };
  // 남은 날 = 한국 날짜 차이 (오늘 끝나면 0 → "D-0", 내일 끝나면 1)
  const days = (Date.parse(todayKst(t)) - Date.parse(todayKst(now))) / 86_400_000;
  return { expired: t <= now, daysLeft: Math.max(0, Math.round(days)) };
}

/** 만료일 표시 (한국 시간 YYYY.MM.DD) */
export function dateDots(iso: string): string {
  return todayKst(new Date(iso).getTime()).replaceAll("-", ".");
}
