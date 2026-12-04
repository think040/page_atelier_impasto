"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cart } from "@/data/db";
import { useEnrolled } from "@/data/enrollment";
import type { Course, Kit, Lesson, Schedule } from "@/data/types";
import { won } from "@/lib/format";
import { lessonCount } from "./ClassCard";
import styles from "./class.module.css";

const DAY = ["일", "월", "화", "수", "목", "금", "토"];

export function formatSchedule(s: Schedule) {
  const d = new Date(`${s.date}T00:00:00`);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DAY[d.getDay()]}) ${s.start}–${s.end}`;
}

/** 클래스 상세. 내용은 서버가 넘겨준다(검색에 노출) — 회차 선택·장바구니·수강 여부만 브라우저에서 */
export default function CourseDetail({ course, kits }: { course: Course; kits: Kit[] }) {
  const router = useRouter();
  const [pick, setPick] = useState<string>("");
  const [withKits, setWithKits] = useState<string[]>([]);
  const isEnrolled = useEnrolled(course.id);
  const offline = course.type === "offline";
  // 오프라인 원데이(섹션 1개, 회차별 선택) vs 정규(전 회차 수강)
  const pickOne = offline && course.sections.length === 1 && course.sections[0].lessons.length > 1;
  const relatedKits = course.kitIds.map((id) => kits.find((k) => k.id === id)).filter((k): k is Kit => !!k);
  const firstLesson = course.sections[0]?.lessons[0];
  const totalMin = course.sections.flatMap((s) => s.lessons).reduce((n, l) => n + l.durationMin, 0);

  const addToCart = () => {
    if (pickOne && !pick) return;
    cart.add({ kind: "course", id: course.id, qty: 1, scheduleId: pickOne ? pick : undefined });
    withKits.forEach((id) => cart.add({ kind: "kit", id, qty: 1 }));
    router.push("/cart");
  };

  return (
    <div className={`container ${styles.detail}`}>
      <div className={styles.detailMain}>
        <div className={styles.cover}>
          <Image src={course.thumbnail} alt={`${course.title} 대표 작품 사진`} fill sizes="(max-width: 960px) 100vw, 760px" priority />
        </div>
        <div className={styles.detailTitle}>
          <div style={{ display: "flex", gap: 6 }}>
            <span className={`tag ${offline ? "tag-accent" : "tag-slate"}`}>{offline ? "오프라인" : "온라인"}</span>
            <span className="tag">{course.level}</span>
          </div>
          <h1>{course.title}</h1>
          <p>{course.subtitle}</p>
          <p>{course.summary}</p>
        </div>

        <section>
          <h2 className={styles.blockTitle}>{offline ? "일정과 커리큘럼" : "커리큘럼"}</h2>
          <div className={styles.curriculum}>
            {course.sections.map((sec) => (
              <div key={sec.id} className={styles.section}>
                <div className={styles.sectionTitle}>
                  {sec.title}
                  <span>{sec.lessons.length}개</span>
                </div>
                {sec.lessons.map((l) => (
                  <LessonRow key={l.id} lesson={l} offline={offline} href={!offline && (l.preview || isEnrolled) ? `/class/${course.slug}/learn/${l.id}` : undefined} />
                ))}
              </div>
            ))}
          </div>
        </section>

        {course.detailImages.length > 0 && (
          <section>
            <h2 className={styles.blockTitle}>상세 안내</h2>
            <div className={styles.detailImages}>
              {course.detailImages.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={src} alt={`${course.title} 상세 안내 ${i + 1}`} loading="lazy" decoding="async" />
              ))}
            </div>
          </section>
        )}
      </div>

      <aside className={`card ${styles.side}`}>
        <p className={styles.sidePrice}>{won(course.price)}</p>
        <div>
          {offline ? (
            <>
              <div className={styles.sideRow}>
                <span>장소</span>
                <span>{course.place}</span>
              </div>
              <div className={styles.sideRow}>
                <span>정원</span>
                <span>회차당 {course.capacity}명</span>
              </div>
              <div className={styles.sideRow}>
                <span>{pickOne ? "소요 시간" : "총 회차"}</span>
                <span>{pickOne ? `${firstLesson?.durationMin}분` : `${lessonCount(course)}회`}</span>
              </div>
            </>
          ) : (
            <>
              <div className={styles.sideRow}>
                <span>영상</span>
                <span>
                  {lessonCount(course)}편 · 총 {totalMin}분
                </span>
              </div>
              <div className={styles.sideRow}>
                <span>수강 기간</span>
                <span>결제일부터 1년</span>
              </div>
            </>
          )}
        </div>

        {pickOne && (
          <div className={styles.radioList} role="radiogroup" aria-label="회차 선택">
            <p style={{ fontSize: 13, fontWeight: 600 }}>회차 선택</p>
            {course.sections[0].lessons.map((l) => (
              <label key={l.id} className={`${styles.radio} ${pick === l.id ? styles.radioOn : ""}`}>
                <input type="radio" name="schedule" value={l.id} checked={pick === l.id} onChange={() => setPick(l.id)} />
                <span className={styles.schedule}>
                  {l.schedule ? formatSchedule(l.schedule) : l.title}
                  <small>{l.title}</small>
                </span>
              </label>
            ))}
          </div>
        )}

        {relatedKits.length > 0 && (
          <div className={styles.radioList}>
            <p style={{ fontSize: 13, fontWeight: 600 }}>함께 쓰는 DIY 키트</p>
            {relatedKits.map((k) => (
              <label key={k.id} className={`${styles.radio} ${withKits.includes(k.id) ? styles.radioOn : ""}`}>
                <input
                  type="checkbox"
                  checked={withKits.includes(k.id)}
                  onChange={(e) => setWithKits((v) => (e.target.checked ? [...v, k.id] : v.filter((x) => x !== k.id)))}
                />
                <span className={styles.kitLine}>
                  <Image src={k.thumbnail} alt="" width={44} height={44} sizes="44px" />
                  <span>
                    {k.name}
                    <br />
                    <small style={{ color: "var(--muted)" }}>+{won(k.price)}</small>
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}

        {isEnrolled ? (
          offline ? (
            <p className="tag tag-accent" style={{ justifySelf: "start" }}>
              신청 완료
            </p>
          ) : (
            <Link className="btn" href={`/class/${course.slug}/learn/${firstLesson?.id}`}>
              강의실 입장
            </Link>
          )
        ) : (
          <button className="btn btn-key" onClick={addToCart} disabled={pickOne && !pick}>
            {offline ? "신청하기" : "수강 신청"}
          </button>
        )}
        <p className={styles.notice}>
          {offline
            ? "수업 3일 전까지 전액 환불, 이후에는 다른 회차로 한 번 옮길 수 있어요."
            : "미리보기 영상은 결제 없이 볼 수 있어요. 결제는 토스페이먼츠로 진행됩니다."}
        </p>
      </aside>
    </div>
  );
}

function LessonRow({ lesson, offline, href }: { lesson: Lesson; offline: boolean; href?: string }) {
  const body = (
    <>
      <span className={styles.schedule}>
        {lesson.title}
        {offline && lesson.schedule && (
          <small>
            {formatSchedule(lesson.schedule)} · {lesson.schedule.place}
          </small>
        )}
      </span>
      <span className={styles.lessonMeta}>
        {!offline && lesson.preview && <span className="tag tag-slate">미리보기</span>}
        {!offline && lesson.videoStatus !== undefined && lesson.videoStatus !== "ready" && <span className="tag">준비 중</span>}
        {lesson.durationMin}분
      </span>
    </>
  );
  return href ? (
    <Link href={href} className={styles.lesson}>
      {body}
    </Link>
  ) : (
    <div className={styles.lesson}>{body}</div>
  );
}
