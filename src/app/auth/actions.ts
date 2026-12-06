"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { siteUrl } from "@/lib/env/public";
import { AUTH_NEXT_COOKIE, safeNext } from "@/lib/auth/safe-next";
import { createClient } from "@/lib/supabase/server";

const PROVIDERS = ["kakao"] as const; // 구글은 나중에 "google" 추가
type Provider = (typeof PROVIDERS)[number];

/**
 * 로그인을 시작한 주소(지금 접속한 사이트)의 origin.
 * 로그인 후 같은 곳(로컬 개발 서버 · Vercel 미리보기 · 운영)으로 돌아오게 한다 — NEXT_PUBLIC_SITE_URL 이 다른 곳을 가리켜도.
 * Server Action 요청의 Origin 헤더(Next 가 Host 와 일치를 검사함) → 프록시 헤더 → Host 순, 없으면 siteUrl().
 * 돌아올 주소는 Supabase 「Redirect URLs」 허용 목록에 있어야 쓰인다(없으면 Supabase 가 Site URL 로 보냄).
 */
async function requestOrigin(): Promise<string> {
  const h = await headers();
  const origin = h.get("origin");
  if (origin && /^https?:\/\/[^/]+$/.test(origin)) return origin;
  const host = h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host");
  if (host) {
    const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() || (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ? "http" : "https");
    return `${proto}://${host}`;
  }
  return siteUrl();
}

/** 소셜 로그인 시작: Supabase 가 만든 공급자 인증 주소로 이동 (PKCE verifier 는 쿠키에 저장됨) */
export async function signInWithOAuth(formData: FormData) {
  const provider = formData.get("provider");
  const next = safeNext(formData.get("next"));
  if (!PROVIDERS.includes(provider as Provider)) redirect("/login?error=oauth");

  // 돌아올 주소는 쿼리 없이 정확히 …/auth/callback (Supabase 허용 목록과 그대로 일치), 돌아갈 경로는 쿠키로
  const origin = await requestOrigin();
  const callback = new URL("/auth/callback", origin);
  (await cookies()).set(AUTH_NEXT_COOKIE, next, {
    path: "/auth/callback",
    httpOnly: true,
    sameSite: "lax", // 공급자 → Supabase → 우리 사이트로 오는 최상위 GET 이동에는 lax 쿠키가 실린다
    secure: origin.startsWith("https://"),
    maxAge: 600,
  });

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
