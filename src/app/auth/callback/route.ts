import { type NextRequest, NextResponse } from "next/server";
import { AUTH_NEXT_COOKIE, safeNext } from "@/lib/auth/safe-next";
import { createClient } from "@/lib/supabase/server";

/** 카카오 → Supabase → 이 주소로 돌아오면 code 를 세션(쿠키)으로 바꾼다 */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  // 돌아갈 경로: 로그인 시작 때 담은 쿠키 (예전 방식 ?next= 도 받음). 쓰고 나면 지운다
  const next = safeNext(request.cookies.get(AUTH_NEXT_COOKIE)?.value ?? searchParams.get("next"));
  const code = searchParams.get("code");
  const error = searchParams.get("error");
  const go = (url: URL) => {
    const res = NextResponse.redirect(url);
    res.cookies.set(AUTH_NEXT_COOKIE, "", { path: "/auth/callback", maxAge: 0 });
    return res;
  };
  const fail = (reason: "callback" | "denied") =>
    go(new URL(`/login?error=${reason}&next=${encodeURIComponent(next)}`, origin));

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
  return go(new URL(next, origin));
}
