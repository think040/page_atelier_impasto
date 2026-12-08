"use client";

// 관리자 › 렌더링: Hierarchy · Inspector 너비 조절 (경계선 끌기 · 더블클릭 = 기본값 · 키보드 ←/→)
// 너비는 이 브라우저에 기억(localStorage). 화면이 좁아 위아래로 쌓이는 배치(1100px 이하)에서는 CSS 가 경계선을 숨긴다.

import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import styles from "./inspector.module.css";

export type PanelSide = "hier" | "insp";
type Widths = Record<PanelSide, number>;

const KEY = "admin.panelWidths";
export const PANEL_DEFAULT: Widths = { hier: 220, insp: 340 };
const RANGE: Record<PanelSide, [number, number]> = { hier: [160, 420], insp: [300, 760] };
/** 가운데 미리보기에 남길 최소 너비 */
const PREVIEW_MIN = 320;

function clampWidth(side: PanelSide, v: number, other: number, total: number): number {
  const [lo, hi] = RANGE[side];
  const room = total > 0 ? total - other - PREVIEW_MIN : hi;
  return Math.round(Math.max(lo, Math.min(hi, room, v)));
}

function readStored(): Widths {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Widths> | null;
    const ok = (side: PanelSide) => {
      const v = Number(raw?.[side]);
      return Number.isFinite(v) ? Math.max(RANGE[side][0], Math.min(RANGE[side][1], v)) : PANEL_DEFAULT[side];
    };
    return { hier: ok("hier"), insp: ok("insp") };
  } catch {
    return PANEL_DEFAULT;
  }
}

/** 패널 너비 상태 + 레이아웃에 줄 CSS 변수 */
export function usePanelWidths(layoutRef: RefObject<HTMLElement | null>) {
  const [w, setW] = useState<Widths>(PANEL_DEFAULT);
  useEffect(() => setW(readStored()), []);

  const set = useCallback(
    (side: PanelSide, v: number, persist = true) => {
      setW((cur) => {
        const other = side === "hier" ? cur.insp : cur.hier;
        const next = { ...cur, [side]: clampWidth(side, v, other, layoutRef.current?.clientWidth ?? 0) };
        if (persist) {
          try {
            localStorage.setItem(KEY, JSON.stringify(next));
          } catch {
            /* 저장 못 해도 이번 화면에서는 적용 */
          }
        }
        return next;
      });
    },
    [layoutRef],
  );

  const style = { "--hier-w": `${w.hier}px`, "--insp-w": `${w.insp}px` } as CSSProperties;
  return { widths: w, set, style };
}

/** 패널 사이 경계선 (grid 의 0px 칸에 놓이고, 잡는 영역은 양옆으로 조금 넓다) */
export function PanelSplitter({
  side,
  width,
  onChange,
}: {
  side: PanelSide;
  width: number;
  onChange: (side: PanelSide, v: number, persist?: boolean) => void;
}) {
  const drag = useRef<{ x: number; w: number } | null>(null);
  const [active, setActive] = useState(false);
  // Hierarchy 는 오른쪽으로 끌면 넓어지고, Inspector 는 왼쪽으로 끌면 넓어진다
  const dir = side === "hier" ? 1 : -1;
  const label = side === "hier" ? "Hierarchy 너비" : "Inspector 너비";

  return (
    <div
      className={`${styles.splitter} ${active ? styles.splitterOn : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={`${label} 조절`}
      aria-valuenow={width}
      aria-valuemin={RANGE[side][0]}
      aria-valuemax={RANGE[side][1]}
      tabIndex={0}
      title={`끌어서 ${label} 조절 · 더블클릭 = 기본 너비 (${PANEL_DEFAULT[side]}px) · 키보드 ←/→`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, w: width };
        setActive(true);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        onChange(side, d.w + dir * (e.clientX - d.x), false);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (!d) return;
        drag.current = null;
        setActive(false);
        onChange(side, d.w + dir * (e.clientX - d.x), true);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setActive(false);
      }}
      onDoubleClick={() => onChange(side, PANEL_DEFAULT[side], true)}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const step = e.shiftKey ? 48 : 16;
        onChange(side, width + (e.key === "ArrowRight" ? step : -step) * dir, true);
      }}
    />
  );
}
