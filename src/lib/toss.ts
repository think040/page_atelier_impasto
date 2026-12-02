import "server-only";

import { z } from "zod";
import { tossEnv } from "@/lib/env/server";

// 토스페이먼츠 서버 API (결제위젯 시크릿 키, Basic 인증). 시크릿 키는 이 파일 밖으로 나가지 않는다.

const TOSS_API = "https://api.tosspayments.com/v1";
/** 승인·취소는 카드사 응답을 기다리므로 넉넉하게 (토스 권장 60초) */
const LONG_TIMEOUT_MS = 60_000;

const paymentSchema = z.looseObject({
  paymentKey: z.string(),
  orderId: z.string(),
  status: z.string(), // DONE, READY, IN_PROGRESS, CANCELED, ABORTED, EXPIRED …
  totalAmount: z.number(),
  method: z.string().nullish(),
  approvedAt: z.string().nullish(),
});
export type TossPayment = z.infer<typeof paymentSchema>;

const errorSchema = z.object({ code: z.string(), message: z.string() });

export type TossResult = { ok: true; payment: TossPayment } | { ok: false; code: string; message: string; retryable: boolean };

function authHeader() {
  return `Basic ${Buffer.from(`${tossEnv().TOSS_SECRET_KEY}:`).toString("base64")}`;
}

async function call(path: string, init: RequestInit & { timeoutMs?: number }): Promise<TossResult> {
  let res: Response;
  try {
    res = await fetch(`${TOSS_API}${path}`, {
      ...init,
      headers: { Authorization: authHeader(), "Content-Type": "application/json", ...init.headers },
      cache: "no-store",
      signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
    });
  } catch (error) {
    console.error("[toss] 요청 실패 (네트워크/타임아웃)", { path, error });
    return { ok: false, code: "NETWORK_ERROR", message: "결제사와 통신하지 못했어요.", retryable: true };
  }
  const body: unknown = await res.json().catch(() => null);
  if (res.ok) {
    const parsed = paymentSchema.safeParse(body);
    if (parsed.success) return { ok: true, payment: parsed.data };
    console.error("[toss] 응답 형식 오류", { path, error: parsed.error });
    return { ok: false, code: "INVALID_RESPONSE", message: "결제사 응답을 확인하지 못했어요.", retryable: true };
  }
  const err = errorSchema.safeParse(body);
  console.error("[toss] API 오류", { path, status: res.status, body });
  return {
    ok: false,
    code: err.success ? err.data.code : `HTTP_${res.status}`,
    message: err.success ? err.data.message : "결제 처리 중 문제가 생겼어요.",
    retryable: res.status >= 500,
  };
}

/** 결제 승인. Idempotency-Key = 주문번호 → 다시 요청해도 토스가 처음 결과를 돌려준다(중복 결제 방지) */
export function confirmPayment(input: { paymentKey: string; orderId: string; amount: number }) {
  return call("/payments/confirm", {
    method: "POST",
    headers: { "Idempotency-Key": `confirm-${input.orderId}` },
    body: JSON.stringify(input),
    timeoutMs: LONG_TIMEOUT_MS,
  });
}

export function getPayment(paymentKey: string) {
  return call(`/payments/${encodeURIComponent(paymentKey)}`, { method: "GET" });
}

/** 전액 취소. Idempotency-Key 로 두 번 취소되지 않게 */
export function cancelPayment(input: { paymentKey: string; orderId: string; reason: string }) {
  return call(`/payments/${encodeURIComponent(input.paymentKey)}/cancel`, {
    method: "POST",
    headers: { "Idempotency-Key": `cancel-${input.orderId}` },
    body: JSON.stringify({ cancelReason: input.reason }),
    timeoutMs: LONG_TIMEOUT_MS,
  });
}
