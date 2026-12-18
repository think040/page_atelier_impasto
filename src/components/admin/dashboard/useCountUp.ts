"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 숫자가 짧게(0.6초) 올라가며 나타난다. 값이 바뀌면 이전 값에서 새 값으로.
 * 「동작 줄이기」면 바로 표시.
 */
export function useCountUp(value: number, ms = 600): number {
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    const start = from.current;
    if (start === value || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = value;
      const id = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(id);
    }
    const t0 = performance.now();
    let id = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - (1 - k) ** 3;
      const v = start + (value - start) * e;
      from.current = v;
      setShown(v);
      if (k < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value, ms]);

  return shown;
}
