"use client";

// 히어로 재생 컨트롤 (PC · 모바일은 3D 조작을 켰을 때) — Unity 에디터 재생 툴바처럼: ⏮ 이전 · ▶ 재생 / ■ 정지 · ⏸ 일시정지 / 재개 · ⏭ 다음
//  - 재생: 차례대로 자동 전환 (관리자 › 재생 설정 · 주기)
//  - 정지: 자동 전환을 멈추고 대표 작품(첫 작품)으로
//  - 일시정지: 지금 작품에서 멈춤, 다시 누르면 남은 시간부터
//  - 이전 · 다음: 바로 넘김 (재생 중이면 그 작품부터 주기를 다시 셈). 전환 중에는 잠깐 비활성
// 관리자 › 렌더링 › 아틀리에 › Artworks › 재생 설정 「Play 버튼」이 켜져 있을 때만. 좁은 화면의 기본 판은 CSS 가 숨긴다.
// mobile: 모바일에서 「3D 조작」을 켰을 때 위쪽(소개글 자리)에 띄우는 큰 버튼판

import { useEffect, useRef } from "react";
import type { HeroPlayerApi } from "./useHeroArtwork";
import styles from "./hero.module.css";

export type HeroPlayState = "playing" | "paused" | "stopped";

export function HeroPlayer({ api, state, onState, mobile = false }: { api: HeroPlayerApi; state: HeroPlayState; onState: (s: HeroPlayState) => void; mobile?: boolean }) {
  // 진행 막대: 재생 중일 때만 프레임마다 너비를 바꾼다 (React 렌더 없이)
  const barRef = useRef<HTMLSpanElement>(null);
  const apiRef = useRef(api);
  apiRef.current = api;
  useEffect(() => {
    const set = () => barRef.current?.style.setProperty("--p", String(apiRef.current.progress()));
    set();
    if (state !== "playing") return;
    let raf = 0;
    const tick = () => {
      set();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state, api.index]);

  const busy = !api.ready;
  return (
    <div className={`${styles.player} ${mobile ? styles.playerMobile : ""}`} role="group" aria-label="작품 재생 컨트롤">
      <button type="button" className={styles.pBtn} onClick={() => api.step(-1)} disabled={busy} aria-label="이전 작품" title="이전 작품">
        ⏮
      </button>
      <button
        type="button"
        className={`${styles.pBtn} ${state !== "stopped" ? styles.pOn : ""}`}
        onClick={() => {
          if (state === "stopped") onState("playing");
          else {
            api.rewind();
            onState("stopped");
          }
        }}
        aria-label={state === "stopped" ? "재생 (자동 전환 시작)" : "정지 (대표 작품으로)"}
        title={state === "stopped" ? "재생 — 차례대로 자동 전환" : "정지 — 대표 작품으로 돌아감"}
      >
        {state === "stopped" ? "▶" : "■"}
      </button>
      <button
        type="button"
        className={`${styles.pBtn} ${state === "paused" ? styles.pOn : ""}`}
        onClick={() => onState(state === "paused" ? "playing" : "paused")}
        disabled={state === "stopped"}
        aria-pressed={state === "paused"}
        aria-label={state === "paused" ? "재개" : "일시정지"}
        title={state === "paused" ? "재개 — 남은 시간부터" : "일시정지 — 지금 작품에서 멈춤"}
      >
        ⏸
      </button>
      <button type="button" className={styles.pBtn} onClick={() => api.step(1)} disabled={busy} aria-label="다음 작품" title="다음 작품">
        ⏭
      </button>
      <span className={styles.pCount} aria-live="polite">
        {api.index + 1} / {api.count}
        <span ref={barRef} className={`${styles.pBar} ${state === "playing" ? "" : styles.pBarIdle}`} aria-hidden />
      </span>
    </div>
  );
}
