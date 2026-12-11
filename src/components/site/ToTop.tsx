"use client";

import { useEffect, useState } from "react";
import styles from "./site.module.css";

/**
 * 푸터가 화면에 들어오면 오른쪽 아래에 「Top」 버튼이 나타난다.
 * 누르면 맨 위(홈은 히어로)로 부드럽게 이동하고, 푸터가 화면에서 벗어나면 사라진다.
 * 감시는 푸터 하나만 (IntersectionObserver) — 스크롤 이벤트 없음. 동작 줄이기면 바로 이동.
 */
export default function ToTop() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const footer = document.querySelector("footer");
    if (!footer || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setShow(e.isIntersecting), { threshold: 0 });
    io.observe(footer);
    return () => io.disconnect();
  }, []);

  const go = () => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 홈은 히어로가 헤더 바로 아래 첫 구역 → 맨 위(0)가 히어로가 헤더에 가리지 않는 자리
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    // 이동이 시작되면 숨긴다 (푸터가 벗어나면 감시자도 숨김 상태를 유지)
    setShow(false);
  };

  return (
    <button
      type="button"
      className={`${styles.toTop} ${show ? styles.toTopOn : ""}`}
      onClick={go}
      aria-label="맨 위로 이동"
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
    >
      Top <span aria-hidden>↑</span>
    </button>
  );
}
