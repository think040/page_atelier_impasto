"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabasePublicEnv } from "@/lib/env/public";

let client: SupabaseClient | undefined;

/** 브라우저용 Supabase 클라이언트 (세션은 쿠키로 서버와 공유). 한 탭에 하나만 만든다. */
export function createClient(): SupabaseClient {
  if (client) return client;
  const { url, anonKey } = supabasePublicEnv();
  client = createBrowserClient(url, anonKey);
  return client;
}
