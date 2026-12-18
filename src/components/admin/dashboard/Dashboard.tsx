"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getDashboardData, type DashboardPayload } from "@/app/admin/analytics-actions";
import { authMode } from "@/data/session";
import { siteUrl } from "@/lib/env/public";
import { sampleDb, sampleGa, sampleRealtime } from "@/lib/analytics/sample";
import { KEY_EVENTS, RANGES, type DbDashboard, type GaDashboard, type GaRealtime, type RangeDays } from "@/lib/analytics/types";
import { won } from "@/lib/format";
import { BarList, DailyBars, TrendChart } from "./Charts";
import { DEVICE, duration, fmt, mergePages, pct, regionName } from "./labels";
import ShareLink from "./ShareLink";
import Sources, { Delta } from "./Sources";
import { useCountUp } from "./useCountUp";
import styles from "./dashboard.module.css";

type Metric = "users" | "views" | "sessions";
const METRICS: [Metric, string][] = [
  ["users", "방문자"],
  ["views", "페이지뷰"],
  ["sessions", "세션"],
];
const PREV_KEY = { users: "prevUsers", views: "prevViews", sessions: "prevSessions" } as const;

interface View {
  ga: { kind: "ok" | "sample"; data: GaDashboard } | { kind: "error"; message: string };
  realtime: GaRealtime | null;
  db: { kind: "ok" | "sample"; data: DbDashboard } | { kind: "error"; message: string };
  gaConfigured: boolean;
  shareBase: string;
}

/** 서버 결과 → 화면 (GA 키가 없으면 샘플, 목업 모드면 전부 샘플) */
function toView(days: RangeDays, p: DashboardPayload | null): View {
  if (!p) {
    return {
      ga: { kind: "sample", data: sampleGa(days) },
      realtime: sampleRealtime(),
      db: { kind: "sample", data: sampleDb(days) },
      gaConfigured: false,
      shareBase: siteUrl(),
    };
  }
  const ga: View["ga"] =
    p.ga.status === "ok"
      ? { kind: "ok", data: p.ga.data }
      : p.ga.status === "unconfigured"
        ? { kind: "sample", data: sampleGa(days) }
        : { kind: "error", message: p.ga.message };
  return {
    ga,
    realtime: p.realtime.status === "ok" ? p.realtime.data : p.ga.status === "unconfigured" ? sampleRealtime() : null,
    db: p.db.ok ? { kind: "ok", data: p.db.data } : { kind: "error", message: p.db.error },
    gaConfigured: p.ga.status !== "unconfigured",
    shareBase: p.shareBase,
  };
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });

export default function Dashboard() {
  const [days, setDays] = useState<RangeDays>(28);
  const [view, setView] = useState<View | null>(null);
  const [loading, setLoading] = useState(true);
  const [metric, setMetric] = useState<Metric>("users");

  const load = useCallback(async (d: RangeDays, refresh = false) => {
    setLoading(true);
    try {
      const payload = authMode === "mock" ? null : await getDashboardData(d, refresh);
      setView(toView(d, payload));
    } catch (e) {
      console.error("[dashboard] 불러오기 실패", e);
      setView({
        ga: { kind: "error", message: "대시보드를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요." },
        realtime: null,
        db: { kind: "error", message: "불러오지 못했어요." },
        gaConfigured: true,
        shareBase: siteUrl(),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // 기간이 바뀔 때마다 (서버가 10분 캐시)
    void load(days);
  }, [days, load]);

  return (
    <div className={styles.dash}>
      <div className={styles.toolbar}>
        <div className={styles.seg} role="radiogroup" aria-label="기간">
          {RANGES.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={days === r} className={days === r ? styles.segOn : ""} onClick={() => setDays(r)}>
              최근 {r}일
            </button>
          ))}
        </div>
        <span className={styles.toolNote}>오늘 포함 · 앞 같은 기간과 비교</span>
        <span className={styles.toolRight}>
          {view?.ga.kind === "ok" && <span className={styles.toolNote}>GA {timeOf(view.ga.data.fetchedAt)} 기준</span>}
          <button type="button" className={`btn btn-ghost ${styles.refresh}`} onClick={() => load(days, true)} disabled={loading}>
            <span className={loading ? styles.spin : ""} aria-hidden>
              ↻
            </span>
            새로고침
          </button>
        </span>
      </div>

      {!view ? (
        <Skeleton />
      ) : (
        <div className={`${styles.body} ${loading ? styles.reloading : ""}`} aria-busy={loading}>
          <Notices view={view} />
          {view.ga.kind !== "error" && (
            <Visits ga={view.ga.data} realtime={view.realtime} sample={view.ga.kind === "sample"} days={days} metric={metric} setMetric={setMetric} />
          )}
          <Sales db={view.db} days={days} />
          {view.ga.kind !== "error" && <Detail ga={view.ga.data} sample={view.ga.kind === "sample"} />}
          <section className={styles.card}>
            <header className={styles.cardHead}>
              <h3>공유 링크 만들기</h3>
              <span className={styles.cardNote}>SNS · 카카오톡에 올릴 링크에 출처 표시를 붙여요</span>
            </header>
            <ShareLink base={view.shareBase} />
          </section>
        </div>
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div className={styles.body} aria-busy>
      <div className={styles.kpis}>
        {[...Array(6)].map((_, i) => (
          <div key={i} className={`${styles.kpi} ${styles.skel}`} />
        ))}
      </div>
      <div className={`${styles.card} ${styles.skel}`} style={{ height: 300 }} />
    </div>
  );
}

function Notices({ view }: { view: View }) {
  return (
    <>
      {authMode === "mock" && (
        <p className={`${styles.notice} ${styles.noticeWarn}`}>목업 모드라 모든 숫자가 샘플이에요. (.env.local 의 Supabase · GA 키 확인)</p>
      )}
      {authMode !== "mock" && !view.gaConfigured && (
        <div className={`${styles.notice} ${styles.noticeWarn}`}>
          <strong>Google Analytics 가 아직 연결되지 않았어요.</strong> 아래 방문 · 유입 숫자는 <b>샘플</b>이에요. 매출 · 회원은 실제 DB 값입니다.
          <details>
            <summary>연결 방법 (자세히: docs/GA-SETUP.md)</summary>
            <ol>
              <li>analytics.google.com 에서 속성 만들기 (시간대 대한민국 · 통화 KRW) → 웹 스트림 → 측정 ID(G-…) 복사</li>
              <li>Google Cloud 에서 「Google Analytics Data API」 사용 설정 → 서비스 계정 만들기 → JSON 키 받기</li>
              <li>GA 관리 › 속성 액세스 관리에 서비스 계정 이메일을 「뷰어」로 추가</li>
              <li>
                .env.local · Vercel 에 <code>NEXT_PUBLIC_GA_ID</code> <code>GA_PROPERTY_ID</code> <code>GA_CLIENT_EMAIL</code> <code>GA_PRIVATE_KEY</code> → 개발 서버 재시작 · Redeploy
              </li>
            </ol>
          </details>
        </div>
      )}
      {view.ga.kind === "error" && (
        <p className={`${styles.notice} ${styles.noticeError}`}>
          <strong>방문 데이터를 불러오지 못했어요.</strong> {view.ga.message}
        </p>
      )}
      {view.db.kind === "error" && (
        <p className={`${styles.notice} ${styles.noticeError}`}>
          <strong>매출 · 회원:</strong> {view.db.message}
        </p>
      )}
    </>
  );
}

function SampleTag({ on }: { on: boolean }) {
  return on ? <span className={styles.sampleTag}>샘플</span> : null;
}

/** 숫자 카드 */
function Kpi({
  label,
  value,
  prev,
  format,
  kind = "count",
  invert,
  sub,
}: {
  label: string;
  value: number;
  prev?: number;
  format: (n: number) => string;
  kind?: "count" | "rate";
  invert?: boolean;
  sub?: string;
}) {
  const shown = useCountUp(value);
  return (
    <div className={styles.kpi}>
      <span className={styles.kpiLabel}>{label}</span>
      <strong className={styles.kpiValue}>{format(shown)}</strong>
      <span className={styles.kpiFoot}>
        {prev !== undefined && <Delta cur={value} prev={prev} kind={kind} invert={invert} />}
        {sub && <span>{sub}</span>}
      </span>
    </div>
  );
}

function Visits({
  ga,
  realtime,
  sample,
  days,
  metric,
  setMetric,
}: {
  ga: GaDashboard;
  realtime: GaRealtime | null;
  sample: boolean;
  days: RangeDays;
  metric: Metric;
  setMetric: (m: Metric) => void;
}) {
  const k = ga.kpi;
  const live = useCountUp(realtime?.users ?? 0);
  const points = ga.daily.map((d) => ({ date: d.date, cur: d[metric], prev: d[PREV_KEY[metric]] }));
  const metricLabel = METRICS.find(([m]) => m === metric)![1];
  return (
    <>
      <section>
        <h2 className={styles.sectionTitle}>
          방문 <SampleTag on={sample} />
        </h2>
        <div className={styles.kpis}>
          <div className={`${styles.kpi} ${styles.kpiLive}`} title={realtime?.pages.map((p) => `${p.name} ${p.users}명`).join("\n")}>
            <span className={styles.kpiLabel}>
              <i className={styles.pulse} aria-hidden /> 지금 접속 중
            </span>
            <strong className={styles.kpiValue}>{realtime ? fmt(live) : "–"}</strong>
            <span className={styles.kpiFoot}>
              <span>최근 30분{realtime ? ` · ${timeOf(realtime.fetchedAt)}` : ""}</span>
            </span>
          </div>
          <Kpi label="방문자" value={k.users.cur} prev={k.users.prev} format={fmt} sub={`신규 ${pct(k.users.cur ? k.newUsers.cur / k.users.cur : 0, 0)}`} />
          <Kpi label="페이지뷰" value={k.views.cur} prev={k.views.prev} format={fmt} />
          <Kpi label="세션 (방문 횟수)" value={k.sessions.cur} prev={k.sessions.prev} format={fmt} />
          <Kpi label="평균 참여 시간" value={k.avgEngagementSec.cur} prev={k.avgEngagementSec.prev} format={duration} sub="방문자 1명당" />
          <Kpi label="참여율" value={k.engagementRate.cur} prev={k.engagementRate.prev} format={(x) => pct(x)} kind="rate" sub="10초 이상 · 2페이지 이상" />
        </div>
      </section>

      <section className={styles.card}>
        <header className={styles.cardHead}>
          <h3>
            일별 {metricLabel} <SampleTag on={sample} />
          </h3>
          <div className={styles.segSm} role="radiogroup" aria-label="지표">
            {METRICS.map(([m, l]) => (
              <button key={m} type="button" role="radio" aria-checked={metric === m} className={metric === m ? styles.segOn : ""} onClick={() => setMetric(m)}>
                {l}
              </button>
            ))}
          </div>
          <span className={styles.legend}>
            <span>
              <i className={styles.keyCur} /> 최근 {days}일
            </span>
            <span>
              <i className={styles.keyPrev} /> 앞 {days}일
            </span>
          </span>
        </header>
        <TrendChart points={points} format={fmt} label={metricLabel} animKey={`${days}-${metric}-${ga.fetchedAt}`} />
        <details className={styles.table}>
          <summary>표로 보기</summary>
          <table>
            <thead>
              <tr>
                <th>날짜</th>
                <th>{metricLabel}</th>
                <th>앞 기간</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.date}>
                  <td>{p.date}</td>
                  <td>{fmt(p.cur)}</td>
                  <td>{fmt(p.prev)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
    </>
  );
}

function Sales({ db, days }: { db: View["db"]; days: RangeDays }) {
  if (db.kind === "error") return null;
  const d = db.data;
  const sample = db.kind === "sample";
  const hasSales = d.daily.some((x) => x.amount > 0);
  return (
    <section>
      <h2 className={styles.sectionTitle}>
        매출 · 회원 <span className={styles.sectionSub}>사이트 DB 기준 (GA 와 별개, 정확한 값)</span> <SampleTag on={sample} />
      </h2>
      <div className={styles.kpis}>
        <Kpi label="순매출" value={d.netRevenue.cur} prev={d.netRevenue.prev} format={won} sub="결제 − 환불" />
        <Kpi label="결제" value={d.paidCount.cur} prev={d.paidCount.prev} format={(n) => `${fmt(n)}건`} sub={won(d.paidAmount.cur)} />
        <Kpi label="환불" value={d.refundCount.cur} prev={d.refundCount.prev} format={(n) => `${fmt(n)}건`} invert sub={won(d.refundAmount.cur)} />
        <Kpi label="신규 회원" value={d.newMembers.cur} prev={d.newMembers.prev} format={(n) => `${fmt(n)}명`} sub={`전체 ${fmt(d.totalMembers)}명`} />
      </div>
      <div className={styles.grid2}>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h3>일별 결제 금액</h3>
          </header>
          {hasSales ? (
            <DailyBars
              points={d.daily.map((x) => ({ date: x.date, value: x.amount }))}
              format={(n) => (n >= 10000 ? `${fmt(n / 10000)}만` : fmt(n))}
              sub={(i) => `결제 ${d.daily[i].count}건 · ${won(d.daily[i].amount)}`}
              label="결제 금액"
              animKey={`${days}-${d.daily.length}`}
            />
          ) : (
            <p className={styles.empty}>최근 {days}일 동안 결제가 없어요.</p>
          )}
        </section>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h3>많이 팔린 상품</h3>
            <span className={styles.cardNote}>결제 금액 순</span>
          </header>
          <BarList
            rows={d.topItems.map((it) => ({
              key: `${it.kind}:${it.title}`,
              label: it.title,
              note: it.kind === "course" ? "클래스" : "키트",
              value: it.amount,
              sub: `${fmt(it.qty)}개`,
            }))}
            format={won}
            empty="이 기간 판매가 없어요."
          />
        </section>
      </div>
    </section>
  );
}

function Detail({ ga, sample }: { ga: GaDashboard; sample: boolean }) {
  const pages = useMemo(() => mergePages(ga.pages).slice(0, 10), [ga.pages]);
  const devTotal = ga.devices.reduce((a, x) => a + x.users, 0) || 1;
  const regions = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of ga.regions) m.set(regionName(r.region), (m.get(regionName(r.region)) ?? 0) + r.users);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [ga.regions]);
  const regTotal = ga.regions.reduce((a, x) => a + x.users, 0) || 1;

  return (
    <>
      <div className={styles.grid2wide}>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h3>
              유입 경로 <SampleTag on={sample} />
            </h3>
            <span className={styles.cardNote}>그룹을 누르면 서비스별로 펼쳐져요</span>
          </header>
          <Sources data={ga} />
        </section>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h3>
              주요 행동 <SampleTag on={sample} />
            </h3>
          </header>
          <div className={styles.events}>
            {ga.events.map((e) => (
              <EventStat key={e.name} name={e.name} cur={e.count.cur} prev={e.count.prev} />
            ))}
          </div>
          <h4 className={styles.subTitle}>기기</h4>
          <BarList
            rows={[...ga.devices]
              .sort((a, b) => b.users - a.users)
              .map((x) => ({ key: x.device, label: DEVICE[x.device] ?? x.device, value: x.users, sub: pct(x.users / devTotal, 0) }))}
            format={fmt}
          />
        </section>
      </div>
      <div className={styles.grid2wide}>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h3>
              인기 페이지 <SampleTag on={sample} />
            </h3>
            <span className={styles.cardNote}>페이지뷰 · 방문자</span>
          </header>
          <BarList rows={pages.map((p) => ({ key: p.path, label: p.name, note: p.path, value: p.views, sub: `${fmt(p.users)}명` }))} format={fmt} />
        </section>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h3>
              지역 <SampleTag on={sample} />
            </h3>
            <span className={styles.cardNote}>방문자 · 시 · 도</span>
          </header>
          <BarList rows={regions.map(([name, users]) => ({ key: name, label: name, value: users, sub: pct(users / regTotal, 0) }))} format={fmt} />
        </section>
      </div>
    </>
  );
}

function EventStat({ name, cur, prev }: { name: string; cur: number; prev: number }) {
  const shown = useCountUp(cur);
  return (
    <div className={styles.event}>
      <span className={styles.kpiLabel}>{KEY_EVENTS[name as keyof typeof KEY_EVENTS] ?? name}</span>
      <strong>{fmt(shown)}</strong>
      <Delta cur={cur} prev={prev} />
    </div>
  );
}
