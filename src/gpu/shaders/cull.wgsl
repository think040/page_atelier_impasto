// ─────────────────────────────────────────────────────────────
// Forward+ 타일 조명 컬링 (compute, math.wgsl + common.wgsl 뒤에 이어 붙인다)
//  화면을 16x16 px 타일로 나누고, 타일 절두체와 겹치는 Spot · Point 조명만 목록에 담는다.
//  출력: tileLights[tile * 32] = count, 이어서 조명 인덱스 최대 31개
//  Directional 조명(lights[0 .. dirCount))은 모든 픽셀에 적용되므로 목록에 넣지 않는다.
// ─────────────────────────────────────────────────────────────

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> lights: array<Light>;
@group(0) @binding(2) var<storage, read_write> tileLights: array<u32>;
// 깊이·노멀 사전 패스 (w = 뷰공간 깊이). frame.depthBounds > 0 일 때만 읽는다
@group(0) @binding(3) var prepassTex: texture_2d<f32>;

// NDC(x, y) → 뷰공간 far 평면 위의 점 (원점에서의 광선 방향)
fn viewRay(ndc: float2) -> float3 {
  let p = frame.invProj * float4(ndc, 1.0, 1.0);
  return p.xyz / p.w;
}

fn pixelToNdc(px: float2) -> float2 {
  return float2(px.x / frame.rtSize.x * 2.0 - 1.0, 1.0 - px.y / frame.rtSize.y * 2.0);
}

// 원점을 지나는 평면(두 광선 a, b) 의 법선. inside 쪽이 양수가 되도록 방향을 맞춘다
fn sidePlane(a: float3, b: float3, inside: float3) -> float3 {
  var n = normalize(cross(a, b));
  if (dot(n, inside) < 0.0) { n = -n; }
  return n;
}

@compute @workgroup_size(8, 8)
fn cullTiles(@builtin(global_invocation_id) gid: vec3u) {
  let tilesX = u32(frame.tilesX);
  let tilesY = u32(frame.tilesY);
  if (gid.x >= tilesX || gid.y >= tilesY) { return; }

  let p0 = float2(gid.xy) * TILE_SIZE;
  let p1 = min(p0 + float2(TILE_SIZE), frame.rtSize);
  let rTL = viewRay(pixelToNdc(p0));
  let rTR = viewRay(pixelToNdc(float2(p1.x, p0.y)));
  let rBR = viewRay(pixelToNdc(p1));
  let rBL = viewRay(pixelToNdc(float2(p0.x, p1.y)));
  let rC = viewRay(pixelToNdc((p0 + p1) * 0.5));

  let n0 = sidePlane(rTL, rTR, rC);
  let n1 = sidePlane(rTR, rBR, rC);
  let n2 = sidePlane(rBR, rBL, rC);
  let n3 = sidePlane(rBL, rTL, rC);

  // 타일의 깊이 범위 (2.5D 컬링): 사전 패스 텍셀의 최소/최대 뷰 깊이
  var zMin = frame.zNear;
  var zMax = frame.zFar;
  if (frame.depthBounds > 0.5) {
    let dims = vec2i(textureDimensions(prepassTex));
    let q0 = clamp(vec2i(floor(p0 * frame.aoScale)), vec2i(0), dims - 1);
    let q1 = clamp(vec2i(ceil(p1 * frame.aoScale)), q0 + 1, dims);
    zMin = 1e9;
    zMax = 0.0;
    for (var y = q0.y; y < q1.y; y++) {
      for (var x = q0.x; x < q1.x; x++) {
        let z = textureLoad(prepassTex, vec2i(x, y), 0).w;
        if (z < 1000.0) { zMin = min(zMin, z); zMax = max(zMax, z); }
      }
    }
    // 사전 패스가 저해상도이므로 경계에서 약간 여유를 둔다
    zMin = zMin - 0.05;
    zMax = zMax + 0.05;
  }

  let base = (gid.y * tilesX + gid.x) * TILE_STRIDE;
  var count = 0u;
  let lightCount = u32(frame.lightCount);
  for (var i = u32(frame.dirCount); i < lightCount; i++) {
    let L = lights[i];
    // Spot 원뿔을 감싸는 구: 중심 = 위치 + 방향 * range/2, 반경 = range * sqrt(1/4 + tan²θ)
    // Point: 중심 = 위치, 반경 = range
    var radius = L.range;
    var centerW = L.position;
    if (L.kind < 1.5) {
      let c = max(L.cosOuter, 0.2);
      let tanA = sqrt(1.0 - c * c) / c;
      radius = L.range * sqrt(0.25 + tanA * tanA);
      centerW = L.position + L.direction * (L.range * 0.5);
    }
    let cv = (frame.view * float4(centerW, 1.0)).xyz;
    var inside = cv.z + radius > zMin && cv.z - radius < zMax;
    inside = inside && dot(n0, cv) > -radius && dot(n1, cv) > -radius;
    inside = inside && dot(n2, cv) > -radius && dot(n3, cv) > -radius;
    if (inside && count < MAX_LIGHTS_PER_TILE) {
      tileLights[base + 1u + count] = i;
      count++;
    }
  }
  tileLights[base] = count;
}
