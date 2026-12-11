"use client";
// 관리자 › 사이트 설정: 상호 · 대표/작가 · 화실 정보 · 사업자 정보 · 히어로(모바일 겹침 시간 · 윗줄 문구)
// 저장 = site_settings 'site.info' 한 행 → settings 캐시 갱신(배포 사이트 포함). 「샘플 페이지」 안내는 고정이라 여기 없음.

import { useEffect, useState } from "react";
import { adminApi } from "@/data/adminRepo";
import { authMode } from "@/data/session";
import { DEFAULT_SITE_INFO, siteInfoSchema, type SiteInfo } from "@/lib/siteInfo";
import { NumInput } from "@/components/ui/NumInput";
import styles from "./admin.module.css";

type TextKey = Exclude<keyof SiteInfo, "heroIntroSec">;

const GROUPS: { title: string; note?: string; fields: [TextKey, string, string?][] }[] = [
  {
    title: "상호 · 이름",
    fields: [
      ["company", "상호", "푸터"],
      ["ceo", "대표 이름", "푸터 「대표 …」"],
      ["artist", "작가 이름", "전시실 소개 「… 작가의」 · 작가의 한마디 서명"],
    ],
  },
  {
    title: "화실 정보",
    note: "푸터와 홈 「오시는 길」에 보여요. 지도 핀은 그대로 「성수역 근처 · 샘플 위치」예요.",
    fields: [
      ["address", "주소"],
      ["hours", "운영 시간", "예: 화–일 11:00–21:00"],
      ["closed", "휴무", "비우면 표시 안 함"],
      ["phone", "전화번호"],
    ],
  },
  {
    title: "사업자 정보 (푸터)",
    note: "결제를 받는 쇼핑몰은 전자상거래법상 상호 · 대표 · 주소 · 전화 · 사업자등록번호 · 통신판매업 신고번호 · 개인정보 보호책임자를 표시해야 해요. 비운 항목은 표시하지 않아요.",
    fields: [
      ["bizNo", "사업자등록번호"],
      ["mailOrderNo", "통신판매업 신고번호", "예: 2026-서울성동-0000"],
      ["privacyOfficer", "개인정보 보호책임자"],
      ["privacyEmail", "개인정보 문의 이메일"],
    ],
  },
];

export default function SiteSettingsManager() {
  const [saved, setSaved] = useState<SiteInfo | null>(null);
  const [v, setV] = useState<SiteInfo>(DEFAULT_SITE_INFO);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    adminApi.loadSiteInfo().then((r) => {
      if (!alive) return;
      if (r.ok) {
        setSaved(r.data);
        setV(r.data);
      } else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, []);

  const set = (patch: Partial<SiteInfo>) => {
    setV((s) => ({ ...s, ...patch }));
    setMsg("");
  };
  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(v);
  const check = siteInfoSchema.safeParse(v);
  const problem = check.success ? "" : (check.error.issues[0]?.message ?? "입력값을 확인해 주세요.");

  const save = async () => {
    if (!check.success) return setMsg(problem);
    setBusy(true);
    setMsg("");
    const value = check.data as SiteInfo;
    const r = await adminApi.saveSiteInfo(value);
    setBusy(false);
    if (r.ok) {
      setSaved(value);
      setV(value);
      setMsg("저장했어요. 사이트에 바로 반영돼요.");
    } else setMsg(r.error);
  };

  return (
    <div className={styles.manager}>
      <div className={styles.managerHead}>
        <h2>사이트 설정</h2>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn btn-sm btn-ghost" disabled={busy || !saved || !dirty} onClick={() => saved && (setV(saved), setMsg(""))}>
            되돌리기
          </button>
          <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => confirm("모든 항목을 처음 값(샘플 값)으로 채울까요? 저장을 눌러야 반영돼요.") && set(DEFAULT_SITE_INFO)}>
            초기값
          </button>
          <button className="btn btn-sm" disabled={busy || !dirty} onClick={save}>
            {busy ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>
      <div className={styles.statusBar} role="status">
        {!saved && !error && <span>불러오는 중…</span>}
        {error && <span className={styles.errText}>{error}</span>}
        {msg && <span className={msg.startsWith("저장했") ? undefined : styles.errText}>{msg}</span>}
        {!msg && problem && dirty && <span className={styles.errText}>{problem}</span>}
        {authMode === "mock" && <span className={styles.mockNote}>목업 모드: 이 브라우저에만 저장돼요</span>}
      </div>

      <div className={styles.siteForm}>
        <section className={styles.siteGroup}>
          <h3>아틀리에 히어로</h3>
          <label className="field">
            <span>모바일: 글 · 작품을 겹쳐 보여 주는 시간</span>
            <span className={styles.accessRow}>
              <NumInput className="input" min={0} max={10} step={0.5} value={v.heroIntroSec} onChange={(n) => set({ heroIntroSec: Math.min(10, Math.max(0, Math.round(n * 2) / 2)) })} style={{ width: 90 }} />
              <span>초</span>
              {[0, 2, 3, 5].map((n) => (
                <button key={n} type="button" className={`${styles.chip} ${v.heroIntroSec === n ? styles.chipOn : ""}`} onClick={() => set({ heroIntroSec: n })}>
                  {n === 0 ? "처음부터 나눔" : `${n}초`}
                </button>
              ))}
            </span>
            <small className={styles.muted}>
              작품이 보이기 시작한 뒤 이 시간이 지나면 글은 위로, 작품은 아래로 나뉘어요. 그 전에 화면을 만지거나 스크롤하면 바로 나뉘어요. PC 화면은 그대로예요.
            </small>
          </label>
          <label className="field">
            <span>소개글 윗줄</span>
            <input className="input" value={v.heroKicker} maxLength={60} onChange={(e) => set({ heroKicker: e.target.value })} />
            <small className={styles.muted}>비우면 윗줄 없이 보여요.</small>
          </label>
        </section>

        {GROUPS.map((g) => (
          <section key={g.title} className={styles.siteGroup}>
            <h3>{g.title}</h3>
            {g.note && <small className={styles.muted}>{g.note}</small>}
            <div className={styles.cols}>
              {g.fields.map(([k, label, hint]) => (
                <label key={k} className="field">
                  <span>{label}</span>
                  <input className="input" value={v[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<SiteInfo>)} type={k === "privacyEmail" ? "email" : k === "phone" ? "tel" : "text"} />
                  {hint && <small className={styles.muted}>{hint}</small>}
                </label>
              ))}
            </div>
          </section>
        ))}

        <section className={styles.siteGroup}>
          <h3>푸터 미리보기</h3>
          <div className={styles.footerPreview}>
            <strong>{v.company}</strong>
            <p>{[v.address, [v.hours, v.closed].filter(Boolean).join(" · "), v.phone].filter(Boolean).join(" · ")}</p>
            <p>{[`대표 ${v.ceo}`, v.bizNo && `사업자등록번호 ${v.bizNo}`, v.mailOrderNo && `통신판매업 신고 ${v.mailOrderNo}`].filter(Boolean).join(" · ")}</p>
            {(v.privacyOfficer || v.privacyEmail) && <p>개인정보 보호책임자 {[v.privacyOfficer, v.privacyEmail].filter(Boolean).join(" · ")}</p>}
            <small>이 사이트는 홈페이지 제작 업체의 샘플 페이지입니다. … (고정 문구 — 실제 업체로 오인하지 않게 편집할 수 없어요)</small>
          </div>
        </section>
      </div>
    </div>
  );
}
