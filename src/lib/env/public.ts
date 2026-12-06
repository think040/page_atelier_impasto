// 브라우저에서도 쓰는 공개 환경 변수.
// Next.js 는 process.env.NEXT_PUBLIC_* 를 빌드 때 문자열로 바꾸므로 이름을 그대로 적어야 한다(동적 접근 금지).

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * Supabase 연결 여부.
 * 값이 없으면 1단계 목업(localStorage)으로 동작한다 → 키를 넣기 전에도 사이트가 열린다.
 */
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export function supabasePublicEnv(): { url: string; anonKey: string } {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error(
      "Supabase 공개 환경 변수(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY)가 없습니다. .env.local 을 확인하세요.",
    );
  }
  return { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY };
}

/** 사이트 기본 주소 (메타데이터·OAuth 콜백). 없으면 로컬 기본값 */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** 카카오맵 JavaScript 키 (홈 「오시는 길」 지도). 없으면 지도 대신 「카카오맵에서 보기·길찾기」 링크만 */
export const kakaoMapKey = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY ?? "";

/**
 * 카카오톡 채널 1:1 채팅 주소 (전시실 작품 카드 「작품 문의하기」).
 * NEXT_PUBLIC_KAKAO_CHANNEL_ID = 채널 주소 pf.kakao.com/_xxxx 의 `_xxxx`. 없거나 형식이 틀리면 null → 버튼 숨김
 */
export function kakaoChannelChatUrl(): string | null {
  const id = (process.env.NEXT_PUBLIC_KAKAO_CHANNEL_ID ?? "").trim();
  return /^_[A-Za-z0-9]+$/.test(id) ? `https://pf.kakao.com/${id}/chat` : null;
}
