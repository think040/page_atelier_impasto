"use client";

import Link from "next/link";
import { useState } from "react";
import { authMode, useSession } from "@/data/session";
import SceneInspector from "./SceneInspector";
import ArtworkManager from "./ArtworkManager";
import CourseManager from "./CourseManager";
import KitManager from "./KitManager";
import OrderManager from "./OrderManager";
import WorksManager from "./WorksManager";
import RemoteSyncStatus from "./RemoteSyncStatus";
import styles from "./admin.module.css";

type Tab = "scene" | "artworks" | "courses" | "kits" | "works" | "orders";

const TABS: [Tab, string][] = [
  ["scene", "렌더링"],
  ["artworks", "전시 작품"],
  ["courses", "클래스"],
  ["kits", "DIY 키트"],
  ["works", "수강생 작품"],
  ["orders", "주문"],
];

export default function AdminPage() {
  const { user, ready } = useSession();
  const [tab, setTab] = useState<Tab>("scene");

  if (!ready) {
    return (
      <div className={`container ${styles.guard}`}>
        <p>불러오는 중…</p>
      </div>
    );
  }

  if (!user || user.role !== "instructor") {
    return (
      <div className={`container ${styles.guard}`}>
        <h1>관리자</h1>
        <p>강사 계정으로 로그인해야 들어올 수 있어요.</p>
        <Link className="btn" href="/login?next=/admin">
          로그인
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      <nav className={styles.tabs}>
        {TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? styles.tabOn : ""} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
        <span className={styles.tabsNote}>
          {authMode === "supabase" ? (
            "Supabase 에 저장 · 저장하면 공개 페이지에 바로 반영"
          ) : (
            <strong className={styles.mockNote}>
              목업 모드: DB 내용이 아님 · 이 브라우저(localStorage)에만 저장 (.env.local 의 Supabase 키 확인)
            </strong>
          )}
          <RemoteSyncStatus />
        </span>
      </nav>
      {tab === "scene" && <SceneInspector />}
      {tab === "artworks" && <ArtworkManager />}
      {tab === "courses" && <CourseManager />}
      {tab === "kits" && <KitManager />}
      {tab === "works" && <WorksManager />}
      {tab === "orders" && <OrderManager />}
    </div>
  );
}

