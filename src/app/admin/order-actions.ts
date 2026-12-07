"use server";

import { expireTags } from "@/lib/cacheSync";
import { getCurrentUser } from "@/lib/auth/server";
import { TAG } from "@/lib/queries/public";
import { createAdminClient } from "@/lib/supabase/admin";
import { cancelPayment, getPayment } from "@/lib/toss";

/** 강사 환불: 토스 전액 취소 → 성공하면 주문 취소 + 수강 등록 삭제 + 키트 재고 복구 (한 트랜잭션) */
export async function refundOrder(orderNo: string, reason: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user || user.role !== "instructor") return { ok: false, error: "강사 계정만 환불할 수 있어요." };
  const why = (reason ?? "").trim().slice(0, 200) || "관리자 환불";

  const admin = createAdminClient();
  const { data: o, error } = await admin.from("orders").select("order_no, status, payment_key").eq("order_no", orderNo).maybeSingle();
  if (error || !o) return { ok: false, error: "주문을 찾을 수 없어요." };
  if (o.status === "canceled") return { ok: true };
  if (o.status !== "paid" || !o.payment_key) return { ok: false, error: "결제 완료된 주문만 환불할 수 있어요." };

  const r = await cancelPayment({ paymentKey: o.payment_key as string, orderId: o.order_no as string, reason: why });
  if (!r.ok) {
    // 이미 취소된 결제면 토스 상태를 확인해 DB 만 맞춘다
    const check = await getPayment(o.payment_key as string);
    if (!(check.ok && check.payment.status === "CANCELED")) return { ok: false, error: `토스 취소 실패: ${r.message}` };
  }
  const { error: dbErr } = await admin.rpc("cancel_order_payment", { p_order_no: orderNo, p_reason: why });
  if (dbErr) {
    console.error("[refund] DB 반영 실패 — 토스는 취소됨, 다시 눌러 주세요", dbErr);
    return { ok: false, error: "결제는 취소됐지만 주문 정리에 실패했어요. 한 번 더 눌러 주세요." };
  }
  expireTags(TAG.kits);
  return { ok: true };
}
