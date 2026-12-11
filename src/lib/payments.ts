import "server-only";

import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { shippingFee } from "@/lib/pricing";
import { todayKst } from "@/lib/courseStatus";
import { cancelPayment, confirmPayment, getPayment, type TossPayment } from "@/lib/toss";

// 결제 처리 (orders · enrollments 쓰기는 service role 전용 — 브라우저는 결제 완료를 만들 수 없다)
// 흐름: 주문 생성(DB 가격으로 금액 계산) → 결제위젯 → 성공 리다이렉트 → 금액 검증 → 토스 승인
//      → complete_order_payment(주문 paid + 수강 등록 + 재고 차감 + 정원 확인, 한 트랜잭션)
// 멱등: 토스 승인은 주문번호를 Idempotency-Key 로, DB 함수도 같은 결제를 두 번 반영하지 않는다.

export interface CartInput {
  kind: "course" | "kit";
  id: string;
  qty: number;
  scheduleId?: string;
}
export interface OrderLine {
  kind: "course" | "kit";
  id: string;
  title: string;
  unitPrice: number;
  qty: number;
  scheduleId?: string;
}

/** 토스 orderId: 영문·숫자·-·_ 6~64자 */
export function generateOrderNo(): string {
  return `ATL_${Date.now().toString(36)}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

/** 장바구니 → 주문 줄 (DB 의 공개 가격·재고·회차 기준). 문제가 있으면 사람이 읽을 문구로 실패 */
export async function priceCart(items: CartInput[], userId: string): Promise<{ ok: true; lines: OrderLine[]; subtotal: number; shipping: number; amount: number } | { ok: false; error: string }> {
  const admin = createAdminClient();
  const courseIds = [...new Set(items.filter((i) => i.kind === "course").map((i) => i.id))];
  const kitIds = [...new Set(items.filter((i) => i.kind === "kit").map((i) => i.id))];

  const [cs, ks, en] = await Promise.all([
    courseIds.length
      ? admin.from("courses").select("id, title, price, type, capacity, published, lessons(id, title, schedule_date, section_id)").in("id", courseIds)
      : Promise.resolve({ data: [], error: null }),
    kitIds.length ? admin.from("kits").select("id, name, price, stock, published").in("id", kitIds) : Promise.resolve({ data: [], error: null }),
    courseIds.length ? admin.from("enrollments").select("course_id, expires_at").eq("user_id", userId).in("course_id", courseIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const err = cs.error ?? ks.error ?? en.error;
  if (err) {
    console.error("[payments] 가격 조회 실패", err);
    return { ok: false, error: "상품 정보를 불러오지 못했어요." };
  }
  const courses = new Map((cs.data ?? []).map((c) => [c.id as string, c]));
  const kits = new Map((ks.data ?? []).map((k) => [k.id as string, k]));
  // 만료된 수강은 다시 결제할 수 있다 (결제 완료 함수가 새 기간으로 다시 연다)
  const now = Date.now();
  const enrolled = new Set(
    (en.data ?? []).filter((e) => !e.expires_at || new Date(e.expires_at as string).getTime() > now).map((e) => e.course_id as string),
  );
  const today = todayKst(now);

  const lines: OrderLine[] = [];
  const seenCourse = new Set<string>();
  for (const it of items) {
    if (it.kind === "course") {
      const c = courses.get(it.id);
      if (!c || !c.published) return { ok: false, error: "지금은 신청할 수 없는 클래스가 있어요. 장바구니에서 빼 주세요." };
      if (enrolled.has(c.id as string)) return { ok: false, error: `「${c.title}」은(는) 이미 신청한 클래스예요.` };
      if (seenCourse.has(c.id as string)) continue; // 같은 클래스는 한 번만
      seenCourse.add(c.id as string);
      const lessons = (c.lessons as { id: string; title: string; schedule_date: string | null }[]) ?? [];
      if (it.scheduleId && !lessons.some((l) => l.id === it.scheduleId)) return { ok: false, error: `「${c.title}」의 회차 정보가 바뀌었어요. 다시 담아 주세요.` };
      // 지난 회차 (회차를 고르지 않은 클래스는 모든 회차가 지났을 때) — 결제 완료 함수도 한 번 더 확인
      if (c.type === "offline") {
        const picked = it.scheduleId ? lessons.find((l) => l.id === it.scheduleId) : undefined;
        const dated = lessons.filter((l) => l.schedule_date);
        const past = picked ? Boolean(picked.schedule_date && picked.schedule_date < today) : dated.length > 0 && dated.every((l) => l.schedule_date! < today);
        if (past) return { ok: false, error: `「${c.title}」${picked ? " 선택한 회차" : ""}는 이미 끝났어요. 장바구니에서 빼 주세요.` };
      }
      if (c.type === "offline" && c.capacity) {
        let q = admin.from("enrollments").select("user_id", { count: "exact", head: true }).eq("course_id", c.id as string);
        if (it.scheduleId) q = q.eq("lesson_id", it.scheduleId);
        const { count } = await q;
        if ((count ?? 0) >= Number(c.capacity)) return { ok: false, error: `「${c.title}」${it.scheduleId ? " 선택한 회차" : ""}는 정원이 찼어요.` };
      }
      const lessonTitle = it.scheduleId ? lessons.find((l) => l.id === it.scheduleId)?.title : undefined;
      lines.push({ kind: "course", id: c.id as string, title: lessonTitle ? `${c.title} (${lessonTitle})` : (c.title as string), unitPrice: Number(c.price), qty: 1, scheduleId: it.scheduleId });
    } else {
      const k = kits.get(it.id);
      if (!k || !k.published) return { ok: false, error: "지금은 살 수 없는 키트가 있어요. 장바구니에서 빼 주세요." };
      const qty = Math.max(1, Math.min(99, Math.floor(it.qty)));
      const same = lines.find((l) => l.kind === "kit" && l.id === k.id);
      const total = (same?.qty ?? 0) + qty;
      if (Number(k.stock) < total) return { ok: false, error: `「${k.name}」 재고가 ${k.stock}개 남았어요.` };
      if (same) same.qty = total;
      else lines.push({ kind: "kit", id: k.id as string, title: k.name as string, unitPrice: Number(k.price), qty });
    }
  }
  if (!lines.length) return { ok: false, error: "장바구니가 비어 있어요." };
  const subtotal = lines.reduce((n, l) => n + l.unitPrice * l.qty, 0);
  const shipping = shippingFee(subtotal, lines.some((l) => l.kind === "kit"));
  return { ok: true, lines, subtotal, shipping, amount: subtotal + shipping };
}

export function orderNameOf(lines: OrderLine[]): string {
  const first = lines[0]?.title ?? "주문";
  return (lines.length > 1 ? `${first} 외 ${lines.length - 1}건` : first).slice(0, 100);
}

// ── 승인 ──
export type PaymentOutcome = "paid" | "failed" | "canceled" | "pending" | "not_found";

const ORDER_COLS = "id, order_no, user_id, amount, status, payment_key";
async function loadOrder(orderNo: string) {
  const { data, error } = await createAdminClient().from("orders").select(ORDER_COLS).eq("order_no", orderNo).maybeSingle();
  if (error) throw error;
  return data;
}
type Order = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

async function closeOrder(order: Pick<Order, "id">, status: "failed" | "canceled", code: string, message: string) {
  const { error } = await createAdminClient()
    .from("orders")
    .update({ status, failure_code: code.slice(0, 100), failure_message: message.slice(0, 500), ...(status === "canceled" ? { canceled_at: new Date().toISOString() } : {}) })
    .eq("id", order.id)
    .eq("status", "ready");
  if (error) console.error("[payments] 주문 상태 변경 실패", { id: order.id, status, error });
}

const DB_FAIL: Record<string, string> = {
  SOLD_OUT: "결제하는 사이 정원이 찼어요. 결제는 자동으로 취소됐어요.",
  OUT_OF_STOCK: "결제하는 사이 키트 재고가 부족해졌어요. 결제는 자동으로 취소됐어요.",
  SESSION_ENDED: "결제하는 사이 수업 날짜가 지났어요. 결제는 자동으로 취소됐어요.",
};

function validDone(p: TossPayment, order: Order, paymentKey: string) {
  return p.status === "DONE" && p.orderId === order.order_no && p.paymentKey === paymentKey && p.totalAmount === order.amount;
}

/**
 * 결제 성공 리다이렉트(또는 재확인)에서 호출.
 * @param amount 리다이렉트 주소의 금액 — DB 주문 금액과 다르면 승인하지 않는다 (금액 위변조 방지)
 */
export async function processOrderPayment(input: { orderNo: string; paymentKey: string; amount: number; userId: string }): Promise<PaymentOutcome> {
  const order = await loadOrder(input.orderNo);
  if (!order || order.user_id !== input.userId) return "not_found";
  if (order.status === "paid") return "paid";
  if (order.status !== "ready") return order.status === "canceled" ? "canceled" : "failed";

  // 1) 금액 검증: 기준은 DB 의 주문 금액
  if (input.amount !== order.amount) {
    console.error("[payments] 결제 금액 불일치", { orderNo: order.order_no, expected: order.amount, received: input.amount });
    await closeOrder(order, "failed", "AMOUNT_MISMATCH", "결제 금액이 주문 금액과 달라 결제를 진행하지 않았어요.");
    return "failed";
  }

  // 2) 승인 전에 paymentKey 기록 → 응답이 끊겨도 주문 화면에서 다시 확인 가능
  if (order.payment_key !== input.paymentKey) {
    const { error } = await createAdminClient().from("orders").update({ payment_key: input.paymentKey }).eq("id", order.id).eq("status", "ready");
    if (error) {
      console.error("[payments] paymentKey 저장 실패", error);
      return "pending";
    }
  }

  // 3) 토스 승인 (이미 승인된 결제면 조회해서 그 결과를 쓴다)
  let result = await confirmPayment({ paymentKey: input.paymentKey, orderId: order.order_no, amount: order.amount });
  if (!result.ok && result.code === "ALREADY_PROCESSED_PAYMENT") result = await getPayment(input.paymentKey);
  if (!result.ok) {
    if (result.retryable) return "pending";
    await closeOrder(order, "failed", result.code, result.message);
    return "failed";
  }
  if (!validDone(result.payment, order, input.paymentKey)) {
    console.error("[payments] 승인 결과가 주문과 다름", { orderNo: order.order_no, status: result.payment.status, total: result.payment.totalAmount });
    return "pending";
  }

  // 4) 주문 paid + 수강 등록 + 재고 차감 (한 트랜잭션)
  const { error } = await createAdminClient().rpc("complete_order_payment", {
    p_order_no: order.order_no,
    p_payment_key: input.paymentKey,
    p_method: result.payment.method ?? "",
    p_paid_at: result.payment.approvedAt ?? new Date().toISOString(),
  });
  if (error) {
    const code = Object.keys(DB_FAIL).find((k) => error.message?.includes(k));
    if (code) {
      // 정원·재고 문제 → 돈만 빠져나가지 않게 승인된 결제를 바로 취소
      const c = await cancelPayment({ paymentKey: input.paymentKey, orderId: order.order_no, reason: code === "SOLD_OUT" ? "정원 마감" : code === "SESSION_ENDED" ? "지난 회차" : "재고 부족" });
      if (!c.ok) {
        console.error("[payments] 자동 취소 실패 — 관리자 확인 필요", { orderNo: order.order_no, c });
        return "pending";
      }
      await closeOrder(order, "canceled", code, DB_FAIL[code]);
      return "canceled";
    }
    console.error("[payments] 결제 완료 반영 실패 (다시 확인 필요)", { orderNo: order.order_no, error });
    return "pending";
  }
  return "paid";
}

/** 결제 실패 리다이렉트: 본인의 결제 대기 주문을 실패로 닫는다 (승인 요청을 보낸 주문은 결과가 바뀔 수 있어 그대로) */
export async function failOrder(input: { orderNo: string; userId: string; code: string; message: string }) {
  const order = await loadOrder(input.orderNo);
  if (!order || order.user_id !== input.userId || order.status !== "ready" || order.payment_key) return;
  await closeOrder(order, input.code === "PAY_PROCESS_CANCELED" ? "canceled" : "failed", input.code, input.message);
}
