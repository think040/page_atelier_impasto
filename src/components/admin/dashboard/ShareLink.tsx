"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAdminCourses, useAdminKits } from "@/data/adminRepo";
import { SHARE_TARGETS } from "@/lib/analytics/sources";
import styles from "./dashboard.module.css";

const PAGES: [string, string][] = [
  ["/", "아틀리에 (홈)"],
  ["/exhibition", "전시실"],
  ["/class", "클래스 목록"],
  ["/community", "수강생 갤러리"],
];

/**
 * 공유 링크 만들기 (UTM). 카카오톡 · 인스타그램 앱 안에서 연 링크는 출처가 빠져 「직접 방문」으로 잡히기 쉬운데,
 * 링크에 utm_source · utm_medium 을 붙여 두면 어디서 왔는지 정확히 집계된다.
 */
export default function ShareLink({ base }: { base: string }) {
  const { list: courses } = useAdminCourses();
  const { list: kits } = useAdminKits();
  const [page, setPage] = useState("/");
  const [target, setTarget] = useState(SHARE_TARGETS[0].key);
  const [campaign, setCampaign] = useState("");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const isLocal = /localhost|127\.0\.0\.1/.test(base);

  const url = useMemo(() => {
    const t = SHARE_TARGETS.find((x) => x.key === target) ?? SHARE_TARGETS[0];
    const q = new URLSearchParams({ utm_source: t.source, utm_medium: t.medium });
    const c = campaign.trim().replace(/\s+/g, "_");
    if (c) q.set("utm_campaign", c);
    if (t.content) q.set("utm_content", t.content);
    return `${base}${page}?${q.toString()}`;
  }, [base, page, target, campaign]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // 복사가 막히면 입력칸을 선택해 직접 복사하게
      (document.getElementById("share-url") as HTMLInputElement | null)?.select();
    }
  };

  return (
    <div className={styles.share}>
      <div className={styles.shareForm}>
        <label>
          <span>페이지</span>
          <select value={page} onChange={(e) => setPage(e.target.value)}>
            <optgroup label="기본 페이지">
              {PAGES.map(([p, l]) => (
                <option key={p} value={p}>
                  {l}
                </option>
              ))}
            </optgroup>
            {courses.some((c) => c.published) && (
              <optgroup label="클래스">
                {courses
                  .filter((c) => c.published)
                  .map((c) => (
                    <option key={c.id} value={`/class/${c.slug}`}>
                      {c.title}
                    </option>
                  ))}
              </optgroup>
            )}
            {kits.some((k) => k.published) && (
              <optgroup label="DIY 키트">
                {kits
                  .filter((k) => k.published)
                  .map((k) => (
                    <option key={k.id} value={`/kits/${k.slug}`}>
                      {k.name}
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
        </label>
        <label>
          <span>공유할 곳</span>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            {SHARE_TARGETS.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>
            캠페인 이름 <small>(선택)</small>
          </span>
          <input value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="예: 봄학기_모집" maxLength={40} />
        </label>
      </div>
      <div className={styles.shareOut}>
        <input id="share-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="만든 공유 링크" />
        <button type="button" className={`btn btn-key ${styles.copyBtn} ${copied ? styles.copied : ""}`} onClick={copy}>
          <span aria-live="polite">{copied ? "✓ 복사됨" : "복사"}</span>
        </button>
      </div>
      <p className={styles.note}>
        이 링크로 들어온 방문은 위 「유입 경로」에서 해당 서비스 이름으로 모입니다. 같은 곳에는 같은 링크를 계속 쓰세요.
        {isLocal && <strong className={styles.warn}> 기준 주소가 localhost 예요 — .env.local 에 REVALIDATE_TARGET_URL(배포 주소)을 넣으면 배포 주소로 만들어져요.</strong>}
      </p>
    </div>
  );
}
