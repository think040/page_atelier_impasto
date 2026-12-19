"use client";
// 조명 애니메이션 곡선 편집기 (Unity Animation Curve 편집기 방식)
//  - 곡선: Directional = Rotation X · Y / Point = Radius · θ · φ / Spot = Radius · θ · φ · Rotation X · Y · Range (axes)
//  - 그래프: 가로 = 시간(초), 세로 = 값(° 또는 m). 편집 중인 곡선만 진하게, 단위가 같은 다른 곡선은 흐리게
//  - 정점: 빈 곳 더블클릭 = 추가 · 드래그 = 이동(Ctrl = 0.1초·1° 단위) · Delete / 우클릭 = 삭제
//  - 기울기: 선택한 정점의 양쪽 핸들을 드래그 (Auto·Linear 이면 Free 로 바뀜, Broken 은 한쪽만)
//  - 보기: 휠 = 확대·축소(Shift = 시간만, Ctrl = 각도만) · 가운데/오른쪽 드래그 또는 Alt+드래그 = 이동 · F = 전체 보기
//  - 위쪽 눈금자를 누르거나 끌면 그 시간으로 이동(재생 멈춤). 재생 위치는 미리보기 엔진의 애니메이션 시계를 따른다

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Engine } from "@/gpu/engine";
import {
  CURVE_PRESETS,
  MIN_KEY_GAP,
  TANGENT_MODES,
  WRAP_MODES,
  curveSpan,
  evalCurve,
  localTime,
  makePreset,
  ANIM_STEP_RATE,
  animRedrawRate,
  curveOf,
  curveStep,
  makeSunPreset,
  normalizeKeys,
  offsetValues,
  quantizeTime,
  scaleTime,
  yawBehindWall,
  type AnimCurve,
  type CurveAxis,
  type CurveKey,
  type CurvePresetId,
  type LightAnimation,
  type TangentMode,
  type WrapMode,
} from "@/scene/lightCurve";
import { NumberBox, Row, Select } from "./fields";
import styles from "./curve.module.css";

type EngineRef = React.MutableRefObject<Engine | null>;

interface View {
  t0: number;
  t1: number;
  v0: number;
  v1: number;
}

const AXIS_LABEL: Record<CurveAxis, string> = { x: "Rotation X", y: "Rotation Y", r: "Radius", theta: "Theta θ", phi: "Phi φ", angle: "Spot Angle" };
const AXIS_HINT: Record<CurveAxis, string> = {
  x: "pitch · 아래가 +",
  y: "yaw",
  r: "작품 중심 → 조명 (m)",
  theta: "기준 축에서 벌어진 각 · 원뿔면",
  phi: "기준 축을 도는 각 · 0 위 · 90 오른쪽",
  angle: "빛 원뿔 전체 각 · 10~120° · Inner 는 비율 유지",
};
const AXIS_COLOR: Record<CurveAxis, string> = { x: "#e06c6c", y: "#7fc97f", r: "#e0b25a", theta: "#6fb3e0", phi: "#c88ee0", angle: "#5fd0c0" };
/** 값 단위 — 거리(m) 곡선과 각도(°) 곡선은 그래프에 같이 그리지 않는다 */
const AXIS_UNIT: Record<CurveAxis, "°" | "m"> = { x: "°", y: "°", r: "m", theta: "°", phi: "°", angle: "°" };
/** 프리셋 「범위 왕복」 기본 범위 (중심 c 기준) */
function defaultRange(axis: CurveAxis, c: number): [number, number] {
  switch (axis) {
    case "y":
      return [Math.max(-84, c - 32), Math.min(84, c + 8)];
    case "x":
      return [Math.max(-10, c - 15), Math.min(89, c + 15)];
    case "theta":
      return [Math.max(0, c - 15), Math.min(85, c + 15)];
    case "phi":
      return [c - 30, c + 30];
    case "r":
      return [Math.max(0.2, c - 0.3), c + 0.3];
    case "angle":
      return [Math.max(10, c - 15), Math.min(120, c + 15)];
  }
}
const LEFT = 38; // 값 눈금 폭
const TOP = 18; // 시간 눈금자 높이
const HANDLE = 42; // 기울기 핸들 길이 (px)

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** 보기 좋은 눈금 간격 */
function niceStep(range: number, px: number, minPx: number): number {
  const raw = (range * minPx) / Math.max(1, px);
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

/** 곡선 하나에 맞춘 보기 범위 */
function fitView(c: AnimCurve, unit: "°" | "m" = "°", other?: AnimCurve): View {
  const { t0, t1 } = curveSpan(c);
  let lo = Infinity;
  let hi = -Infinity;
  const len = Math.max(1, t1 - t0);
  for (let i = 0; i <= 120; i++) {
    const v = evalCurve({ ...c, wrap: "once" }, t0 + (len * i) / 120);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  for (const k of c.keys) {
    lo = Math.min(lo, k.v);
    hi = Math.max(hi, k.v);
  }
  void other;
  // 최소 보기 폭: 각도 10° · 거리 0.5m
  const minSpan = unit === "m" ? 0.5 : 10;
  if (hi - lo < minSpan) {
    const m = (hi + lo) / 2;
    lo = m - minSpan / 2;
    hi = m + minSpan / 2;
  }
  const padV = (hi - lo) * 0.15;
  const padT = len * 0.06;
  return { t0: t0 - padT, t1: t0 + len + padT, v0: lo - padV, v1: hi + padV };
}

type Drag =
  | { kind: "key"; index: number; startX: number; startY: number; moved: boolean }
  | { kind: "handle"; index: number; side: "in" | "out" }
  | { kind: "pan"; x: number; y: number; view: View }
  | { kind: "scrub" };

const DIRECTIONAL_AXES: readonly CurveAxis[] = ["x", "y"];

export function CurveEditor({
  anim,
  base,
  onChange,
  engineRef,
  big = false,
  axes = DIRECTIONAL_AXES,
  disabledAxes = [],
}: {
  anim: LightAnimation;
  /** Transform 값 (프리셋 중심 기본값) — 곡선마다 */
  base: Partial<Record<CurveAxis, number>>;
  onChange: (next: LightAnimation) => void;
  engineRef: EngineRef;
  big?: boolean;
  /** 편집할 곡선들 (조명 종류마다 다름) */
  axes?: readonly CurveAxis[];
  /** 지금 쓰이지 않는 곡선 (예: 작품 향하기가 켜진 Spot 의 Rotation X · Y) */
  disabledAxes?: readonly CurveAxis[];
}) {
  const [axisPick, setAxis] = useState<CurveAxis>(axes.includes("y") && axes.length === 2 ? "y" : axes[0]);
  const axis = axes.includes(axisPick) ? axisPick : axes[0];
  const unit = AXIS_UNIT[axis];
  const [sel, setSel] = useState<Partial<Record<CurveAxis, number | null>>>({});
  const curve = curveOf(anim, axis);
  const others = axes.filter((a) => a !== axis && AXIS_UNIT[a] === unit);
  const directional = axes.length === 2 && axes.includes("x") && axes.includes("y");
  /** 계단 간격 (초, 0 = 없음) */
  // 계단: 편집 중인 곡선의 간격(그래프 계단선) · 켜진 곡선 합친 초당 다시 그리는 횟수
  const stepSec = curveStep(anim, axis).sec;
  const redraw = animRedrawRate(anim, axes.filter((a) => !disabledAxes.includes(a)));
  const keys = curve.keys;
  const selAx = sel[axis] ?? null;
  const selected = selAx !== null && selAx < keys.length ? selAx : null;
  const setSelected = (i: number | null) => setSel((s) => ({ ...s, [axis]: i }));

  // 최신 값 (포인터 이벤트 안에서 사용)
  const animRef = useRef(anim);
  animRef.current = anim;

  const setCurve = useCallback(
    (c: AnimCurve, which: CurveAxis = axis) => onChange({ ...animRef.current, [which]: c }),
    [axis, onChange],
  );
  const setKeys = (next: CurveKey[]) => setCurve({ ...curve, keys: next });

  // ── 크기 · 보기 범위 ──
  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(300);
  const H = big ? 420 : 210;
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(200, el.clientWidth)));
    ro.observe(el);
    setW(Math.max(200, el.clientWidth));
    return () => ro.disconnect();
  }, []);
  const [view, setView] = useState<View>(() => fitView(curve, unit));
  const fit = useCallback(() => setView(fitView(curveOf(animRef.current, axis), AXIS_UNIT[axis])), [axis]);
  // 곡선(축)을 바꾸면 그 곡선에 맞춘다
  useEffect(() => {
    fit();
  }, [axis, fit]);

  const plotW = W - LEFT - 6;
  const plotH = H - TOP - 6;
  const sx = plotW / Math.max(1e-6, view.t1 - view.t0);
  const sy = plotH / Math.max(1e-6, view.v1 - view.v0);
  const X = (t: number) => LEFT + (t - view.t0) * sx;
  const Y = (v: number) => TOP + (view.v1 - v) * sy;
  const T = (x: number) => view.t0 + (x - LEFT) / sx;
  const V = (y: number) => view.v1 - (y - TOP) / sy;

  // ── 그리기 데이터 ──
  const pathOf = useCallback(
    (c: AnimCurve, inside: boolean) => {
      if (!c.keys.length) return "";
      const { t0, t1 } = curveSpan(c);
      let d = "";
      for (let x = LEFT; x <= LEFT + plotW; x += 2) {
        const t = T(x);
        if (inside && (t < t0 - 1e-6 || t > t1 + 1e-6)) continue;
        const y = Math.max(-1000, Math.min(H + 1000, Y(evalCurve(c, t))));
        d += `${d ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
      }
      return d;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, W, H],
  );
  // 계단 간격이 있으면 실제로 쓰이는 계단 모양 (계단 시작 시각의 값을 다음 계단까지 유지).
  // 계단이 2px 보다 좁으면 곡선과 구분되지 않으므로 그리지 않는다
  const stepOf = useCallback(
    (c: AnimCurve, step: number) => {
      if (!c.keys.length || step <= 0 || step * sx < 2) return "";
      let d = "";
      const first = Math.floor(view.t0 / step) * step;
      for (let t = first, n = 0; t <= view.t1 && n < 4000; t += step, n++) {
        const y = Math.max(-1000, Math.min(H + 1000, Y(evalCurve(c, t)))).toFixed(1);
        const x0 = Math.max(LEFT, X(t)).toFixed(1);
        const x1 = Math.min(LEFT + plotW, X(t + step)).toFixed(1);
        d += `${d ? "L" : "M"}${x0},${y}L${x1},${y}`;
      }
      return d;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, W, H],
  );
  const grid = useMemo(() => {
    const ts = niceStep(view.t1 - view.t0, plotW, 46);
    const vs = niceStep(view.v1 - view.v0, plotH, 26);
    const tl: number[] = [];
    for (let t = Math.ceil(view.t0 / ts) * ts; t <= view.t1; t += ts) tl.push(r3(t));
    const vl: number[] = [];
    for (let v = Math.ceil(view.v0 / vs) * vs; v <= view.v1; v += vs) vl.push(r3(v));
    return { tl, vl };
  }, [view, plotW, plotH]);

  // 기울기 핸들 위치 (픽셀 공간에서 일정 길이)
  const handlePos = (k: CurveKey, side: "in" | "out") => {
    const slope = side === "in" ? k.in : k.out;
    const dx = sx;
    const dy = -slope * sy;
    const len = Math.hypot(dx, dy) || 1;
    const s = side === "in" ? -1 : 1;
    return { x: X(k.t) + (s * dx * HANDLE) / len, y: Y(k.v) + (s * dy * HANDLE) / len };
  };

  // ── 재생 위치 (엔진 시계) — React 렌더 없이 직접 갱신 ──
  const headRef = useRef<SVGLineElement>(null);
  const readRef = useRef<HTMLSpanElement>(null);
  const [paused, setPaused] = useState(false);
  const geo = useRef({ X, curve, anim, axis, axes, disabledAxes });
  geo.current = { X, curve, anim, axis, axes, disabledAxes };
  /** 실제로 그린 횟수 (초당) 표시 — 엔진이 그린 프레임 수를 0.5초마다 세어 */
  const rateRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    let rateT0 = performance.now();
    let rateF0 = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const eng = engineRef.current;
      if (!eng) return;
      const { X: toX, curve: c, anim: a, axis: ax, axes: list, disabledAxes: off } = geo.current;
      const now = performance.now();
      if (rateF0 < 0) rateF0 = eng.renderedFrames;
      if (now - rateT0 >= 500) {
        const rate = ((eng.renderedFrames - rateF0) * 1000) / (now - rateT0);
        if (rateRef.current) rateRef.current.textContent = `실측 초당 ${Math.round(rate)}번`;
        rateT0 = now;
        rateF0 = eng.renderedFrames;
      }
      // 재생 위치·값 표시도 엔진과 같은 계단 시각으로 (곡선마다 자기 계단 — 재생선은 편집 중인 곡선 기준)
      const raw = eng.getAnimTime();
      const time = quantizeTime(raw, curveStep(a, ax).sec);
      const lt = localTime(c, time);
      const x = toX(lt);
      const line = headRef.current;
      if (line) {
        line.setAttribute("x1", String(x));
        line.setAttribute("x2", String(x));
      }
      const read = readRef.current;
      if (read) {
        const parts = list.map((k) => {
          const cc = curveOf(a, k);
          const name = AXIS_LABEL[k].split(" ").pop();
          if (!cc.enabled || off.includes(k)) return `${name} 끔`;
          const v = cc.keys.length ? evalCurve(cc, quantizeTime(raw, curveStep(a, k).sec)) : 0;
          return `${name} ${AXIS_UNIT[k] === "m" ? v.toFixed(2) + "m" : v.toFixed(1) + "°"}`;
        });
        read.textContent = `${time.toFixed(2)}s · ${parts.join(" · ")}`;
      }
      if (eng.isAnimPaused() !== pausedRef.current) setPaused(eng.isAnimPaused());
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engineRef]);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const togglePlay = () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setAnimPaused(!eng.isAnimPaused());
    setPaused(eng.isAnimPaused());
  };
  const seek = (t: number, pause = true) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setAnimTime(t);
    if (pause) {
      eng.setAnimPaused(true);
      setPaused(true);
    }
  };

  // ── 포인터 ──
  const drag = useRef<Drag | null>(null);
  const local = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const snap = (v: number, step: number, on: boolean) => (on ? Math.round(v / step) * step : v);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = local(e);
    const target = e.target as Element;
    svgRef.current?.focus();
    const pan = e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey);
    if (pan && !target.getAttribute("data-key")) {
      drag.current = { kind: "pan", x: p.x, y: p.y, view };
    } else if (e.button === 0 && p.y < TOP) {
      drag.current = { kind: "scrub" };
      seek(Math.max(0, T(p.x)));
    } else if (e.button === 0 && target.getAttribute("data-handle")) {
      const [i, side] = target.getAttribute("data-handle")!.split(":");
      drag.current = { kind: "handle", index: Number(i), side: side as "in" | "out" };
    } else if (e.button === 0 && target.getAttribute("data-key")) {
      const i = Number(target.getAttribute("data-key"));
      setSelected(i);
      drag.current = { kind: "key", index: i, startX: p.x, startY: p.y, moved: false };
    } else if (e.button === 0) {
      setSelected(null);
      return;
    } else return;
    svgRef.current?.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = local(e);
    const cur = curveOf(animRef.current, axis);
    if (d.kind === "pan") {
      const dt = (p.x - d.x) / sx;
      const dv = (p.y - d.y) / sy;
      setView({ t0: d.view.t0 - dt, t1: d.view.t1 - dt, v0: d.view.v0 + dv, v1: d.view.v1 + dv });
      return;
    }
    if (d.kind === "scrub") {
      seek(Math.max(0, T(p.x)));
      return;
    }
    if (d.kind === "key") {
      if (!d.moved && Math.hypot(p.x - d.startX, p.y - d.startY) < 3) return;
      d.moved = true;
      const ks = cur.keys.slice();
      const k = ks[d.index];
      const prev = ks[d.index - 1];
      const next = ks[d.index + 1];
      let t = snap(T(p.x), 0.1, e.ctrlKey || e.metaKey);
      t = Math.max(prev ? prev.t + MIN_KEY_GAP : -Infinity, Math.min(next ? next.t - MIN_KEY_GAP : Infinity, t));
      if (d.index === 0) t = Math.max(0, t);
      const v = snap(V(p.y), unit === "m" ? 0.05 : 1, e.ctrlKey || e.metaKey);
      ks[d.index] = { ...k, t: r3(t), v: r3(v) };
      setCurve({ ...cur, keys: normalizeKeys(ks) });
      return;
    }
    if (d.kind === "handle") {
      const ks = cur.keys.slice();
      const k = ks[d.index];
      let dt = (p.x - X(k.t)) / sx;
      const dv = -(p.y - Y(k.v)) / sy;
      // 들어오는 핸들은 왼쪽, 나가는 핸들은 오른쪽에만
      if (d.side === "in") dt = Math.min(dt, -1e-3);
      else dt = Math.max(dt, 1e-3);
      const slope = r3(dv / dt);
      const mode: TangentMode = k.mode === "broken" ? "broken" : "free";
      ks[d.index] =
        mode === "broken" ? { ...k, mode, [d.side]: slope } : { ...k, mode, in: slope, out: slope };
      setCurve({ ...cur, keys: normalizeKeys(ks) });
    }
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    drag.current = null;
    svgRef.current?.releasePointerCapture(e.pointerId);
  };

  const addKeyAt = (t: number, v: number) => {
    const ks = keys.slice();
    if (ks.some((k) => Math.abs(k.t - t) < MIN_KEY_GAP)) return;
    const nk: CurveKey = { t: r3(Math.max(0, t)), v: r3(v), in: 0, out: 0, mode: "auto" };
    const next = normalizeKeys([...ks, nk]);
    setKeys(next);
    setSelected(next.findIndex((k) => k.t === nk.t));
  };

  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const p = local(e);
    if (p.y < TOP || (e.target as Element).getAttribute("data-key")) return;
    addKeyAt(T(p.x), V(p.y));
  };

  const removeKey = (i: number) => {
    if (keys.length <= 1) return;
    setKeys(normalizeKeys(keys.filter((_, k) => k !== i)));
    setSelected(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === "Delete" || e.key === "Backspace") && selected !== null) {
      e.preventDefault();
      removeKey(selected);
    } else if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      fit();
    }
  };

  // 휠 확대·축소 (페이지 스크롤 막기 → passive:false)
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const v = viewRef.current;
      const k = Math.exp(Math.sign(e.deltaY) * 0.15);
      const ct = v.t0 + ((x - LEFT) / Math.max(1, r.width - LEFT - 6)) * (v.t1 - v.t0);
      const cv = v.v1 - ((y - TOP) / Math.max(1, r.height - TOP - 6)) * (v.v1 - v.v0);
      const zt = e.ctrlKey ? 1 : k;
      const zv = e.shiftKey ? 1 : k;
      setView({ t0: ct - (ct - v.t0) * zt, t1: ct + (v.t1 - ct) * zt, v0: cv - (cv - v.v0) * zv, v1: cv + (v.v1 - cv) * zv });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  // ── 프리셋 ──
  const [preset, setPreset] = useState<CurvePresetId>("range");
  // min · max = 범위 왕복의 시작 · 끝 (NaN = 아직 안 정함 → 지금 각도 기준 기본 범위)
  const [params, setParams] = useState({ amplitude: 20, period: 24, min: NaN, max: NaN, direction: 1 as 1 | -1, center: NaN });
  const center = Number.isFinite(params.center) ? params.center : (base[axis] ?? 0);
  // 쓸 수 있는 프리셋: 해돋이는 Directional 만, 한 바퀴 회전은 각도 곡선(Y · φ)만
  const presets = CURVE_PRESETS.filter((p) => (p.id === "sun" ? directional : p.id === "spin" ? axis === "y" || axis === "phi" : true));
  const presetId = presets.some((p) => p.id === preset) ? preset : "range";
  const presetInfo = CURVE_PRESETS.find((p) => p.id === presetId)!;
  // 범위 왕복의 기본 범위 (곡선마다 — Y 는 ±84° 안: 빛이 벽 뒤로 넘어가지 않게)
  const [defMin, defMax] = defaultRange(axis, center);
  // 첫 값 = 곡선 첫 키, 둘째 값 = 마지막 키 (정렬하지 않음 → 큰 값~작은 값이면 내려가는 곡선)
  const rangeMin = Number.isFinite(params.min) ? params.min : r3(Math.min(defMin, defMax));
  const rangeMax = Number.isFinite(params.max) ? params.max : r3(Math.max(defMin, defMax));
  const applyPreset = () => {
    const p = { center, amplitude: params.amplitude, period: params.period, min: rangeMin, max: rangeMax, direction: params.direction };
    if (presetId === "sun") {
      // 해는 작품 정면(Y 0°)을 중심으로 왼쪽 → 오른쪽 (±88° 안이어야 앞면을 비춘다)
      const s = makeSunPreset({ ...p, center: 0, amplitude: Math.min(84, Math.abs(params.amplitude)) });
      onChange({ ...animRef.current, enabled: true, x: s.x, y: s.y });
      setSel({});
      setView(fitView(axis === "x" ? s.x : s.y));
      return;
    }
    let c = makePreset(presetId, p);
    // 거리 곡선은 0.2m 아래로 내려가지 않게
    if (unit === "m") c = { ...c, keys: c.keys.map((k) => ({ ...k, v: Math.max(0.2, k.v) })) };
    // Spot Angle 은 10~120°
    if (axis === "angle") c = { ...c, keys: c.keys.map((k) => ({ ...k, v: Math.min(120, Math.max(10, k.v)) })) };
    onChange({ ...animRef.current, enabled: true, [axis]: c });
    setSelected(null);
    setView(fitView(c, unit));
  };
  // 프리셋을 고르면 그 프리셋에 맞는 기본값
  const pickPreset = (id: CurvePresetId) => {
    setPreset(id);
    setParams((p) => ({
      ...p,
      min: NaN,
      max: NaN,
      amplitude:
        unit === "m"
          ? id === "breath"
            ? 0.05
            : 0.2
          : id === "breath"
            ? 3
            : id === "sun"
              ? 70
              : p.amplitude === 3 || p.amplitude === 70 || p.amplitude < 1
                ? 20
                : p.amplitude,
      period: id === "breath" ? 6 : id === "spin" ? 60 : id === "sun" ? 40 : p.period,
    }));
  };

  // 곡선을 바꾸면 프리셋 값도 그 곡선 기준으로 (중심·범위 = 지금 값, 진폭 = 단위에 맞게)
  useEffect(() => {
    setParams((p) => ({ ...p, center: NaN, min: NaN, max: NaN, amplitude: unit === "m" ? 0.2 : p.amplitude < 1 ? 20 : p.amplitude }));
  }, [axis, unit]);

  // 길이 · 전체 이동
  const span = curveSpan(curve);
  const [shift, setShift] = useState(5);
  const [shiftM, setShiftM] = useState(0.1);
  // 시간 n 배: 편집 중인 곡선 또는 X·Y 같이
  const [timeMul, setTimeMul] = useState(2);
  const [mulBoth, setMulBoth] = useState(false);
  const [mulMsg, setMulMsg] = useState("");
  useEffect(() => setMulMsg(""), [axis]);
  const applyTimeMul = (n: number) => {
    const a = animRef.current;
    const targets: CurveAxis[] = mulBoth ? [...axes] : [axis];
    const next = { ...a };
    for (const ax of targets) {
      const cur = curveOf(a, ax);
      if (!cur.keys.length) continue;
      const c = scaleTime(cur, n);
      if (!c) {
        setMulMsg(`더 줄일 수 없어요 — ${AXIS_LABEL[ax]} 정점 사이가 ${MIN_KEY_GAP}초보다 좁아집니다`);
        return;
      }
      next[ax] = c;
    }
    setMulMsg(`× ${r3(n)} 적용 (${targets.map((x) => AXIS_LABEL[x]).join(" · ")})`);
    onChange(next);
    setView(fitView(curveOf(next, axis), unit));
  };

  const k = selected !== null ? keys[selected] : null;
  const setKey = (patch: Partial<CurveKey>) => {
    if (selected === null) return;
    const ks = keys.slice();
    const cur = ks[selected];
    let nk = { ...cur, ...patch };
    if (patch.mode === "free") nk = { ...nk, out: nk.in };
    if (patch.in !== undefined && cur.mode === "free") nk.out = patch.in;
    if (patch.out !== undefined && cur.mode === "free") nk.in = patch.out;
    if ((patch.in !== undefined || patch.out !== undefined) && (cur.mode === "auto" || cur.mode === "linear")) nk.mode = "free";
    ks[selected] = nk;
    const sorted = normalizeKeys(ks);
    setKeys(sorted);
    setSelected(sorted.indexOf(sorted.find((x) => x.t === nk.t)!));
  };

  const colorOf = (a: CurveAxis) => AXIS_COLOR[a];
  const activeColor = colorOf(axis);
  const allLabel = directional ? "X · Y" : "모든 곡선";

  return (
    <div className={`${styles.editor} ${big ? styles.big : ""}`}>
      {/* 곡선 고르기 + 켜기/끄기 */}
      <div className={styles.axisTabs} role="tablist">
        {axes.map((a) => (
          <div key={a} className={`${styles.axisTab} ${axis === a ? styles.axisOn : ""}`} style={disabledAxes.includes(a) ? { opacity: 0.55 } : undefined}>
            <input
              type="checkbox"
              checked={curveOf(anim, a).enabled}
              onChange={(e) => setCurve({ ...curveOf(anim, a), enabled: e.target.checked }, a)}
              aria-label={`${AXIS_LABEL[a]} 곡선 켜기`}
              title="이 곡선 켜기/끄기 (끄면 Transform 값 고정)"
            />
            <button type="button" role="tab" aria-selected={axis === a} onClick={() => setAxis(a)} style={{ color: colorOf(a) }}>
              {AXIS_LABEL[a]}
            </button>
            <small>{disabledAxes.includes(a) ? "작품 향하기 중 — 안 쓰임" : AXIS_HINT[a]}</small>
          </div>
        ))}
      </div>

      {/* 그래프 */}
      <div ref={boxRef} className={styles.graphBox}>
        <svg
          ref={svgRef}
          className={styles.graph}
          width={W}
          height={H}
          tabIndex={0}
          role="application"
          aria-label={`${AXIS_LABEL[axis]} 애니메이션 곡선. 더블클릭으로 정점 추가, 드래그로 이동, Delete 로 삭제, F 로 전체 보기`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={onDoubleClick}
          onKeyDown={onKeyDown}
          onContextMenu={(e) => {
            e.preventDefault();
            const key = (e.target as Element).getAttribute("data-key");
            if (key !== null) removeKey(Number(key));
          }}
        >
          <rect x={LEFT} y={TOP} width={plotW} height={plotH} className={styles.plotBg} />
          {/* 눈금 */}
          {grid.vl.map((v) => (
            <g key={`v${v}`}>
              <line x1={LEFT} x2={LEFT + plotW} y1={Y(v)} y2={Y(v)} className={v === 0 ? styles.zero : styles.gridLine} />
              <text x={LEFT - 4} y={Y(v) + 3} className={styles.vLabel}>
                {v}
                {unit}
              </text>
            </g>
          ))}
          <rect x={LEFT} y={0} width={plotW} height={TOP} className={styles.ruler} />
          {grid.tl.map((t) => (
            <g key={`t${t}`}>
              <line x1={X(t)} x2={X(t)} y1={TOP} y2={TOP + plotH} className={styles.gridLine} />
              <text x={X(t)} y={TOP - 5} className={styles.tLabel}>
                {t}s
              </text>
            </g>
          ))}
          {/* 곡선 구간 (시작·끝) */}
          <rect x={X(span.t0)} y={TOP} width={Math.max(0, X(span.t1) - X(span.t0))} height={plotH} className={styles.spanBg} />
          {/* 다른 곡선 (흐리게) */}
          {others.map((oa) => {
            const oc = curveOf(anim, oa);
            return oc.keys.length > 0 ? (
              <path key={oa} d={pathOf(oc, false)} fill="none" stroke={colorOf(oa)} strokeOpacity={oc.enabled ? 0.28 : 0.12} strokeWidth={1.2} />
            ) : null;
          })}
          {/* 편집 중인 곡선: 반복 부분은 점선, 정점 구간은 실선 */}
          <path d={pathOf(curve, false)} fill="none" stroke={activeColor} strokeOpacity={0.45} strokeWidth={1.2} strokeDasharray="4 3" />
          <path d={pathOf(curve, true)} fill="none" stroke={activeColor} strokeOpacity={curve.enabled ? 1 : 0.4} strokeWidth={2} />
          {/* 계단 간격: 실제로 쓰이는 값 (계단 함수) */}
          {stepSec > 0 && <path d={stepOf(curve, stepSec)} fill="none" stroke={activeColor} strokeOpacity={curve.enabled ? 0.85 : 0.3} strokeWidth={1} className={styles.stepPath} />}
          {/* 기울기 핸들 */}
          {k && (
            <g>
              {(["in", "out"] as const)
                .filter((side) => (side === "in" ? selected! > 0 : selected! < keys.length - 1 && k.mode !== "constant"))
                .map((side) => {
                  const hp = handlePos(k, side);
                  return (
                    <g key={side}>
                      <line x1={X(k.t)} y1={Y(k.v)} x2={hp.x} y2={hp.y} className={styles.handleLine} />
                      <circle cx={hp.x} cy={hp.y} r={5} className={styles.handle} data-handle={`${selected}:${side}`} />
                    </g>
                  );
                })}
            </g>
          )}
          {/* 정점 */}
          {keys.map((kk, i) => (
            <rect
              key={i}
              x={X(kk.t) - 5}
              y={Y(kk.v) - 5}
              width={10}
              height={10}
              transform={`rotate(45 ${X(kk.t)} ${Y(kk.v)})`}
              className={`${styles.key} ${selected === i ? styles.keyOn : ""}`}
              style={{ stroke: activeColor }}
              data-key={i}
            >
              <title>
                {kk.t.toFixed(2)}s · {unit === "m" ? kk.v.toFixed(2) : kk.v.toFixed(1)}
                {unit} ({kk.mode})
              </title>
            </rect>
          ))}
          {/* 재생 위치 */}
          <line ref={headRef} x1={LEFT} x2={LEFT} y1={0} y2={TOP + plotH} className={styles.playhead} />
        </svg>
      </div>

      {axis === "y" && directional && yawBehindWall(curve) && curve.keys.length > 1 && (
        <p className={styles.warn}>
          Rotation Y 가 ±88° 밖으로 나가는 구간이 있어요 — 그동안은 빛이 벽 뒤쪽에서 들어와 작품 앞면이 어두워집니다 (한 바퀴 회전이라면 의도한 것일 수 있어요).
        </p>
      )}

      {/* 재생 */}
      <div className={styles.transport}>
        <button type="button" className={styles.tBtn} onClick={() => seek(0, false)} title="처음으로 (0초)">
          ⏮
        </button>
        <button type="button" className={styles.tBtn} onClick={togglePlay} title={paused ? "재생" : "멈춤"}>
          {paused ? "▶" : "⏸"}
        </button>
        <span ref={readRef} className={styles.readout} aria-live="off" />
        <button type="button" className={styles.tBtn} onClick={fit} title="전체 보기 (F)">
          ⤢
        </button>
      </div>

      {/* 정점 */}
      <div className={styles.section}>
        <div className={styles.secHead}>
          <span>정점 {k ? `#${selected! + 1} / ${keys.length}` : `${keys.length}개`}</span>
          <span className={styles.secBtns}>
            <button
              type="button"
              className={styles.sBtn}
              onClick={() => {
                const t = localTime(curve, engineRef.current?.getAnimTime() ?? 0);
                addKeyAt(span.len > 0 && Math.abs(t - span.t1) < MIN_KEY_GAP ? t + 1 : t, evalCurve(curve, t));
              }}
              title="재생 위치에 정점 추가 (그래프 빈 곳 더블클릭과 같음)"
            >
              + 정점
            </button>
            <button type="button" className={styles.sBtn} onClick={() => selected !== null && removeKey(selected)} disabled={selected === null || keys.length <= 1} title="선택한 정점 삭제 (Delete · 우클릭)">
              − 정점
            </button>
          </span>
        </div>
        {k ? (
          <>
            <Row label="Time (s)">
              <NumberBox value={k.t} step={0.01} onChange={(t) => setKey({ t: Math.max(0, t) })} />
              <span className={styles.unit}>Value ({unit})</span>
              <NumberBox value={k.v} step={0.1} onChange={(v) => setKey({ v })} />
            </Row>
            <Select<TangentMode> label="Tangent" value={k.mode} options={TANGENT_MODES} onChange={(mode) => setKey({ mode })} />
            <Row label={`In / Out (${unit}/s)`}>
              <NumberBox value={k.in} step={0.01} onChange={(v) => setKey({ in: v })} />
              <NumberBox value={k.out} step={0.01} onChange={(v) => setKey({ out: v })} />
            </Row>
          </>
        ) : (
          <p className={styles.help}>정점을 누르면 시간·값·기울기를 숫자로 고칠 수 있어요. 빈 곳 더블클릭 = 추가 · Delete/우클릭 = 삭제 · Ctrl+드래그 = 0.1초·{unit === "m" ? "0.05m" : "1°"} 단위.</p>
        )}
      </div>

      {/* 곡선 */}
      <div className={styles.section}>
        <div className={styles.secHead}>
          <span>{mulBoth ? `${allLabel} 곡선 (길이·배율 같이)` : `${AXIS_LABEL[axis]} 곡선`}</span>
          <label className={styles.stepUse} title={`켜면 「길이」·「시간 배율」이 ${allLabel} 곡선에 같은 비율로 적용됩니다`}>
            <input type="checkbox" checked={mulBoth} onChange={(e) => setMulBoth(e.target.checked)} />
            {allLabel} 같이
          </label>
        </div>
        <Select<WrapMode> label="반복" value={curve.wrap} options={WRAP_MODES} onChange={(wrap) => setCurve({ ...curve, wrap })} />
        <Row label="길이 (s)" hint="곡선 길이(첫 정점 ~ 끝 정점)를 이 값이 되도록 늘이거나 줄입니다 — 시간 배율과 같이 0초 기준이라, 첫 정점이 0초가 아니면 시작 시각도 같은 비율로 옮겨집니다. 「X·Y 같이」면 다른 곡선도 같은 비율로">
          <NumberBox value={r3(span.len)} step={0.1} onChange={(len) => len >= MIN_KEY_GAP && span.len > 0 && applyTimeMul(len / span.len)} />
          <span className={styles.unit}>{curve.wrap === "pingpong" ? `왕복 ${r3(span.len * 2)}s` : ""}</span>
        </Row>
        <Row label="시간 배율 (×)" hint="정점 시간을 n 배로 (0초 기준, 「X·Y 같이」면 두 곡선 모두) — 값(각도)은 그대로, 곡선 모양 그대로 가로로만 늘이거나 줄임. 되돌리려면 1/n 배">
          <NumberBox value={timeMul} step={0.1} onChange={(v) => setTimeMul(v > 0 ? v : timeMul)} />
          <button type="button" className={styles.sBtn} onClick={() => applyTimeMul(timeMul)} disabled={!(timeMul > 0)}>
            적용
          </button>
          <button type="button" className={styles.sBtn} onClick={() => applyTimeMul(0.5)} title="시간 × 0.5 (빠르게)">
            ×0.5
          </button>
          <button type="button" className={styles.sBtn} onClick={() => applyTimeMul(2)} title="시간 × 2 (느리게)">
            ×2
          </button>
        </Row>
        {mulMsg && <p className={mulMsg.startsWith("더") ? styles.warn : styles.help}>{mulMsg}</p>}
        <Row label={`전체 이동 (${unit})`} hint="곡선 모양은 그대로 모든 정점 값을 위아래로">
          <NumberBox value={unit === "m" ? shiftM : shift} step={unit === "m" ? 0.05 : 1} onChange={unit === "m" ? setShiftM : setShift} />
          <button type="button" className={styles.sBtn} onClick={() => setCurve(offsetValues(curve, -(unit === "m" ? shiftM : shift)))}>
            −
          </button>
          <button type="button" className={styles.sBtn} onClick={() => setCurve(offsetValues(curve, unit === "m" ? shiftM : shift))}>
            +
          </button>
        </Row>
      </div>

      {/* 계단 (부하 줄이기) — 곡선마다 「사용」 + 초당 횟수. 간격(ms)은 표시만 */}
      <div className={styles.section}>
        <div className={styles.secHead}>
          <span>계단 (부하 줄이기) · 곡선마다 따로</span>
        </div>
        {axes.map((ax) => {
          const st = curveStep(anim, ax);
          const c = curveOf(anim, ax);
          // 곡선 하나를 고치면 모든 곡선을 지금 값으로 적어 두고 예전 공통 값(stepMs)은 지운다
          const setStep = (patch: { stepOn?: boolean; stepRate?: number }) => {
            const a = animRef.current;
            const next: LightAnimation = { ...a };
            for (const k of axes) {
              const s = curveStep(a, k);
              next[k] = { ...curveOf(a, k), stepOn: s.on, stepRate: s.rate };
            }
            next[ax] = { ...curveOf(next, ax), ...patch };
            delete (next as { stepMs?: number }).stepMs;
            onChange(next);
          };
          return (
            <Row
              key={ax}
              label={AXIS_LABEL[ax]}
              hint="켜면 이 곡선은 1초에 정한 횟수만큼만 값이 바뀌고, 그때만 빛·그림자를 다시 계산해 화면을 다시 그립니다. 끄면 매 프레임 부드럽게"
            >
              <label className={styles.stepUse} style={{ color: colorOf(ax) }}>
                <input type="checkbox" checked={st.on} onChange={(e) => setStep({ stepOn: e.target.checked })} aria-label={`${AXIS_LABEL[ax]} 계단 사용`} />
                사용
              </label>
              <NumberBox value={st.rate} step={1} disabled={!st.on} onChange={(v) => setStep({ stepRate: Math.min(ANIM_STEP_RATE[1], Math.max(ANIM_STEP_RATE[0], Math.round(v))) })} />
              <span className={styles.unit}>
                {st.on ? `번/초 · 간격 ${r3(1000 / st.rate)} ms` : "매 프레임"}
                {!c.enabled ? " · 곡선 꺼짐" : ""}
              </span>
            </Row>
          );
        })}
        <Row label="다시 그리는 횟수" hint="켜진 곡선들을 합친 예상값 — 여러 곡선이 같은 순간에 바뀌면 한 번으로 셉니다">
          <span className={styles.unit}>{redraw === null ? "매 프레임 (계단을 안 쓰는 곡선이 있음)" : redraw === 0 ? "—" : `예상 초당 ${redraw}번`}</span>
        </Row>
        <Row label="실제 그린 횟수" hint="미리보기 엔진이 실제로 화면을 그린 횟수 (0.5초마다 갱신). 카메라를 돌리거나 작품이 바뀌는 동안은 그만큼 더 그립니다">
          <span ref={rateRef} className={styles.unit} aria-live="off">
            측정 중…
          </span>
        </Row>
        {redraw === null && axes.some((a) => curveOf(anim, a).enabled && curveStep(anim, a).on) && (
          <p className={styles.warn}>계단을 쓰지 않는 곡선이 있어 매 프레임 다시 그립니다 — 다른 곡선의 계단은 움직임 모양만 바꾸고 부하는 줄이지 않아요.</p>
        )}
        {stepSec > 0 && <p className={styles.help}>그래프의 가는 계단선이 지금 곡선({AXIS_LABEL[axis]})에 실제로 쓰이는 값입니다. 횟수가 적을수록 부하는 줄지만 빛·그림자가 끊겨 움직입니다 (카메라를 돌리는 동안은 평소처럼 매 프레임 그림).</p>}
      </div>

      {/* 프리셋 */}
      <div className={styles.section}>
        <div className={styles.secHead}>
          <span>함수 프리셋 → {presetId === "sun" ? "X · Y 곡선" : AXIS_LABEL[axis]}</span>
        </div>
        <Select<CurvePresetId> label="프리셋" value={presetId} options={presets.map((p) => [p.id, p.label])} onChange={pickPreset} />
        {presetId !== "sun" && presetId !== "range" && (
          <Row label={`중심 (${unit})`} hint="기본 = 지금 Transform 값">
            <NumberBox value={r3(center)} step={0.5} onChange={(v) => setParams((p) => ({ ...p, center: v }))} />
            {Number.isFinite(params.center) && (
              <button type="button" className={styles.sBtn} onClick={() => setParams((p) => ({ ...p, center: NaN }))} title="지금 Transform 각도로">
                ↺
              </button>
            )}
          </Row>
        )}
        {(presetId === "sin" || presetId === "cos" || presetId === "breath" || presetId === "sun") && (
          <Row label={presetId === "sun" ? "Y 폭 ± (°)" : `진폭 (${unit})`}>
            <NumberBox value={params.amplitude} step={unit === "m" ? 0.05 : 1} onChange={(v) => setParams((p) => ({ ...p, amplitude: v }))} />
          </Row>
        )}
        {presetId === "range" && (
          <Row label={`범위 (${unit})`} hint="첫 값 = 곡선의 처음, 둘째 값 = 끝. 첫 값 → 둘째 값으로 갔다가 역방향으로 되돌아옵니다 (큰 값~작은 값이면 내려가는 곡선)">
            <NumberBox value={rangeMin} step={unit === "m" ? 0.05 : 1} onChange={(v) => setParams((p) => ({ ...p, min: v, max: rangeMax }))} />
            <span className={styles.unit}>~</span>
            <NumberBox value={rangeMax} step={unit === "m" ? 0.05 : 1} onChange={(v) => setParams((p) => ({ ...p, min: rangeMin, max: v }))} />
          </Row>
        )}
        {presetId !== "hold" && (
          <Row label={presetId === "range" || presetId === "sun" ? "편도 시간 (s)" : "주기 (s)"}>
            <NumberBox value={params.period} step={1} onChange={(v) => setParams((p) => ({ ...p, period: Math.max(0.5, v) }))} />
          </Row>
        )}
        {presetId === "spin" && (
          <Select<"1" | "-1">
            label="방향"
            value={String(params.direction) as "1" | "-1"}
            options={[
              ["1", "+ (시계 반대, yaw 증가)"],
              ["-1", "− (yaw 감소)"],
            ]}
            onChange={(v) => setParams((p) => ({ ...p, direction: v === "1" ? 1 : -1 }))}
          />
        )}
        <p className={styles.help}>{presetInfo.hint}</p>
        <div className={styles.applyRow}>
          <button type="button" className="btn btn-sm" onClick={applyPreset}>
            {presetId === "sun" ? "두 곡선에 적용" : `${AXIS_LABEL[axis]} 에 적용`}
          </button>
        </div>
      </div>
    </div>
  );
}
