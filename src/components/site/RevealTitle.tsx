"use client";

import { createElement, Fragment, useEffect, useRef, type CSSProperties, type ElementType } from "react";

/**
 * 제목 단어 등장 (스타일은 globals.css 의 .title-reveal).
 * 화면에 들어오면 단어가 차례로 떠오르고, 화면 밖으로 나가면 조용히 되돌려 두었다가
 * 다시 들어올 때(위·아래 스크롤 모두) 또 재생한다. 감시자는 하나를 같이 쓴다.
 * lines: 줄 단위 문장 (줄마다 <br />). eager: 첫 화면용 — 서버 HTML 부터 재생(스크립트를 기다리지 않음)
 */
let shared: IntersectionObserver | null = null;
function observer() {
  shared ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const el = e.target as HTMLElement;
        if (e.isIntersecting) el.classList.add("is-in");
        else {
          el.classList.remove("is-in", "tr-load");
        }
      }
    },
    { rootMargin: "0px 0px -6% 0px", threshold: 0 },
  );
  return shared;
}

export default function RevealTitle({
  as = "h2",
  lines,
  eager = false,
  className,
  style,
}: {
  as?: ElementType;
  lines: string[];
  eager?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = observer();
    io.observe(el);
    return () => io.unobserve(el);
  }, []);

  let w = 0;
  const body = lines.map((line, li) => (
    <Fragment key={li}>
      {li > 0 && <br />}
      {line.split(" ").map((word, wi) => (
        <Fragment key={wi}>
          {wi > 0 && " "}
          <span className="tr-mask">
            <span className="tr-w" style={{ "--w": w++ } as CSSProperties}>
              {word}
            </span>
          </span>
        </Fragment>
      ))}
    </Fragment>
  ));

  return createElement(
    as,
    {
      ref,
      className: `title-reveal${eager ? " is-in tr-load" : ""}${className ? ` ${className}` : ""}`,
      style,
    },
    body,
  );
}
