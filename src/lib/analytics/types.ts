// 관리자 「대시보드」 데이터 모양 (서버 → 브라우저). 서버 · 브라우저 · 샘플 생성기가 같이 쓴다.

export type RangeDays = 7 | 28 | 90;
export const RANGES: RangeDays[] = [7, 28, 90];

/** 이번 기간 · 바로 앞 같은 길이 기간 */
export interface Pair {
  cur: number;
  prev: number;
}

export interface GaDaily {
  /** YYYY-MM-DD (이번 기간 날짜) */
  date: string;
  users: number;
  views: number;
  sessions: number;
  /** 앞 기간의 같은 순번 날짜 값 (겹쳐 그리기용) */
  prevUsers: number;
  prevViews: number;
  prevSessions: number;
}

export interface GaDashboard {
  kpi: {
    users: Pair;
    newUsers: Pair;
    sessions: Pair;
    views: Pair;
    /** 0~1 */
    engagementRate: Pair;
    /** 방문자 1명당 평균 참여 시간(초) */
    avgEngagementSec: Pair;
  };
  daily: GaDaily[];
  pages: { path: string; title: string; views: number; users: number }[];
  sources: { source: string; medium: string; sessions: number; users: number; prevSessions: number }[];
  devices: { device: string; users: number }[];
  regions: { region: string; users: number }[];
  /** 주요 행동 이벤트 합계 */
  events: { name: string; count: Pair }[];
  /** 출처별 주요 행동 (이번 기간) */
  eventsBySource: { source: string; medium: string; name: string; count: number }[];
  fetchedAt: string;
}

export interface GaRealtime {
  /** 최근 30분 접속자 */
  users: number;
  pages: { name: string; users: number }[];
  fetchedAt: string;
}

export type GaResult<T> =
  | { status: "ok"; data: T }
  | { status: "unconfigured" }
  | { status: "error"; message: string };

export interface DbDashboard {
  /** 순매출 = 결제 − 환불 */
  netRevenue: Pair;
  paidAmount: Pair;
  paidCount: Pair;
  refundAmount: Pair;
  refundCount: Pair;
  newMembers: Pair;
  totalMembers: number;
  /** 이번 기간 일별 결제 (KST) */
  daily: { date: string; amount: number; count: number }[];
  topItems: { title: string; kind: string; qty: number; amount: number }[];
}

export type DbResult = { ok: true; data: DbDashboard } | { ok: false; error: string };

/** 사이트가 GA 로 보내는 주요 행동 이벤트 */
export const KEY_EVENTS = {
  purchase: "결제 완료",
  inquiry_click: "작품 문의",
  view_class: "클래스 상세 보기",
} as const;
export type KeyEventName = keyof typeof KEY_EVENTS;
