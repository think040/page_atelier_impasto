// ─────────────────────────────────────────────────────────────
// 메인 / 반사 패스 (math.wgsl + common.wgsl 뒤에 이어 붙인다)
//  · Forward+ : 컴퓨트(cull.wgsl)가 만든 타일별 조명 목록으로 Spot 조명을 셰이딩
//  · 그림자    : 조명별 depth texture array + PCSS
//  · 반사      : 바닥 평면 반사 텍스처(블러됨)를 화면 좌표로 합성
// ─────────────────────────────────────────────────────────────

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> lights: array<Light>;
@group(0) @binding(2) var<storage, read> tileLights: array<u32>;
@group(0) @binding(3) var<storage, read> instances: array<Instance>;
@group(0) @binding(4) var linSampler: sampler;
@group(0) @binding(5) var artTex: texture_2d_array<f32>;
@group(0) @binding(6) var heightTex: texture_2d<f32>;
@group(0) @binding(7) var normalTex: texture_2d<f32>;
@group(0) @binding(8) var shadowSampler: sampler_comparison;
@group(0) @binding(9) var shadowMaps: texture_depth_2d_array;
@group(0) @binding(10) var reflTex: texture_2d<f32>;
@group(0) @binding(11) var aoTex: texture_2d<f32>;   // SSAO (블러 완료). 반사 패스에는 흰색 1x1

const NO_INSTANCE: u32 = 0xffffffffu;

struct VSOut {
  @builtin(position) clip: float4,
  @location(0) worldPos: float3,
  @location(1) normal: float3,
  @location(2) uv: float2,
  @location(3) @interpolate(flat) material: u32,
  @location(4) @interpolate(flat) inst: u32,
  @location(5) basePos: float3, // 히어로 그림 면: 변위 전 위치 (섀도우맵 조회용)
};

struct VIn {
  @location(0) pos: float3,
  @location(1) nrm: float3,
  @location(2) uv: float2,
  @location(3) mat: f32,
  @location(4) param: f32,
};

@vertex
fn vsStatic(v: VIn) -> VSOut {
  var o: VSOut;
  o.clip = frame.viewProj * float4(v.pos, 1.0);
  o.worldPos = v.pos;
  o.basePos = v.pos;
  o.normal = v.nrm;
  o.uv = v.uv;
  o.material = u32(v.mat + 0.5);
  o.inst = NO_INSTANCE;
  return o;
}

@vertex
fn vsCanvas(v: VIn, @builtin(instance_index) ii: u32) -> VSOut {
  let inst = instances[ii];
  let p = instanceToWorld(inst, v.pos, frame.reveal);
  var o: VSOut;
  o.clip = frame.viewProj * float4(p, 1.0);
  o.worldPos = p;
  o.basePos = p;
  o.normal = instanceNormalToWorld(inst, v.nrm);
  o.uv = v.uv;
  o.material = u32(v.mat + 0.5);
  o.inst = ii;
  return o;
}

fn paintHeight(uv: float2) -> f32 {
  return textureSampleLevel(heightTex, linSampler, uv, 0.0).r;
}

// 히어로 그림 면: uv 그리드를 하이트맵으로 변위 (로컬 -z = 관람자 쪽)
fn heroLocal(uv: float2) -> float3 {
  return float3(
    frame.paintMin.x + uv.x * frame.paintSize.x,
    frame.paintMin.y + (1.0 - uv.y) * frame.paintSize.y,
    frame.paintFrontZ,
  );
}

@vertex
fn vsHeroPaint(@location(0) uv: float2) -> VSOut {
  let inst = instances[0];
  let base = heroLocal(uv);
  let lp = base - float3(0.0, 0.0, paintHeight(uv) * frame.heightScale);
  let p = instanceToWorld(inst, lp, 1.0);
  var o: VSOut;
  o.clip = frame.viewProj * float4(p, 1.0);
  o.worldPos = p;
  o.basePos = instanceToWorld(inst, base, 1.0);
  o.normal = quat_rotate(inst.rotation, float3(0.0, 0.0, -1.0));
  o.uv = uv;
  o.material = MAT_IMPASTO;
  o.inst = 0u;
  return o;
}

// ── 섀도우맵 (depth texture array + PCSS) ─────────────────────
override PCF_SAMPLES: i32 = 16;

const POISSON = array<float2, 16>(
  float2(-0.94201624, -0.39906216), float2(0.94558609, -0.76890725),
  float2(-0.09418410, -0.92938870), float2(0.34495938, 0.29387760),
  float2(-0.91588581, 0.45771432), float2(-0.81544232, -0.87912464),
  float2(-0.38277543, 0.27676845), float2(0.97484398, 0.75648379),
  float2(0.44323325, -0.97511554), float2(0.53742981, -0.47373420),
  float2(-0.26496911, -0.41893023), float2(0.79197514, 0.19090188),
  float2(-0.24188840, 0.99706507), float2(-0.81409955, 0.91437590),
  float2(0.19984126, 0.78641367), float2(0.14383161, -0.14100790),
);

fn ign(p: float2) -> f32 {
  return fract(52.9829189 * fract(dot(p, float2(0.06711056, 0.00583715))));
}

fn rot2(v: float2, cs: float2) -> float2 {
  return float2(v.x * cs.x - v.y * cs.y, v.x * cs.y + v.y * cs.x);
}

fn projectShadow(m: float4x4, p: float3) -> float3 {
  let n = project(m, p);
  return float3(n.x * 0.5 + 0.5, -n.y * 0.5 + 0.5, n.z);
}

fn outsideShadow(sc: float3) -> bool {
  return sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z < 0.0 || sc.z > 1.0;
}

fn linearDepth(d: f32, n: f32, f: f32) -> f32 {
  return n * f / (f - d * (f - n));
}

// PCSS: 차폐물-수신면 거리에 비례하는 반그림자 폭(텍셀)
fn penumbraTexels(light: Light, depth: f32, blocker: f32, texelAtP: f32) -> f32 {
  if (light.kind < 0.5) {
    let dz = max(depth - blocker, 0.0) * light.depthRange;
    return dz * tan(light.softness * 0.06) * 2.0 / texelAtP;
  }
  let dR = linearDepth(depth, light.nearPlane, light.range);
  let dB = linearDepth(blocker, light.nearPlane, light.range);
  let pen = max(dR - dB, 0.0) / max(dB, 1e-3) * (light.softness * 0.12);
  return pen / texelAtP;
}

// 텍셀 크기 기준 bias / normal bias 를 월드 오프셋으로 적용 (Unity 방식)
fn biasedPos(light: Light, P: float3, Ng: float3, L: float3, texelAtP: f32) -> float3 {
  let NdotL = saturate(dot(Ng, L));
  let sinT = sqrt(1.0 - NdotL * NdotL);
  return P + Ng * (light.normalBias * texelAtP * sinT) + L * (light.bias * texelAtP);
}

// Point: 광원 → P 방향의 가장 큰 축이 큐브 면 (0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z — packing.ts CUBE_FACES)
fn pointFace(light: Light, P: float3) -> i32 {
  let d = P - light.position;
  let a = abs(d);
  if (a.x >= a.y && a.x >= a.z) { return select(1, 0, d.x > 0.0); }
  if (a.y >= a.z) { return select(3, 2, d.y > 0.0); }
  return select(5, 4, d.z > 0.0);
}

fn pointFaceMatrix(light: Light, face: i32) -> float4x4 {
  if (face == 0) { return light.viewProj; }
  return lights[u32(light.cosInner) + u32(face - 1)].viewProj;
}

fn shadowFactor(light: Light, P: float3, Ng: float3, L: float3, noise: f32) -> f32 {
  var layer = i32(light.shadowLayer);
  var m = light.viewProj;
  var texelAtP = light.texelWorld;
  if (light.kind > 1.5) {
    let face = pointFace(light, P);
    layer = layer + face;
    m = pointFaceMatrix(light, face);
    let a = abs(P - light.position);
    texelAtP = light.texelWorld * max(max(a.x, a.y), max(a.z, 0.01));
  } else if (light.kind > 0.5) {
    texelAtP = light.texelWorld * max(dot(P - light.position, light.direction), 0.01);
  }
  let sc = projectShadow(m, biasedPos(light, P, Ng, L, texelAtP));
  if (outsideShadow(sc)) { return 1.0; }
  // 조명마다 해상도가 달라 레이어의 왼쪽 위 size × size 영역만 쓴다 → 텍스처 uv = 영역 uv × k (영역 밖은 읽지 않게 clamp)
  let size = light.shadowMapSize;
  let k = size / f32(textureDimensions(shadowMaps).x);
  let lo = float2(0.5 / size);
  let hi = float2(1.0 - 0.5 / size);
  if (light.shadowType < 1.5) {
    return textureSampleCompareLevel(shadowMaps, shadowSampler, clamp(sc.xy, lo, hi) * k, layer, sc.z);
  }
  let a = noise * TAU;
  let cs = float2(cos(a), sin(a));
  // 1) 차폐물 탐색
  let searchR = (2.0 + 22.0 * light.softness) / size;
  var sum = 0.0;
  var cnt = 0.0;
  for (var i = 0; i < PCF_SAMPLES; i++) {
    let uv = sc.xy + rot2(POISSON[i], cs) * searchR;
    let c = vec2i(clamp(uv * size, float2(0.0), float2(size - 1.0)));
    let d = textureLoad(shadowMaps, c, layer, 0);
    if (d < sc.z) { sum += d; cnt += 1.0; }
  }
  if (cnt < 0.5) { return 1.0; }
  // 2) 반그림자 폭만큼 PCF
  let r = clamp(penumbraTexels(light, sc.z, sum / cnt, texelAtP), 1.0, 32.0) / size;
  var lit = 0.0;
  for (var i = 0; i < PCF_SAMPLES; i++) {
    lit += textureSampleCompareLevel(shadowMaps, shadowSampler, clamp(sc.xy + rot2(POISSON[i], cs) * r, lo, hi) * k, layer, sc.z);
  }
  return lit / f32(PCF_SAMPLES);
}

// ── 히어로: 하이트필드 자기그림자 (붓자국이 옆 붓자국에 드리우는 그림자) ──
fn microShadow(uv: float2, h0: f32, Llocal: float3, light: Light) -> f32 {
  if (Llocal.z >= 0.0) { return 0.0; }
  let hs = max(frame.heightScale, 1e-5);
  // 월드 길이 1 당 (u, v, 정규화 높이) 변화량. 높이는 로컬 -z 방향
  let d = float3(Llocal.x / frame.paintSize.x, -Llocal.y / frame.paintSize.y, -Llocal.z / hs);
  let start = h0 + 0.002;
  let tMax = min((1.0 - start) / d.z, 0.06);
  if (tMax <= 0.0) { return 1.0; }
  let texel = frame.paintSize.x / f32(textureDimensions(heightTex).x);
  let steps = i32(frame.microSteps);
  let k = select(mix(48.0, 5.0, light.softness), 400.0, light.shadowType < 1.5);
  var res = 1.0;
  for (var i = 1; i <= steps; i++) {
    let f = f32(i) / f32(steps);
    let t = texel * 0.75 + tMax * f * f;
    let p = float3(uv, start) + d * t;
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) { break; }
    let dh = (p.z - paintHeight(p.xy)) * hs;
    res = min(res, k * dh / t);
    if (res <= 0.0) { break; }
  }
  return saturate(res);
}

struct Surface {
  P: float3,
  N: float3,
  Ng: float3,
  V: float3,
  albedo: float3,
  rough: f32,
  f0: float3,
  // PBR 전용 (frame.pbr): diffuse = Base Color × (1 - metallic), Clear Coat 층
  diffuse: float3,
  coat: f32,
  coatRough: f32,
  shadowP: float3,
  impasto: bool,
  h0: f32,
  uv: float2,
  qinv: quaternion,
};

fn shadeLight(light: Light, s: Surface, noise: f32) -> float3 {
  let ls = evalLight(light, s.P);
  if (dot(s.N, ls.L) <= 0.0 && dot(s.Ng, ls.L) <= 0.0) { return float3(0.0); }
  if (cmax(ls.radiance) <= 0.0) { return float3(0.0); }
  var sh = 1.0;
  if (light.shadowLayer >= 0.0 && light.shadowType > 0.5) {
    sh = shadowFactor(light, s.shadowP, s.Ng, ls.L, noise);
    if (s.impasto && frame.microShadow > 0.5) {
      sh *= microShadow(s.uv, s.h0, quat_rotate(s.qinv, ls.L), light);
    }
    sh = mix(1.0, sh, light.shadowStrength);
  }
  if (frame.pbr > 0.5) {
    return brdfPbr(s.N, s.V, ls.L, s.diffuse, s.f0, s.rough, s.coat, s.coatRough) * ls.radiance * sh;
  }
  return brdf(s.N, s.V, ls.L, s.albedo, s.rough, s.f0) * ls.radiance * sh;
}

// 벽면 접선 기저 (축 정렬 벽 가정)
fn wallBasis(N: float3) -> mat2x3f {
  if (abs(N.x) > 0.5) { return mat2x3f(float3(0.0, 0.0, -sign(N.x)), float3(0.0, 1.0, 0.0)); }
  if (abs(N.z) > 0.5) { return mat2x3f(float3(sign(N.z), 0.0, 0.0), float3(0.0, 1.0, 0.0)); }
  return mat2x3f(float3(1.0, 0.0, 0.0), float3(0.0, 0.0, 1.0));
}

@fragment
fn fsMain(in: VSOut) -> @location(0) float4 {
  // 미분은 분기 전에 (균일 제어 흐름)
  let duvx = dpdx(in.uv);
  let duvy = dpdy(in.uv);
  let isRefl = frame.isReflection > 0.5;
  if (isRefl && (in.material == MAT_FLOOR || in.worldPos.y < frame.floorY - 0.002)) { discard; }

  let noise = ign(in.clip.xy);
  var s: Surface;
  s.P = in.worldPos;
  s.Ng = normalize(in.normal);
  s.N = s.Ng;
  s.V = normalize(frame.cameraPos - s.P);
  s.albedo = float3(0.5);
  s.rough = 0.9;
  s.f0 = float3(0.04);
  s.shadowP = s.P;
  s.impasto = false;
  s.h0 = 0.0;
  s.uv = in.uv;
  s.qinv = quat_identity();
  s.diffuse = float3(0.0);
  s.coat = 0.0;
  s.coatRough = 0.1;
  var ao = 1.0;
  var emissive = float3(0.0);

  // PBR 재질 (벽·천장·바닥·캔버스). PBR 이 꺼져 있으면 요철 배율 1 = 이전과 같음
  let pbr = frame.pbr > 0.5;
  let mi = materialIndex(in.material);
  let mat = frame.materials[min(mi, 3u)];
  let usesMat = pbr && mi < 4u;
  let nk = select(1.0, mat.normal, usesMat);

  var layer = 0;
  var rotation = quat_identity();
  if (in.inst != NO_INSTANCE) {
    let inst = instances[in.inst];
    layer = i32(inst.layer + 0.5);
    rotation = inst.rotation;
  }

  switch (in.material) {
    case 0u, 10u: { // 벽 / 끝 벽
      let B = wallBasis(s.Ng);
      let p2 = float2(dot(s.P, B[0]), s.P.y);
      s.albedo = wallAlbedo(p2, frame.wallTone);
      if (in.material == MAT_ENDWALL) { s.albedo *= float3(0.58, 0.55, 0.52); }
      s.N = wallNormal(p2, B[0], B[1], s.Ng, nk);
      s.rough = 0.92;
      ao = mix(0.72, 1.0, smoothstep(0.0, 0.3, s.P.y - frame.floorY));
    }
    case 1u: { // 바닥
      s.albedo = floorAlbedo(s.P.xz);
      s.rough = 0.42;
      if (frame.sceneKind < 0.5) {
        // 히어로 감상실: 짙은 원목 마감 → 작품 반사가 은은하게 드러난다
        s.albedo *= 0.5;
        s.rough = 0.32;
      }
      if (usesMat) { s.N = floorNormal(s.P.xz, nk); }
    }
    case 2u: { // 캔버스 옆면 (그림 가장자리 색을 감싼 gallery wrap)
      s.albedo = textureSampleGrad(artTex, linSampler, in.uv, layer, duvx, duvy).rgb * 0.9;
      s.rough = 0.7;
    }
    case 3u: {
      s.albedo = linenAlbedo(in.uv);
      s.rough = 0.95;
    }
    case 4u: { // 작품 사진 (일반 텍스처) + 바니시 + 캔버스 결
      s.albedo = textureSampleGrad(artTex, linSampler, in.uv, layer, duvx, duvy).rgb;
      let w = vnoise(in.uv * float2(700.0, 700.0)) - 0.5;
      let T = quat_rotate(rotation, float3(1.0, 0.0, 0.0));
      s.N = normalize(s.Ng + T * w * 0.04 * nk);
      s.rough = frame.paintRough + 0.12;
    }
    case 5u: { // 히어로 임파스토 (하이트맵)
      s.albedo = textureSampleGrad(artTex, linSampler, in.uv, 0, duvx, duvy).rgb;
      let nm = textureSampleGrad(normalTex, linSampler, in.uv, duvx, duvy);
      s.N = normalize(quat_rotate(rotation, float3(nm.x * nk, nm.y * nk, -nm.z)));
      ao = mix(1.0, nm.w, frame.aoStrength);
      s.rough = frame.paintRough;
      s.h0 = paintHeight(in.uv);
      s.impasto = true;
      s.shadowP = in.basePos;
      s.qinv = quat_conjugate(rotation);
    }
    case 6u: { // 천장
      s.albedo = float3(0.86, 0.85, 0.83) * (0.97 + 0.05 * vnoise(s.P.xz * 3.0));
      s.rough = 0.95;
    }
    case 7u: { // 조명 하우징 (흑연색 금속)
      s.albedo = float3(0.04, 0.04, 0.045);
      s.f0 = float3(0.35);
      s.rough = 0.38;
    }
    case 8u: { // 조명 발광면
      emissive = float3(1.0, 0.86, 0.66) * frame.emissive;
      s.albedo = float3(0.0);
    }
    case 9u: { // 걸레받이 / 몰딩
      s.albedo = float3(0.13, 0.12, 0.11);
      s.rough = 0.55;
    }
    default: {}
  }

  // PBR: Metallic-Roughness → diffuse / F0. 재질이 없는 부품(하우징·몰딩)은 위 값 그대로
  s.diffuse = s.albedo;
  if (usesMat) {
    let base = s.albedo * mat.tint;
    s.albedo = base;
    s.diffuse = base * (1.0 - mat.metallic);
    s.f0 = mix(float3(0.16 * mat.specular * mat.specular), base, mat.metallic);
    if (mi == MATI_CANVAS) {
      // 그림면은 위에서 정한 물감 roughness(= 캔버스 roughness), 옆면은 조금 더 거칠게, 뒷면 리넨은 그대로
      if (in.material == MAT_SIDE) { s.rough = saturate(mat.roughness + 0.15); }
      if (in.material != MAT_BACK) {
        s.coat = mat.clearCoat;
        s.coatRough = mat.coatRough;
      }
    } else {
      s.rough = mat.roughness;
      s.coat = mat.clearCoat;
      s.coatRough = mat.coatRough;
    }
  }
  if (pbr) { s.rough = clamp(s.rough, 0.045, 1.0); }

  // SSAO: 환경광 전체 + 직접광 일부(aoDirect)를 가린다 → 벽·바닥·천장 모서리 음영
  var ssao = 1.0;
  if (frame.ssaoMode > 0.5 && !isRefl) {
    ssao = textureSampleLevel(aoTex, linSampler, in.clip.xy / frame.rtSize, 0.0).r;
    if (frame.ssaoMode > 1.5) { return float4(float3(ssao), 1.0); }
  }

  // 평면 반사 샘플 (바닥만. 균일 제어 흐름 밖에서 쓰므로 textureSampleLevel)
  var planar = float4(0.0);
  if (!isRefl && in.material == MAT_FLOOR && frame.reflStrength > 0.0) {
    let grain = (vnoise(s.P.xz * float2(3.0, 40.0)) - 0.5) * frame.reflDistort;
    let suv = in.clip.xy / frame.rtSize + float2(grain, grain * 0.3);
    planar = textureSampleLevel(reflTex, linSampler, suv, 0.0);
  }

  var color: float3;
  if (pbr) {
    color = ambientPbr(s, planar, in.material == MAT_FLOOR && !isRefl) * ao * ssao + emissive;
  } else {
    color = s.albedo * envColor(s.N, frame.ambient) * ao * ssao + emissive;
  }
  var direct = float3(0.0);

  let dirCount = u32(frame.dirCount);
  let lightCount = u32(frame.lightCount);
  for (var i = 0u; i < dirCount; i++) {
    direct += shadeLight(lights[i], s, noise);
  }
  if (isRefl) {
    // 반사 패스는 다른 카메라이므로 타일 목록 대신 전체 조명을 순회 (저해상도라 비용이 작다)
    for (var i = dirCount; i < lightCount; i++) {
      direct += shadeLight(lights[i], s, noise);
    }
  } else {
    let tile = vec2u(in.clip.xy / TILE_SIZE);
    let base = (tile.y * u32(frame.tilesX) + tile.x) * TILE_STRIDE;
    let cnt = min(tileLights[base], MAX_LIGHTS_PER_TILE);
    for (var k = 0u; k < cnt; k++) {
      direct += shadeLight(lights[tileLights[base + 1u + k]], s, noise);
    }
  }
  color += direct * mix(1.0, ssao, frame.aoDirect);

  if (isRefl) {
    return float4(color, max(s.P.y - frame.floorY, 0.0));
  }

  // 바닥 평면 반사 (은은하게: 강도 × 프레넬 × 바닥에서 멀수록 감쇠). PBR 은 ambientPbr 에서 처리
  if (!pbr && in.material == MAT_FLOOR && frame.reflStrength > 0.0) {
    let fade = exp(-planar.a * frame.reflFade);
    let F = 0.04 + 0.96 * schlickWeight(saturate(dot(s.N, s.V)));
    let fres = mix(1.0, F * 4.0, frame.reflFresnel);
    color += planar.rgb * frame.reflStrength * fade * fres;
  }
  return float4(color, 1.0);
}

// 머티리얼 ID → 관리자 재질 슬롯 (4 = 재질 없음)
fn materialIndex(m: u32) -> u32 {
  switch (m) {
    case 0u, 10u: { return MATI_WALL; }
    case 6u: { return MATI_CEILING; }
    case 1u: { return MATI_FLOOR; }
    case 2u, 3u, 4u, 5u: { return MATI_CANVAS; }
    default: { return 4u; }
  }
}

// PBR 환경광: 확산(반구 환경) + 반사(split-sum 근사 × 반사 방향 환경). Clear Coat 는 위에 한 층 더.
// 바닥은 평면 반사 텍스처가 가장 매끈한 층(코트가 있으면 코트, 없으면 기본층)의 반사 방향 환경을 대신한다.
// 평면 반사 Strength 0.5 = 물리값 그대로, 1 = 2배.
fn ambientPbr(s: Surface, planar: float4, isFloor: bool) -> float3 {
  let NoV = max(dot(s.N, s.V), 1e-4);
  let envN = envColor(s.N, frame.ambient);
  // 거칠수록 반사 방향 환경이 노멀 방향 쪽으로 퍼진다
  var envR = mix(envColor(reflect(-s.V, s.N), frame.ambient), envN, s.rough * s.rough);
  var envC = mix(envColor(reflect(-s.V, s.N), frame.ambient), envN, s.coatRough * s.coatRough);

  if (isFloor && frame.reflStrength > 0.0) {
    let w = exp(-planar.a * frame.reflFade);
    let refl = planar.rgb * (2.0 * frame.reflStrength);
    if (s.coat > 0.0) {
      envC = mix(envC, refl, w);
    } else {
      envR = mix(envR, refl, w * (1.0 - s.rough));
    }
  }

  var c = s.diffuse * envN + envBRDFApprox(s.f0, s.rough, NoV) * envR;
  if (s.coat > 0.0) {
    let Fc = F_Schlick1(0.04, 1.0, NoV) * s.coat;
    let Ec = envBRDFApprox(float3(0.04), s.coatRough, NoV).x * s.coat;
    c = c * (1.0 - Fc) + Ec * envC;
  }
  return c;
}

// ── 깊이·노멀 사전 패스 (SSAO / 타일 깊이 범위) ─────────────────
// 출력: xyz = 뷰공간 노멀, w = 뷰공간 깊이(+z 앞쪽). 배경은 큰 값으로 클리어된다.
@fragment
fn fsPrepass(in: VSOut) -> @location(0) float4 {
  let vp = (frame.view * float4(in.worldPos, 1.0)).xyz;
  var n = normalize((frame.view * float4(normalize(in.normal), 0.0)).xyz);
  // 양면 메시: 카메라를 등진 노멀은 뒤집는다 (뷰공간에서 카메라 쪽 = -z)
  if (dot(n, vp) > 0.0) { n = -n; }
  return float4(n, vp.z);
}

// ── 와이어프레임 (line-list) ─────────────────────────────────
struct WireOut {
  @builtin(position) clip: float4,
  @location(0) color: float3,
};

@vertex
fn vsWireStatic(@location(0) pos: float3) -> WireOut {
  var o: WireOut;
  o.clip = frame.viewProj * float4(pos, 1.0);
  o.clip.z -= 1e-5 * o.clip.w;
  o.color = float3(0.25, 0.75, 1.0);
  return o;
}

@vertex
fn vsWireCanvas(@location(0) pos: float3, @builtin(instance_index) ii: u32) -> WireOut {
  let p = instanceToWorld(instances[ii], pos, frame.reveal);
  var o: WireOut;
  o.clip = frame.viewProj * float4(p, 1.0);
  o.clip.z -= 1e-5 * o.clip.w;
  o.color = float3(1.0, 0.7, 0.25);
  return o;
}

@vertex
fn vsWireHero(@location(0) uv: float2) -> WireOut {
  let lp = heroLocal(uv) - float3(0.0, 0.0, paintHeight(uv) * frame.heightScale);
  let p = instanceToWorld(instances[0], lp, 1.0);
  var o: WireOut;
  o.clip = frame.viewProj * float4(p, 1.0);
  o.clip.z -= 1e-5 * o.clip.w;
  o.color = float3(1.0, 0.55, 0.35);
  return o;
}

@fragment
fn fsWire(in: WireOut) -> @location(0) float4 {
  return float4(in.color * 2.0, 1.0);
}

// ── 조명 기즈모 (관리자 미리보기) ────────────────────────────
@vertex
fn vsGizmo(@location(0) pos: float3, @location(1) color: float3) -> WireOut {
  var o: WireOut;
  o.clip = frame.viewProj * float4(pos, 1.0);
  o.color = color;
  return o;
}

@fragment
fn fsGizmo(in: WireOut) -> @location(0) float4 {
  return float4(in.color * 3.0, 1.0);
}

// 가려진 부분 (깊이 greater) — 옅게
@fragment
fn fsGizmoHidden(in: WireOut) -> @location(0) float4 {
  return float4(in.color * 0.55, 1.0);
}
