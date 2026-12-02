/** 로그인 후 돌아갈 경로. 같은 사이트 안의 경로만 허용한다 (오픈 리다이렉트 방지). */
export function safeNext(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (value.length > 512) return fallback;
  return value;
}
