import "server-only";

import { createClient } from "@supabase/supabase-js";
import { supabasePublicEnv } from "@/lib/env/public";
import { supabaseServerEnv } from "@/lib/env/server";

/**
 * service role 클라이언트 — RLS 를 우회한다.
 * 권한 확인을 끝낸 서버 코드에서만 쓴다 (결제 승인 → 주문·수강 등록, 웹훅).
 */
export function createAdminClient() {
  return createClient(supabasePublicEnv().url, supabaseServerEnv().SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
