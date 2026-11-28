// 반사 텍스처 분리형 가우시안 블러 (compute). 가로 → 세로 두 번 실행한다.
// alpha(바닥으로부터의 높이)도 함께 블러해 감쇠가 부드럽게 이어지도록 한다.

struct BlurParams {
  dir: vec2f,      // (1,0) 가로 / (0,1) 세로
  radius: f32,     // 픽셀
  pad: f32,
};

@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<uniform> params: BlurParams;

@compute @workgroup_size(8, 8)
fn blur(@builtin(global_invocation_id) gid: vec3u) {
  let size = vec2i(textureDimensions(src));
  let p = vec2i(gid.xy);
  if (p.x >= size.x || p.y >= size.y) { return; }
  let r = i32(clamp(params.radius, 0.0, 24.0));
  if (r == 0) {
    textureStore(dst, p, textureLoad(src, p, 0));
    return;
  }
  let sigma = max(f32(r) * 0.5, 0.5);
  let d = vec2i(params.dir);
  var sum = vec4f(0.0);
  var wsum = 0.0;
  for (var i = -r; i <= r; i++) {
    let q = clamp(p + d * i, vec2i(0), size - 1);
    let w = exp(-f32(i * i) / (2.0 * sigma * sigma));
    sum += textureLoad(src, q, 0) * w;
    wsum += w;
  }
  textureStore(dst, p, sum / wsum);
}
