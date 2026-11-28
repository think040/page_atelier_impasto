// ─────────────────────────────────────────────────────────────
// 공용 구조체 / 머티리얼 / BRDF  (math.wgsl 뒤에 이어 붙인다)
// TS 쪽 패킹: src/gpu/layout.ts 와 반드시 일치해야 한다.
// ─────────────────────────────────────────────────────────────

struct Light {
  position: float3, kind: f32,               // kind: 0 directional, 1 spot
  direction: float3, range: f32,             // direction = 빛이 진행하는 방향
  color: float3, intensity: f32,             // color: linear RGB
  cosInner: f32, cosOuter: f32, shadowLayer: f32, shadowType: f32, // shadowLayer < 0 → 그림자 없음
  shadowStrength: f32, bias: f32, normalBias: f32, softness: f32,
  texelWorld: f32, shadowMapSize: f32, nearPlane: f32, depthRange: f32,
  viewProj: float4x4,
};

struct Frame {
  viewProj: float4x4,
  view: float4x4,
  proj: float4x4,
  invProj: float4x4,
  cameraPos: float3, time: f32,
  rtSize: float2, tilesX: f32, tilesY: f32,
  lightCount: f32, dirCount: f32, ambient: f32, isReflection: f32,
  floorY: f32, reflStrength: f32, reflFresnel: f32, reflFade: f32,
  heightScale: f32, aoStrength: f32, microShadow: f32, microSteps: f32,
  gloss: f32, reveal: f32, hover: f32, sceneKind: f32,   // sceneKind: 0 hero, 1 gallery
  paintMin: float2, paintSize: float2,
  zNear: f32, zFar: f32, reflDistort: f32, wallTone: f32,
  paintFrontZ: f32, emissive: f32, ssaoMode: f32, aoDirect: f32,  // paintFrontZ: 히어로 캔버스 앞면(로컬 z) · ssaoMode: 0 끔, 1 켬, 2 AO 만 보기
  depthBounds: f32, aoScale: f32, pad0: f32, pad1: f32,         // depthBounds: 사전 패스 깊이로 타일 컬링 · aoScale: 사전 패스 해상도 / 렌더 해상도
};

// 액자(캔버스) 인스턴스: 로컬 메시를 위치/회전/스케일로 배치한다 (GPU 쿼터니언 변환)
struct Instance {
  position: float3, layer: f32,              // layer: 작품 텍스처 배열 레이어
  rotation: quaternion,
  scale: float3, kind: f32,                  // kind: 0 벽 작품, 1 3x3 그리드 작품(reveal 로 등장), 2 히어로
  extra: float4,                             // x: 강조(hover/focus) 0..1
};

const TILE_SIZE: f32 = 16.0;
const TILE_STRIDE: u32 = 32u;                // [count, idx0..idx30]
const MAX_LIGHTS_PER_TILE: u32 = 31u;

const MAT_WALL: u32 = 0u;
const MAT_FLOOR: u32 = 1u;
const MAT_SIDE: u32 = 2u;
const MAT_BACK: u32 = 3u;
const MAT_PHOTO: u32 = 4u;
const MAT_IMPASTO: u32 = 5u;
const MAT_CEILING: u32 = 6u;
const MAT_METAL: u32 = 7u;
const MAT_EMISSIVE: u32 = 8u;
const MAT_TRIM: u32 = 9u;
const MAT_ENDWALL: u32 = 10u;

// 인스턴스 스케일: 그리드 작품은 reveal(0→1)에 따라 커지며 나타난다
fn instanceScale(inst: Instance, reveal: f32) -> float3 {
  if (inst.kind > 0.5 && inst.kind < 1.5) {
    let r = saturate(reveal);
    let e = r * r * (3.0 - 2.0 * r);
    return inst.scale * max(e, 1e-4);
  }
  return inst.scale;
}

fn instanceToWorld(inst: Instance, p: float3, reveal: f32) -> float3 {
  return quat_rotate(inst.rotation, p * instanceScale(inst, reveal)) + inst.position;
}

fn instanceNormalToWorld(inst: Instance, n: float3) -> float3 {
  // 비균일 스케일 → 역스케일 후 정규화 (inverse-transpose 와 동일)
  return normalize(quat_rotate(inst.rotation, n / max(inst.scale, float3(1e-4))));
}

// ── 노이즈 ───────────────────────────────────────────────────
fn hash12(p: float2) -> f32 {
  var p3 = fract(float3(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

fn vnoise(p: float2) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash12(i);
  let b = hash12(i + float2(1.0, 0.0));
  let c = hash12(i + float2(0.0, 1.0));
  let d = hash12(i + float2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn fbm(p: float2) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var q = p;
  for (var i = 0; i < 4; i++) {
    v += a * vnoise(q);
    q = q * 2.03 + float2(17.1, 9.7);
    a *= 0.5;
  }
  return v;
}

// ── 머티리얼: 회반죽 벽 / 원목 바닥 / 리넨 ─────────────────────
fn wallHeight(p: float2) -> f32 {
  return fbm(p * 14.0) * 0.7 + vnoise(p * 70.0) * 0.3;
}

fn wallAlbedo(p: float2, tone: f32) -> float3 {
  let n = fbm(p * 2.5);
  let base = mix(float3(0.80, 0.785, 0.75), float3(0.86, 0.84, 0.80), tone);
  return base * (0.94 + 0.08 * n);
}

// 평면 벽의 미세 요철 노멀. (u, v) 는 벽면 좌표, T/B/N 은 월드 기저
fn wallNormal(p: float2, T: float3, B: float3, N: float3) -> float3 {
  let e = 0.0015;
  let amp = 0.00035;
  let gx = (wallHeight(p + float2(e, 0.0)) - wallHeight(p - float2(e, 0.0))) * amp / (2.0 * e);
  let gy = (wallHeight(p + float2(0.0, e)) - wallHeight(p - float2(0.0, e))) * amp / (2.0 * e);
  return normalize(N - T * gx - B * gy);
}

fn floorAlbedo(p: float2) -> float3 {
  // p = (x, z). z 방향 폭 16cm 마루판 → 갤러리 복도는 길이 방향(z)으로 판이 이어지도록 축을 바꾼다
  let row = floor(p.x / 0.16);
  let shift = hash12(float2(row, 3.0)) * 1.3;
  let col = floor((p.y + shift) / 1.3);
  let id = hash12(float2(row, col));
  var c = mix(float3(0.25, 0.165, 0.105), float3(0.38, 0.255, 0.16), id);
  let grain = vnoise(float2(p.x * 90.0, p.y * 4.0) + id * 31.0);
  c *= 0.86 + 0.22 * grain;
  let fx = fract(p.x / 0.16);
  let fy = fract((p.y + shift) / 1.3);
  let seam = smoothstep(0.0, 0.02, fx) * smoothstep(1.0, 0.98, fx) * smoothstep(0.0, 0.003, fy) * smoothstep(1.0, 0.997, fy);
  return c * mix(0.5, 1.0, seam);
}

fn linenAlbedo(uv: float2) -> float3 {
  let w = vnoise(uv * float2(900.0, 30.0)) * 0.5 + vnoise(uv * float2(30.0, 900.0)) * 0.5;
  return float3(0.72, 0.64, 0.52) * (0.85 + 0.2 * w);
}

// ── 조명 ─────────────────────────────────────────────────────
fn envColor(dir: float3, ambient: f32) -> float3 {
  let sky = float3(0.95, 0.94, 0.92);
  let ground = float3(0.40, 0.33, 0.27);
  return mix(ground, sky, saturate(dir.y * 0.5 + 0.5)) * ambient;
}

fn rangeAtten(d: f32, range: f32) -> f32 {
  let x = d / max(range, 1e-3);
  let w = saturate(1.0 - x * x * x * x);
  return w * w / (d * d + 0.01);
}

struct LightSample {
  L: float3,        // 표면 → 광원 방향
  radiance: float3,
};

fn evalLight(light: Light, P: float3) -> LightSample {
  var s: LightSample;
  let base = light.color * light.intensity * PI;
  if (light.kind < 0.5) {
    s.L = -light.direction;
    s.radiance = base;
    return s;
  }
  let toL = light.position - P;
  let d = max(length(toL), 1e-4);
  s.L = toL / d;
  let cd = dot(-s.L, light.direction);
  s.radiance = base * rangeAtten(d, light.range) * smoothstep(light.cosOuter, light.cosInner, cd);
  return s;
}

// Schlick (1 - cos)^5. pow(음수) NaN 방지를 위해 clamp 후 곱셈
fn schlickWeight(cosTheta: f32) -> f32 {
  let m = saturate(1.0 - cosTheta);
  let m2 = m * m;
  return m2 * m2 * m;
}

// Cook-Torrance (GGX + Smith + Schlick). NdotL 포함, radiance 미포함
fn brdf(N: float3, V: float3, L: float3, albedo: float3, rough: f32, f0: float3) -> float3 {
  let NdotL = max(dot(N, L), 0.0);
  if (NdotL <= 0.0) { return float3(0.0); }
  let NdotV = max(dot(N, V), 1e-4);
  let H = normalize(V + L);
  let NdotH = max(dot(N, H), 0.0);
  let VdotH = max(dot(V, H), 0.0);
  let a = rough * rough;
  let a2 = a * a;
  let dd = NdotH * NdotH * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * dd * dd);
  let k = (rough + 1.0) * (rough + 1.0) / 8.0;
  let G = (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));
  let F = f0 + (1.0 - f0) * schlickWeight(VdotH);
  let spec = D * G * F / (4.0 * NdotV * NdotL + 1e-4);
  let kd = 1.0 - F;
  return (kd * albedo / PI + spec) * NdotL;
}

fn paintRoughness(gloss: f32) -> f32 {
  return mix(0.85, 0.22, gloss);
}
