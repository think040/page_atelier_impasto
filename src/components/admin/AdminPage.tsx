"use client";

import Link from "next/link";
import { useState } from "react";
import { refundOrder } from "@/app/admin/order-actions";
import { useAdminOrders } from "@/data/adminRepo";
import { resetDb, useDb } from "@/data/db";
import { authMode, useSession } from "@/data/session";
import { won } from "@/lib/format";
import SceneInspector from "./SceneInspector";
import ArtworkManager from "./ArtworkManager";
import CourseManager from "./CourseManager";
import KitManager from "./KitManager";
import WorksManager from "./WorksManager";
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
          {authMode === "supabase" ? "Supabase 에 저장 · 저장하면 공개 페이지에 바로 반영" : "목업 모드: 이 브라우저(localStorage)에만 저장"}
        </span>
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
  const { list: orders, loading, error, reload } = useAdminOrders();
  const db = useDb((s) => s);
  const live = authMode === "supabase";
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const refund = async (orderNo: string, amount: number) => {
    const reason = prompt(`${won(amount)} 을(를) 환불합니다. 토스 결제가 전액 취소되고, 수강 신청이 취소되며 키트 재고가 돌아옵니다.
환불 사유를 입력해 주세요.`, "고객 요청");
    if (reason === null) return;
    setBusy(orderNo);
    setMsg("");
    const r = await refundOrder(orderNo, reason);
    setBusy(null);
    setMsg(r.ok ? `${orderNo} 환불했어요` : r.error);
    if (r.ok) await reload();
  };
  const STATUS: Record<string, string> = { paid: live ? "결제 완료" : "결제 완료(목업)", canceled: "취소·환불", failed: "실패", ready: "결제 대기" };
  const itemName = (i: (typeof orders)[number]["items"][number]) =>
    i.title ?? (i.kind === "course" ? db.courses.find((c) => c.id === i.id)?.title : db.kits.find((k) => k.id === i.id)?.name) ?? i.id;
  return (
    <div className={styles.manager}>
      <div className={styles.managerHead}>
        <h2>주문</h2>
        {!live && (
          <button className="btn btn-sm btn-ghost" onClick={() => confirm("샘플 데이터를 처음 상태로 되돌릴까요? (주문·작품·클래스 모두)") && resetDb()}>
            샘플 데이터 초기화
          </button>
        )}
      </div>
      <div className={styles.statusBar} role="status">
        {loading && <span>불러오는 중…</span>}
        {error && <span className={styles.errText}>{error}</span>}
        {msg && <span>{msg}</span>}
      </div>
      {orders.length === 0 && !loading ? (
        <p style={{ color: "var(--ink-2)" }}>아직 주문이 없어요.</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>주문번호</th>
              <th>일시</th>
              <th>주문자</th>
              <th>내역</th>
              <th>배송지</th>
              <th>금액</th>
              <th>상태</th>
              {live && <th />}
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>
                  <small>{o.id}</small>
                </td>
                <td>{new Date(o.createdAt).toLocaleString("ko-KR")}</td>
                <td>{o.buyerName ?? ""}</td>
                <td>
                  {o.items.map((i) => (i.kind === "course" ? itemName(i) : `${itemName(i)} ×${i.qty}`)).join(", ")}
                </td>
                <td>
                  {o.shipping ? (
                    <small>
                      {o.shipping.name} · {o.shipping.phone}
                      <br />({o.shipping.postcode}) {o.shipping.address} {o.shipping.detail}
                      {o.shipping.memo && <><br />메모: {o.shipping.memo}</>}
                    </small>
                  ) : (
                    "-"
                  )}
                </td>
                <td>{won(o.amount)}</td>
                <td>
                  {STATUS[o.status] ?? o.status}
                  {o.method && <small> · {o.method}</small>}
                  {o.failureMessage && o.status !== "paid" && (
                    <>
                      <br />
                      <small>{o.failureMessage}</small>
                    </>
                  )}
                </td>
                {live && (
                  <td>
                    {o.status === "paid" && (
                      <button className="btn btn-sm btn-ghost" disabled={busy !== null} onClick={() => refund(o.id, o.amount)}>
                        {busy === o.id ? "환불 중…" : "환불"}
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
