"use client";

import { useEffect, useRef } from "react";
import styles from "./scrollCues.module.css";

/**
 * 읽기 진행 표시줄 — 헤더 바로 아래 2px 키 컬러 선.
 * 히어로(3D)를 지나면 나타나고, 히어로 아래 본문의 끝까지를 0 → 100% 로 센다.
 * 스크롤 이벤트(passive)는 애니메이션 프레임당 한 번만 계산하고, transform 만 바꾼다.
 */
export function ScrollProgress({ startId }: { startId: string }) {
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = barRef.current;
    const start = document.getElementById(startId);
    if (!bar || !start) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) || 64;
      const y = window.scrollY;
      const from = start.getBoundingClientRect().bottom + y - header;
      const to = document.documentElement.scrollHeight - window.innerHeight;
      const p = to > from ? Math.min(1, Math.max(0, (y - from) / (to - from))) : 0;
      bar.style.transform = `scaleX(${p})`;
      bar.dataset.on = y > from - 2 ? "1" : "0";
    };
    const req = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", req, { passive: true });
    window.addEventListener("resize", req);
    // 사진·지도 등이 늦게 들어와 문서 높이가 바뀌면 다시 계산
    const ro = new ResizeObserver(req);
    ro.observe(document.body);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", req);
      window.removeEventListener("resize", req);
      ro.disconnect();
    };
  }, [startId]);
  return <div ref={barRef} className={styles.progress} data-on="0" aria-hidden />;
}

/**
 * 히어로 아래 가운데의 스크롤 안내 (넓은 화면). 가는 선 위로 짧은 선이 세 번 내려가고 멈춘다.
 * 조금이라도 스크롤하면 사라진다. 3D 드래그를 막지 않게 pointer-events 없음.
 */
export function ScrollHint() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const off = () => {
      if (window.scrollY > 40) {
        el.dataset.off = "1";
        window.removeEventListener("scroll", off);
      }
    };
    off();
    window.addEventListener("scroll", off, { passive: true });
    return () => window.removeEventListener("scroll", off);
  }, []);
  return (
    <div ref={ref} className={styles.hint} aria-hidden>
      <span>SCROLL</span>
      <i />
    </div>
  );
}
