// 조명 스플라인 애니메이션 (Unity AnimationCurve 와 같은 방식)
//  - Directional: Rotation X(pitch) · Rotation Y(yaw)
//  - Point (히어로): Radius · Theta · Phi (작품 중심 구좌표)
//  - Spot (히어로): Radius · Theta · Phi + Rotation X · Y + Range
//  - 값은 절대값(도 · m) — 켜진 곡선이 Transform 의 값을 대신한다.
//  - 정점(key): 시간 t(초) · 값 v(도) · 들어오는/나가는 기울기 in/out(도/초) · 기울기 모드
//  - 구간 사이는 3차 Hermite (Unity 와 같은 식). Constant 는 다음 정점까지 값을 유지(계단)
//  - 반복: Loop(처음부터 다시) · Ping-Pong(정방향으로 갔다가 역방향으로) · Once(끝 값 유지)
// settings.ts 와 presets.ts 가 이 모듈을 쓰므로 여기서는 다른 장면 모듈을 import 하지 않는다.

export type TangentMode = "auto" | "free" | "broken" | "linear" | "constant";
export type WrapMode = "loop" | "pingpong" | "once";

export const TANGENT_MODES: [TangentMode, string][] = [
  ["auto", "Auto (자동으로 부드럽게)"],
  ["free", "Free (양쪽 같이)"],
  ["broken", "Broken (양쪽 따로)"],
  ["linear", "Linear (직선)"],
  ["constant", "Constant (계단)"],
];
export const WRAP_MODES: [WrapMode, string][] = [
  ["loop", "Loop (처음부터 다시)"],
  ["pingpong", "Ping-Pong (갔다가 되돌아옴)"],
  ["once", "Once (끝 값 유지)"],
];

export interface CurveKey {
  t: number;
  v: number;
  /** 들어오는 기울기 (도/초) */
  in: number;
  /** 나가는 기울기 (도/초) */
  out: number;
  mode: TangentMode;
}

export interface AnimCurve {
  /** 이 곡선 켜기. 끄면 Transform 의 회전값을 그대로 쓴다 */
  enabled: boolean;
  wrap: WrapMode;
  /** 시간 순 정렬, 최소 1개 */
  keys: CurveKey[];
  /**
   * 계단 (부하 줄이기): 켜면 이 곡선은 1초에 stepRate 번만 값이 바뀐다(계단 함수) → 그때만 빛·그림자·화면을 다시 그림.
   * 끄면 매 프레임 부드럽게. 둘 다 없으면 예전 공통 값(LightAnimation.stepMs)을 따른다 — curveStep()
   */
  stepOn?: boolean;
  /** 초당 횟수 (1 ~ 30, 정수). 계단 간격 = 1000 / stepRate ms */
  stepRate?: number;
}

export interface LightAnimation {
  enabled: boolean;
  /** Rotation X (pitch, 아래가 +) */
  x: AnimCurve;
  /** Rotation Y (yaw) */
  y: AnimCurve;
  /** Point · Spot: 구좌표 반지름 (m, 작품 중심 → 조명) */
  r?: AnimCurve;
  /** Point · Spot: θ — 기준 축(Point 는 작품 정면 축)에서 벌어진 각 (도, 원뿔면) */
  theta?: AnimCurve;
  /** Point · Spot: φ — 기준 축을 도는 각 (도, 반원. 0 = 위, 90 = 오른쪽) */
  phi?: AnimCurve;
  /** Spot: Spot Angle (도, 바깥 원뿔 전체 각. Inner 는 비율 유지) */
  angle?: AnimCurve;
  /**
   * (예전) X·Y 공통 계단 간격 (ms). 0·없음 = 계단 없음.
   * 지금은 곡선마다 stepOn·stepRate 로 정한다 — 곡선에 값이 없을 때만 이 값을 읽는다(편집하면 지움)
   */
  stepMs?: number;
}

/** 계단 초당 횟수 범위 */
export const ANIM_STEP_RATE: [number, number] = [1, 30];
const DEFAULT_STEP_RATE = 10;

const clampRate = (r: number) => Math.min(ANIM_STEP_RATE[1], Math.max(ANIM_STEP_RATE[0], Math.round(r)));

/** 곡선 하나의 계단: 사용 여부 · 초당 횟수 · 간격(초, 사용 안 하면 0) */
export function curveStep(a: LightAnimation, axis: CurveAxis): { on: boolean; rate: number; sec: number } {
  const c = curveOf(a, axis);
  let on: boolean;
  let rate: number;
  if (c.stepOn !== undefined || c.stepRate !== undefined) {
    on = !!c.stepOn;
    rate = clampRate(Number(c.stepRate) || DEFAULT_STEP_RATE);
  } else {
    // 예전 공통 간격(ms) → 초당 횟수 (100ms = 10번)
    const ms = Number(a.stepMs);
    on = Number.isFinite(ms) && ms > 0;
    rate = on ? clampRate(1000 / ms) : DEFAULT_STEP_RATE;
  }
  return { on, rate, sec: on ? 1 / rate : 0 };
}

/**
 * 켜진 곡선들을 합친 「초당 다시 그리는 횟수」 — 계단을 안 쓰는 곡선이 하나라도 있으면 null(매 프레임).
 * X 와 Y 가 같은 순간에 바뀌는 때는 한 번으로 센다: rx + ry − gcd(rx, ry)
 */
export function animRedrawRate(a: LightAnimation, axes: readonly CurveAxis[] = ["x", "y"]): number | null {
  const rates: number[] = [];
  for (const axis of axes) {
    const c = curveOf(a, axis);
    if (!c.enabled || !c.keys.length) continue;
    const s = curveStep(a, axis);
    if (!s.on) return null;
    rates.push(s.rate);
  }
  if (rates.length === 0) return 0;
  // 1초 안에서 값이 바뀌는 서로 다른 순간 (i / rate) 의 수 — 같은 순간에 바뀌는 곡선은 한 번으로 센다
  const at = new Set<string>();
  for (const r of new Set(rates)) for (let i = 0; i < r; i++) at.add((i / r).toFixed(9));
  return at.size;
}

/** 계단 함수: 시간 → 그 계단의 시작 시각 (step 0 이면 그대로) */
export function quantizeTime(time: number, step: number): number {
  return step > 0 ? Math.floor(time / step + 1e-9) * step : time;
}

export type CurveAxis = "x" | "y" | "r" | "theta" | "phi" | "angle";
export type AnimLightKind = "directional" | "point" | "spot";

/** 조명 종류마다 쓰는 곡선 */
export const ANIM_AXES: Record<AnimLightKind, readonly CurveAxis[]> = {
  directional: ["x", "y"],
  point: ["r", "theta", "phi"],
  spot: ["r", "theta", "phi", "x", "y", "angle"],
};

/** 없는 곡선(예전 저장값)은 꺼진 정지 곡선 */
const EMPTY_CURVE: AnimCurve = { enabled: false, wrap: "loop", keys: [{ t: 0, v: 0, in: 0, out: 0, mode: "auto" }] };
export function curveOf(a: LightAnimation, axis: CurveAxis): AnimCurve {
  return a[axis] ?? EMPTY_CURVE;
}

const EPS = 1e-6;
/** 정점 사이 최소 간격 (초) */
export const MIN_KEY_GAP = 0.02;

export function key(t: number, v: number, mode: TangentMode = "auto", slope = 0): CurveKey {
  return { t, v, in: slope, out: slope, mode };
}

/** 곡선 시작·끝 시각과 길이 */
export function curveSpan(c: AnimCurve): { t0: number; t1: number; len: number } {
  const k = c.keys;
  if (!k.length) return { t0: 0, t1: 0, len: 0 };
  const t0 = k[0].t;
  const t1 = k[k.length - 1].t;
  return { t0, t1, len: Math.max(0, t1 - t0) };
}

/** 전체 시간 → 곡선 안 시간 (반복 방식 적용) */
export function localTime(c: AnimCurve, time: number): number {
  const { t0, t1, len } = curveSpan(c);
  if (len < EPS) return t0;
  const rel = time - t0;
  if (c.wrap === "once") return Math.min(t1, Math.max(t0, time));
  if (c.wrap === "pingpong") {
    const m = ((rel % (2 * len)) + 2 * len) % (2 * len);
    return t0 + (m <= len ? m : 2 * len - m);
  }
  return t0 + (((rel % len) + len) % len);
}

/** 곡선 값 (곡선 안 시간 t) */
export function evalAt(c: AnimCurve, t: number): number {
  const k = c.keys;
  if (!k.length) return 0;
  if (t <= k[0].t) return k[0].v;
  const last = k[k.length - 1];
  if (t >= last.t) return last.v;
  // 이분 탐색
  let lo = 0;
  let hi = k.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (k[mid].t <= t) lo = mid;
    else hi = mid;
  }
  return segmentValue(k[lo], k[hi], t);
}

function segmentValue(a: CurveKey, b: CurveKey, t: number): number {
  if (a.mode === "constant") return a.v;
  const dt = b.t - a.t;
  if (dt < EPS) return b.v;
  const s = (t - a.t) / dt;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return h00 * a.v + h10 * dt * a.out + h01 * b.v + h11 * dt * b.in;
}

/** 전체 시간의 곡선 값 */
export function evalCurve(c: AnimCurve, time: number): number {
  return evalAt(c, localTime(c, time));
}

/** 애니메이션이 실제로 값을 바꾸는가 (kind 를 주면 그 종류가 쓰는 곡선만 본다) */
export function animActive(a: LightAnimation | undefined, kind: AnimLightKind = "directional"): boolean {
  return (
    !!a &&
    a.enabled &&
    ANIM_AXES[kind].some((ax) => {
      const c = curveOf(a, ax);
      return c.enabled && c.keys.length > 0;
    })
  );
}

/** 시간 time 의 곡선 값. 꺼진 곡선은 base 값 (계단을 쓰는 곡선은 그 계단의 시작 시각 값) */
export function animatedValue(a: LightAnimation, axis: CurveAxis, base: number, time: number): number {
  const c = curveOf(a, axis);
  return c.enabled && c.keys.length ? evalCurve(c, quantizeTime(time, curveStep(a, axis).sec)) : base;
}

/** 시간 time 의 회전 (도). 꺼진 곡선 축은 base 값. 계단을 쓰는 곡선은 그 곡선 계단의 시작 시각 값 */
export function animatedRotation(a: LightAnimation, base: { x: number; y: number }, time: number): { x: number; y: number } {
  return {
    x: a.x.enabled && a.x.keys.length ? evalCurve(a.x, quantizeTime(time, curveStep(a, "x").sec)) : base.x,
    y: a.y.enabled && a.y.keys.length ? evalCurve(a.y, quantizeTime(time, curveStep(a, "y").sec)) : base.y,
  };
}

// ── 기울기 자동 계산 (Auto · Linear) ─────────────────────────────
/**
 * Auto: 양옆 정점을 잇는 기울기(Catmull-Rom). 이웃보다 높거나 낮은 정점(꼭대기·바닥)과 양 끝은 평평하게,
 *       구간 밖으로 튀어나가지 않게 제한(Unity ClampedAuto 와 비슷) → 범위 왕복이 지정한 각도를 넘지 않는다.
 * Linear: 들어오는 쪽 = 앞 정점까지 직선, 나가는 쪽 = 다음 정점까지 직선.
 * Constant 의 들어오는 쪽도 직선 기울기(나가는 쪽은 계단이라 쓰지 않음).
 */
export function recomputeTangents(keys: CurveKey[]): CurveKey[] {
  const n = keys.length;
  return keys.map((k, i) => {
    const p = keys[i - 1];
    const q = keys[i + 1];
    const slopePrev = p ? (k.v - p.v) / Math.max(EPS, k.t - p.t) : 0;
    const slopeNext = q ? (q.v - k.v) / Math.max(EPS, q.t - k.t) : 0;
    if (k.mode === "linear") return { ...k, in: p ? slopePrev : slopeNext, out: q ? slopeNext : slopePrev };
    if (k.mode === "constant") return { ...k, in: p ? slopePrev : 0, out: 0 };
    if (k.mode !== "auto") return k;
    if (!p || !q || n < 3) return { ...k, in: 0, out: 0 };
    // 꼭대기·바닥이면 평평하게
    if ((k.v - p.v) * (q.v - k.v) <= 0) return { ...k, in: 0, out: 0 };
    let m = (q.v - p.v) / Math.max(EPS, q.t - p.t);
    // 넘침 방지: 양쪽 직선 기울기의 3배를 넘지 않게 (Fritsch–Carlson 단조 조건)
    const lim = 3 * Math.min(Math.abs(slopePrev), Math.abs(slopeNext));
    m = Math.sign(m) * Math.min(Math.abs(m), lim);
    return { ...k, in: m, out: m };
  });
}

/** 정렬 + 최소 간격 + 기울기 재계산 */
export function normalizeKeys(keys: CurveKey[]): CurveKey[] {
  const sorted = keys.slice().sort((a, b) => a.t - b.t);
  return recomputeTangents(sorted);
}

// ── 편집 도우미 ──────────────────────────────────────────────
/**
 * 시간 n 배 (0초 기준): 정점 시간 t → t × n, 값은 그대로, 기울기(도/초)는 ÷ n → 곡선 모양 그대로 가로로만 늘이거나 줄임.
 * n 이 양수가 아니거나 정점 사이가 최소 간격(MIN_KEY_GAP)보다 좁아지면 null
 */
export function scaleTime(c: AnimCurve, n: number): AnimCurve | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  const ks = c.keys.slice().sort((a, b) => a.t - b.t);
  for (let i = 1; i < ks.length; i++) if ((ks[i].t - ks[i - 1].t) * n < MIN_KEY_GAP - EPS) return null;
  return { ...c, keys: normalizeKeys(ks.map((k) => ({ ...k, t: k.t * n, in: k.in / n, out: k.out / n }))) };
}

/** 모든 정점 값을 d 만큼 옮긴다 (곡선 모양 그대로 위아래로) */
export function offsetValues(c: AnimCurve, d: number): AnimCurve {
  return { ...c, keys: c.keys.map((k) => ({ ...k, v: k.v + d })) };
}

// ── 함수 프리셋 ──────────────────────────────────────────────
export type CurvePresetId = "sin" | "cos" | "range" | "spin" | "breath" | "sun" | "hold";

export interface CurvePresetParams {
  /** 중심 각도 (기본: 지금 Transform 값) */
  center: number;
  /** 진폭 (도) — sin · cos · 숨쉬기 */
  amplitude: number;
  /** 주기 / 길이 (초) */
  period: number;
  /** 범위 왕복: 시작 각도(첫 키) · 끝 각도(마지막 키). 시작 > 끝이면 내려가는 곡선 */
  min: number;
  max: number;
  /** 한 바퀴 회전: 방향 (+1 / -1) */
  direction: 1 | -1;
}

export const CURVE_PRESETS: { id: CurvePresetId; label: string; hint: string }[] = [
  { id: "sin", label: "sin", hint: "중심에서 시작해 +진폭 → 중심 → −진폭 → 중심 (한 주기 반복)" },
  { id: "cos", label: "cos", hint: "+진폭에서 시작하는 sin (위상 90°)" },
  { id: "range", label: "범위 왕복", hint: "시작°~끝° 사이를 정방향으로 갔다가 역방향으로 되돌아옴. 첫 값이 곡선의 처음, 둘째 값이 끝 (큰 값~작은 값이면 내려가는 곡선). 끝에서 천천히 멈췄다 돌아섭니다 (Ping-Pong)" },
  { id: "spin", label: "한 바퀴 회전", hint: "주기마다 360° 일정한 속도로 회전 (이전 Auto Rotate)" },
  { id: "breath", label: "숨쉬기", hint: "±진폭(기본 3°)의 느린 흔들림 — 그림자가 살짝 살아 움직이는 정도" },
  { id: "sun", label: "해돋이 → 해질녘", hint: "Y 는 작품 정면(0°) 기준 −폭 → +폭으로 하늘을 가로지르고(최대 ±84°), X 는 15° → 60° → 15°(낮게 → 높게 → 낮게). 끝나면 되돌아옴 (두 곡선 모두 만듦)" },
  { id: "hold", label: "정지", hint: "중심 각도에 고정된 정점 하나" },
];

/** 4분의 1 주기마다 정점 + 정확한 미분 기울기 → sin 과 거의 같은 곡선 (오차 0.2% 이하) */
function sineKeys(center: number, amp: number, period: number, phase: number): CurveKey[] {
  const keys: CurveKey[] = [];
  const w = (2 * Math.PI) / period;
  for (let i = 0; i <= 8; i++) {
    const t = (period * i) / 8;
    const a = w * t + phase;
    const slope = amp * w * Math.cos(a);
    keys.push({ t, v: center + amp * Math.sin(a), in: slope, out: slope, mode: "free" });
  }
  return keys;
}

const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
const tidy = (keys: CurveKey[]) => keys.map((k) => ({ ...k, t: round(k.t), v: round(k.v), in: round(k.in, 4), out: round(k.out, 4) }));

/** 프리셋 → 곡선 (축 하나). 해돋이는 makeSunPreset 로 두 축을 함께 만든다 */
export function makePreset(id: CurvePresetId, p: CurvePresetParams): AnimCurve {
  const period = Math.max(0.5, p.period);
  switch (id) {
    case "sin":
      return { enabled: true, wrap: "loop", keys: tidy(sineKeys(p.center, p.amplitude, period, 0)) };
    case "cos":
      return { enabled: true, wrap: "loop", keys: tidy(sineKeys(p.center, p.amplitude, period, Math.PI / 2)) };
    case "breath":
      return { enabled: true, wrap: "loop", keys: tidy(sineKeys(p.center, p.amplitude, period, 0)) };
    case "range":
      // 첫 값 → 곡선 첫 키, 둘째 값 → 마지막 키 (큰 값 ~ 작은 값이면 내려가는 곡선)
      return { enabled: true, wrap: "pingpong", keys: tidy([key(0, p.min, "auto"), key(period, p.max, "auto")]) };
    case "spin":
      return {
        enabled: true,
        wrap: "loop",
        keys: tidy(normalizeKeys([key(0, p.center, "linear"), key(period, p.center + 360 * p.direction, "linear")])),
      };
    case "sun":
      return makeSunPreset(p).y;
    case "hold":
    default:
      return { enabled: true, wrap: "loop", keys: [key(0, round(p.center))] };
  }
}

/**
 * 해돋이 → 해질녘: Y 는 center−amp → center+amp, X(고도) 는 낮게 → 높게 → 낮게.
 * 빛이 수평에 가까워지는 낮은 쪽은 x 15°(그림자 길게), 한낮은 x 60°. 끝에서 역방향으로 되돌아온다.
 */
export function makeSunPreset(p: CurvePresetParams): { x: AnimCurve; y: AnimCurve } {
  const period = Math.max(1, p.period);
  return {
    y: { enabled: true, wrap: "pingpong", keys: tidy(normalizeKeys([key(0, p.center - p.amplitude, "auto"), key(period, p.center + p.amplitude, "auto")])) },
    x: {
      enabled: true,
      wrap: "pingpong",
      keys: tidy(normalizeKeys([key(0, 15, "auto"), key(period / 2, 60, "auto"), key(period, 15, "auto")])),
    },
  };
}

// ── 기본값 · 변환 ────────────────────────────────────────────
/**
 * 조명 기본 애니메이션 (꺼짐). 켜면 Y 가 지금 각도 −32° ~ +8° 를 24초에 걸쳐 천천히 왕복.
 * Y 가 ±90° 를 넘으면 빛이 벽 뒤에서 들어와 작품 앞면이 어두워지므로 기본 범위는 그 안쪽 (72° → 40°~80°)
 */
export function defaultAnimation(rot: { x: number; y: number }): LightAnimation {
  const lo = Math.max(-84, rot.y - 32);
  const hi = Math.min(84, rot.y + 8);
  return {
    enabled: false,
    x: { enabled: false, wrap: "loop", keys: [key(0, rot.x)] },
    y: makePreset("range", { center: rot.y, amplitude: 20, period: 24, min: Math.min(lo, hi), max: Math.max(lo, hi), direction: 1 }),
  };
}

/** 지금 값에 고정된 곡선 (꺼짐) */
export function holdCurve(v: number): AnimCurve {
  return { enabled: false, wrap: "loop", keys: [key(0, round(v))] };
}

/**
 * Point · Spot 기본 애니메이션 (꺼짐). 켜면 φ 가 지금 값 ±30° 를 20초에 걸쳐 천천히 왕복.
 * 나머지 곡선은 지금 값에 고정(꺼짐) — 켜고 편집하면 된다.
 */
export function defaultOrbitAnimation(
  kind: "point" | "spot",
  o: { radius: number; theta: number; phi: number },
  rot: { x: number; y: number },
  spotAngle: number,
): LightAnimation {
  const hold = holdCurve;
  const a: LightAnimation = {
    enabled: false,
    x: hold(rot.x),
    y: hold(rot.y),
    r: hold(o.radius),
    theta: hold(o.theta),
    phi: makePreset("range", { center: o.phi, amplitude: 30, period: 20, min: o.phi - 30, max: o.phi + 30, direction: 1 }),
  };
  if (kind === "spot") a.angle = hold(spotAngle);
  return a;
}

/** Y 곡선이 작품 뒤쪽(±88° 밖)으로 넘어가는 구간이 있는가 — 편집기 경고용 */
export function yawBehindWall(c: AnimCurve): boolean {
  if (!c.enabled || !c.keys.length) return false;
  const { t0, len } = curveSpan(c);
  for (let i = 0; i <= 200; i++) {
    const v = evalAt(c, t0 + (len * i) / 200);
    const w = ((((v + 180) % 360) + 360) % 360) - 180;
    if (Math.abs(w) > 88) return true;
  }
  return false;
}

/**
 * 예전 저장값(Auto Rotate 도/초) → 애니메이션. 0 이 아니면 같은 속도의 한 바퀴 회전 곡선(켜짐)으로,
 * 0 이면 기본 애니메이션(꺼짐). autoRotate 항목은 지운다.
 */
export function migrateLightAnimation<L extends { kind: string; rotation: { x: number; y: number }; animation?: LightAnimation }>(l: L): L {
  const { autoRotate, ...rest } = l as L & { autoRotate?: number };
  if (l.kind !== "directional") return rest as L;
  const spinning = !!autoRotate && Math.abs(autoRotate) > 0.01;
  if (rest.animation && !spinning) return rest as L;
  const anim = rest.animation ? { ...rest.animation } : defaultAnimation(l.rotation);
  if (spinning) {
    anim.enabled = true;
    anim.y = makePreset("spin", {
      center: l.rotation.y,
      amplitude: 0,
      period: 360 / Math.abs(autoRotate),
      min: 0,
      max: 0,
      direction: autoRotate > 0 ? 1 : -1,
    });
  }
  return { ...rest, animation: anim } as L;
}
