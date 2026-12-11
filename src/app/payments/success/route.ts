import { revalidateTag } from "next/cache";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import { processOrderPayment } from "@/lib/payments";
import { TAG } from "@/lib/queries/public";

/**
 * 토스 결제 성공 리다이렉트: ?paymentType=&orderId=&paymentKey=&amount=
 * 서버가 금액 검증 → 승인 → 반영한 뒤 주문 결과 화면으로 보낸다. 새로고침·뒤로가기로 다시 와도 결과가 같다(멱등).
 */
const query = z.object({
  orderId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/),
  paymentKey: z.string().min(1).max(200),
  amount: z.coerce.number().int().nonnegative(),
});

export async function GET(request: NextRequest) {
  const parsed = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.redirect(new URL("/my?error=payment", request.url));

  const user = await getCurrentUser();
  if (!user) {
    const next = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, request.url));
  }
  const { orderId, paymentKey, amount } = parsed.data;
  try {
    const outcome = await processOrderPayment({ orderNo: orderId, paymentKey, amount, userId: user.id });
    if (outcome === "not_found") return NextResponse.redirect(new URL("/my?error=payment", request.url));
    if (outcome === "paid") {
      revalidateTag(TAG.kits, "max"); // 키트 재고 표시
      revalidateTag(TAG.seats, "max"); // 오프라인 신청 인원
    }
  } catch (error) {
    console.error("[payments/success] 처리 실패", { orderId, error });
  }
  return NextResponse.redirect(new URL(`/payments/orders/${orderId}`, request.url));
}
