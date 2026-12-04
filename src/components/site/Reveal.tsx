"use client";

import { createElement, useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from "react";

/**
 * 화면에 들어오면 살짝 떠오르며 나타나는 감싸개 (스타일은 globals.css 의 .reveal).
 * 감시자(IntersectionObserver)는 페이지 전체가 하나를 같이 쓰고, 한 번 나타난 요소는 감시를 끊는다
 * → 스크롤 이벤트도, 요소마다 감시자도 없다.
 */
let shared: IntersectionObserver | null = null;
function observer() {
  shared ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("is-in");
        shared?.unobserve(e.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
  );
  return shared;
}

export default function Reveal({
  as = "div",
  index = 0,
  className,
  style,
  children,
  ...rest
}: {
  as?: ElementType;
  /** 같은 묶음 안에서의 순서 — 70ms 씩 늦게 나타난다 */
  index?: number;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
} & Record<string, unknown>) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = observer();
    io.observe(el);
    return () => io.unobserve(el);
  }, []);
  return createElement(
    as,
    {
      ref,
      className: `reveal${className ? ` ${className}` : ""}`,
      style: index ? ({ ...style, "--reveal-i": index } as CSSProperties) : style,
      ...rest,
    },
    children,
  );
}
