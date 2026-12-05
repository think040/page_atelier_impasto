"use client";
// 순서 바꾸기 목록
//  - 끌어서 놓기: 항목(또는 handle 로 지정한 부분)을 잡고 끌면 놓일 자리에 줄이 표시된다. 포인터 이벤트라 마우스·터치 모두 동작
//  - 한 칸 위/아래: 마우스를 올리거나 포커스한 항목의 ▲▼ 버튼, 키보드 Alt + ↑/↓
// 중첩해서 쓸 수 있다 (바깥 목록은 handle 로 지정한 부분에서만 끌린다).

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./sortable.module.css";

interface DragState {
  pointerId: number;
  x: number;
  y: number;
  from: number;
  active: boolean;
}

export function Sortable({
  ids,
  onMove,
  render,
  handle,
  controlsClassName,
  itemLabel,
  reserve,
}: {
  ids: string[];
  /** from 항목을 to 위치(그 앞, 0..n)로 */
  onMove: (from: number, to: number) => void;
  render: (id: string, index: number) => ReactNode;
  /** 끌기를 시작할 수 있는 부분 (CSS 선택자). 없으면 항목 전체 */
  handle?: string;
  controlsClassName?: string;
  itemLabel?: (id: string) => string;
  /** ▲▼ 가 나타날 때 항목 첫 요소 오른쪽에 이만큼(px) 자리를 비운다 → 오른쪽 글자·버튼이 가려지지 않고 비켜난다 */
  reserve?: number;
}) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const st = useRef<DragState | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const cleanup = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanup.current?.(), []);

  const dropIndex = (y: number) => {
    for (let i = 0; i < ids.length; i++) {
      const r = refs.current[i]?.getBoundingClientRect();
      if (r && y < r.top + r.height / 2) return i;
    }
    return ids.length;
  };

  const start = (i: number) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || st.current) return;
    const t = e.target as HTMLElement;
    // 중첩 목록: 이 목록의 항목에서 시작한 것만
    if (t.closest("[data-sort-item]") !== e.currentTarget) return;
    if (t.closest("[data-sort-ctl]") || t.closest("input, select, textarea")) return;
    if (handle && !t.closest(handle)) return;
    st.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, from: i, active: false };

    const move = (ev: PointerEvent) => {
      const s = st.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      if (!s.active) {
        if (Math.hypot(ev.clientX - s.x, ev.clientY - s.y) < 5) return;
        s.active = true;
        document.body.style.userSelect = "none";
      }
      ev.preventDefault();
      setDrag({ from: s.from, to: dropIndex(ev.clientY) });
    };
    const up = (ev: PointerEvent) => {
      const s = st.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      off();
      if (s.active) {
        // 끌기 뒤에 따라오는 click(선택·접기)은 무시
        const stop = (ce: MouseEvent) => {
          ce.stopPropagation();
          ce.preventDefault();
        };
        window.addEventListener("click", stop, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
        onMove(s.from, dropIndex(ev.clientY));
      }
    };
    const off = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.body.style.userSelect = "";
      st.current = null;
      cleanup.current = null;
      setDrag(null);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    cleanup.current = off;
  };

  const key = (i: number) => (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    if ((e.target as HTMLElement).closest("[data-sort-item]") !== e.currentTarget) return;
    e.preventDefault();
    e.stopPropagation();
    onMove(i, e.key === "ArrowUp" ? i - 1 : i + 2);
  };

  return (
    <div className={styles.list}>
      {ids.map((id, i) => {
        const cls = [
          styles.item,
          drag?.from === i ? styles.dragging : "",
          drag && drag.to === i && drag.to !== drag.from && drag.to !== drag.from + 1 ? styles.dropBefore : "",
          drag && i === ids.length - 1 && drag.to === ids.length && drag.from !== i ? styles.dropAfter : "",
          reserve ? styles.reserve : "",
        ].join(" ");
        const label = itemLabel?.(id) ?? "항목";
        return (
          <div
            key={id}
            data-sort-item=""
            ref={(el) => {
              refs.current[i] = el;
            }}
            className={cls}
            style={reserve ? ({ "--sort-reserve": `${reserve}px` } as React.CSSProperties) : undefined}
            onPointerDown={start(i)}
            onKeyDown={key(i)}
          >
            {render(id, i)}
            <span data-sort-ctl="" className={`${styles.ctl} ${controlsClassName ?? ""}`}>
              <button type="button" disabled={i === 0} onClick={() => onMove(i, i - 1)} title="한 칸 위로 (Alt+↑)" aria-label={`${label} 한 칸 위로`}>
                ▲
              </button>
              <button
                type="button"
                disabled={i === ids.length - 1}
                onClick={() => onMove(i, i + 2)}
                title="한 칸 아래로 (Alt+↓)"
                aria-label={`${label} 한 칸 아래로`}
              >
                ▼
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}
