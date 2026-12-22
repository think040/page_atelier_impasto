"use client";

import { useEffect, useRef, useState } from "react";
import LogoMark from "@/components/site/LogoMark";
import styles from "./community.module.css";

/**
 * 수강생 갤러리 프로필 자리의 공식 로고 (⏻ 물감 획, 헤더와 같은 LogoMark).
 *  - 페이지 로딩: 헤더와 같은 「그려지기」를 조금 느리게 (고리 → 세로 획 → 물감 덩어리)
 *  - 스크롤: 스크롤 속도만큼 로고가 전원 다이얼처럼 돌고, 물감 덩어리가 살짝 들리며 흔들림 → 멈추면 스프링으로 제자리
 *  - 화면 밖으로 완전히 나갔다가 다시 보이면 한 번 더 그려짐
 * 스크롤은 passive 로 받고, 계산은 rAF 한 번에 한 번 · 움직일 때만 · 로고가 화면에 있을 때만.
 * 값은 CSS 변수로 직접 써서 React 를 다시 그리지 않는다. 동작 줄이기 설정이면 완성된 로고만.
 */
const MAX_DEG = 22; // 최대 기울기
const GAIN = 0.35; // 스크롤 1px 당 각도
const DECAY = 0.86; // 프레임마다 목표가 0 으로 돌아가는 비율
const FOLLOW = 0.16; // 프레임마다 지금 값이 목표를 따라가는 비율

export default function CommunityLogo() {
  const ref = useRef<HTMLSpanElement>(null);
  const [drawKey, setDrawKey] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let visible = true;
    let left = false; // 한 번이라도 화면 밖으로 완전히 나갔는지
    let lastY = window.scrollY;
    let target = 0;
    let rot = 0;
    let raf = 0;

    const write = () => {
      el.style.setProperty("--logo-rot", `${rot.toFixed(2)}deg`);
      el.style.setProperty("--logo-blob-y", `${(-Math.abs(rot) * 0.14).toFixed(2)}px`);
      el.style.setProperty("--logo-blob-r", `${(-rot * 0.9).toFixed(2)}deg`);
    };

    const tick = () => {
      target *= DECAY;
      rot += (target - rot) * FOLLOW;
      if (Math.abs(target) < 0.02 && Math.abs(rot) < 0.02) {
        target = rot = 0;
        write();
        raf = 0;
        return;
      }
      write();
      raf = requestAnimationFrame(tick);
    };

    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastY;
      lastY = y;
      if (!visible) return;
      target = Math.max(-MAX_DEG, Math.min(MAX_DEG, target + dy * GAIN));
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (!visible) {
        left = true;
        return;
      }
      lastY = window.scrollY;
      if (left) {
        left = false;
        setDrawKey((k) => k + 1); // 다시 보이면 다시 그리기
      }
    });
    io.observe(el);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <span ref={ref} className={styles.avatar} aria-hidden>
      <LogoMark key={drawKey} className={styles.avatarMark} />
    </span>
  );
}
