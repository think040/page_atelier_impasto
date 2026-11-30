"use client";
// 디버그용 fps 표시 (관리자 렌더링 > Render > FPS 표시)
// 엔진은 변화가 있을 때만 그리므로, 1초 넘게 새 측정값이 없으면 'idle' 로 표시한다.

import { useEffect, useRef, useState } from "react";
import type { EngineStats } from "@/gpu/engine";
import styles from "./fps.module.css";

const IDLE_MS = 1200;

/** 위치는 이 파일의 CSS 한 곳에서만 정한다 (다른 모듈 CSS 와 섞으면 불러오는 순서에 따라 left/transform 이 엇갈려 화면 밖으로 나간다) */
export type FpsPlacement = "top-left" | "top-center";

export default function FpsBadge({ stats, placement = "top-left" }: { stats: EngineStats | null; placement?: FpsPlacement }) {
  const at = useRef(0);
  const [idle, setIdle] = useState(true);

  useEffect(() => {
    if (!stats) return;
    at.current = performance.now();
    setIdle(false);
  }, [stats]);

  useEffect(() => {
    const id = window.setInterval(() => setIdle(performance.now() - at.current > IDLE_MS), 400);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className={`${styles.badge} ${placement === "top-center" ? styles.topCenter : styles.topLeft}`} aria-hidden>
      <b>{idle || !stats ? "idle" : `${stats.fps.toFixed(0)} fps`}</b>
      {stats && (
        <span>
          {stats.rtWidth}×{stats.rtHeight} · MSAA {stats.msaa}x
        </span>
      )}
    </div>
  );
}
