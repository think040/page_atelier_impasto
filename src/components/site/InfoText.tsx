"use client";
// 서버 페이지 안의 사이트 정보 한 칸 — 관리자가 방금 저장한 값(목업 포함)을 바로 보여 준다
// (서버 컴포넌트에서 함수는 넘길 수 없으므로 이름으로 고른다)
import { useSiteInfo } from "@/data/siteInfoStore";
import type { SiteInfo } from "@/lib/siteInfo";

type Field = "address" | "hours" | "phone" | "artist" | "heroKicker";

const show: Record<Field, (i: SiteInfo) => string> = {
  address: (i) => i.address,
  hours: (i) => [i.hours, i.closed].filter(Boolean).join(" · "),
  phone: (i) => i.phone,
  artist: (i) => i.artist,
  heroKicker: (i) => i.heroKicker,
};

export default function InfoText({ info, field }: { info: SiteInfo; field: Field }) {
  return <>{show[field](useSiteInfo(info))}</>;
}
