import Link from "next/link";
import styles from "@/components/payment/payment.module.css";

export default async function PaySuccess({ searchParams }: { searchParams: Promise<{ orderId?: string }> }) {
  const { orderId } = await searchParams;
  return (
    <div className={`container ${styles.result}`}>
      <p className="eyebrow">Order complete</p>
      <h1>신청이 완료되었어요</h1>
      <p style={{ color: "var(--ink-2)" }}>주문번호 {orderId ?? "-"} · 내 강의실에서 신청 내역과 온라인 영상을 볼 수 있어요.</p>
      <div style={{ display: "flex", gap: 8 }}>
        <Link className="btn" href="/my">
          내 강의실
        </Link>
        <Link className="btn btn-ghost" href="/class">
          클래스 더 보기
        </Link>
      </div>
    </div>
  );
}
