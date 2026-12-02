import Image from "next/image";
import Link from "next/link";
import type { Course } from "@/data/types";
import { won } from "@/lib/format";
import styles from "./class.module.css";

export function nextSchedule(c: Course) {
  const all = c.sections.flatMap((s) => s.lessons).filter((l) => l.schedule);
  return all[0]?.schedule;
}

export function lessonCount(c: Course) {
  return c.sections.reduce((n, s) => n + s.lessons.length, 0);
}

export default function ClassCard({ course, priority = false }: { course: Course; priority?: boolean }) {
  const sch = nextSchedule(course);
  return (
    <Link href={`/class/${course.slug}`} className={styles.card}>
      <div className={styles.thumb}>
        <Image
          src={course.thumbnail}
          alt={`${course.title} 대표 작품 사진`}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 380px"
          priority={priority}
        />
        <span className={`tag ${course.type === "online" ? "tag-slate" : "tag-accent"} ${styles.typeTag}`}>
          {course.type === "online" ? "온라인" : "오프라인"}
        </span>
      </div>
      <div className={styles.cardBody}>
        <p className={styles.cardSub}>{course.subtitle}</p>
        <h3>{course.title}</h3>
        <p className={styles.cardMeta}>
          {course.type === "online"
            ? `영상 ${lessonCount(course)}편 · ${course.level}`
            : sch
              ? `${sch.date.slice(5).replace("-", ".")} ${sch.start} 외 · 정원 ${course.capacity}명`
              : `정원 ${course.capacity}명`}
        </p>
        <p className={styles.price}>{won(course.price)}</p>
      </div>
    </Link>
  );
}
