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
  const { error: dbErr } = await admin.rpc("cancel_order_payment", { p_order_no: orderNo, p_reason: why, p_method: "toss" });
  if (dbErr) {
    console.error("[refund] DB 반영 실패 — 토스는 취소됨, 다시 눌러 주세요", dbErr);
    return { ok: false, error: "결제는 취소됐지만 주문 정리에 실패했어요. 한 번 더 눌러 주세요." };
  }
  expireTags(TAG.kits, TAG.seats);
  return { ok: true };
}

/**
 * 직접 환불: 관리자가 계좌이체·현금 등으로 직접 돌려준 경우. 토스는 호출하지 않는다(토스 결제는 그대로).
 * 주문 취소 + 수강 등록 삭제 + 키트 재고 복구는 토스 환불과 같다 (한 트랜잭션).
 */
export async function manualRefundOrder(orderNo: string, reason: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user || user.role !== "instructor") return { ok: false, error: "강사 계정만 환불할 수 있어요." };
  if (typeof orderNo !== "string" || !/^[A-Za-z0-9_-]{6,64}$/.test(orderNo)) return { ok: false, error: "잘못된 주문번호예요." };
  const why = (reason ?? "").trim().slice(0, 200) || "관리자 직접 환불";

  const admin = createAdminClient();
  const { data: o, error } = await admin.from("orders").select("status").eq("order_no", orderNo).maybeSingle();
  if (error || !o) return { ok: false, error: "주문을 찾을 수 없어요." };
  if (o.status === "canceled") return { ok: true };
  if (o.status !== "paid") return { ok: false, error: "결제 완료된 주문만 환불할 수 있어요." };

  const { error: dbErr } = await admin.rpc("cancel_order_payment", { p_order_no: orderNo, p_reason: why, p_method: "manual" });
  if (dbErr) {
    console.error("[refund] 직접 환불 반영 실패", dbErr);
    return { ok: false, error: dbErr.code === "PGRST202" ? "DB 함수가 예전 버전이에요. 20261211000000_members.sql 을 실행해 주세요." : "주문을 정리하지 못했어요." };
  }
  expireTags(TAG.kits, TAG.seats);
  return { ok: true };
}
