"use client";

import Link from "next/link";
import { useState } from "react";
import { resetDb, useDb, won } from "@/data/db";
import { useSession } from "@/data/session";
import SceneInspector from "./SceneInspector";
import ArtworkManager from "./ArtworkManager";
import CourseManager from "./CourseManager";
import KitManager from "./KitManager";
import WorksManager from "./WorksManager";
import styles from "./admin.module.css";

type Tab = "scene" | "artworks" | "courses" | "kits" | "works" | "orders";

const TABS: [Tab, string][] = [
  ["scene", "조명 · 렌더"],
  ["artworks", "전시 작품"],
  ["courses", "클래스"],
  ["kits", "DIY 키트"],
  ["works", "수강생 작품"],
  ["orders", "주문"],
];

export default function AdminPage() {
  const { user } = useSession();
  const [tab, setTab] = useState<Tab>("scene");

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
        <span className={styles.tabsNote}>1단계 목업: 브라우저(localStorage)에 저장 · 3단계에서 Supabase 로 연결</span>
      </nav>
      {tab === "scene" && <SceneInspector />}
      {tab === "artworks" && <ArtworkManager />}
      {tab === "courses" && <CourseManager />}
      {tab === "kits" && <KitManager />}
      {tab === "works" && <WorksManager />}
      {tab === "orders" && <Orders />}
    </div>
  );
}

function Orders() {
  const orders = useDb((s) => s.orders);
  const db = useDb((s) => s);
  return (
    <div className={styles.manager}>
      <div className={styles.managerHead}>
        <h2>주문</h2>
        <button className="btn btn-sm btn-ghost" onClick={() => confirm("샘플 데이터를 처음 상태로 되돌릴까요? (주문·작품·클래스 모두)") && resetDb()}>
          샘플 데이터 초기화
        </button>
      </div>
      {orders.length === 0 ? (
        <p style={{ color: "var(--ink-2)" }}>아직 주문이 없어요.</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>주문번호</th>
              <th>일시</th>
              <th>내역</th>
              <th>금액</th>
              <th>상태</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>{o.id}</td>
                <td>{new Date(o.createdAt).toLocaleString("ko-KR")}</td>
                <td>
                  {o.items
                    .map((i) => (i.kind === "course" ? db.courses.find((c) => c.id === i.id)?.title : `${db.kits.find((k) => k.id === i.id)?.name} ×${i.qty}`))
                    .join(", ")}
                </td>
                <td>{won(o.amount)}</td>
                <td>{o.status === "paid" ? "결제 완료(목업)" : o.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
