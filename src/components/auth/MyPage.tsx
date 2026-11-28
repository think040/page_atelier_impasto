"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDb, won } from "@/data/db";
import { signOut, useSession } from "@/data/session";
import { formatSchedule } from "@/components/class/CourseDetail";
import styles from "@/components/payment/payment.module.css";

export default function MyPage() {
  const { user } = useSession();
  const router = useRouter();
  const db = useDb((s) => s);

  if (!user) {
    return (
      <div className={`container ${styles.result}`}>
        <h1>내 강의실</h1>
        <p>로그인이 필요해요.</p>
        <Link className="btn" href="/login?next=/my">
          로그인
        </Link>
      </div>
    );
  }

  const mine = db.enrollments.filter((e) => e.userId === user.id).map((e) => db.courses.find((c) => c.id === e.courseId)).filter(Boolean);
  const orders = db.orders.filter((o) => o.userId === user.id);
  const done = (lessonId: string) => db.progress.some((p) => p.userId === user.id && p.lessonId === lessonId && p.done);

  return (
    <div className={`container ${styles.wrap}`}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <h1 className={styles.title} style={{ margin: 0 }}>
          {user.name} 님의 강의실
        </h1>
        <button className="btn btn-ghost btn-sm" onClick={() => (signOut(), router.push("/"))}>
          로그아웃
        </button>
      </div>

      <h2 style={{ fontSize: 18, margin: "20px 0 12px" }}>수강 중인 클래스</h2>
      {mine.length === 0 && <p style={{ color: "var(--ink-2)" }}>아직 신청한 클래스가 없어요.</p>}
      <ul className={styles.lines}>
        {mine.map((c) => {
          const lessons = c!.sections.flatMap((s) => s.lessons);
          const n = lessons.filter((l) => done(l.id)).length;
          const order = orders.find((o) => o.items.some((i) => i.id === c!.id));
          const sched = order?.items.find((i) => i.id === c!.id)?.scheduleId;
          const lesson = lessons.find((l) => l.id === sched);
          return (
            <li key={c!.id} className={styles.line}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c!.thumbnail} alt="" />
              <div className={styles.lineBody}>
                <strong>{c!.title}</strong>
                {c!.type === "online" ? (
                  <small>
                    진도 {n}/{lessons.length}
                  </small>
                ) : (
                  <small>{lesson?.schedule ? formatSchedule(lesson.schedule) : lessons[0]?.schedule ? `첫 수업 ${formatSchedule(lessons[0].schedule)}` : ""}</small>
                )}
              </div>
              <div className={styles.lineRight}>
                {c!.type === "online" ? (
                  <Link className="btn btn-sm" href={`/class/${c!.slug}/learn/${lessons.find((l) => !done(l.id))?.id ?? lessons[0].id}`}>
                    이어 보기
                  </Link>
                ) : (
                  <Link className="btn btn-sm btn-ghost" href={`/class/${c!.slug}`}>
                    일정 보기
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <h2 style={{ fontSize: 18, margin: "40px 0 12px" }}>주문 내역</h2>
      {orders.length === 0 && <p style={{ color: "var(--ink-2)" }}>주문 내역이 없어요.</p>}
      <ul className={styles.lines}>
        {orders.map((o) => (
          <li key={o.id} className={styles.line} style={{ gridTemplateColumns: "1fr auto" }}>
            <div className={styles.lineBody}>
              <strong>{o.id}</strong>
              <small>
                {new Date(o.createdAt).toLocaleString("ko-KR")} · {o.items.length}건
              </small>
            </div>
            <strong>{won(o.amount)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
