import "server-only";

import { createClient } from "@supabase/supabase-js";
import { supabasePublicEnv } from "@/lib/env/public";

/**
 * 쿠키 없는 공개(anon) 클라이언트. 공개 페이지를 서버에서 그리고 캐시할 때 쓴다.
 * 로그인 여부와 상관없이 anon 권한(RLS)으로만 읽으므로 캐시를 모든 방문자가 공유해도 안전하다.
 */
export function createPublicClient() {
  const { url, anonKey } = supabasePublicEnv();
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
