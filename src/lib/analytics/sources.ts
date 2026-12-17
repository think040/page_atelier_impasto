// 유입 경로 정리표: GA 의 출처(sessionSource) · 매체(sessionMedium) → 그룹 · 표시 이름.
// GA 는 같은 서비스를 여러 값으로 남긴다(예: 페이스북 = facebook.com · m.facebook.com · l.facebook.com · lm.facebook.com).
// 처음 보는 출처는 「기타 사이트」에 도메인 그대로 표시된다 → 필요하면 RULES 에 한 줄 추가.
// 「공유 링크 만들기」(UTM)가 붙이는 utm_source 값도 여기서 같은 이름으로 모인다 (SHARE_TARGETS).

export type SourceGroup = "search" | "sns" | "blog" | "messenger" | "direct" | "internal" | "other";

export const GROUPS: { key: SourceGroup; label: string; hint: string }[] = [
  { key: "search", label: "검색", hint: "네이버 · 구글 · 다음 등 검색 결과에서" },
  { key: "sns", label: "SNS", hint: "인스타그램 · 스레드 · 페이스북 · 유튜브 등" },
  { key: "blog", label: "블로그·카페", hint: "네이버 블로그 · 카페 · 티스토리 등" },
  { key: "messenger", label: "메신저", hint: "카카오톡 · 카카오 채널 (공유 링크로 들어온 방문)" },
  { key: "direct", label: "직접 방문", hint: "주소 입력 · 즐겨찾기 · 출처가 빠진 앱 안 브라우저" },
  { key: "other", label: "기타 사이트", hint: "그 밖의 링크 · QR 코드" },
  { key: "internal", label: "로그인·결제 복귀", hint: "카카오 로그인 · 토스 결제를 마치고 돌아온 방문 (새 유입 아님)" },
];

export interface SourceInfo {
  group: SourceGroup;
  name: string;
}

/** www. 를 떼고 소문자로 */
function norm(s: string) {
  return s.trim().toLowerCase().replace(/^www\./, "");
}

/** 도메인 일치 (하위 도메인 포함) */
const host = (...domains: string[]) => (s: string) => domains.some((d) => s === d || s.endsWith(`.${d}`));
/** utm_source 같은 짧은 이름 */
const word = (...names: string[]) => (s: string) => names.includes(s);
const any =
  (...tests: ((s: string) => boolean)[]) =>
  (s: string) =>
    tests.some((t) => t(s));

type Rule = { group: SourceGroup; name: string; test: (s: string, medium: string) => boolean };

const RULES: Rule[] = [
  { group: "direct", name: "직접 방문", test: (s) => s === "(direct)" || s === "(none)" || s === "" },
  // 로그인 · 결제를 마치고 돌아온 방문 — GA 「원치 않는 추천」에 등록하면 줄어든다 (docs/GA-SETUP.md)
  {
    group: "internal",
    name: "카카오 로그인",
    test: host("kauth.kakao.com", "accounts.kakao.com", "logins.daum.net"),
  },
  { group: "internal", name: "토스 결제", test: host("tosspayments.com", "toss.im") },
  { group: "internal", name: "사이트 내부", test: host("supabase.co", "page-atelier-impasto.vercel.app", "localhost") },

  // ── 메신저 (카카오스토리는 kakao.com 보다 먼저) ──
  { group: "sns", name: "카카오스토리", test: host("story.kakao.com") },
  { group: "messenger", name: "카카오 채널", test: any(word("kakao_channel", "kakaochannel"), host("pf.kakao.com")) },
  { group: "messenger", name: "카카오톡", test: any(word("kakao", "kakaotalk", "talk"), host("talk.kakao.com", "kakao.com")) },
  { group: "messenger", name: "라인", test: any(word("line"), host("line.me")) },
  { group: "messenger", name: "텔레그램", test: any(word("telegram"), host("t.me", "telegram.org")) },

  // ── 블로그·카페 (검색보다 먼저: blog.naver.com 이 naver 로 잡히지 않게) ──
  { group: "blog", name: "네이버 블로그", test: any(word("naver_blog", "naverblog"), host("blog.naver.com")) },
  { group: "blog", name: "네이버 카페", test: any(word("naver_cafe", "navercafe"), host("cafe.naver.com")) },
  { group: "blog", name: "다음 카페", test: any(word("daum_cafe"), host("cafe.daum.net")) },
  { group: "blog", name: "티스토리", test: any(word("tistory"), host("tistory.com")) },
  { group: "blog", name: "브런치", test: any(word("brunch"), host("brunch.co.kr")) },
  { group: "blog", name: "벨로그", test: host("velog.io") },
  { group: "blog", name: "미디엄", test: host("medium.com") },

  // ── SNS ──
  { group: "sns", name: "인스타그램", test: any(word("instagram", "ig"), host("instagram.com")) },
  { group: "sns", name: "스레드", test: any(word("threads"), host("threads.net", "threads.com")) },
  { group: "sns", name: "페이스북", test: any(word("facebook", "fb"), host("facebook.com", "fb.com", "fb.me")) },
  { group: "sns", name: "유튜브", test: any(word("youtube", "yt"), host("youtube.com", "youtu.be")) },
  { group: "sns", name: "X (트위터)", test: any(word("x", "twitter"), host("x.com", "t.co", "twitter.com")) },
  { group: "sns", name: "밴드", test: any(word("band"), host("band.us")) },
  { group: "sns", name: "틱톡", test: any(word("tiktok"), host("tiktok.com")) },
  { group: "sns", name: "핀터레스트", test: any(word("pinterest"), host("pinterest.com", "pin.it")) },
  { group: "sns", name: "링크드인", test: any(word("linkedin"), host("linkedin.com", "lnkd.in")) },

  // ── 검색 ──
  { group: "search", name: "네이버", test: any(word("naver"), host("naver.com")) },
  { group: "search", name: "구글", test: (s) => s === "google" || /(^|\.)google\.[a-z.]+$/.test(s) },
  { group: "search", name: "다음", test: any(word("daum"), host("daum.net")) },
  { group: "search", name: "빙", test: any(word("bing"), host("bing.com")) },
  { group: "search", name: "줌", test: any(word("zum"), host("zum.com")) },
  { group: "search", name: "네이트", test: any(word("nate"), host("nate.com")) },
  { group: "search", name: "야후", test: any(word("yahoo"), host("yahoo.com", "yahoo.co.jp")) },
  { group: "search", name: "덕덕고", test: any(word("duckduckgo"), host("duckduckgo.com")) },
  { group: "search", name: "ChatGPT", test: any(word("chatgpt", "chatgpt.com"), host("chatgpt.com", "chat.openai.com")) },
  { group: "search", name: "Perplexity", test: any(word("perplexity"), host("perplexity.ai")) },
  { group: "search", name: "Gemini", test: host("gemini.google.com") },

  // ── 기타 ──
  { group: "other", name: "QR 코드", test: word("qr") },
  { group: "other", name: "이메일", test: (s, m) => m === "email" || word("email", "newsletter")(s) },
];

/** 매체만으로 그룹을 정할 때 (정리표에 없는 출처) */
const MEDIUM_GROUP: Record<string, SourceGroup> = {
  organic: "search",
  social: "sns",
  sns: "sns",
  messenger: "messenger",
  blog: "blog",
};

export function classifySource(source: string, medium: string): SourceInfo {
  const s = norm(source);
  const m = norm(medium);
  // Gemini 는 google 보다 먼저 (gemini.google.com)
  if (host("gemini.google.com")(s)) return { group: "search", name: "Gemini" };
  for (const r of RULES) if (r.test(s, m)) return { group: r.group, name: r.name };
  return { group: MEDIUM_GROUP[m] ?? "other", name: s || "(알 수 없음)" };
}

// ── 공유 링크 만들기 (UTM) ──
// source 값은 위 RULES 의 word(...) 와 맞춰 둔다 → 들어온 방문이 같은 이름으로 모인다.
export interface ShareTarget {
  key: string;
  label: string;
  source: string;
  medium: string;
  /** utm_content — 같은 서비스 안에서 위치 구분 (예: 프로필 링크 / 스토리) */
  content?: string;
}

export const SHARE_TARGETS: ShareTarget[] = [
  { key: "ig-profile", label: "인스타그램 · 프로필 링크", source: "instagram", medium: "social", content: "profile" },
  { key: "ig-story", label: "인스타그램 · 스토리", source: "instagram", medium: "social", content: "story" },
  { key: "threads", label: "스레드", source: "threads", medium: "social" },
  { key: "facebook", label: "페이스북", source: "facebook", medium: "social" },
  { key: "youtube", label: "유튜브 (설명 · 고정 댓글)", source: "youtube", medium: "social" },
  { key: "band", label: "밴드", source: "band", medium: "social" },
  { key: "kakao", label: "카카오톡 (대화방 공유)", source: "kakao", medium: "messenger" },
  { key: "kakao-channel", label: "카카오 채널 (소식 · 메시지)", source: "kakao_channel", medium: "messenger" },
  { key: "naver-blog", label: "네이버 블로그", source: "naver_blog", medium: "blog" },
  { key: "naver-cafe", label: "네이버 카페", source: "naver_cafe", medium: "blog" },
  { key: "qr", label: "QR 코드 (전단 · 포스터)", source: "qr", medium: "offline" },
];
