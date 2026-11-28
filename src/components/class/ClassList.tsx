"use client";

import Link from "next/link";
import { useState } from "react";
import { useDb, won } from "@/data/db";
import ClassCard from "./ClassCard";
import styles from "./class.module.css";

type Filter = "all" | "offline" | "online";

export default function ClassList() {
  const [filter, setFilter] = useState<Filter>("all");
  const courses = useDb((s) => s.courses.filter((c) => c.published));
  const kits = useDb((s) => s.kits.filter((k) => k.published));
  const list = courses.filter((c) => filter === "all" || c.type === filter);

  return (
    <div className="container">
      <header className={styles.listHead}>
        <p className="eyebrow">Class</p>
        <h1>클래스</h1>
        <p>
          화실에서 함께 그리는 오프라인 클래스와, 퇴근 후 집에서 보는 온라인 영상 클래스가 있어요. 온라인 클래스는 DIY 키트와
          함께 시작하면 편합니다.
        </p>
      </header>

      <div className={styles.tabs} role="tablist">
        {(
          [
            ["all", "전체"],
            ["offline", "오프라인 · 화실"],
            ["online", "온라인 · VOD"],
          ] as [Filter, string][]
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={filter === k} className={`${styles.tab} ${filter === k ? styles.tabOn : ""}`} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      <div className={styles.grid}>
        {list.map((c) => (
          <ClassCard key={c.id} course={c} />
        ))}
      </div>

      <section id="kits" className={styles.kits}>
        <div className={styles.listHead} style={{ paddingTop: 0 }}>
          <p className="eyebrow">DIY Kit</p>
          <h2 style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em" }}>DIY 키트</h2>
          <p>온라인 클래스 순서에 맞춰 구성한 재료 상자입니다. 클래스 없이 키트만 구매할 수도 있어요.</p>
        </div>
        <div className={styles.grid}>
          {kits.map((k) => (
            <Link key={k.id} href={`/kits/${k.slug}`} className={`card ${styles.kitCard}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={k.thumbnail} alt="" loading="lazy" />
              <div>
                <h3>{k.name}</h3>
                <p>{k.contents.slice(0, 3).join(" · ")}</p>
                <p style={{ marginTop: 6, color: "var(--ink)", fontWeight: 600 }}>{won(k.price)}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
