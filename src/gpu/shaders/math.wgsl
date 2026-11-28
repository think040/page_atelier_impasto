// ─────────────────────────────────────────────────────────────
// GPU 수학 라이브러리 — Unity.Mathematics 스타일 별칭과 함수
//  · 왼손 좌표계 (x right, y up, z forward), 열우선 행렬 (WGSL 기본과 동일)
//  · quaternion = vec4f (x, y, z, w)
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
