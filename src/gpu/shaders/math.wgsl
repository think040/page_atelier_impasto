// ─────────────────────────────────────────────────────────────
// GPU 수학 라이브러리 — Unity.Mathematics 스타일 별칭과 함수
//  · 왼손 좌표계 (x right, y up, z forward), 열우선 행렬 (WGSL 기본과 동일)
//  · quaternion = vec4f (x, y, z, w), DualQuaternion = { real, dual } (<참고_dq> UtilityCS.hlsl 포팅)
// 모든 셰이더 앞에 가장 먼저 이어 붙인다.
// ─────────────────────────────────────────────────────────────

alias float2 = vec2f;
alias float3 = vec3f;
alias float4 = vec4f;
alias float2x2 = mat2x2f;
alias float3x3 = mat3x3f;
alias float4x4 = mat4x4f;
alias quaternion = vec4f;
alias int2 = vec2i;
alias uint2 = vec2u;

const PI: f32 = 3.14159265359;
const TAU: f32 = 6.28318530718;

fn saturate(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn saturate3(v: float3) -> float3 { return clamp(v, float3(0.0), float3(1.0)); }
fn lengthsq(v: float3) -> f32 { return dot(v, v); }
fn remap(x: f32, a: f32, b: f32, c: f32, d: f32) -> f32 { return c + (x - a) * (d - c) / (b - a); }
fn cmax(v: float3) -> f32 { return max(v.x, max(v.y, v.z)); }

// ── quaternion ──
fn quat_identity() -> quaternion { return quaternion(0.0, 0.0, 0.0, 1.0); }

fn quat_conjugate(q: quaternion) -> quaternion { return quaternion(-q.xyz, q.w); }

// a * b : b 를 먼저 적용한 뒤 a
fn quat_mul(a: quaternion, b: quaternion) -> quaternion {
  return quaternion(
    a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz),
    a.w * b.w - dot(a.xyz, b.xyz),
  );
}

// q 로 v 회전 (q 는 단위 쿼터니언)
fn quat_rotate(q: quaternion, v: float3) -> float3 {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

// Unity quaternion.EulerZXY(x, y, z) (= qy * qx * qz, 라디안)
fn quat_euler_zxy(e: float3) -> quaternion {
  let qx = quaternion(sin(e.x * 0.5), 0.0, 0.0, cos(e.x * 0.5));
  let qy = quaternion(0.0, sin(e.y * 0.5), 0.0, cos(e.y * 0.5));
  let qz = quaternion(0.0, 0.0, sin(e.z * 0.5), cos(e.z * 0.5));
  return quat_mul(qy, quat_mul(qx, qz));
}

// 역변환: 쿼터니언 → EulerZXY 각 (wasm quat_to_euler_zxy 와 같은 분기)
fn quat_to_euler_zxy(q: quaternion) -> float3 {
  let sx = clamp(2.0 * (q.w * q.x - q.y * q.z), -1.0, 1.0);
  let ex = atan2(sx, sqrt(max(0.0, 1.0 - sx * sx)));
  if (abs(sx) < 0.99999) {
    return float3(
      ex,
      atan2(2.0 * (q.x * q.z + q.w * q.y), 1.0 - 2.0 * (q.x * q.x + q.y * q.y)),
      atan2(2.0 * (q.x * q.y + q.w * q.z), 1.0 - 2.0 * (q.x * q.x + q.z * q.z)),
    );
  }
  return float3(ex, atan2(2.0 * (q.w * q.y - q.x * q.z), 1.0 - 2.0 * (q.y * q.y + q.z * q.z)), 0.0);
}

fn quat_axis_angle(axis: float3, angle: f32) -> quaternion {
  return quaternion(axis * sin(angle * 0.5), cos(angle * 0.5));
}

fn quat_slerp(a: quaternion, b0: quaternion, t: f32) -> quaternion {
  var b = b0;
  var d = dot(a, b);
  if (d < 0.0) { b = -b; d = -d; }
  if (d > 0.9995) { return normalize(mix(a, b, t)); }
  let th = acos(d);
  let s = sin(th);
  return normalize(a * (sin((1.0 - t) * th) / s) + b * (sin(t * th) / s));
}

fn float3x3_from_quat(q: quaternion) -> float3x3 {
  let x = q.x; let y = q.y; let z = q.z; let w = q.w;
  return float3x3(
    float3(1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y + w * z), 2.0 * (x * z - w * y)),
    float3(2.0 * (x * y - w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z + w * x)),
    float3(2.0 * (x * z + w * y), 2.0 * (y * z - w * x), 1.0 - 2.0 * (x * x + y * y)),
  );
}

// 회전 행렬(정규 직교, 열우선) → 쿼터니언 (Shepperd) — <참고_dq> Quaternion::fromMat
//  HLSL 원본은 행 벡터 규약이라 그 '행'이 여기의 '열'이다. wasm 의 quat_from_mat3 와 같은 분기
fn quat_from_mat3(m: float3x3) -> quaternion {
  // mRC = 행 R, 열 C = m[C][R]
  let m00 = m[0].x; let m10 = m[0].y; let m20 = m[0].z;
  let m01 = m[1].x; let m11 = m[1].y; let m21 = m[1].z;
  let m02 = m[2].x; let m12 = m[2].y; let m22 = m[2].z;
  let tr = m00 + m11 + m22;
  if (tr > 0.0) {
    let s = 0.5 / sqrt(tr + 1.0);
    return quaternion((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
  }
  if (m00 > m11 && m00 > m22) {
    let s = 2.0 * sqrt(1.0 + m00 - m11 - m22);
    return quaternion(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
  }
  if (m11 > m22) {
    let s = 2.0 * sqrt(1.0 + m11 - m00 - m22);
    return quaternion((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
  }
  let s = 2.0 * sqrt(1.0 + m22 - m00 - m11);
  return quaternion((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
}

// ── float4x4 ──
fn float4x4_trs(t: float3, q: quaternion, s: float3) -> float4x4 {
  let r = float3x3_from_quat(q);
  return float4x4(
    float4(r[0] * s.x, 0.0),
    float4(r[1] * s.y, 0.0),
    float4(r[2] * s.z, 0.0),
    float4(t, 1.0),
  );
}

fn mul_point(m: float4x4, p: float3) -> float3 { return (m * float4(p, 1.0)).xyz; }
fn mul_dir(m: float4x4, d: float3) -> float3 { return (m * float4(d, 0.0)).xyz; }

// 동차 좌표 투영 후 NDC
fn project(m: float4x4, p: float3) -> float3 {
  let c = m * float4(p, 1.0);
  return c.xyz / c.w;
}

// ── 비트 기반 유한성 검사 (fast-math 에서도 동작) ──
fn finite3(v: float3) -> bool {
  return all((bitcast<vec3u>(v) & vec3u(0x7f800000u)) != vec3u(0x7f800000u));
}

// ── dual quaternion ──────────────────────────────────────────
// <참고_dq> UtilityCS.hlsl 의 DualQuaternion 포팅 (CPU 쪽 wasm/math.wat 의 dq_* 와 같은 계산)
//  q = real + ε·dual,  강체 변환 x ↦ R(real)·x + t,  dual = ½ (t,0) ⊗ real
//  곱셈은 프로젝트 규약 dq_mul(a, b) = a∘b (b 를 먼저 적용) — HLSL DualQuaternion::mul(b, a) 와 같은 결과
struct DualQuaternion {
  real: quaternion,
  dual: quaternion,
}

/** 스크류 파라미터: 회전각 o, 축 방향 이동 d, 축 방향 l(단위), 축의 모멘트 m (축 위의 점 = cross(l, m)) */
struct Screw {
  o: f32,
  d: f32,
  l: float3,
  m: float3,
}

// GPU 의 sin/atan2 근사는 아주 작은 각에서 상대 오차가 커진다. 회전이 작을수록 스크류 축의 모멘트 m 이 1/sin(o/2) 로
// 커지므로(축이 멀리 있음) 작은 각은 테일러 급수로 계산해 상대 정밀도를 지킨다. (wasm 은 JS Math 라 필요 없음)
fn dq_sin(x: f32) -> f32 {
  if (abs(x) < 0.02) { let x2 = x * x; return x * (1.0 - x2 / 6.0 * (1.0 - x2 / 20.0)); }
  return sin(x);
}
fn dq_atan2(y: f32, x: f32) -> f32 {
  if (x > 0.0 && abs(y) < 0.02 * x) { let r = y / x; let r2 = r * r; return r * (1.0 - r2 * (1.0 / 3.0 - r2 / 5.0)); }
  return atan2(y, x);
}

fn dq_identity() -> DualQuaternion { return DualQuaternion(quat_identity(), quaternion(0.0)); }

// <참고_dq> set
fn dq_set(real: quaternion, dual: quaternion) -> DualQuaternion { return DualQuaternion(real, dual); }

// <참고_dq> fromRigidParam(float4 r, float3 t)
fn dq_from_rt(r: quaternion, t: float3) -> DualQuaternion {
  return DualQuaternion(r, 0.5 * quat_mul(quaternion(t, 0.0), r));
}

// <참고_dq> fromRigidParam(float3x3 R, float3 t)
fn dq_from_mat3(m: float3x3, t: float3) -> DualQuaternion { return dq_from_rt(quat_from_mat3(m), t); }

// <참고_dq> fromRigidParam(float4x4 M) — 열우선 강체 행렬 (스케일 없음)
fn dq_from_mat4(m: float4x4) -> DualQuaternion {
  return dq_from_mat3(float3x3(m[0].xyz, m[1].xyz, m[2].xyz), m[3].xyz);
}

// <참고_dq> toRigidParam: 회전 / 이동 / 행렬
fn dq_rotation(q: DualQuaternion) -> quaternion { return q.real; }
fn dq_translation(q: DualQuaternion) -> float3 { return 2.0 * quat_mul(q.dual, quat_conjugate(q.real)).xyz; }
fn dq_to_mat3(q: DualQuaternion) -> float3x3 { return float3x3_from_quat(q.real); }
fn dq_to_mat4(q: DualQuaternion) -> float4x4 {
  let r = float3x3_from_quat(q.real);
  return float4x4(float4(r[0], 0.0), float4(r[1], 0.0), float4(r[2], 0.0), float4(dq_translation(q), 1.0));
}

// <참고_dq> conjugate0 — 쿼터니언 켤레 (단위 DQ 의 역변환)
fn dq_conjugate0(q: DualQuaternion) -> DualQuaternion {
  return DualQuaternion(quat_conjugate(q.real), quat_conjugate(q.dual));
}

// <참고_dq> conjugate1 — 쿼터니언 켤레 + 듀얼 수 켤레
fn dq_conjugate1(q: DualQuaternion) -> DualQuaternion {
  return DualQuaternion(quat_conjugate(q.real), quaternion(q.dual.xyz, -q.dual.w));
}

// <참고_dq> mul(b, a) → dq_mul(a, b) : b 를 먼저 적용한 뒤 a
fn dq_mul(a: DualQuaternion, b: DualQuaternion) -> DualQuaternion {
  return DualQuaternion(quat_mul(a.real, b.real), quat_mul(a.real, b.dual) + quat_mul(a.dual, b.real));
}

// <참고_dq> transform(v, q) — 점 변환 R·v + t
fn dq_transform(q: DualQuaternion, v: float3) -> float3 { return quat_rotate(q.real, v) + dq_translation(q); }

// <참고_dq> smul
fn dq_scale(q: DualQuaternion, s: f32) -> DualQuaternion { return DualQuaternion(q.real * s, q.dual * s); }

// <참고_dq> dot
fn dq_dot(a: DualQuaternion, b: DualQuaternion) -> f32 { return dot(a.real, b.real); }

// <참고_dq> Normalize — 수정: |real| 로 나누고(원본은 |real|²), real·dual = 0 이 되게 dual 을 맞춘다
fn dq_normalize(q: DualQuaternion) -> DualQuaternion {
  let n = length(q.real);
  if (n <= 1e-12) { return q; }
  let r = q.real / n;
  let d = q.dual / n;
  return DualQuaternion(r, d - r * dot(r, d));
}

// <참고_dq> Lerp — 이동은 선형, 회전은 slerp (스크류 아님)
fn dq_lerp(a: DualQuaternion, b: DualQuaternion, t: f32) -> DualQuaternion {
  return dq_from_rt(quat_slerp(a.real, b.real, t), mix(dq_translation(a), dq_translation(b), t));
}

// <참고_dq> toScrewParam
//  회전각은 2·atan2(|v|, w) (원본 2·acos(w) 와 같은 값, 작은 각에서도 정확)
//  회전이 거의 없으면(축을 정할 수 없음) o = 0, l = 이동 방향, d = 이동 거리, m = 0 (순수 이동의 극한)
fn dq_to_screw(q: DualQuaternion) -> Screw {
  let s = length(q.real.xyz);
  if (s > 1e-5) {
    let l = q.real.xyz / s;
    let d = -2.0 * q.dual.w / s;
    return Screw(2.0 * dq_atan2(s, q.real.w), d, l, (q.dual.xyz - l * (d * q.real.w * 0.5)) / s);
  }
  let t = dq_translation(q);
  let tl = length(t);
  if (tl > 1e-9) { return Screw(0.0, tl, t / tl, float3(0.0)); }
  return Screw(0.0, 0.0, float3(0.0), float3(0.0));
}

// <참고_dq> fromScrewParam
fn dq_from_screw(s: Screw) -> DualQuaternion {
  let sn = dq_sin(0.5 * s.o);
  let cs = cos(0.5 * s.o);
  let h = 0.5 * s.d;
  return DualQuaternion(quaternion(sn * s.l, cs), quaternion(sn * s.m + h * cs * s.l, -h * sn));
}

struct ScLerpDebug {
  q: DualQuaternion,
  rp: float3, // 스크류 축 위의 점
  rb: float3, // 축 방향 이동 시작점
  rl: float3, // 축 방향 이동 끝점
}

// <참고_dq> scLerp_debug — 스크류 선형 보간 + 축 정보 (모두 월드 좌표)
//  rel = conj0(a)∘b, 결과 = a∘rel^t
//  수정: 원본의 'rel.real.w < 0.9 일 때만 스크류' 분기를 없애고 모든 각도에서 스크류를 쓴다
fn dq_sclerp_debug(a: DualQuaternion, b0: DualQuaternion, t: f32) -> ScLerpDebug {
  var b = b0;
  if (dot(a.real, b.real) < 0.0) { b = dq_scale(b, -1.0); }
  var s = dq_to_screw(dq_mul(dq_conjugate0(a), b));
  s.o *= t;
  s.d *= t;
  let rel = dq_from_screw(s);
  let p = cross(s.l, s.m);
  return ScLerpDebug(
    dq_mul(a, rel),
    dq_transform(a, p),
    dq_transform(a, dq_translation(rel) - s.d * s.l),
    dq_transform(a, p + s.d * s.l),
  );
}

// <참고_dq> scLerp — a → b 를 하나의 나선 운동으로 등속 보간
fn dq_sclerp(a: DualQuaternion, b0: DualQuaternion, t: f32) -> DualQuaternion {
  var b = b0;
  if (dot(a.real, b.real) < 0.0) { b = dq_scale(b, -1.0); }
  var s = dq_to_screw(dq_mul(dq_conjugate0(a), b));
  s.o *= t;
  s.d *= t;
  return dq_mul(a, dq_from_screw(s));
}
