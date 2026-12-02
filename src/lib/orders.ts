import "server-only";

import type { OrderLine } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

export interface OrderView {
  orderNo: string;
  orderName: string;
  amount: number;
  status: "ready" | "paid" | "canceled" | "failed";
  items: OrderLine[];
  shipping: { name: string; phone: string; postcode: string; address: string; detail: string; memo?: string } | null;
  method: string | null;
  approvedAt: string | null;
  createdAt: string;
  failureMessage: string | null;
  hasPaymentKey: boolean;
}

/** 본인 주문 (RLS: 본인·강사만 읽힘) */
export async function getMyOrder(orderNo: string): Promise<OrderView | null> {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(orderNo)) return null;
  const { data, error } = await (await createClient())
    .from("orders")
    .select("order_no, order_name, amount, status, items, shipping, method, approved_at, created_at, failure_message, payment_key")
    .eq("order_no", orderNo)
    .maybeSingle();
  if (error) console.error("[orders] 조회 실패", error);
  if (!data) return null;
  return {
    orderNo: data.order_no as string,
    orderName: data.order_name as string,
    amount: Number(data.amount),
    status: data.status as OrderView["status"],
    items: (data.items as OrderLine[]) ?? [],
    shipping: (data.shipping as OrderView["shipping"]) ?? null,
    method: (data.method as string | null) ?? null,
    approvedAt: (data.approved_at as string | null) ?? null,
    createdAt: data.created_at as string,
    failureMessage: (data.failure_message as string | null) ?? null,
    hasPaymentKey: Boolean(data.payment_key),
  };
}
