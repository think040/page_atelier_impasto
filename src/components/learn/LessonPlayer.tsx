"use client";

import Link from "next/link";
import { setLessonDone, useDb } from "@/data/db";
import { useSession } from "@/data/session";
import styles from "./learn.module.css";

/**
 * 온라인 강의 플레이어.
 * 1단계: 자리만 잡아 둔 플레이어 (영상 없음)
 * 3단계: @mux/mux-player-react + 서명된 playback 토큰으로 교체
 */
export default function LessonPlayer({ slug, lessonId }: { slug: string; lessonId: string }) {
  const course = useDb((s) => s.courses.find((c) => c.slug === slug));
  const enrollments = useDb((s) => s.enrollments);
  const progress = useDb((s) => s.progress);
  const { user } = useSession();

  if (!course) return <div className="container" style={{ padding: "80px 0" }}>강의를 찾을 수 없어요.</div>;
  const lessons = course.sections.flatMap((s) => s.lessons);
  const idx = lessons.findIndex((l) => l.id === lessonId);
  const lesson = lessons[idx];
  const enrolled = !!user && enrollments.some((e) => e.userId === user.id && e.courseId === course.id);
  const canWatch = lesson && (lesson.preview || enrolled);
  const isDone = (id: string) => !!user && progress.some((p) => p.userId === user.id && p.lessonId === id && p.done);

  return (
    <div className={styles.wrap}>
      <div className={styles.main}>
        <Link href={`/class/${course.slug}`} className={styles.back}>
          ← {course.title}
        </Link>
        <div className={styles.player}>
          {canWatch ? (
            <div className={styles.placeholder}>
              <span className={styles.play} aria-hidden>
                ▶
              </span>
              <p>{lesson.title}</p>
              <small>영상은 3단계에서 Mux 와 연결됩니다 · {lesson.durationMin}분</small>
            </div>
          ) : (
            <div className={styles.placeholder}>
              <p>수강 신청 후 볼 수 있는 영상이에요.</p>
              <Link href={`/class/${course.slug}`} className="btn btn-sm" style={{ marginTop: 12 }}>
                수강 신청하러 가기
              </Link>
            </div>
          )}
        </div>
        {lesson && (
          <div className={styles.meta}>
            <h1>{lesson.title}</h1>
            <div className={styles.metaBtns}>
              {user && enrolled && (
                <button className="btn btn-sm btn-ghost" onClick={() => setLessonDone(user.id, lesson.id, !isDone(lesson.id))}>
                  {isDone(lesson.id) ? "완료 취소" : "수강 완료"}
                </button>
              )}
              {lessons[idx + 1] && (
                <Link className="btn btn-sm" href={`/class/${course.slug}/learn/${lessons[idx + 1].id}`}>
                  다음 영상
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
      <aside className={styles.side}>
        {course.sections.map((sec) => (
          <div key={sec.id}>
            <p className={styles.secTitle}>{sec.title}</p>
            {sec.lessons.map((l) => {
              const open = l.preview || enrolled;
              return open ? (
                <Link key={l.id} href={`/class/${course.slug}/learn/${l.id}`} className={`${styles.item} ${l.id === lessonId ? styles.itemOn : ""}`}>
                  <span>{isDone(l.id) ? "✓" : "·"}</span>
                  {l.title}
                  <small>{l.durationMin}분</small>
                </Link>
              ) : (
                <div key={l.id} className={`${styles.item} ${styles.itemLocked}`}>
                  <span>🔒</span>
                  {l.title}
                  <small>{l.durationMin}분</small>
                </div>
              );
            })}
          </div>
        ))}
      </aside>
    </div>
  );
}
