// HDR → 화면 (fullscreen.wgsl 뒤에 붙여 사용)
// 렌더 타깃 배율(render scale)이 화면과 다를 수 있으므로 bilinear 로 업/다운 샘플한다.

struct Post {
  exposure: f32,
  vignette: f32,
  raw: f32,      // 1: 디버그 출력(SSAO 등)을 톤매핑 없이 그대로
  pad1: f32,
};

@group(0) @binding(0) var<uniform> post: Post;
@group(0) @binding(1) var hdrTex: texture_2d<f32>;
@group(0) @binding(2) var hdrSampler: sampler;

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
fn fsTonemap(in: FullscreenOut) -> @location(0) vec4f {
  var hdr = textureSampleLevel(hdrTex, hdrSampler, in.uv, 0.0).rgb;
  if (any((bitcast<vec3u>(hdr) & vec3u(0x7f800000u)) == vec3u(0x7f800000u))) { hdr = vec3f(0.0); }
  if (post.raw > 0.5) { return vec4f(clamp(hdr, vec3f(0.0), vec3f(1.0)), 1.0); }
  let q = in.uv - 0.5;
  let vig = 1.0 - post.vignette * dot(q, q) * 1.6;
  var c = aces(hdr * post.exposure * vig);
  c = linearToSrgb(c);
  // 8bit 밴딩 방지 디더
  let n = fract(sin(dot(in.clip.xy, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;
  c += n / 255.0;
  return vec4f(c, 1.0);
}
