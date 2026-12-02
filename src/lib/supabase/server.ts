import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { supabasePublicEnv } from "@/lib/env/public";

/**
 * Server Component / Server Action / Route Handler 용 (로그인 사용자 권한, RLS 적용).
 * cookies() 를 읽으므로 캐시되는 함수 안에서는 쓰지 않는다 → 공개 데이터는 public.ts.
 */
export async function createClient() {
  const cookieStore = await cookies();
  // Partial Prefetching 에서는 cookies() 가 공통 화면(App Shell)을 미리 만드는 중에도 풀리는데,
  // Supabase 로그인 확인(getClaims)은 세션 만료를 Date.now() 로 비교한다 → 요청 시점까지 미룬다.
  // (없으면 "encountered the unstable value `Date.now()` while prerendering" 오류)
  await connection();
  const { url, anonKey } = supabasePublicEnv();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Component 에서는 쿠키를 쓸 수 없다. 세션 갱신은 proxy.ts 가 맡는다.
        }
      },
    },
  });
}
