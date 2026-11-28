"use client";

import ClassCard from "@/components/class/ClassCard";
import { useDb } from "@/data/db";
import styles from "@/components/class/class.module.css";

export default function ClassPreview() {
  const list = useDb((s) => s.courses.filter((c) => c.published).slice(0, 3));
  return (
    <div className={styles.grid}>
      {list.map((c) => (
        <ClassCard key={c.id} course={c} />
      ))}
    </div>
  );
}
