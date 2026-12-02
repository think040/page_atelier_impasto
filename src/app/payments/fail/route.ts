import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { failOrder } from "@/lib/payments";

/** 토스 결제 실패·취소 리다이렉트: ?code=&message=&orderId= */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const orderId = sp.get("orderId") ?? "";
  const code = (sp.get("code") ?? "UNKNOWN").slice(0, 100);
  const message = (sp.get("message") ?? "결제가 완료되지 않았어요.").slice(0, 300);

  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(orderId)) return NextResponse.redirect(new URL("/cart?error=payment", request.url));

  try {
    await failOrder({ orderNo: orderId, userId: user.id, code, message });
  } catch (error) {
    console.error("[payments/fail] 처리 실패", { orderId, code, error });
  }
  return NextResponse.redirect(new URL(`/payments/orders/${orderId}`, request.url));
}
