import { useId } from "react";
import styles from "./logo.module.css";

/**
 * 로고 기호 — 전원 끄기(⏻)를 나이프로 두껍게 바른 물감 한 획으로 그린 것 (docs/05 · A안).
 * 획 색은 currentColor (밝은 헤더 = 먹색, 어두운 헤더 = 크림색), 끝의 물감 덩어리만 녹차색.
 * 처음 그려질 때 획이 그어지고 물감이 톡 올라온다 (동작 줄이기 설정이면 바로 완성된 모습).
 */
export default function LogoMark({ className, animate = true }: { className?: string; animate?: boolean }) {
  // 같은 화면에 로고가 둘 이상 있어도 필터 id 가 겹치지 않게
  const id = `paint${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg viewBox="0 0 64 64" className={`${styles.mark} ${animate ? styles.draw : ""} ${className ?? ""}`} aria-hidden focusable="false">
      <defs>
        <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" />
        </filter>
      </defs>
      <g filter={`url(#${id})`} fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="7.5">
        <path className={styles.ring} pathLength={100} d="M43.6 21.2 A18 18 0 1 1 20.4 21.2" />
        <path className={styles.shine} d="M42.4 22.6 A16.4 16.4 0 0 1 46 40" stroke="#fff" strokeOpacity=".28" strokeWidth="1.6" />
        <path className={styles.bar} pathLength={100} d="M32 31 L32 12" />
      </g>
      <g className={styles.blob}>
        <ellipse cx="32" cy="10.5" rx="6" ry="5" fill="var(--key)" />
        <ellipse cx="30.2" cy="8.8" rx="2" ry="1.3" fill="#fff" fillOpacity=".7" />
      </g>
    </svg>
  );
}
