// ─────────────────────────────────────────────────────────────
// 홈 「빛」 섹션 — 작품 한 장을 하이트맵으로 다시 비추기 (fullscreen.wgsl 뒤에 붙여 사용)
//  - 노멀·AO 는 히어로와 같은 전처리(preprocess.wgsl smoothHeight → buildNormal) 결과
//  - 직사광: Lambert + 약한 GGX 하이라이트(마른 유화의 기름 광택) + 하이트필드 자기그림자
//    (붓 결이 옆 결에 드리우는 그림자 — 히어로 microShadow 와 같은 방식)
//  - 좌표: 그림 면 로컬 x = 오른쪽, y = 위, z = 그림 밖(관람자 쪽). 높이는 +z
// ─────────────────────────────────────────────────────────────

struct Relight {
  lightDir: vec4f,    // xyz: 빛을 향하는 방향(로컬, 정규화) · w: 그림자 부드러움 k
  lightColor: vec4f,  // rgb: 직사광 색 × 세기 · w: 하이라이트 세기
  ambient: vec4f,     // rgb: 주변광 · w: AO 세기
  paint: vec4f,       // xy: 그림 크기(m) · z: 높이 1.0 의 두께(m) · w: 그림자 걸음 수
  grad: vec4f,        // xy: 빛이 들어오는 쪽(uv, y 아래) · z: 창가 밝기 차 · w: 노출
};

@group(0) @binding(0) var<uniform> R: Relight;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var colorTex: texture_2d<f32>;
@group(0) @binding(3) var heightTex: texture_2d<f32>;
@group(0) @binding(4) var normalTex: texture_2d<f32>;

const PI_R: f32 = 3.14159265359;

fn hAt(uv: vec2f) -> f32 {
  return textureSampleLevel(heightTex, samp, uv, 0.0).r;
}

// 하이트필드 자기그림자: 빛 쪽으로 높이장을 따라가며 가려지는지 (부드러운 반그림자 = k·dh/t)
fn microShadow(uv: vec2f, h0: f32, L: vec3f) -> f32 {
  if (L.z <= 0.0) { return 0.0; }
  let hs = max(R.paint.z, 1e-5);
  let d = vec3f(L.x / R.paint.x, -L.y / R.paint.y, L.z / hs);
  let start = h0 + 0.002;
  let tMax = min((1.0 - start) / d.z, 0.06);
  if (tMax <= 0.0) { return 1.0; }
  let texel = R.paint.x / f32(textureDimensions(heightTex).x);
  let steps = i32(R.paint.w);
  let k = R.lightDir.w;
  var res = 1.0;
  for (var i = 1; i <= steps; i++) {
    let f = f32(i) / f32(steps);
    let t = texel * 0.75 + tMax * f * f;
    let p = vec3f(uv, start) + d * t;
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) { break; }
    let dh = (p.z - hAt(p.xy)) * hs;
    res = min(res, k * dh / t);
    if (res <= 0.0) { break; }
  }
  return saturate(res);
}

fn D_GGX_R(NoH: f32, a: f32) -> f32 {
  let a2 = a * a;
  let f = (NoH * a2 - NoH) * NoH + 1.0;
  return a2 / (PI_R * f * f);
}

fn aces(x: vec3f) -> vec3f {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}

fn linearToSrgb(c: vec3f) -> vec3f {
  let lo = c * 12.92;
  let hi = 1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3f(0.0031308));
}

@fragment
fn fsRelight(in: FullscreenOut) -> @location(0) vec4f {
  let uv = in.uv;
  let albedo = textureSample(colorTex, samp, uv).rgb;
  let nm = textureSampleLevel(normalTex, samp, uv, 0.0);
  let N = normalize(nm.xyz);
  let ao = mix(1.0, nm.w, R.ambient.w);
  let L = normalize(R.lightDir.xyz);
  let V = vec3f(0.0, 0.0, 1.0);

  // 창가에서 멀어질수록 조금 어두워지는 빛 (빛이 들어오는 쪽이 밝다)
  let g = 1.0 + R.grad.z * dot(uv - 0.5, R.grad.xy);
  let NoL = max(dot(N, L), 0.0);
  var sh = 1.0;
  if (NoL > 0.0) { sh = microShadow(uv, hAt(uv), L); }

  let H = normalize(L + V);
  let NoH = max(dot(N, H), 0.0);
  let spec = D_GGX_R(NoH, 0.35 * 0.35) * 0.04 * 0.25 * R.lightColor.w;
  let direct = (albedo / PI_R + vec3f(spec)) * R.lightColor.rgb * NoL * sh * max(g, 0.0) * PI_R;
  let ambient = albedo * R.ambient.rgb * ao;

  var c = aces((direct + ambient) * R.grad.w);
  c = linearToSrgb(c);
  let n = fract(sin(dot(in.clip.xy, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;
  c += n / 255.0;
  return vec4f(c, 1.0);
}
