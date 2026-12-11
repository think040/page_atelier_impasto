import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { supabasePublicEnv } from "@/lib/env/public";

const SEEN_COOKIE = "atl_seen";

/**
 * proxy.ts 에서 호출. 만료된 액세스 토큰을 갱신해 쿠키에 다시 써 주고,
 * 서명 검증된 사용자 id(없으면 null)를 함께 돌려준다.
 */
export async function updateSession(request: NextRequest) {
  const { url, anonKey } = supabasePublicEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        // 갱신된 토큰이 CDN 에 캐시되지 않도록 라이브러리가 주는 헤더를 그대로 적용
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value as string);
      },
    },
  });

  // createServerClient 와 getClaims 사이에 다른 코드를 넣지 말 것 (세션 갱신이 꼬일 수 있음)
  const { data } = await supabase.auth.getClaims();
  const userId = (data?.claims.sub as string | undefined) ?? null;

  // 최근 접속 기록 (관리자 › 회원관리). 쿠키가 있는 동안(6시간)은 다시 부르지 않는다 → 회원 1명당 하루 몇 번만 DB 쓰기.
  // 실패해도(마이그레이션 전 등) 페이지에는 영향 없음
  // 값은 회원 id 앞 8자 — 같은 브라우저에서 다른 계정으로 바꿔 로그인하면 그 계정도 바로 기록
  if (userId && request.cookies.get(SEEN_COOKIE)?.value !== userId.slice(0, 8)) {
    const { error } = await supabase.rpc("touch_last_seen");
    if (error) console.warn("[proxy] 최근 접속 기록 실패", error.message);
    response.cookies.set(SEEN_COOKIE, userId.slice(0, 8), { maxAge: 6 * 3600, httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/" });
  }
  return { response, userId };
}
