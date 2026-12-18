"use server";

// 관리자 › 대시보드 (Server Action). 강사 확인 → GA4 Data API(서비스 계정) · DB 매출/회원 (service role, 읽기만)
//  - GA 키는 서버에만 있다. 결과는 ga-server 가 10분(실시간 1분) 캐시

import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import { getGaDashboard, getGaRealtime } from "@/lib/analytics/ga-server";
import type { DbDashboard, DbResult, GaDashboard, GaRealtime, GaResult, Pair, RangeDays } from "@/lib/analytics/types";
import type { OrderLine } from "@/lib/payments";
import { siteUrl } from "@/lib/env/public";
import { createAdminClient } from "@/lib/supabase/admin";

const rangeSchema = z.union([z.literal(7), z.literal(28), z.literal(90)]);
const DENIED = "강사 계정만 볼 수 있어요.";

async function isInstructor() {
  const user = await getCurrentUser();
  return user?.role === "instructor";
}

export interface DashboardPayload {
  ga: GaResult<GaDashboard>;
  realtime: GaResult<GaRealtime>;
  db: DbResult;
  /** 공유 링크 기준 주소 = 배포 주소 (개발 PC 는 REVALIDATE_TARGET_URL, 배포는 NEXT_PUBLIC_SITE_URL) */
  shareBase: string;
}

/**
 * 대시보드 한 번에 (GA 보고서 · 실시간 · DB 를 서버에서 동시에).
 * Server Action 은 브라우저에서 하나씩 차례로 실행되므로 셋을 따로 부르면 그만큼 느려진다.
 */
export async function getDashboardData(days: RangeDays, refresh = false): Promise<DashboardPayload> {
  if (!(await isInstructor())) {
    const denied = { status: "error", message: DENIED } as const;
    return { ga: denied, realtime: denied, db: { ok: false, error: DENIED }, shareBase: siteUrl() };
  }
  const d = rangeSchema.safeParse(days);
  const range = d.success ? d.data : 28;
  const [ga, realtime, db] = await Promise.all([getGaDashboard(range, refresh), getGaRealtime(refresh), loadDb(range)]);
  const shareBase = (process.env.REVALIDATE_TARGET_URL || siteUrl()).replace(/\/$/, "");
  return { ga, realtime, db, shareBase };
}

// ── DB (주문 · 회원) ──
const KST = 9 * 3600_000;
const DAY = 86400_000;

/** KST 자정 기준: 이번 기간 시작 · 앞 기간 시작 (UTC ISO) */
function bounds(days: number) {
  const kstNow = Date.now() + KST;
  const todayStart = Math.floor(kstNow / DAY) * DAY - KST; // 오늘 KST 0시 (UTC ms)
  const cur = todayStart - (days - 1) * DAY;
  const prev = cur - days * DAY;
  return { cur, prev };
}

const kstDate = (iso: string) => new Date(new Date(iso).getTime() + KST).toISOString().slice(0, 10);

/** 강사 확인은 getDashboardData 에서 */
async function loadDb(days: RangeDays): Promise<DbResult> {

  try {
    const admin = createAdminClient();
    const { cur, prev } = bounds(days);
    const prevIso = new Date(prev).toISOString();

    const [paid, refunds, members, total] = await Promise.all([
      // 결제 승인된 주문 (지금 환불된 것도 결제는 있었음)
      admin
        .from("orders")
        .select("amount, items, approved_at")
        .in("status", ["paid", "canceled"])
        .not("approved_at", "is", null)
        .gte("approved_at", prevIso)
        .limit(5000),
      admin
        .from("orders")
        .select("amount, canceled_at")
        .eq("status", "canceled")
        .not("approved_at", "is", null)
        .gte("canceled_at", prevIso)
        .limit(5000),
      admin.from("profiles").select("created_at").eq("role", "student").gte("created_at", prevIso).limit(5000),
      admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student"),
    ]);
    const err = paid.error ?? refunds.error ?? members.error ?? total.error;
    if (err) throw new Error(err.message);

    const isCur = (iso: string) => new Date(iso).getTime() >= cur;
    const p = (): Pair => ({ cur: 0, prev: 0 });
    const paidAmount = p();
    const paidCount = p();
    const refundAmount = p();
    const refundCount = p();
    const newMembers = p();

    const dayKeys: string[] = [];
    for (let t = cur; t <= Date.now(); t += DAY) dayKeys.push(kstDate(new Date(t).toISOString()));
    const daily = new Map(dayKeys.map((k) => [k, { date: k, amount: 0, count: 0 }]));
    const items = new Map<string, DbDashboard["topItems"][number]>();

    for (const o of paid.data ?? []) {
      const k = isCur(o.approved_at as string) ? "cur" : "prev";
      paidAmount[k] += o.amount;
      paidCount[k] += 1;
      if (k !== "cur") continue;
      const day = daily.get(kstDate(o.approved_at as string));
      if (day) {
        day.amount += o.amount;
        day.count += 1;
      }
      for (const l of (o.items as OrderLine[]) ?? []) {
        const key = `${l.kind}:${l.id}`;
        const it = items.get(key) ?? { title: l.title, kind: l.kind, qty: 0, amount: 0 };
        it.qty += l.qty;
        it.amount += l.unitPrice * l.qty;
        items.set(key, it);
      }
    }
    for (const o of refunds.data ?? []) {
      const k = isCur(o.canceled_at as string) ? "cur" : "prev";
      refundAmount[k] += o.amount;
      refundCount[k] += 1;
    }
    for (const m of members.data ?? []) newMembers[isCur(m.created_at) ? "cur" : "prev"] += 1;

    const data: DbDashboard = {
      netRevenue: { cur: paidAmount.cur - refundAmount.cur, prev: paidAmount.prev - refundAmount.prev },
      paidAmount,
      paidCount,
      refundAmount,
      refundCount,
      newMembers,
      totalMembers: total.count ?? 0,
      daily: [...daily.values()],
      topItems: [...items.values()].sort((a, b) => b.amount - a.amount).slice(0, 5),
    };
    return { ok: true, data };
  } catch (e) {
    console.error("[dashboard] DB 집계 실패", e);
    return { ok: false, error: "매출 · 회원 숫자를 불러오지 못했어요." };
  }
}
