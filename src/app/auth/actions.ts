"use server";

import { redirect } from "next/navigation";
import { siteUrl } from "@/lib/env/public";
import { safeNext } from "@/lib/auth/safe-next";
import { createClient } from "@/lib/supabase/server";

const PROVIDERS = ["kakao"] as const; // 구글은 나중에 "google" 추가
type Provider = (typeof PROVIDERS)[number];

/** 소셜 로그인 시작: Supabase 가 만든 공급자 인증 주소로 이동 (PKCE verifier 는 쿠키에 저장됨) */
export async function signInWithOAuth(formData: FormData) {
  const provider = formData.get("provider");
  const next = safeNext(formData.get("next"));
  if (!PROVIDERS.includes(provider as Provider)) redirect("/login?error=oauth");

  const callback = new URL("/auth/callback", siteUrl());
  callback.searchParams.set("next", next);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: provider as Provider,
    options: {
      redirectTo: callback.toString(),
      // 이메일은 비즈앱에서만 받을 수 있어 요청하지 않는다 (닉네임·프로필 사진만)
      scopes: "profile_nickname profile_image",
    },
  });
  if (error || !data.url) {
    console.error("[auth] signInWithOAuth 실패", error);
    redirect(`/login?error=oauth&next=${encodeURIComponent(next)}`);
  }
  redirect(data.url);
}
