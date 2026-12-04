"use client";

import { loadTossPayments, type TossPaymentsWidgets } from "@tosspayments/tosspayments-sdk";
import { useEffect, useRef, useState } from "react";
import { won } from "@/lib/format";
import styles from "./payment.module.css";

/**
 * 토스페이먼츠 결제위젯. 금액은 서버가 DB 주문에서 넘긴 값이고, 승인 전에 서버가 다시 DB 금액과 비교한다.
 * 성공·실패하면 토스가 /payments/success · /payments/fail 로 보낸다 (서버가 승인 처리).
 */
export default function TossCheckout(props: { clientKey: string; customerKey: string; orderNo: string; orderName: string; amount: number; customerName: string }) {
  const { clientKey, customerKey, orderNo, orderName, amount, customerName } = props;
  const [widgets, setWidgets] = useState<TossPaymentsWidgets | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState("");
  const started = useRef(false); // 개발 모드에서 effect 가 두 번 돌아도 한 번만 그림

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const toss = await loadTossPayments(clientKey);
        const w = toss.widgets({ customerKey });
        await w.setAmount({ currency: "KRW", value: amount });
        await Promise.all([
          w.renderPaymentMethods({ selector: "#payment-method", variantKey: "DEFAULT" }),
          w.renderAgreement({ selector: "#payment-agreement", variantKey: "AGREEMENT" }),
        ]);
        setWidgets(w);
      } catch (e) {
        console.error("[toss] 결제위젯 로드 실패", e);
        setLoadError(true);
      }
    })();
  }, [clientKey, customerKey, amount]);

  const pay = async () => {
    if (!widgets) return;
    setRequesting(true);
    setError("");
    try {
      await widgets.requestPayment({
        orderId: orderNo,
        orderName,
        successUrl: `${window.location.origin}/payments/success`,
        failUrl: `${window.location.origin}/payments/fail`,
        customerName,
      });
    } catch (e) {
      // 약관 미동의·결제수단 미선택·사용자 취소 등 (토스가 한국어 메시지를 준다)
      setError(e instanceof Error ? e.message : "결제를 요청하지 못했어요.");
    } finally {
      setRequesting(false);
    }
  };

  if (loadError) {
    return <p className={styles.errorBox}>결제 화면을 불러오지 못했어요. 새로고침해 주세요. 계속 안 되면 결제 키(NEXT_PUBLIC_TOSS_CLIENT_KEY)를 확인해 주세요.</p>;
  }
  return (
    <div className={styles.checkout}>
      <div className={styles.widget}>
        {!widgets && <p className={styles.widgetLoading}>결제 수단을 불러오는 중…</p>}
        <div id="payment-method" />
        <div id="payment-agreement" />
      </div>
      {error && (
        <p className={styles.errorBox} role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-key" disabled={!widgets || requesting} onClick={pay}>
        {requesting ? "결제창 여는 중…" : `${won(amount)} 결제하기`}
      </button>
    </div>
  );
}
