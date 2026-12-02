import ClassCard from "@/components/class/ClassCard";
import { getCourses } from "@/lib/queries/public";
import styles from "@/components/class/class.module.css";

/** 홈의 클래스 미리보기 (서버에서 그림 — 캐시된 클래스 목록 앞 3개) */
export default async function ClassPreview() {
  const list = (await getCourses()).slice(0, 3);
  return (
    <div className={styles.grid}>
      {list.map((c) => (
        <ClassCard key={c.id} course={c} />
      ))}
    </div>
  );
}
