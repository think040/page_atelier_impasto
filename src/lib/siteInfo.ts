// 사이트 정보 (관리자 「사이트 설정」) — site_settings 의 key 'site.info' 한 행(jsonb)
// 서버(캐시된 공개 조회) · 관리자 저장(zod 검사) · 브라우저(목업 모드 미리보기)가 같은 기본값과 검사를 쓴다.
// 「샘플 페이지 · 가상 업체」 안내 문구는 일부러 여기 넣지 않는다 (편집 불가 — 실제 업체로 오인하지 않게).

import { z } from "zod";

export interface SiteInfo {
  /** 상호 (푸터) */
  company: string;
  /** 대표 이름 (푸터) */
  ceo: string;
  /** 작가 이름 (전시실 소개 · 작가의 한마디 서명) */
  artist: string;
  address: string;
  /** 운영 시간 (예: 화–일 11:00–21:00) */
  hours: string;
  /** 휴무 (예: 월요일 휴무) — 비우면 표시 안 함 */
  closed: string;
  phone: string;
  /** 사업자등록번호 */
  bizNo: string;
  /** 통신판매업 신고번호 — 비우면 표시 안 함 */
  mailOrderNo: string;
  /** 개인정보 보호책임자 · 이메일 — 비우면 표시 안 함 */
  privacyOfficer: string;
  privacyEmail: string;
  /** 히어로 소개글 윗줄 */
  heroKicker: string;
  /** 모바일 히어로: 글과 작품을 겹쳐 보여 주는 시간(초). 0 = 처음부터 나눠서 */
  heroIntroSec: number;
}

export const DEFAULT_SITE_INFO: SiteInfo = {
  company: "로그아웃 아틀리에",
  ceo: "JSB",
  artist: "JSB",
  address: "서울 성동구 성수이로 00, 2층",
  hours: "화–일 11:00–21:00",
  closed: "월요일 휴무",
  phone: "02-000-0000",
  bizNo: "000-00-00000",
  mailOrderNo: "",
  privacyOfficer: "",
  privacyEmail: "",
  heroKicker: "IMPASTO ATELIER · 성수",
  heroIntroSec: 3,
};

const text = (max: number) => z.string().trim().max(max, `${max}자 이내로 입력해 주세요.`);
const required = (max: number, label: string) => text(max).min(1, `${label}을(를) 입력해 주세요.`);

export const siteInfoSchema = z.object({
  company: required(40, "상호"),
  ceo: required(40, "대표 이름"),
  artist: required(40, "작가 이름"),
  address: required(120, "주소"),
  hours: required(60, "운영 시간"),
  closed: text(40),
  phone: text(20).regex(/^[0-9+\-() ]*$/, "전화번호는 숫자 · - · + · 괄호만 쓸 수 있어요."),
  bizNo: text(20).regex(/^[0-9\- ]*$/, "사업자등록번호는 숫자와 - 만 쓸 수 있어요."),
  mailOrderNo: text(40),
  privacyOfficer: text(40),
  privacyEmail: text(100).refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "이메일 형식이 아니에요."),
  heroKicker: text(60),
  heroIntroSec: z.number().min(0).max(10),
});

/** 저장된 값(없거나 옛 형식일 수 있음) → 빠진 항목은 기본값으로 */
export function normalizeSiteInfo(raw: unknown): SiteInfo {
  const out: SiteInfo = { ...DEFAULT_SITE_INFO };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(DEFAULT_SITE_INFO) as (keyof SiteInfo)[]) {
    const v = r[k];
    if (k === "heroIntroSec") {
      if (typeof v === "number" && Number.isFinite(v)) out.heroIntroSec = Math.min(10, Math.max(0, v));
    } else if (typeof v === "string") (out[k] as string) = v;
  }
  return out;
}
