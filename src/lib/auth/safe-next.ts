/**
 * 소셜 로그인 동안 「돌아갈 경로」를 담아 두는 쿠키 (/auth/callback 에서 읽고 지움).
 * 주소(?next=)에 붙이지 않는 이유: Supabase 「Redirect URLs」는 쿼리까지 포함한 주소 전체로 비교해서
 * `…/auth/callback?next=…` 가 `…/auth/callback` 항목과 맞지 않으면 Site URL(운영)로 보내 버린다.
 */
export const AUTH_NEXT_COOKIE = "auth_next";

/** 로그인 후 돌아갈 경로. 같은 사이트 안의 경로만 허용한다 (오픈 리다이렉트 방지). */
export function safeNext(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (value.length > 512) return fallback;
  return value;
}
