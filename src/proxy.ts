import { type NextRequest, NextResponse } from "next/server";
import { supabaseConfigured } from "@/lib/env/public";
import { updateSession } from "@/lib/supabase/proxy";

/** 로그인이 필요한 경로. 강사 권한 확인은 각 화면 + RLS 가 맡는다. */
const PROTECTED = ["/my", "/admin", "/payments"];

export async function proxy(request: NextRequest) {
  // 키를 넣기 전(목업 모드)에는 아무것도 하지 않는다
  if (!supabaseConfigured) return NextResponse.next();

  const { response, userId } = await updateSession(request);
  const path = request.nextUrl.pathname;

  if (!userId && PROTECTED.some((p) => path === p || path.startsWith(`${p}/`))) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    login.searchParams.set("next", `${path}${request.nextUrl.search}`);
    const redirect = NextResponse.redirect(login);
    // 갱신 중 정리된 세션 쿠키를 리다이렉트 응답에도 반영
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  return response;
}

export const config = {
  matcher: [
    // 정적 파일·이미지 최적화·wasm·개발용 API·외부 웹훅·캐시 갱신(서버 간 호출)은 제외
    "/((?!_next/static|_next/image|favicon.ico|wasm/|api/dev-|api/webhooks|api/revalidate|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|wasm|woff2?)$).*)",
  ],
};
