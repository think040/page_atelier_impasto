// 대시보드 표시용 이름 · 숫자 형식

export const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

export function duration(sec: number) {
  const s = Math.round(sec);
  if (s < 60) return `${s}초`;
  return `${Math.floor(s / 60)}분 ${s % 60}초`;
}

export const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;

/** 증감 표시 — 비율 지표는 %p, 나머지는 % */
export function delta(cur: number, prev: number, kind: "count" | "rate" = "count"): { text: string; dir: "up" | "down" | "flat" } {
  if (kind === "rate") {
    const d = (cur - prev) * 100;
    if (Math.abs(d) < 0.05) return { text: "변화 없음", dir: "flat" };
    return { text: `${Math.abs(d).toFixed(1)}%p`, dir: d > 0 ? "up" : "down" };
  }
  if (prev === 0) return cur === 0 ? { text: "변화 없음", dir: "flat" } : { text: "새로 생김", dir: "up" };
  const d = (cur - prev) / prev;
  if (Math.abs(d) < 0.005) return { text: "변화 없음", dir: "flat" };
  return { text: `${Math.abs(d * 100).toFixed(Math.abs(d) < 0.1 ? 1 : 0)}%`, dir: d > 0 ? "up" : "down" };
}

const PAGE_NAMES: Record<string, string> = {
  "/": "아틀리에 (홈)",
  "/exhibition": "전시실",
  "/class": "클래스 목록",
  "/community": "수강생 갤러리",
  "/cart": "장바구니",
  "/my": "내 강의실",
  "/login": "로그인",
  "/privacy": "개인정보처리방침",
};

const SUFFIX = / · 로그아웃 아틀리에$/;

export function pageName(path: string, title: string) {
  if (PAGE_NAMES[path]) return PAGE_NAMES[path];
  if (path.startsWith("/payments/orders/")) return "주문 결과";
  if (path.startsWith("/payments/checkout/")) return "결제하기";
  const t = title.replace(SUFFIX, "").trim();
  return t && t !== "(not set)" ? t : path;
}

/** 쿼리 · 끝 슬래시를 떼어 같은 페이지끼리 모은다 */
export function mergePages(rows: { path: string; title: string; views: number; users: number }[]) {
  const m = new Map<string, { path: string; name: string; views: number; users: number }>();
  for (const r of rows) {
    let path = r.path.split("?")[0].split("#")[0] || "/";
    if (path.length > 1) path = path.replace(/\/$/, "");
    if (path.startsWith("/payments/orders/")) path = "/payments/orders/…";
    if (path.startsWith("/payments/checkout/")) path = "/payments/checkout/…";
    const cur = m.get(path) ?? { path, name: pageName(path, r.title), views: 0, users: 0 };
    cur.views += r.views;
    cur.users += r.users;
    m.set(path, cur);
  }
  return [...m.values()].sort((a, b) => b.views - a.views);
}

export const DEVICE: Record<string, string> = {
  mobile: "모바일",
  desktop: "PC",
  tablet: "태블릿",
  "smart tv": "스마트 TV",
};

const REGION: Record<string, string> = {
  Seoul: "서울",
  Busan: "부산",
  Daegu: "대구",
  Incheon: "인천",
  Gwangju: "광주",
  Daejeon: "대전",
  Ulsan: "울산",
  Sejong: "세종",
  "Sejong-si": "세종",
  "Gyeonggi-do": "경기",
  Gyeonggi: "경기",
  "Gangwon-do": "강원",
  Gangwon: "강원",
  "Chungcheongbuk-do": "충북",
  "North Chungcheong": "충북",
  "Chungcheongnam-do": "충남",
  "South Chungcheong": "충남",
  "Jeollabuk-do": "전북",
  "North Jeolla": "전북",
  "Jeonbuk State": "전북",
  "Jeollanam-do": "전남",
  "South Jeolla": "전남",
  "Gyeongsangbuk-do": "경북",
  "North Gyeongsang": "경북",
  "Gyeongsangnam-do": "경남",
  "South Gyeongsang": "경남",
  "Jeju-do": "제주",
  Jeju: "제주",
  "(not set)": "알 수 없음",
};

export const regionName = (r: string) => REGION[r] ?? r;

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
export function dayLabel(ymd: string, withDow = false) {
  const d = new Date(`${ymd}T00:00:00Z`);
  const base = `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  return withDow ? `${base} (${DOW[d.getUTCDay()]})` : base;
}
