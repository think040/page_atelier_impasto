"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { dayLabel } from "./labels";
import styles from "./dashboard.module.css";

/** 상자 너비를 따라가기 (SVG 를 실제 픽셀로 그려 글자 · 선 굵기가 늘어나지 않게) */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** 눈금 최대값을 보기 좋은 수로 (1 · 2 · 2.5 · 5 · 10 × 10ⁿ) */
function niceMax(v: number, ticks = 4) {
  if (v <= 0) return ticks;
  const raw = v / ticks;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? 10 * p;
  return step * ticks;
}

/** x 축에 보일 날짜 순번 (최대 7개, 양 끝 포함) */
function xTicks(n: number, maxTicks = 7) {
  if (n <= maxTicks) return [...Array(n).keys()];
  const step = Math.ceil((n - 1) / (maxTicks - 1));
  const out: number[] = [];
  for (let i = 0; i < n; i += step) out.push(i);
  if (out[out.length - 1] !== n - 1) {
    if (n - 1 - out[out.length - 1] < step / 2) out.pop();
    out.push(n - 1);
  }
  return out;
}

const PAD = { top: 12, right: 12, bottom: 26, left: 44 };

/** 툴팁은 세로선 옆에 (가리지 않게) — 오른쪽 끝 가까이면 왼쪽으로 */
function tipPos(px: number, w: number): React.CSSProperties {
  return px > w - 180 ? { right: w - px + 12, top: PAD.top } : { left: px + 12, top: PAD.top };
}

export interface TrendPoint {
  date: string;
  cur: number;
  prev: number;
}

/**
 * 일별 추이 — 이번 기간(실선) · 앞 기간(회색 점선).
 * 포인터가 가까운 날짜에 붙는 세로선 + 툴팁, 키보드 ←→ 로도 이동. 바뀔 때 선이 한 번 그려진다.
 */
export function TrendChart({
  points,
  format,
  label,
  animKey,
  height = 220,
}: {
  points: TrendPoint[];
  format: (n: number) => string;
  label: string;
  animKey: string;
  height?: number;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = points.length;
  const w = Math.max(width, 240);
  const iw = w - PAD.left - PAD.right;
  const ih = height - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(1, ...points.map((p) => Math.max(p.cur, p.prev))));
  const x = (i: number) => PAD.left + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const line = (k: "cur" | "prev") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join("");
  const area = n ? `${line("cur")}L${x(n - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z` : "";

  const pick = (e: PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const rel = (e.clientX - r.left) / r.width;
    setHover(Math.max(0, Math.min(n - 1, Math.round(rel * (n - 1)))));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setHover((h) => Math.max(0, Math.min(n - 1, (h ?? n - 1) + (e.key === "ArrowLeft" ? -1 : 1))));
  };
  const h = hover !== null ? points[hover] : null;

  return (
    <div ref={box} className={styles.chart}>
      {width > 0 && (
        <svg
          width={w}
          height={height}
          role="img"
          aria-label={`${label} 일별 추이`}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setHover(null)}
        >
          {[0, 1, 2, 3, 4].map((t) => {
            const v = (max / 4) * t;
            return (
              <g key={t}>
                <line x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} className={t ? styles.grid : styles.axis} />
                <text x={PAD.left - 8} y={y(v)} className={styles.tickY}>
                  {format(v)}
                </text>
              </g>
            );
          })}
          {xTicks(n).map((i) => (
            <text key={i} x={x(i)} y={height - 6} className={styles.tickX}>
              {dayLabel(points[i].date)}
            </text>
          ))}
          <g key={animKey} className={styles.draw}>
            <path d={area} className={styles.area} />
            <path d={line("prev")} className={styles.linePrev} />
            <path d={line("cur")} className={styles.lineCur} pathLength={1} />
          </g>
          {h && hover !== null && (
            <g className={styles.cross}>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + ih} />
              <circle cx={x(hover)} cy={y(h.prev)} r={3.5} className={styles.dotPrev} />
              <circle cx={x(hover)} cy={y(h.cur)} r={4.5} className={styles.dotCur} />
            </g>
          )}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={iw}
            height={ih}
            fill="transparent"
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
      )}
      {h && hover !== null && (
        <div className={styles.tip} style={tipPos(x(hover), w)}>
          <span className={styles.tipHead}>{dayLabel(h.date, true)}</span>
          <span className={styles.tipRow}>
            <i className={styles.keyCur} /> <strong>{format(h.cur)}</strong> 이번 기간
          </span>
          <span className={styles.tipRow}>
            <i className={styles.keyPrev} /> <strong>{format(h.prev)}</strong> 앞 기간
          </span>
        </div>
      )}
    </div>
  );
}

/** 일별 막대 (매출). 막대마다 툴팁, 키보드 ←→ */
export function DailyBars({
  points,
  format,
  sub,
  label,
  animKey,
  height = 180,
}: {
  points: { date: string; value: number }[];
  format: (n: number) => string;
  /** 툴팁 둘째 줄 (예: 결제 3건) */
  sub?: (i: number) => string;
  label: string;
  animKey: string;
  height?: number;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = points.length;
  const w = Math.max(width, 240);
  const iw = w - PAD.left - PAD.right;
  const ih = height - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(1, ...points.map((p) => p.value)));
  const slot = iw / Math.max(1, n);
  const gap = Math.min(2, slot * 0.25);
  const bw = Math.max(1, slot - gap);
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setHover((h) => Math.max(0, Math.min(n - 1, (h ?? n - 1) + (e.key === "ArrowLeft" ? -1 : 1))));
  };
  const h = hover !== null ? points[hover] : null;
  const cx = (i: number) => PAD.left + slot * i + slot / 2;

  return (
    <div ref={box} className={styles.chart}>
      {width > 0 && (
        <svg width={w} height={height} role="img" aria-label={`${label} 일별`} tabIndex={0} onKeyDown={onKey} onBlur={() => setHover(null)}>
          {[0, 1, 2, 3, 4].map((t) => {
            const v = (max / 4) * t;
            return (
              <g key={t}>
                <line x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} className={t ? styles.grid : styles.axis} />
                <text x={PAD.left - 8} y={y(v)} className={styles.tickY}>
                  {format(v)}
                </text>
              </g>
            );
          })}
          {xTicks(n).map((i) => (
            <text key={i} x={cx(i)} y={height - 6} className={styles.tickX}>
              {dayLabel(points[i].date)}
            </text>
          ))}
          <g key={animKey} className={styles.grow}>
            {points.map((p, i) => {
              const top = y(p.value);
              const bh = PAD.top + ih - top;
              const r = Math.min(4, bw / 2, bh);
              const x0 = PAD.left + slot * i + gap / 2;
              // 위쪽 모서리만 둥글게 (바닥은 기준선에 붙음)
              const d =
                bh <= 0
                  ? ""
                  : `M${x0},${top + bh}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + bw - r}Q${x0 + bw},${top} ${x0 + bw},${top + r}V${top + bh}Z`;
              return (
                <path
                  key={p.date}
                  d={d}
                  className={`${styles.bar} ${hover === i ? styles.barOn : ""}`}
                  style={{ transformOrigin: `0 ${PAD.top + ih}px` }}
                />
              );
            })}
          </g>
          {points.map((p, i) => (
            <rect
              key={p.date}
              x={PAD.left + slot * i}
              y={PAD.top}
              width={slot}
              height={ih}
              fill="transparent"
              onPointerEnter={() => setHover(i)}
              onPointerDown={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
            />
          ))}
        </svg>
      )}
      {h && hover !== null && (
        <div className={styles.tip} style={tipPos(cx(hover), w)}>
          <span className={styles.tipHead}>{dayLabel(h.date, true)}</span>
          <span className={styles.tipRow}>
            <strong>{format(h.value)}</strong>
          </span>
          {sub && <span className={styles.tipRow}>{sub(hover)}</span>}
        </div>
      )}
    </div>
  );
}

/** 가로 막대 목록 (페이지 · 지역 · 기기 · 상품). 막대 길이 = 최대값 대비 */
export function BarList({
  rows,
  format,
  empty = "아직 데이터가 없어요.",
}: {
  rows: { key: string; label: string; value: number; sub?: string; note?: string }[];
  format: (n: number) => string;
  empty?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className={styles.empty}>{empty}</p>;
  return (
    <ol className={styles.barList}>
      {rows.map((r, i) => (
        <li key={r.key} style={{ "--i": i } as React.CSSProperties}>
          <span className={styles.blFill} style={{ width: `${(r.value / max) * 100}%` }} aria-hidden />
          <span className={styles.blLabel}>
            {r.label}
            {r.note && <small>{r.note}</small>}
          </span>
          <span className={styles.blValue}>
            {format(r.value)}
            {r.sub && <small>{r.sub}</small>}
          </span>
        </li>
      ))}
    </ol>
  );
}
