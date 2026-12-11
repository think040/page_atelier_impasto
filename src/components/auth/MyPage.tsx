"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useClassroom } from "@/data/classroom";
import { won } from "@/lib/format";
import { signOut, useSession } from "@/data/session";
import { formatSchedule } from "@/components/class/CourseDetail";
import { dateDots, expiryOf } from "@/lib/courseStatus";
import { useNowMinute } from "@/lib/useToday";
import styles from "@/components/payment/payment.module.css";

export default function MyPage() {
  const { user, ready } = useSession();
  const router = useRouter();
  const room = useClassroom();
  const now = useNowMinute();

  if (!ready) {
    return (
      <div className={`container ${styles.result}`}>
        <p>불러오는 중…</p>
      </div>
    );
  }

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

  const orders = room.orders;
  const done = (lessonId: string) => room.done.has(lessonId);

  return (
    <div className={`container ${styles.wrap}`}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <h1 className={styles.title} style={{ margin: 0 }}>
          {user.name} 님의 강의실
        </h1>
        <button className="btn btn-ghost btn-sm" onClick={async () => (await signOut(), router.push("/"))}>
          로그아웃
        </button>
      </div>

      <h2 style={{ fontSize: 18, margin: "20px 0 12px" }}>수강 중인 클래스</h2>
      {!room.ready && <p style={{ color: "var(--ink-2)" }}>불러오는 중…</p>}
      {room.error && <p style={{ color: "#b3261e" }}>{room.error}</p>}
      {room.ready && room.items.length === 0 && <p style={{ color: "var(--ink-2)" }}>아직 신청한 클래스가 없어요.</p>}
      <ul className={styles.lines}>
        {room.items.map(({ course: c, lessonId: sched, expiresAt }) => {
          const lessons = c!.sections.flatMap((s) => s.lessons);
          const exp = now === null ? { expired: false, daysLeft: null } : expiryOf(expiresAt, now);
          const n = lessons.filter((l) => done(l.id)).length;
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
                    {expiresAt && (exp.expired ? ` · 수강 기간 만료 (${dateDots(expiresAt)})` : ` · ${dateDots(expiresAt)}까지${exp.daysLeft !== null ? ` (D-${exp.daysLeft})` : ""}`)}
                  </small>
                ) : (
                  <small>{lesson?.schedule ? formatSchedule(lesson.schedule) : lessons[0]?.schedule ? `첫 수업 ${formatSchedule(lessons[0].schedule)}` : ""}</small>
                )}
              </div>
              <div className={styles.lineRight}>
                {c!.type === "online" && exp.expired ? (
                  <Link className="btn btn-sm btn-ghost" href={`/class/${c!.slug}`}>
                    다시 신청
                  </Link>
                ) : c!.type === "online" ? (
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
      {room.ready && orders.length === 0 && <p style={{ color: "var(--ink-2)" }}>주문 내역이 없어요.</p>}
      <ul className={styles.lines}>
        {orders.map((o) => (
          <li key={o.id} className={styles.line} style={{ gridTemplateColumns: "1fr auto" }}>
            <div className={styles.lineBody}>
              <strong>
                <Link href={`/payments/orders/${o.id}`}>{o.id}</Link>
              </strong>
              <small>
                {new Date(o.createdAt).toLocaleString("ko-KR")} · {o.items.length}건 · {{ paid: "결제 완료", canceled: "취소·환불", failed: "실패", ready: "결제 대기" }[o.status]}
              </small>
            </div>
            <strong>{won(o.amount)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
