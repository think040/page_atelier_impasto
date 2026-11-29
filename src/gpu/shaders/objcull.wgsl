// ─────────────────────────────────────────────────────────────
// 작품(캔버스) 절두체 컬링 (compute, math.wgsl + common.wgsl 뒤에 이어 붙인다)
//  시점(view) × 작품(instance) 마다 한 스레드.
//  시점: 0 = 메인 카메라(깊이 사전 패스·SSAO 도 같은 결과를 쓴다), 1 = 반사 카메라, 2 + L = 그림자 레이어 L 의 스포트 조명
//  절두체 6평면은 그 시점의 viewProj 에서 바로 뽑는다(Gribb–Hartmann, WebGPU 깊이 [0, 1]).
//  → FOV · 화면 비율 · near/far · 카메라 이동, 조명의 Spot Angle · Range · Near Plane 변화가 자동으로 반영된다.
//  판정: 경계 구로 먼저 거르고(early-out), 남은 것은 OBB(회전된 박스)로 정밀 판정
//  출력: drawIndexedIndirect 인자 [indexCount, instanceCount(0/1), firstIndex, baseVertex, firstInstance], 시점별 보이는 수
// ─────────────────────────────────────────────────────────────

struct CullParams {
  viewCount: u32,
  instanceCount: u32,
  reveal: f32,
  pad: f32,
};

struct DrawInfo {
  indexCount: u32,
  firstIndex: u32,
  baseVertex: i32,
  firstInstance: u32,
  bounds: float4,   // xyz: 로컬 반 크기(half extents), w: 로컬 중심 z
};

@group(0) @binding(0) var<uniform> params: CullParams;
@group(0) @binding(1) var<storage, read> views: array<float4x4>;
@group(0) @binding(2) var<storage, read> instances: array<Instance>;
@group(0) @binding(3) var<storage, read> draws: array<DrawInfo>;
@group(0) @binding(4) var<storage, read_write> args: array<u32>;
@group(0) @binding(5) var<storage, read_write> visibleCount: array<atomic<u32>>;

fn matRow(m: float4x4, r: u32) -> float4 {
  return float4(m[0][r], m[1][r], m[2][r], m[3][r]);
}

@compute @workgroup_size(64)
fn cullObjects(@builtin(global_invocation_id) gid: vec3u) {
  let n = params.instanceCount;
  if (gid.x >= n * params.viewCount) { return; }
  let v = gid.x / n;
  let i = gid.x % n;
  let d = draws[i];
  let inst = instances[i];

  // 3x3 그리드 작품은 공개(reveal) 전에는 그리지 않는다
  var vis = !(inst.kind > 0.5 && inst.kind < 1.5 && params.reveal <= 0.001);
  if (vis) {
    // 월드 OBB: 중심 c, 반 크기 e, 축 ax/ay/az
    let s = instanceScale(inst, params.reveal);
    let e = d.bounds.xyz * s;
    let c = inst.position + quat_rotate(inst.rotation, float3(0.0, 0.0, d.bounds.w) * s);
    let ax = quat_rotate(inst.rotation, float3(1.0, 0.0, 0.0));
    let ay = quat_rotate(inst.rotation, float3(0.0, 1.0, 0.0));
    let az = quat_rotate(inst.rotation, float3(0.0, 0.0, 1.0));
    let radius = length(e);

    let m = views[v];
    let r0 = matRow(m, 0u);
    let r1 = matRow(m, 1u);
    let r2 = matRow(m, 2u);
    let r3 = matRow(m, 3u);
    // 안쪽이 양수: -w ≤ x ≤ w, -w ≤ y ≤ w, 0 ≤ z ≤ w
    var planes = array<float4, 6>(r3 + r0, r3 - r0, r3 + r1, r3 - r1, r2, r3 - r2);
    for (var k = 0u; k < 6u; k++) {
      let p = planes[k];
      let len = length(p.xyz);
      if (len < 1e-8) { continue; }
      let pn = p / len;
      let dist = dot(pn.xyz, c) + pn.w;
      if (dist >= radius) { continue; }     // 이 평면 기준으로는 완전히 안쪽
      if (dist < -radius) { vis = false; break; } // 경계 구 전체가 바깥 (early-out)
      // OBB 를 평면 법선에 투영한 반경
      let rr = e.x * abs(dot(pn.xyz, ax)) + e.y * abs(dot(pn.xyz, ay)) + e.z * abs(dot(pn.xyz, az));
      if (dist < -rr) { vis = false; break; }
    }
  }

  let o = gid.x * 5u;
  args[o] = d.indexCount;
  args[o + 1u] = select(0u, 1u, vis);
  args[o + 2u] = d.firstIndex;
  args[o + 3u] = bitcast<u32>(d.baseVertex);
  args[o + 4u] = d.firstInstance;
  if (vis) { atomicAdd(&visibleCount[v], 1u); }
}
