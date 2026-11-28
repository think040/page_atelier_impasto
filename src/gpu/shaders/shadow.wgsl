// 섀도우맵 깊이 전용 패스 (math.wgsl + common.wgsl 뒤에 이어 붙인다)
// 조명마다 depth texture array 의 레이어 하나에 그린다. 행렬은 dynamic offset 으로 바꾼다.

struct ShadowView {
  viewProj: float4x4,
  reveal: f32, pad0: f32, pad1: f32, pad2: f32,
};

@group(0) @binding(0) var<uniform> sview: ShadowView;
@group(0) @binding(1) var<storage, read> instances: array<Instance>;

@vertex
fn vsShadowCanvas(@location(0) pos: float3, @builtin(instance_index) ii: u32) -> @builtin(position) float4 {
  let p = instanceToWorld(instances[ii], pos, sview.reveal);
  return sview.viewProj * float4(p, 1.0);
}

@vertex
fn vsShadowStatic(@location(0) pos: float3) -> @builtin(position) float4 {
  return sview.viewProj * float4(pos, 1.0);
}
