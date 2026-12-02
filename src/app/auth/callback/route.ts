import { type NextRequest, NextResponse } from "next/server";
import { safeNext } from "@/lib/auth/safe-next";
import { createClient } from "@/lib/supabase/server";

/** 카카오 → Supabase → 이 주소로 돌아오면 code 를 세션(쿠키)으로 바꾼다 */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const next = safeNext(searchParams.get("next"));
  const code = searchParams.get("code");
  const error = searchParams.get("error");
  const fail = (reason: "callback" | "denied") =>
    NextResponse.redirect(new URL(`/login?error=${reason}&next=${encodeURIComponent(next)}`, origin));

  if (error || !code) {
    console.error("[auth/callback] 공급자 오류", { error, description: searchParams.get("error_description") });
    return fail(error === "access_denied" ? "denied" : "callback");
  }

  const supabase = await createClient();
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) {
    console.error("[auth/callback] 코드 교환 실패", exchangeError);
    return fail("callback");
  }
  return NextResponse.redirect(new URL(next, origin));
}
