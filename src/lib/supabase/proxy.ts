import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { supabasePublicEnv } from "@/lib/env/public";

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
  return { response, userId: (data?.claims.sub as string | undefined) ?? null };
}
