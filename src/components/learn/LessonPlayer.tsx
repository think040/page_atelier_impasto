"use client";

import Link from "next/link";
import { useEnrollment } from "@/data/enrollment";
import { dateDots } from "@/lib/courseStatus";
import { useLessonProgress } from "@/data/progress";
import { useSession } from "@/data/session";
import type { Course } from "@/data/types";
import VideoPlayer from "./VideoPlayer";
import styles from "./learn.module.css";

/**
 * 온라인 강의실. 클래스 정보는 서버가 넘겨주고, 영상은 서버가 시청 권한을 확인한 뒤
 * 서명 토큰과 함께 내려준다(Mux signed playback). 수강 완료 표시는 lesson_progress.
 */
export default function LessonPlayer({ course, lessonId }: { course: Course; lessonId: string }) {
  const { user } = useSession();
  const mine = useEnrollment(course.id);
  const enrolled = mine.active;
  const lessons = course.sections.flatMap((s) => s.lessons);
  const idx = lessons.findIndex((l) => l.id === lessonId);
  const lesson = lessons[idx];
  const progress = useLessonProgress(lessons.map((l) => l.id));
  const isDone = (id: string) => progress.done.has(id);

  if (!lesson) {
    return (
      <div className="container" style={{ padding: "80px 0" }}>
        <p>레슨을 찾을 수 없어요.</p>
        <Link href={`/class/${course.slug}`} className="btn btn-sm btn-ghost" style={{ marginTop: 12 }}>
          클래스로 돌아가기
        </Link>
      </div>
    );
  }
  const canOpen = (l: (typeof lessons)[number]) => l.preview || enrolled || user?.role === "instructor";

  return (
    <div className={styles.wrap}>
      <div className={styles.main}>
        <Link href={`/class/${course.slug}`} className={styles.back}>
          ← {course.title}
        </Link>
        <div className={styles.player}>
          <VideoPlayer key={lesson.id} lessonId={lesson.id} title={lesson.title} courseSlug={course.slug} />
        </div>
        <div className={styles.meta}>
          <h1>{lesson.title}</h1>
          <div className={styles.metaBtns}>
            {user && enrolled && (
              <button className="btn btn-sm btn-ghost" onClick={() => progress.toggle(lesson.id, !isDone(lesson.id))}>
                {isDone(lesson.id) ? "완료 취소" : "수강 완료"}
              </button>
            )}
            {lessons[idx + 1] && canOpen(lessons[idx + 1]) && (
              <Link className="btn btn-sm" href={`/class/${course.slug}/learn/${lessons[idx + 1].id}`}>
                다음 영상
              </Link>
            )}
          </div>
        </div>
        {mine.expired && user?.role !== "instructor" && (
          <p role="status" style={{ fontSize: 13, color: "var(--ink-2)" }}>
            수강 기간이 {mine.expiresAt ? `${dateDots(mine.expiresAt)}에 ` : ""}끝났어요. 미리보기 영상만 볼 수 있어요 —{" "}
            <Link href={`/class/${course.slug}`}>다시 신청하기</Link>
          </p>
        )}
        {progress.error && (
          <p role="alert" style={{ color: "#b3261e", fontSize: 13 }}>
            {progress.error}
          </p>
        )}
      </div>
      <aside className={styles.side}>
        {course.sections.map((sec) => (
          <div key={sec.id}>
            <p className={styles.secTitle}>{sec.title}</p>
            {sec.lessons.map((l) => {
              const label = l.videoStatus && l.videoStatus !== "ready" ? " · 준비 중" : "";
              return canOpen(l) ? (
                <Link key={l.id} href={`/class/${course.slug}/learn/${l.id}`} className={`${styles.item} ${l.id === lessonId ? styles.itemOn : ""}`}>
                  <span>{isDone(l.id) ? "✓" : "·"}</span>
                  {l.title}
                  <small>
                    {l.durationMin}분{label}
                  </small>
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
