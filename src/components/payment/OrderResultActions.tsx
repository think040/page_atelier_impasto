"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { recheckOrder } from "@/app/payments/actions";
import { cart } from "@/data/db";

/** 결제 결과 화면: 결제 완료면 장바구니 비우기, 결과 미확정이면 다시 확인 */
export default function OrderResultActions({ orderNo, status, canRecheck }: { orderNo: string; status: string; canRecheck: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (status === "paid") cart.clear();
  }, [status]);
  if (!canRecheck) return null;
  return (
    <button
      className="btn btn-sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await recheckOrder(orderNo);
        setBusy(false);
        router.refresh();
      }}
    >
      {busy ? "확인 중…" : "결제 결과 다시 확인"}
    </button>
  );
}
