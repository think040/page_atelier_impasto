// Unity.Mathematics 스타일 타입 (CPU 쪽). 행렬은 열우선 Float32Array(16).
export type float2 = [number, number];
export type float3 = [number, number, number];
export type float4 = [number, number, number, number];
/** (x, y, z, w) */
export type quaternion = [number, number, number, number];
export type float4x4 = Float32Array;
/**
 * 듀얼 쿼터니언 q = real + ε·dual (<참고_dq> UtilityCS.hlsl 의 DualQuaternion).
 * 강체 변환 x ↦ R(real)·x + t,  dual = ½ (t,0) ⊗ real
 */
export interface dualquaternion {
  real: quaternion;
  dual: quaternion;
}
/** 스크류 파라미터: 회전각 o, 축 방향 이동 d, 축 방향 l(단위), 축의 모멘트 m (축 위의 점 = cross(l, m)) */
export interface screw {
  o: number;
  d: number;
  l: float3;
  m: float3;
}

export const DEG = Math.PI / 180;

export function float4x4Identity(): float4x4 {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export const quaternionIdentity = (): quaternion => [0, 0, 0, 1];
export const dualquaternionIdentity = (): dualquaternion => ({ real: [0, 0, 0, 1], dual: [0, 0, 0, 0] });

// ── float3 스칼라 연산 ──
// 숫자 3~4개짜리 덧셈·내적은 JS↔wasm 호출 비용이 계산보다 크므로 TS 로 둔다.
// 행렬·쿼터니언·배치 연산은 wasm SIMD(src/math/wasm.ts)를 사용한다.
export const f3 = {
  add: (a: float3, b: float3): float3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: float3, b: float3): float3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a: float3, s: number): float3 => [a[0] * s, a[1] * s, a[2] * s],
  mul: (a: float3, b: float3): float3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]],
  dot: (a: float3, b: float3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: float3, b: float3): float3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  length: (a: float3) => Math.hypot(a[0], a[1], a[2]),
  distance: (a: float3, b: float3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  normalize: (a: float3): float3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a: float3, b: float3, t: number): float3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ],
  clamp: (a: float3, lo: float3, hi: float3): float3 => [
    Math.min(hi[0], Math.max(lo[0], a[0])),
    Math.min(hi[1], Math.max(lo[1], a[1])),
    Math.min(hi[2], Math.max(lo[2], a[2])),
  ],
};

export const saturate = (x: number) => Math.min(1, Math.max(0, x));
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const smoothstep = (a: number, b: number, x: number) => {
  const t = saturate((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
