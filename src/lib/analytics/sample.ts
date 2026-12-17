// 샘플 데이터 — GA 키가 없을 때(또는 목업 모드) 대시보드 화면을 미리 보여 주기 위한 가짜 숫자.
// 화면에는 항상 「샘플」 표시가 붙는다. 같은 기간이면 같은 숫자가 나오도록 고정 시드.

import type { DbDashboard, GaDashboard, GaRealtime, RangeDays } from "./types";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function kstDays(days: number, offset = 0): string[] {
  const now = Date.now() + 9 * 3600_000;
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(new Date(now - (i + offset) * 86400_000).toISOString().slice(0, 10));
  return out;
}

/** 주말에 조금 더 많고, 이번 기간이 앞 기간보다 약간 늘어난 흐름 */
function visits(date: string, r: () => number, grow: number) {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  const base = (dow === 0 || dow === 6 ? 62 : 44) * grow;
  return Math.round(base * (0.75 + r() * 0.5));
}

const SOURCES: [string, string, number][] = [
  ["naver", "organic", 0.21],
  ["google", "organic", 0.12],
  ["daum", "organic", 0.03],
  ["(direct)", "(none)", 0.22],
  ["l.instagram.com", "referral", 0.1],
  ["instagram", "social", 0.06],
  ["threads.net", "referral", 0.04],
  ["m.facebook.com", "referral", 0.02],
  ["youtube.com", "referral", 0.02],
  ["kakao", "messenger", 0.05],
  ["kakao_channel", "messenger", 0.03],
  ["blog.naver.com", "referral", 0.05],
  ["cafe.naver.com", "referral", 0.02],
  ["chatgpt.com", "referral", 0.01],
  ["kauth.kakao.com", "referral", 0.01],
  ["qr", "offline", 0.01],
];

const PAGES: [string, string, number][] = [
  ["/", "로그아웃 아틀리에 · 임파스토 화실 공방", 0.3],
  ["/exhibition", "전시실 · 로그아웃 아틀리에", 0.17],
  ["/class", "클래스 · 로그아웃 아틀리에", 0.15],
  ["/class/oil-impasto-basic", "임파스토 첫걸음 · 로그아웃 아틀리에", 0.1],
  ["/community", "수강생 갤러리 · 로그아웃 아틀리에", 0.09],
  ["/class/palette-knife-night", "퇴근 후 나이프 드로잉 · 로그아웃 아틀리에", 0.06],
  ["/kits/impasto-starter-kit", "임파스토 스타터 키트 · 로그아웃 아틀리에", 0.05],
  ["/cart", "장바구니 · 로그아웃 아틀리에", 0.03],
  ["/my", "내 강의실 · 로그아웃 아틀리에", 0.03],
  ["/login", "로그인 · 로그아웃 아틀리에", 0.02],
];

export function sampleGa(days: RangeDays): GaDashboard {
  const r = rng(days * 7919);
  const cur = kstDays(days);
  const prev = kstDays(days, days);
  const daily = cur.map((date, i) => {
    const users = visits(date, r, 1.12);
    const prevUsers = visits(prev[i], r, 1);
    return {
      date,
      users,
      views: Math.round(users * (2.6 + r())),
      sessions: Math.round(users * 1.25),
      prevUsers,
      prevViews: Math.round(prevUsers * (2.5 + r())),
      prevSessions: Math.round(prevUsers * 1.22),
    };
  });
  const sum = (k: keyof (typeof daily)[number]) => daily.reduce((a, x) => a + (x[k] as number), 0);
  const users = sum("users");
  const sessions = sum("sessions");
  const prevSessions = sum("prevSessions");
  const views = sum("views");

  return {
    kpi: {
      users: { cur: users, prev: sum("prevUsers") },
      newUsers: { cur: Math.round(users * 0.71), prev: Math.round(sum("prevUsers") * 0.74) },
      sessions: { cur: sessions, prev: prevSessions },
      views: { cur: views, prev: sum("prevViews") },
      engagementRate: { cur: 0.63, prev: 0.58 },
      avgEngagementSec: { cur: 96, prev: 88 },
    },
    daily,
    pages: PAGES.map(([path, title, w]) => ({ path, title, views: Math.round(views * w), users: Math.round(users * w * 0.8) })),
    sources: SOURCES.map(([source, medium, w]) => ({
      source,
      medium,
      sessions: Math.round(sessions * w * (0.85 + r() * 0.3)),
      users: Math.round(users * w),
      prevSessions: Math.round(prevSessions * w * (0.8 + r() * 0.4)),
    })),
    devices: [
      { device: "mobile", users: Math.round(users * 0.72) },
      { device: "desktop", users: Math.round(users * 0.25) },
      { device: "tablet", users: Math.round(users * 0.03) },
    ],
    regions: [
      ["Seoul", 0.41],
      ["Gyeonggi-do", 0.27],
      ["Incheon", 0.07],
      ["Busan", 0.06],
      ["Daejeon", 0.04],
      ["Daegu", 0.03],
      ["Gwangju", 0.03],
      ["(not set)", 0.02],
    ].map(([region, w]) => ({ region: region as string, users: Math.round(users * (w as number)) })),
    events: [
      { name: "purchase", count: { cur: Math.round(days * 0.45), prev: Math.round(days * 0.38) } },
      { name: "inquiry_click", count: { cur: Math.round(days * 0.7), prev: Math.round(days * 0.6) } },
      { name: "view_class", count: { cur: Math.round(users * 0.32), prev: Math.round(sum("prevUsers") * 0.3) } },
    ],
    eventsBySource: SOURCES.flatMap(([source, medium, w]) => [
      { source, medium, name: "purchase", count: Math.round(days * 0.45 * w * (0.5 + r())) },
      { source, medium, name: "inquiry_click", count: Math.round(days * 0.7 * w * (0.5 + r())) },
    ]).filter((x) => x.count > 0),
    fetchedAt: new Date().toISOString(),
  };
}

export function sampleRealtime(): GaRealtime {
  return {
    users: 3,
    pages: [
      { name: "전시실 · 로그아웃 아틀리에", users: 2 },
      { name: "클래스 · 로그아웃 아틀리에", users: 1 },
    ],
    fetchedAt: new Date().toISOString(),
  };
}

export function sampleDb(days: RangeDays): DbDashboard {
  const r = rng(days * 104729);
  const daily = kstDays(days).map((date) => {
    const count = r() < 0.55 ? Math.floor(r() * 3) : 0;
    return { date, count, amount: count * (r() < 0.6 ? 75000 : 39000) };
  });
  const paid = daily.reduce((a, x) => a + x.amount, 0);
  const n = daily.reduce((a, x) => a + x.count, 0);
  const refund = n > 3 ? 75000 : 0;
  return {
    netRevenue: { cur: paid - refund, prev: Math.round(paid * 0.86) },
    paidAmount: { cur: paid, prev: Math.round(paid * 0.9) },
    paidCount: { cur: n, prev: Math.round(n * 0.85) },
    refundAmount: { cur: refund, prev: 39000 },
    refundCount: { cur: refund ? 1 : 0, prev: 1 },
    newMembers: { cur: Math.round(days * 0.9), prev: Math.round(days * 0.7) },
    totalMembers: 214,
    daily,
    topItems: [
      { title: "임파스토 첫걸음 (오프라인)", kind: "course", qty: Math.ceil(n * 0.45), amount: Math.ceil(n * 0.45) * 75000 },
      { title: "퇴근 후 나이프 드로잉 (온라인)", kind: "course", qty: Math.ceil(n * 0.3), amount: Math.ceil(n * 0.3) * 39000 },
      { title: "임파스토 스타터 키트", kind: "kit", qty: Math.ceil(n * 0.25), amount: Math.ceil(n * 0.25) * 32000 },
    ],
  };
}
