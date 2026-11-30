"use client";
// 작품 카드의 사진만 화면 가득 보기: 맞춤 크기에서 시작해 확대·축소·이동.
//  - 휠(커서 기준) · 두 손가락 핀치 · 끌어서 이동 · 더블클릭(더블탭) 2배 ↔ 맞춤
//  - 버튼 − + 맞춤, 지원 브라우저는 ⛶ 브라우저 전체 화면(iPhone Safari 는 숨김)
//  - 키: Esc 닫기(작품 카드로 돌아감) · +/− 확대·축소 · 0 맞춤
//  - 확대 상한: 원본 픽셀의 2배 (업로드 사진은 긴 변 2048px — 그 이상은 흐려지기만 한다)

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./photoZoom.module.css";

const PAD = 24; // 맞춤 크기일 때 화면 가장자리 여백(px)
const MAX_NATIVE = 2; // 원본 픽셀 대비 최대 배율
const STEP = 1.5; // 버튼·키 한 번의 배율

type View = { k: number; x: number; y: number }; // k = 맞춤 대비 배율, x·y = 가운데 기준 이동(px)
const FIT: View = { k: 1, x: 0, y: 0 };

export default function PhotoZoom({ src, alt, ratio, onClose }: { src: string; alt: string; ratio: number; onClose: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View>(FIT);
  const [canFs] = useState(() => typeof document !== "undefined" && !!document.fullscreenEnabled);
  const viewRef = useRef(view);
  viewRef.current = view;

  // 화면 크기 (화면 전체를 덮는 상자라 창 크기·전체 화면 전환만 보면 된다. 첫 그리기 전에 바로 잰다)
  useLayoutEffect(() => {
    const el = boxRef.current!;
    const measure = () => setVp({ w: el.clientWidth, h: el.clientHeight });
    measure();
    window.addEventListener("resize", measure);
    document.addEventListener("fullscreenchange", measure);
    return () => {
      window.removeEventListener("resize", measure);
      document.removeEventListener("fullscreenchange", measure);
    };
  }, []);

  // 맞춤 크기(px)와 배율 상한
  const iw = nat?.w ?? ratio * 1000;
  const ih = nat?.h ?? 1000;
  const fit = vp.w ? Math.min((vp.w - PAD * 2) / iw, (vp.h - PAD * 2) / ih) : 1;
  const w = iw * fit;
  const h = ih * fit;
  const maxK = Math.max(1, (nat ? MAX_NATIVE : 4) / fit);

  /** 배율·이동 제한: 맞춤보다 작아지지 않고, 사진이 화면 밖으로 밀려나지 않게 */
  const clamp = useCallback(
    (v: View): View => {
      const k = Math.min(maxK, Math.max(1, v.k));
      const mx = Math.max(0, (w * k - vp.w) / 2);
      const my = Math.max(0, (h * k - vp.h) / 2);
      return { k, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
    },
    [maxK, w, h, vp.w, vp.h],
  );

  /** 화면 점 p(가운데 기준)를 고정한 채 배율을 k 로 */
  const zoomAt = useCallback(
    (k: number, px = 0, py = 0) => {
      const v = viewRef.current;
      const r = Math.min(maxK, Math.max(1, k)) / v.k;
      setView(clamp({ k: v.k * r, x: px - (px - v.x) * r, y: py - (py - v.y) * r }));
    },
    [clamp, maxK],
  );

  // 창 크기가 바뀌면 다시 제한
  useEffect(() => setView((v) => clamp(v)), [clamp]);

  const close = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    onClose();
  }, [onClose]);

  const toggleFs = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else boxRef.current?.requestFullscreen().catch(() => {});
  };

  // 키보드 (작품 카드의 키 처리보다 먼저 — 카드는 이 화면이 열려 있으면 키를 무시한다)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "+" || e.key === "=") zoomAt(viewRef.current.k * STEP);
      else if (e.key === "-") zoomAt(viewRef.current.k / STEP);
      else if (e.key === "0") setView(FIT);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, zoomAt]);

  // 가운데 기준 좌표
  const local = (cx: number, cy: number) => {
    const r = boxRef.current!.getBoundingClientRect();
    return [cx - r.left - r.width / 2, cy - r.top - r.height / 2] as const;
  };

  // 휠: 커서 기준 확대 (React onWheel 은 passive 라 직접 등록)
  useEffect(() => {
    const el = boxRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const [px, py] = local(e.clientX, e.clientY);
      zoomAt(viewRef.current.k * Math.exp(-e.deltaY * 0.0015), px, py);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // 끌어서 이동 · 두 손가락 핀치
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; k: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), k: viewRef.current.k };
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, cur);
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const [px, py] = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      zoomAt((pinch.current.k * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.d, px, py);
    } else if (pointers.current.size === 1) {
      const v = viewRef.current;
      setView(clamp({ ...v, x: v.x + cur.x - prev.x, y: v.y + cur.y - prev.y }));
    }
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  // 더블클릭(더블탭): 맞춤이면 그 점을 2배로, 아니면 맞춤
  const onDouble = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    if (viewRef.current.k > 1.01) setView(FIT);
    else {
      const [px, py] = local(e.clientX, e.clientY);
      zoomAt(2, px, py);
    }
  };

  const scale = fit * view.k; // 원본 픽셀 대비
  return (
    <div
      ref={boxRef}
      className={styles.box}
      role="dialog"
      aria-modal="true"
      aria-label={`${alt} — 사진 크게 보기`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onDoubleClick={onDouble}
      style={{ cursor: view.k > 1.01 ? "grab" : "zoom-in" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        draggable={false}
        className={styles.img}
        onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        style={{ width: w, height: h, transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
      />
      <div className={styles.bar}>
        <button onClick={() => zoomAt(view.k / STEP)} disabled={view.k <= 1.001} aria-label="축소" title="축소 (−)">
          −
        </button>
        <span className={styles.pct} title="원본 픽셀 대비">
          {Math.round(scale * 100)}%
        </span>
        <button onClick={() => zoomAt(view.k * STEP)} disabled={view.k >= maxK - 0.001} aria-label="확대" title="확대 (+)">
          +
        </button>
        <button onClick={() => setView(FIT)} disabled={view.k <= 1.001} title="화면에 맞춤 (0)">
          맞춤
        </button>
        {canFs && (
          <button onClick={toggleFs} aria-label="브라우저 전체 화면" title="브라우저 전체 화면">
            ⛶
          </button>
        )}
        <button onClick={close} aria-label="닫기" title="닫기 (Esc)">
          ✕
        </button>
      </div>
    </div>
  );
}
