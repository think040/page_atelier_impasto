import "server-only";

import { createSign } from "node:crypto";
import type { GaDaily, GaDashboard, GaRealtime, GaResult, Pair, RangeDays } from "./types";
import { KEY_EVENTS } from "./types";

// GA4 Data API (서버 전용). 서비스 계정 키로 직접 토큰을 받는다 → 무거운 SDK(@google-analytics/data · gRPC) 없이 fetch 만.
//  - 키: GA_PROPERTY_ID(숫자) · GA_CLIENT_EMAIL · GA_PRIVATE_KEY (docs/GA-SETUP.md)
//  - 같은 기간은 10분, 실시간은 1분 동안 메모리에 캐시 → 무료 한도(속성당 하루 토큰) 안에서 충분
//  - 호출하는 쪽(Server Action)이 강사 확인을 먼저 한다

const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://analyticsdata.googleapis.com/v1beta";
const REPORT_TTL = 10 * 60_000;
const REALTIME_TTL = 60_000;
/** 「새로고침」을 눌러도 이보다 짧은 간격이면 캐시를 쓴다 */
const MIN_REFRESH = 60_000;

interface GaConfig {
  propertyId: string;
  email: string;
  key: string;
}

function config(): GaConfig | null {
  const propertyId = (process.env.GA_PROPERTY_ID ?? "").trim().replace(/^properties\//, "");
  const email = (process.env.GA_CLIENT_EMAIL ?? "").trim();
  // .env 한 줄로 넣으면 줄바꿈이 \n 글자로 남는다 → 진짜 줄바꿈으로
  const key = (process.env.GA_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim();
  if (!propertyId || !email || !key) return null;
  return { propertyId, email, key };
}

export function gaConfigured(): boolean {
  return config() !== null;
}

// ── 토큰 ──
let token: { value: string; exp: number } | null = null;

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

async function accessToken(c: GaConfig): Promise<string> {
  if (token && token.exp - 60_000 > Date.now()) return token.value;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ iss: c.email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  let sig: string;
  try {
    sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(c.key, "base64url");
  } catch {
    throw new GaError("GA_PRIVATE_KEY 형식이 올바르지 않아요. JSON 키 파일의 private_key 값을 -----BEGIN 부터 END----- 까지 그대로 넣어 주세요.");
  }
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${body}.${sig}` }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !json.access_token) {
    throw new GaError(`서비스 계정 인증에 실패했어요 (GA_CLIENT_EMAIL · GA_PRIVATE_KEY 확인). ${json.error_description ?? ""}`.trim());
  }
  token = { value: json.access_token, exp: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return token.value;
}

class GaError extends Error {}

/** GA API 오류 → 무엇을 고치면 되는지 */
function explain(status: number, message: string): string {
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(message))
    return "Google Cloud 프로젝트에서 「Google Analytics Data API」를 사용 설정해 주세요. (설정 후 몇 분 걸릴 수 있어요)";
  if (status === 403)
    return "서비스 계정이 GA 속성에 권한이 없어요. GA 관리 › 속성 액세스 관리에 서비스 계정 이메일을 「뷰어」로 추가해 주세요.";
  if (status === 404 || /property/i.test(message)) return "GA_PROPERTY_ID 가 올바르지 않아요. 측정 ID(G-…)가 아니라 숫자로 된 속성 ID 를 넣어 주세요.";
  if (status === 429) return "GA 조회 한도를 잠시 넘었어요. 잠시 뒤 다시 시도해 주세요.";
  return `GA 조회 실패 (${status}) ${message}`.trim();
}

type Row = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };
type Report = { rows?: Row[] };

async function call<T>(c: GaConfig, path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API}/properties/${c.propertyId}:${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(c)}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new GaError(explain(res.status, json.error?.message ?? ""));
  return json;
}

const dims = (r: Row, i: number) => r.dimensionValues?.[i]?.value ?? "";
const num = (r: Row, i: number) => Number(r.metricValues?.[i]?.value ?? 0) || 0;

// ── 기간 ──
// 오늘 포함 N일 · 그 앞 N일 (속성 시간대 기준 — 설정 문서에서 대한민국으로 맞춤)
function ranges(days: RangeDays) {
  return [
    { startDate: `${days - 1}daysAgo`, endDate: "today", name: "cur" },
    { startDate: `${days * 2 - 1}daysAgo`, endDate: `${days}daysAgo`, name: "prev" },
  ];
}

const eventFilter = {
  filter: { fieldName: "eventName", inListFilter: { values: Object.keys(KEY_EVENTS) } },
};

const m = (...names: string[]) => names.map((name) => ({ name }));
const d = (...names: string[]) => names.map((name) => ({ name }));

function ymd(gaDate: string) {
  return `${gaDate.slice(0, 4)}-${gaDate.slice(4, 6)}-${gaDate.slice(6, 8)}`;
}

/** 이번 기간 날짜 목록 (KST, 오래된 날부터) */
function kstDays(days: number, offset = 0): string[] {
  const out: string[] = [];
  const now = Date.now() + 9 * 3600_000;
  for (let i = days - 1; i >= 0; i--) out.push(new Date(now - (i + offset) * 86400_000).toISOString().slice(0, 10));
  return out;
}

async function fetchDashboard(c: GaConfig, days: RangeDays): Promise<GaDashboard> {
  const both = ranges(days);
  const cur = [both[0]];
  const [b1, b2] = await Promise.all([
    call<{ reports: Report[] }>(c, "batchRunReports", {
      requests: [
        // 0 합계 (dateRange 차원이 자동으로 붙음)
        { dateRanges: both, metrics: m("activeUsers", "newUsers", "sessions", "screenPageViews", "userEngagementDuration", "engagedSessions") },
        // 1 일별
        { dateRanges: both, dimensions: d("date"), metrics: m("activeUsers", "screenPageViews", "sessions"), limit: 400 },
        // 2 페이지
        {
          dateRanges: cur,
          dimensions: d("pagePath", "pageTitle"),
          metrics: m("screenPageViews", "activeUsers"),
          orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
          limit: 100,
        },
        // 3 유입 경로
        { dateRanges: both, dimensions: d("sessionSource", "sessionMedium"), metrics: m("sessions", "activeUsers"), limit: 500 },
        // 4 기기
        { dateRanges: cur, dimensions: d("deviceCategory"), metrics: m("activeUsers") },
      ],
    }),
    call<{ reports: Report[] }>(c, "batchRunReports", {
      requests: [
        // 0 지역
        {
          dateRanges: cur,
          dimensions: d("region"),
          metrics: m("activeUsers"),
          orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
          limit: 30,
        },
        // 1 출처별 주요 행동
        { dateRanges: cur, dimensions: d("sessionSource", "sessionMedium", "eventName"), metrics: m("eventCount"), dimensionFilter: eventFilter, limit: 500 },
        // 2 주요 행동 합계
        { dateRanges: both, dimensions: d("eventName"), metrics: m("eventCount"), dimensionFilter: eventFilter },
      ],
    }),
  ]);
  const [rTotal, rDaily, rPages, rSources, rDevices] = b1.reports;
  const [rRegions, rEvSrc, rEv] = b2.reports;

  // 여러 기간을 주면 dateRange 가 마지막 차원으로 붙는다
  const rangeOf = (r: Row, dimCount: number) => dims(r, dimCount);

  // 합계
  const tot = { cur: [0, 0, 0, 0, 0, 0], prev: [0, 0, 0, 0, 0, 0] };
  for (const r of rTotal.rows ?? []) {
    const k = rangeOf(r, 0) === "prev" ? "prev" : "cur";
    tot[k] = [0, 1, 2, 3, 4, 5].map((i) => num(r, i));
  }
  const pair = (i: number): Pair => ({ cur: tot.cur[i], prev: tot.prev[i] });
  const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);

  // 일별 — 빈 날은 0 으로 채우고, 앞 기간은 같은 순번끼리 맞춘다
  const curDays = kstDays(days);
  const prevDays = kstDays(days, days);
  const byDate = new Map<string, number[]>();
  for (const r of rDaily.rows ?? []) byDate.set(ymd(dims(r, 0)), [num(r, 0), num(r, 1), num(r, 2)]);
  const daily: GaDaily[] = curDays.map((date, i) => {
    const a = byDate.get(date) ?? [0, 0, 0];
    const p = byDate.get(prevDays[i]) ?? [0, 0, 0];
    return { date, users: a[0], views: a[1], sessions: a[2], prevUsers: p[0], prevViews: p[1], prevSessions: p[2] };
  });

  // 유입 경로 (이번 · 앞 기간 합치기)
  const src = new Map<string, GaDashboard["sources"][number]>();
  for (const r of rSources.rows ?? []) {
    const source = dims(r, 0);
    const medium = dims(r, 1);
    const key = `${source}\u0000${medium}`;
    const row = src.get(key) ?? { source, medium, sessions: 0, users: 0, prevSessions: 0 };
    if (rangeOf(r, 2) === "prev") row.prevSessions += num(r, 0);
    else {
      row.sessions += num(r, 0);
      row.users += num(r, 1);
    }
    src.set(key, row);
  }

  // 주요 행동 합계
  const ev = new Map<string, Pair>(Object.keys(KEY_EVENTS).map((k) => [k, { cur: 0, prev: 0 }]));
  for (const r of rEv.rows ?? []) {
    const p = ev.get(dims(r, 0));
    if (p) p[rangeOf(r, 1) === "prev" ? "prev" : "cur"] += num(r, 0);
  }

  return {
    kpi: {
      users: pair(0),
      newUsers: pair(1),
      sessions: pair(2),
      views: pair(3),
      engagementRate: { cur: ratio(tot.cur[5], tot.cur[2]), prev: ratio(tot.prev[5], tot.prev[2]) },
      avgEngagementSec: { cur: ratio(tot.cur[4], tot.cur[0]), prev: ratio(tot.prev[4], tot.prev[0]) },
    },
    daily,
    pages: (rPages.rows ?? []).map((r) => ({ path: dims(r, 0), title: dims(r, 1), views: num(r, 0), users: num(r, 1) })),
    sources: [...src.values()],
    devices: (rDevices.rows ?? []).map((r) => ({ device: dims(r, 0), users: num(r, 0) })),
    regions: (rRegions.rows ?? []).map((r) => ({ region: dims(r, 0), users: num(r, 0) })),
    events: [...ev.entries()].map(([name, count]) => ({ name, count })),
    eventsBySource: (rEvSrc.rows ?? []).map((r) => ({ source: dims(r, 0), medium: dims(r, 1), name: dims(r, 2), count: num(r, 0) })),
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchRealtime(c: GaConfig): Promise<GaRealtime> {
  const r = await call<Report & { totals?: Row[] }>(c, "runRealtimeReport", {
    dimensions: d("unifiedScreenName"),
    metrics: m("activeUsers"),
    metricAggregations: ["TOTAL"],
    orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
    limit: 5,
  });
  return {
    users: r.totals?.[0] ? num(r.totals[0], 0) : (r.rows ?? []).reduce((a, x) => a + num(x, 0), 0),
    pages: (r.rows ?? []).map((x) => ({ name: dims(x, 0), users: num(x, 0) })),
    fetchedAt: new Date().toISOString(),
  };
}

// ── 캐시 ──
type Entry<T> = { at: number; value: T };
const g = globalThis as unknown as { __gaCache?: Map<string, Entry<unknown>> };
const cache = (g.__gaCache ??= new Map());

async function cached<T>(key: string, ttl: number, refresh: boolean, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key) as Entry<T> | undefined;
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < (refresh ? MIN_REFRESH : ttl)) return hit.value;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  return value;
}

async function guard<T>(load: (c: GaConfig) => Promise<T>): Promise<GaResult<T>> {
  const c = config();
  if (!c) return { status: "unconfigured" };
  try {
    return { status: "ok", data: await load(c) };
  } catch (e) {
    if (e instanceof GaError) return { status: "error", message: e.message };
    console.error("[ga] 조회 실패", e);
    return { status: "error", message: "GA 에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
  }
}

export function getGaDashboard(days: RangeDays, refresh = false): Promise<GaResult<GaDashboard>> {
  return guard((c) => cached(`dash:${c.propertyId}:${days}`, REPORT_TTL, refresh, () => fetchDashboard(c, days)));
}

export function getGaRealtime(refresh = false): Promise<GaResult<GaRealtime>> {
  return guard((c) => cached(`rt:${c.propertyId}`, REALTIME_TTL, refresh, () => fetchRealtime(c)));
}
