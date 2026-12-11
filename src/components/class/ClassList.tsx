"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Course, Kit } from "@/data/types";
import type { SeatMap } from "@/lib/courseStatus";
import { won } from "@/lib/format";
import Reveal from "@/components/site/Reveal";
import ClassCard from "./ClassCard";
import styles from "./class.module.css";

type Filter = "all" | "offline" | "online";

/** 클래스 목록. 데이터는 서버가 넘겨준다 (첫 HTML 에 모든 클래스가 들어감) — 탭 필터만 브라우저에서 */
export default function ClassList({ courses, kits, seats }: { courses: Course[]; kits: Kit[]; seats?: SeatMap }) {
  const [filter, setFilter] = useState<Filter>("all");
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

      <div className={styles.tabs} role="tablist" aria-label="클래스 종류">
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
        {/* 첫 줄(3개)은 바로 보이게 — 가장 먼저 그려지는 사진을 늦추지 않는다. 그 아래는 스크롤하면 떠오른다 */}
        {list.map((c, i) =>
          i < 3 ? (
            <ClassCard key={c.id} course={c} seats={seats} priority />
          ) : (
            <Reveal key={c.id} index={i % 3}>
              <ClassCard course={c} seats={seats} />
            </Reveal>
          ),
        )}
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
              <Image src={k.thumbnail} alt={`${k.name} 구성품 사진`} width={110} height={110} sizes="110px" />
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
