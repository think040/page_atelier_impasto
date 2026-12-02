import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import TossCheckout from "@/components/payment/TossCheckout";
import { requireUser } from "@/lib/auth/server";
import { won } from "@/lib/format";
import { getMyOrder } from "@/lib/orders";
import styles from "@/components/payment/payment.module.css";

export const metadata: Metadata = { title: "결제", robots: { index: false } };
export const instant = false; // 로그인·주문별 화면

export default async function CheckoutPage({ params }: { params: Promise<{ orderNo: string }> }) {
  const { orderNo } = await params;
  const user = await requireUser(`/payments/checkout/${orderNo}`);
  const order = await getMyOrder(orderNo);
  if (!order) notFound();
  if (order.status !== "ready" || order.hasPaymentKey) redirect(`/payments/orders/${orderNo}`);

  const clientKey = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY;
  const test = !clientKey || clientKey.startsWith("test_");

  return (
    <div className={`container ${styles.wrap}`} style={{ maxWidth: 720 }}>
      <h1 className={styles.title}>결제</h1>
      {test && <p className={styles.testBanner}>테스트 결제입니다 — 실제로 돈이 나가지 않아요 (토스페이먼츠 테스트 키).</p>}
      <table className={styles.orderTable} style={{ margin: "16px 0 20px" }}>
        <tbody>
          {order.items.map((l, i) => (
            <tr key={i}>
              <td>
                {l.title}
                {l.kind === "kit" && ` × ${l.qty}`}
              </td>
              <td>{won(l.unitPrice * l.qty)}</td>
            </tr>
          ))}
          {order.amount > order.items.reduce((n, l) => n + l.unitPrice * l.qty, 0) && (
            <tr>
              <td>배송비</td>
              <td>{won(order.amount - order.items.reduce((n, l) => n + l.unitPrice * l.qty, 0))}</td>
            </tr>
          )}
          <tr>
            <td>
              <strong>결제 금액</strong>
            </td>
            <td>
              <strong>{won(order.amount)}</strong>
            </td>
          </tr>
        </tbody>
      </table>
      {clientKey ? (
        <TossCheckout clientKey={clientKey} customerKey={user.id} orderNo={order.orderNo} orderName={order.orderName} amount={order.amount} customerName={user.name} />
      ) : (
        <p className={styles.errorBox}>결제 키(NEXT_PUBLIC_TOSS_CLIENT_KEY)가 설정되지 않았어요.</p>
      )}
      <p style={{ marginTop: 16 }}>
        <Link href="/cart" className="btn btn-ghost btn-sm">
          장바구니로 돌아가기
        </Link>
      </p>
    </div>
  );
}
