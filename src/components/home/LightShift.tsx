"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { featuredArtwork, heroArtworkStore, heroCanvasSize } from "@/scene/heroArtworks";
import { clampMinute, DAY_END, DAY_START, daylightAt, formatMinute } from "@/scene/daylight";
import { useSiteSettings } from "@/scene/useSiteSettings";
import { artworkPaint } from "@/scene/paintSurface";
import { webgpuAvailable } from "@/gpu/device";
import type { Relighter } from "@/gpu/relight";
import styles from "./lightShift.module.css";

const TIMES = [
  { id: "am", min: 10 * 60, label: "오전 10시", note: "창가의 비스듬한 빛 — 결마다 짧은 그림자가 섭니다" },
  { id: "pm", min: 15 * 60, label: "오후 3시", note: "고르게 퍼진 빛 — 색이 가장 또렷합니다" },
  { id: "eve", min: 19 * 60, label: "저녁 7시", note: "낮은 조명 — 색이 깊게 가라앉습니다" },
] as const;
type Time = (typeof TIMES)[number]["id"];

/** 가까운 시간대 (안내 문구 · WebGPU 가 없을 때의 사진 필터) */
function nearest(min: number): Time {
  if (min < 12 * 60 + 30) return "am";
  if (min < 17 * 60) return "pm";
  return "eve";
}

/** 처음 보일 때 한 번: 오후 3시(고른 빛) → 오전 10시(비스듬한 빛)로 결이 드러나는 연출 */
const INTRO_FROM = 15 * 60;
const INTRO_TO = 10 * 60;
const INTRO_MS = 2400;

/**
 * 「같은 그림, 다른 오후」 — 대표 작품의 Color + Height 를 WebGPU 로 다시 비춘다 (src/gpu/relight.ts).
 * 시간 슬라이더(10:00 ~ 19:00)를 움직이면 빛의 방향·높이·색이 바뀌고, 물감 결의 그림자가 따라 움직인다.
 * WebGPU 가 없거나 실패하면 사진 + 필터(이전 방식)로 보여 준다.
 */
export default function LightShift() {
  const g = useSyncExternalStore(
    (l) => heroArtworkStore.subscribe(l),
    () => heroArtworkStore.get(),
    () => heroArtworkStore.serverSnapshot(),
  );
  const art = featuredArtwork(g);
  // 물감 두께 = 히어로와 같은 규칙 (대표 작품의 작품별 값 → 없으면 Settings) — scene/paintSurface.ts
  const heroRender = useSiteSettings().hero.render;
  const heightMm = artworkPaint(art.paint, heroRender.paintUnified)?.heightScale ?? heroRender.heightScale;

  const [minute, setMinute] = useState(INTRO_FROM);
  const [gpu, setGpu] = useState<"wait" | "on" | "off">("wait");
  const figRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const relRef = useRef<Relighter | null>(null);
  const dragging = useRef(false);
  const touched = useRef(false);
  const introRaf = useRef(0);
  const minuteRef = useRef(minute);
  const [readyTick, setReadyTick] = useState(0);

  // 섹션에 가까워지면(600px 전) 렌더러 준비. 떠나면(페이지 이동) 정리
  useEffect(() => {
    const fig = figRef.current;
    const canvas = canvasRef.current;
    if (!fig || !canvas) return;
    if (!webgpuAvailable()) {
      setGpu("off");
      return;
    }
    let alive = true;
    let ro: ResizeObserver | null = null;
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void import("@/gpu/relight")
          .then(({ Relighter }) => Relighter.create(canvas))
          .then((r) => {
            if (!alive) return r.dispose();
            relRef.current = r;
            if (process.env.NODE_ENV !== "production") (window as unknown as { __lightShift?: Relighter }).__lightShift = r;
            ro = new ResizeObserver(() => r.redraw());
            ro.observe(canvas);
            setGpu("wait"); // 작품 효과가 이어서 setArtwork
            setReadyTick((n) => n + 1);
          })
          .catch((e) => {
            console.warn("[빛 섹션] WebGPU 를 쓸 수 없어 사진으로 보여 줍니다:", e);
            if (alive) setGpu("off");
          });
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(fig);
    return () => {
      alive = false;
      io.disconnect();
      ro?.disconnect();
      relRef.current?.dispose();
      relRef.current = null;
    };
  }, []);

  // 작품(대표 작품) · 높이 배율이 바뀌면 다시 준비
  useEffect(() => {
    const r = relRef.current;
    if (!r) return;
    let alive = true;
    r.setArtwork({ color: art.color, height: art.height, aspect: art.aspect, sizeM: heroCanvasSize(art) }, heightMm)
      .then(() => {
        if (!alive) return;
        r.request(daylightAt(minuteRef.current), 32);
        setGpu("on");
      })
      .catch((e) => {
        console.warn("[빛 섹션] 작품을 불러오지 못해 사진으로 보여 줍니다:", e);
        if (alive) setGpu("off");
      });
    return () => {
      alive = false;
    };
  }, [art, heightMm, readyTick]);

  // 시각이 바뀔 때만 다시 그림
  useEffect(() => {
    minuteRef.current = minute;
    relRef.current?.request(daylightAt(minute), dragging.current || introRaf.current ? 12 : 32);
  }, [minute]);

  // 처음 화면에 들어올 때 한 번: 3시 → 10시 (조작했거나 「동작 줄이기」면 생략)
  useEffect(() => {
    const fig = figRef.current;
    if (!fig) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMinute(INTRO_TO);
      return;
    }
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting) || touched.current) return;
        io.disconnect();
        const t0 = performance.now();
        const tick = (now: number) => {
          if (touched.current) {
            introRaf.current = 0;
            return;
          }
          const k = Math.min(1, (now - t0) / INTRO_MS);
          const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
          if (k >= 1) {
            introRaf.current = 0;
            setMinute(INTRO_TO);
            return;
          }
          introRaf.current = requestAnimationFrame(tick);
          setMinute(INTRO_FROM + (INTRO_TO - INTRO_FROM) * e);
        };
        introRaf.current = requestAnimationFrame(tick);
      },
      { threshold: 0.45 },
    );
    io.observe(fig);
    return () => {
      io.disconnect();
      cancelAnimationFrame(introRaf.current);
      introRaf.current = 0;
    };
  }, []);

  const take = () => {
    touched.current = true;
    if (introRaf.current) {
      cancelAnimationFrame(introRaf.current);
      introRaf.current = 0;
    }
  };
  const endDrag = () => {
    if (!dragging.current) return;
    dragging.current = false;
    relRef.current?.request(daylightAt(minuteRef.current), 32);
  };

  const t = nearest(minute);
  const now = TIMES.find((x) => x.id === t)!;
  const pct = ((minute - DAY_START) / (DAY_END - DAY_START)) * 100;
  const a = art.aspect > 0 && Number.isFinite(art.aspect) ? art.aspect : 1;

  return (
    <figure ref={figRef} className={styles.figure}>
      <div className={styles.frame} data-t={t} data-gpu={gpu} style={{ "--a": a } as CSSProperties}>
        <Image src={art.color} alt={`「${art.title}」 — ${formatMinute(minute)}의 빛`} fill sizes="(max-width: 820px) 100vw, 760px" />
        <span className={`${styles.glow} ${styles.am}`} aria-hidden />
        <span className={`${styles.glow} ${styles.pm}`} aria-hidden />
        <span className={`${styles.glow} ${styles.eve}`} aria-hidden />
        <canvas ref={canvasRef} className={styles.canvas} aria-hidden />
      </div>
      <figcaption className={styles.caption}>
        <div className={styles.clock} aria-hidden>
          {formatMinute(minute)}
        </div>
        <div className={styles.slider} style={{ "--p": `${pct}%` } as CSSProperties}>
          <input
            type="range"
            min={DAY_START}
            max={DAY_END}
            step={5}
            value={Math.round(minute)}
            aria-label="빛의 시각"
            aria-valuetext={formatMinute(minute)}
            onPointerDown={() => {
              take();
              dragging.current = true;
            }}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onBlur={endDrag}
            onKeyDown={take}
            onChange={(e) => {
              take();
              setMinute(clampMinute(Number(e.target.value)));
            }}
          />
          <div className={styles.ticks}>
            {TIMES.map((x) => (
              <button
                key={x.id}
                type="button"
                style={{ "--x": `${((x.min - DAY_START) / (DAY_END - DAY_START)) * 100}%` } as CSSProperties}
                aria-pressed={t === x.id}
                onClick={() => {
                  take();
                  setMinute(x.min);
                }}
              >
                {x.label}
              </button>
            ))}
          </div>
        </div>
        <p aria-live="polite">{now.note}</p>
      </figcaption>
    </figure>
  );
}
