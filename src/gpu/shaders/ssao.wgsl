// ─────────────────────────────────────────────────────────────
// SSAO (Screen Space Ambient Occlusion) — compute
//  입력: 사전 패스 텍스처 (xyz = 뷰공간 노멀, w = 뷰공간 깊이)
//  1) ssao     : 노멀 방향 반구 샘플링 (월드 반경 radius) → rg = (AO, 깊이)
//  2) ssaoBlur : 깊이 경계를 보존하는 분리형 블러 (가로 → 세로)
// 반경을 크게 잡으면 벽·바닥·천장이 만나는 모서리에 넓고 부드러운 음영이 생긴다.
// (math.wgsl 뒤에 이어 붙인다)
// ─────────────────────────────────────────────────────────────

struct SsaoParams {
  proj: float4x4,
  invProj: float4x4,
  size: float2,         // AO 텍스처 크기
  radius: f32,
  intensity: f32,
  bias: f32,
  samples: f32,
  blurDir: float2,      // 블러 방향 (1,0) / (0,1)
  blurRadius: f32,
  pad0: f32,
  pad1: f32,
  pad2: f32,
};

@group(0) @binding(0) var<uniform> P: SsaoParams;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;

const FAR_DEPTH: f32 = 1000.0;

fn hash13(p: float3) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}

fn viewPos(uv: float2, z: f32) -> float3 {
  let ndc = float2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let r = P.invProj * float4(ndc, 1.0, 1.0);
  let dir = r.xyz / r.w;
  return dir * (z / dir.z);
}

@compute @workgroup_size(8, 8)
fn ssao(@builtin(global_invocation_id) gid: vec3u) {
  let size = vec2i(P.size);
  let p = vec2i(gid.xy);
  if (p.x >= size.x || p.y >= size.y) { return; }
  let t = textureLoad(src, p, 0);
  let z = t.w;
  if (z > FAR_DEPTH) {
    textureStore(dst, p, float4(1.0, z, 0.0, 1.0));
    return;
  }
  let uv = (float2(p) + 0.5) / P.size;
  let Pv = viewPos(uv, z);
  let N = normalize(t.xyz);

  // 픽셀마다 회전한 접선 기저 (4x4 패턴 노이즈 → 블러로 제거)
  let rnd = float3(hash13(float3(float2(p % vec2i(4)), 1.0)), hash13(float3(float2(p % vec2i(4)), 7.0)), 0.0) * 2.0 - 1.0;
  var T = rnd - N * dot(rnd, N);
  if (dot(T, T) < 1e-4) { T = select(float3(1.0, 0.0, 0.0), float3(0.0, 1.0, 0.0), abs(N.x) > 0.9); T = T - N * dot(T, N); }
  T = normalize(T);
  let B = cross(N, T);

  // 픽셀마다 다른 회전 (interleaved gradient noise) → 줄무늬 없이 고른 노이즈, 블러로 정리
  let ign = fract(52.9829189 * fract(dot(float2(p), float2(0.06711056, 0.00583715))));
  let count = i32(P.samples);
  var occ = 0.0;
  for (var i = 0; i < count; i++) {
    let fi = f32(i);
    // 반구 위 균일 분포 (비스듬한 방향 표본이 많아 모서리 차폐를 잘 잡는다)
    let a = fi * 2.39996323 + ign * TAU;
    let h = 0.05 + 0.95 * fract((fi + 0.5) / f32(count) + ign * 0.618034);
    let rr = sqrt(max(1.0 - h * h, 0.0));
    let d = float3(cos(a) * rr, sin(a) * rr, h);
    var s = fract((fi + 1.0) / f32(count) + ign * 0.381966);
    s = mix(0.12, 1.0, s * s);
    let sp = Pv + (T * d.x + B * d.y + N * d.z) * (P.radius * s);

    let c = P.proj * float4(sp, 1.0);
    if (c.w <= 0.0) { continue; }
    let suv = float2(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5);
    if (any(suv < float2(0.0)) || any(suv > float2(1.0))) { continue; }
    let sz = textureLoad(src, vec2i(suv * P.size), 0).w;
    // 표본 점보다 앞에 표면이 있으면 가려짐. 반경 밖의 먼 차폐물은 약하게
    let range = smoothstep(0.0, 1.0, P.radius / max(abs(z - sz), 1e-3));
    occ += select(0.0, 1.0, sz < sp.z - P.bias) * range;
  }
  let ao = pow(saturate(1.0 - occ / f32(count)), P.intensity);
  textureStore(dst, p, float4(ao, z, 0.0, 1.0));
}

@compute @workgroup_size(8, 8)
fn ssaoBlur(@builtin(global_invocation_id) gid: vec3u) {
  let size = vec2i(P.size);
  let p = vec2i(gid.xy);
  if (p.x >= size.x || p.y >= size.y) { return; }
  let c = textureLoad(src, p, 0);
  let r = i32(clamp(P.blurRadius, 0.0, 12.0));
  if (r == 0) {
    textureStore(dst, p, c);
    return;
  }
  let dir = vec2i(P.blurDir);
  let sigma = max(f32(r) * 0.5, 0.5);
  let tol = 0.04 * c.g + 0.02; // 깊이 차 허용치 (멀수록 크게)
  var sum = 0.0;
  var wsum = 0.0;
  for (var i = -r; i <= r; i++) {
    let q = clamp(p + dir * i, vec2i(0), size - 1);
    let s = textureLoad(src, q, 0);
    let w = exp(-f32(i * i) / (2.0 * sigma * sigma)) * exp(-abs(s.g - c.g) / tol);
    sum += s.r * w;
    wsum += w;
  }
  textureStore(dst, p, float4(sum / max(wsum, 1e-5), c.g, 0.0, 1.0));
}
