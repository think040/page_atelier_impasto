"use client";

import Image from "next/image";
import Link from "next/link";
import { useEnrollment } from "@/data/enrollment";
import { useSeats } from "@/data/seats";
import type { Course } from "@/data/types";
import { courseEnded, nextSession, picksOneSession, seatsTaken, type SeatMap } from "@/lib/courseStatus";
import { won } from "@/lib/format";
import { useTodayKst } from "@/lib/useToday";
import styles from "./class.module.css";

export function nextSchedule(c: Course) {
  const all = c.sections.flatMap((s) => s.lessons).filter((l) => l.schedule);
  return all[0]?.schedule;
}

export function lessonCount(c: Course) {
  return c.sections.reduce((n, s) => n + s.lessons.length, 0);
}

/**
 * 클래스 카드. 내용은 서버가 넘겨준다.
 * 날짜·회원에 따라 달라지는 표시(오프라인 종료 · 신청 인원 · 온라인 수강 만료)는 브라우저에서 — 페이지는 몇 시간씩 캐시되기 때문.
 */
export default function ClassCard({ course, seats, priority = false }: { course: Course; seats?: SeatMap; priority?: boolean }) {
  const today = useTodayKst();
  const seatMap = useSeats(seats);
  const mine = useEnrollment(course.id);
  const offline = course.type === "offline";
  const ended = today !== null && courseEnded(course, today);
  const sch = nextSession(course, today);
  const cap = course.capacity;
  // 원데이는 가장 가까운 회차, 정규는 클래스 전체 인원
  const taken = offline ? seatsTaken(seatMap, course, picksOneSession(course) ? sch?.id : undefined) : 0;
  const full = offline && !!cap && taken >= cap;

  let badge: { text: string; tone: "end" | "on" | "warn" } | null = null;
  if (ended) badge = { text: "종료", tone: "end" };
  else if (!offline && mine.has) badge = mine.expired ? { text: "수강 기간 만료", tone: "end" } : { text: mine.daysLeft !== null ? `수강 중 · D-${mine.daysLeft}` : "수강 중", tone: "on" };
  else if (offline && mine.has) badge = { text: "신청 완료", tone: "on" };
  else if (full) badge = { text: "마감", tone: "warn" };

  return (
    <Link href={`/class/${course.slug}`} className={`${styles.card} ${ended ? styles.cardEnded : ""}`}>
      <div className={styles.thumb}>
        <Image
          src={course.thumbnail}
          alt={`${course.title} 대표 작품 사진`}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 380px"
          priority={priority}
        />
        <span className={`tag ${offline ? "tag-accent" : "tag-slate"} ${styles.typeTag}`}>{offline ? "오프라인" : "온라인"}</span>
        {badge && <span className={`${styles.stateTag} ${styles[`state_${badge.tone}`]}`}>{badge.text}</span>}
      </div>
      <div className={styles.cardBody}>
        <p className={styles.cardSub}>{course.subtitle}</p>
        <h3>{course.title}</h3>
        <p className={styles.cardMeta}>
          {!offline
            ? `영상 ${lessonCount(course)}편 · ${course.level}`
            : ended
              ? "모든 회차가 끝났어요"
              : sch?.schedule
                ? `${sch.schedule.date.slice(5).replace("-", ".")} ${sch.schedule.start}${lessonCount(course) > 1 ? " 외" : ""} · ${cap ? `신청 ${taken}/${cap}명` : "정원 없음"}`
                : cap
                  ? `신청 ${taken}/${cap}명`
                  : ""}
        </p>
        <p className={styles.price}>{won(course.price)}</p>
      </div>
    </Link>
  );
}
