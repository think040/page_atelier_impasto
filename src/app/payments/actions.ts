"use server";

import { expireTags } from "@/lib/cacheSync";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import { generateOrderNo, orderNameOf, priceCart, processOrderPayment, type PaymentOutcome } from "@/lib/payments";
import { TAG } from "@/lib/queries/public";
import { createAdminClient } from "@/lib/supabase/admin";

const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const cartSchema = z
  .array(z.object({ kind: z.enum(["course", "kit"]), id, qty: z.number().int().min(1).max(99), scheduleId: id.optional() }))
  .min(1)
  .max(30);
const shippingSchema = z.object({
  name: z.string().trim().min(1, "받는 분 이름을 입력해 주세요").max(30),
  phone: z.string().trim().regex(/^0\d{1,2}-?\d{3,4}-?\d{4}$/, "연락처를 확인해 주세요 (예: 010-1234-5678)"),
  postcode: z.string().trim().regex(/^\d{5}$/, "우편번호 찾기로 주소를 입력해 주세요"),
  address: z.string().trim().min(1, "주소를 입력해 주세요").max(200),
  detail: z.string().trim().min(1, "상세 주소(동·호수)를 입력해 주세요").max(100),
  memo: z.string().trim().max(100).optional(),
});

export type CreateOrderResult = { ok: true; orderNo: string } | { ok: false; error: string; login?: boolean };

/**
 * 주문 만들기 → 결제 페이지 주소. 금액은 브라우저 값이 아니라 DB 가격으로 서버가 계산한다.
 */
export async function createOrder(input: { items: unknown; shipping?: unknown }): Promise<CreateOrderResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "로그인이 필요해요.", login: true };
  const items = cartSchema.safeParse(input.items);
  if (!items.success) return { ok: false, error: "장바구니 정보가 올바르지 않아요." };

  const priced = await priceCart(items.data, user.id);
  if (!priced.ok) return priced;

  const hasKit = priced.lines.some((l) => l.kind === "kit");
  let shipping: z.infer<typeof shippingSchema> | null = null;
  if (hasKit) {
    const s = shippingSchema.safeParse(input.shipping);
    if (!s.success) return { ok: false, error: s.error.issues[0]?.message ?? "배송지를 확인해 주세요." };
    shipping = s.data;
  }

  const orderNo = generateOrderNo();
  const { error } = await createAdminClient()
    .from("orders")
    .insert({ order_no: orderNo, user_id: user.id, items: priced.lines, amount: priced.amount, order_name: orderNameOf(priced.lines), shipping, status: "ready" });
  if (error) {
    console.error("[order] 주문 생성 실패", error);
    return { ok: false, error: "주문을 만들지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
  return { ok: true, orderNo };
}

/** 결과가 확정되지 않은 주문(응답 유실 등)을 저장된 paymentKey 로 다시 확인 */
export async function recheckOrder(orderNo: string): Promise<{ outcome: PaymentOutcome }> {
  const user = await getCurrentUser();
  if (!user) return { outcome: "not_found" };
  const { data: o } = await createAdminClient().from("orders").select("user_id, payment_key, amount, status").eq("order_no", orderNo).maybeSingle();
  if (!o || o.user_id !== user.id) return { outcome: "not_found" };
  if (o.status !== "ready" || !o.payment_key) return { outcome: o.status === "paid" ? "paid" : o.status === "ready" ? "pending" : "failed" };
  const outcome = await processOrderPayment({ orderNo, paymentKey: o.payment_key as string, amount: Number(o.amount), userId: user.id });
  if (outcome === "paid") expireTags(TAG.kits, TAG.seats);
  return { outcome };
}
