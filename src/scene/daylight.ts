// 홈 「빛」 섹션: 시각(10:00 ~ 19:00) → 그림을 비추는 빛
//  - 오전: 왼쪽 창가에서 낮고 비스듬히 들어오는 흰 빛 → 결마다 그림자가 길게 선다
//  - 오후 3시: 높고 고르게 퍼진 빛 → 그림자가 짧고 색이 가장 또렷하다
//  - 저녁 7시: 오른쪽 낮은 조명의 따뜻한 빛 → 색이 깊게 가라앉는다
//  방향은 그림 면 기준: 방위각(그림 면 안에서 +x 에서 +y 쪽으로 잰 각, 빛이 오는 쪽) · 고도(그림 면에서 들린 각)

export const DAY_START = 10 * 60;
export const DAY_END = 19 * 60;

interface Key {
  min: number;
  az: number; // deg
  elev: number; // deg
  color: [number, number, number];
  intensity: number;
  ambient: [number, number, number];
  grad: number;
  exposure: number;
}

const KEYS: Key[] = [
  { min: 10 * 60, az: 162, elev: 17, color: [1.0, 0.97, 0.93], intensity: 3.0, ambient: [0.15, 0.165, 0.19], grad: 0.55, exposure: 1.0 },
  { min: 12 * 60 + 30, az: 128, elev: 36, color: [1.0, 0.97, 0.91], intensity: 2.1, ambient: [0.18, 0.18, 0.19], grad: 0.4, exposure: 1.0 },
  { min: 15 * 60, az: 88, elev: 58, color: [1.0, 0.96, 0.88], intensity: 1.45, ambient: [0.2, 0.195, 0.185], grad: 0.22, exposure: 1.0 },
  { min: 17 * 60, az: 42, elev: 31, color: [1.0, 0.8, 0.6], intensity: 1.7, ambient: [0.12, 0.1, 0.09], grad: 0.45, exposure: 1.0 },
  { min: 19 * 60, az: 18, elev: 22, color: [1.0, 0.62, 0.36], intensity: 1.3, ambient: [0.06, 0.048, 0.044], grad: 0.6, exposure: 1.0 },
];

export interface Daylight {
  /** 빛을 향하는 방향 (그림 면 로컬: x 오른쪽, y 위, z 관람자 쪽) */
  dir: [number, number, number];
  /** 직사광 색 × 세기 (선형) */
  radiance: [number, number, number];
  ambient: [number, number, number];
  /** 빛이 들어오는 쪽 (uv 기준, y 아래) */
  gradDir: [number, number];
  grad: number;
  exposure: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

export function clampMinute(m: number): number {
  return Math.min(DAY_END, Math.max(DAY_START, m));
}

export function daylightAt(minute: number): Daylight {
  const m = clampMinute(minute);
  let i = 0;
  while (i < KEYS.length - 2 && m > KEYS[i + 1].min) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const raw = (m - a.min) / (b.min - a.min);
  const t = raw * raw * (3 - 2 * raw); // 구간마다 부드럽게 (smoothstep)
  const az = (lerp(a.az, b.az, t) * Math.PI) / 180;
  const el = (lerp(a.elev, b.elev, t) * Math.PI) / 180;
  const ce = Math.cos(el);
  const dir: [number, number, number] = [Math.cos(az) * ce, Math.sin(az) * ce, Math.sin(el)];
  const k = lerp(a.intensity, b.intensity, t);
  const c = lerp3(a.color, b.color, t);
  return {
    dir,
    radiance: [c[0] * k, c[1] * k, c[2] * k],
    ambient: lerp3(a.ambient, b.ambient, t),
    // 그림 면 위 = uv 위쪽(-y)
    gradDir: [Math.cos(az), -Math.sin(az)],
    grad: lerp(a.grad, b.grad, t),
    exposure: lerp(a.exposure, b.exposure, t),
  };
}

/** 「오전 10:00」 */
export function formatMinute(minute: number): string {
  const m = Math.round(clampMinute(minute));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  const ampm = h < 12 ? "오전" : "오후";
  const h12 = h > 12 ? h - 12 : h;
  return `${ampm} ${h12}:${String(mm).padStart(2, "0")}`;
}
