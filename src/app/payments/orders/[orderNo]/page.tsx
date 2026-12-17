import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import OrderResultActions from "@/components/payment/OrderResultActions";
import TrackPurchase from "@/components/payment/TrackPurchase";
import { requireUser } from "@/lib/auth/server";
import { won } from "@/lib/format";
import { getMyOrder } from "@/lib/orders";
import styles from "@/components/payment/payment.module.css";

export const metadata: Metadata = { title: "주문 결과", robots: { index: false } };
export const instant = false;

const HEAD: Record<string, { eyebrow: string; title: string }> = {
  paid: { eyebrow: "Order complete", title: "결제가 완료되었어요" },
  ready: { eyebrow: "Pending", title: "결제를 확인하고 있어요" },
  failed: { eyebrow: "Failed", title: "결제가 완료되지 않았어요" },
  canceled: { eyebrow: "Canceled", title: "주문이 취소되었어요" },
};

export default async function OrderPage({ params }: { params: Promise<{ orderNo: string }> }) {
  const { orderNo } = await params;
  await requireUser(`/payments/orders/${orderNo}`);
  const o = await getMyOrder(orderNo);
  if (!o) notFound();
  const head = HEAD[o.status] ?? HEAD.ready;
  const hasCourse = o.items.some((l) => l.kind === "course");

  return (
    <div className={`container ${styles.result}`}>
      <p className="eyebrow">{head.eyebrow}</p>
      <h1>{head.title}</h1>
      <p style={{ color: "var(--ink-2)" }}>
        주문번호 {o.orderNo} · {o.orderName} · {won(o.amount)}
        {o.method && ` · ${o.method}`}
      </p>
      {o.failureMessage && o.status !== "paid" && <p style={{ color: "#b3261e" }}>{o.failureMessage}</p>}
      {o.status === "paid" && <TrackPurchase orderNo={o.orderNo} amount={o.amount} items={o.items} />}
      {o.status === "paid" && (
        <p style={{ color: "var(--ink-2)" }}>
          {hasCourse && "내 강의실에서 신청한 클래스와 온라인 영상을 볼 수 있어요. "}
          {o.shipping && `키트는 ${o.shipping.name} 님(${o.shipping.address} ${o.shipping.detail})께 보내 드려요.`}
        </p>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <OrderResultActions orderNo={o.orderNo} status={o.status} canRecheck={o.status === "ready" && o.hasPaymentKey} />
        {o.status === "paid" ? (
          <Link className="btn" href="/my">
            내 강의실
          </Link>
        ) : (
          <Link className="btn" href="/cart">
            장바구니로
          </Link>
        )}
        <Link className="btn btn-ghost" href="/class">
          클래스 더 보기
        </Link>
      </div>
    </div>
  );
}
