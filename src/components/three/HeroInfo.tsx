"use client";

// 히어로 「작품 설명」 카드 + 홈 위쪽 사이트 안내 배너
//  - 카드: 「작품 설명」 버튼을 누르면 열림. 지금 작품의 제목 · 원작 표기 · 설명 · 출처 링크 + 모든 작품 공통 안내(비상업 · 철거)
//  - 배너: 처음 오면 히어로 위쪽에 반투명 띠로 8초 보여 주고 사라짐(마우스를 올리거나 포커스가 있으면 기다림).
//          ✕ 로 닫을 수 있고, 한 번 보면 7일 동안 다시 안 나온다(이 브라우저 localStorage)
// 둘 다 관리자 › 렌더링 › 아틀리에 › Artworks › 「작품 설명 · 사이트 안내」에서 끄고 켠다 (HeroGallery.showInfo · showNotice)

import { useEffect, useRef, useState } from "react";
import { ARTWORK_NOTICE, SITE_NOTICE_KEY as NOTICE_KEY, type HeroArtwork } from "@/scene/heroArtworks";
import styles from "./hero.module.css";

export function HeroInfoCard({ art, onClose }: { art: HeroArtwork; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => closeRef.current?.focus({ preventScroll: true }), []);

  return (
    <section className={styles.infoCard} aria-label={`작품 설명: ${art.title}`}>
      <header className={styles.infoHead}>
        <div>
          <h2 className={styles.infoTitle}>{art.title || "제목 없음"}</h2>
          {art.credit && <p className={styles.infoCredit}>{art.credit}</p>}
        </div>
        <button ref={closeRef} type="button" className={styles.infoClose} onClick={onClose} aria-label="작품 설명 닫기">
          ✕
        </button>
      </header>
      <div className={styles.infoBody}>
        {art.description ? <p className={styles.infoText}>{art.description}</p> : <p className={styles.infoEmpty}>이 작품의 설명은 준비 중입니다.</p>}
        {art.sourceUrl && (
          <p className={styles.infoSource}>
            출처:{" "}
            <a href={art.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
              {sourceLabel(art.sourceUrl)}
            </a>
          </p>
        )}
        <p className={styles.infoNotice}>{ARTWORK_NOTICE}</p>
      </div>
    </section>
  );
}

/** 링크 표시: 도메인 + 경로 앞부분 */
function sourceLabel(url: string): string {
  try {
    const u = new URL(url);
    const path = decodeURIComponent(u.pathname).replace(/\/$/, "");
    const s = u.host.replace(/^www\./, "") + path;
    return s.length > 48 ? s.slice(0, 47) + "…" : s;
  } catch {
    return url;
  }
}

const NOTICE_REPEAT_MS = 7 * 24 * 3600 * 1000;
const NOTICE_SHOW_MS = 8000;

export function SiteNoticeBanner({ onShowInfo }: { onShowInfo?: () => void }) {
  const [phase, setPhase] = useState<"hidden" | "shown" | "leaving">("hidden");
  const [hold, setHold] = useState(false);

  // 처음(또는 7일 지나) 오면 보여 주고, 본 시각을 기록
  useEffect(() => {
    let seen = 0;
    try {
      seen = Number(localStorage.getItem(NOTICE_KEY)) || 0;
    } catch {
      /* 저장소를 못 쓰면 매번 보여 줌 */
    }
    if (Date.now() - seen < NOTICE_REPEAT_MS) return;
    try {
      localStorage.setItem(NOTICE_KEY, String(Date.now()));
    } catch {
      /* 무시 */
    }
    setPhase("shown");
  }, []);

  // 8초 뒤 서서히 사라짐 (마우스를 올리거나 포커스가 있으면 기다림)
  useEffect(() => {
    if (phase !== "shown" || hold) return;
    const t = window.setTimeout(() => setPhase("leaving"), NOTICE_SHOW_MS);
    return () => window.clearTimeout(t);
  }, [phase, hold]);
  useEffect(() => {
    if (phase !== "leaving") return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setPhase("hidden"), reduce ? 0 : 600);
    return () => window.clearTimeout(t);
  }, [phase]);

  if (phase === "hidden") return null;
  return (
    <div
      className={`${styles.notice} ${phase === "leaving" ? styles.noticeLeaving : ""}`}
      role="note"
      aria-label="사이트 안내"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={() => setHold(false)}
    >
      <p className={styles.noticeText}>
        이 사이트는 <strong>실존하지 않는 가상 공방의 샘플 홈페이지</strong>입니다. 전시 작품은 원작을 그대로 또는 변형한 것으로 상업적 목적이 없으며,
        원저작권자께서 원하지 않으시면 즉시 내립니다.
      </p>
      {onShowInfo && (
        <button
          type="button"
          className={styles.noticeBtn}
          onClick={() => {
            onShowInfo();
            setPhase("leaving");
          }}
        >
          작품 설명 보기
        </button>
      )}
      <button type="button" className={styles.noticeClose} onClick={() => setPhase("leaving")} aria-label="안내 닫기">
        ✕
      </button>
    </div>
  );
}
