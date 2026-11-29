// WebAssembly SIMD 수학 라이브러리 래퍼 (wasm/math.wat → public/wasm/math.wasm)
// 메인 스레드와 Web Worker 양쪽에서 같은 모듈을 쓴다.
//
// 메모리 배치
//   [0, 4096)      스크래치 슬롯 (단일 연산 인자/결과)
//   [65536, ...)   배치 힙 (정점 버퍼, 행렬 배열 등) — alloc()/free() 로 관리
import type { dualquaternion, float3, float4x4, quaternion, screw } from "./types";

interface MathExports {
  memory: WebAssembly.Memory;
  f44_mul(out: number, a: number, b: number): void;
  f44_mul_f4(out: number, m: number, v: number): void;
  f44_mul_batch(out: number, a: number, b: number, count: number): void;
  f44_transpose(out: number, m: number): void;
  f44_inverse(out: number, m: number): number;
  f44_trs(out: number, t: number, q: number, s: number): void;
  f44_view(out: number, pos: number, q: number): void;
  f44_look_at(out: number, eye: number, target: number, up: number): void;
  f44_perspective(out: number, fovY: number, aspect: number, near: number, far: number): void;
  f44_ortho(out: number, l: number, r: number, b: number, t: number, n: number, f: number): void;
  f44_frustum_planes(out: number, m: number): void;
  cull_spheres(planes: number, spheres: number, count: number, out: number): number;
  transform_vertices(m: number, ptr: number, stride: number, count: number, nOff: number): void;
  quat_mul(out: number, a: number, b: number): void;
  quat_rotate(out: number, q: number, v: number): void;
  quat_normalize(out: number, q: number): void;
  quat_euler_zxy(out: number, x: number, y: number, z: number): void;
  quat_axis_angle(out: number, axis: number, angle: number): void;
  quat_look_rotation(out: number, forward: number, up: number): void;
  quat_slerp(out: number, a: number, b: number, t: number): void;
  quat_conjugate(out: number, q: number): void;
  quat_to_euler_zxy(out: number, q: number): void;
  quat_to_mat3(out: number, q: number): void;
  quat_from_mat3(out: number, m: number): void;
  dq_from_rt(out: number, r: number, t: number): void;
  dq_from_mat3(out: number, m: number, t: number): void;
  dq_from_mat4(out: number, m: number): void;
  dq_to_rt(outR: number, outT: number, q: number): void;
  dq_to_mat4(out: number, q: number): void;
  dq_conjugate0(out: number, q: number): void;
  dq_conjugate1(out: number, q: number): void;
  dq_mul(out: number, a: number, b: number): void;
  dq_transform(out: number, q: number, v: number): void;
  dq_scale(out: number, q: number, s: number): void;
  dq_dot(a: number, b: number): number;
  dq_normalize(out: number, q: number): void;
  dq_lerp(out: number, a: number, b: number, t: number): void;
  dq_to_screw(out: number, q: number): void;
  dq_from_screw(out: number, o: number, d: number, l: number, m: number): void;
  dq_sclerp(out: number, a: number, b: number, t: number): void;
  dq_sclerp_debug(out: number, dbg: number, a: number, b: number, t: number): void;
}

// 스크래치 슬롯 (바이트 오프셋, 16B 정렬)
const S_A = 0;
const S_B = 64;
const S_OUT = 192;
const S_V0 = 512;
const S_V1 = 528;
const S_V2 = 544;
const S_V3 = 560;
const S_DBG = 320; // dq_sclerp_debug 출력 3 × float3 (16B 간격)
const S_SCREW = 384; // 스크류 파라미터 48B
// 3072~3135 는 wasm 내부 스크래치(dq_sclerp)
const HEAP_BASE = 65536;

export class WasmMath {
  private x: MathExports;
  private f32!: Float32Array;
  private u8!: Uint8Array;
  private heapTop = HEAP_BASE;

  constructor(instance: WebAssembly.Instance) {
    this.x = instance.exports as unknown as MathExports;
    this.refreshViews();
  }

  private refreshViews() {
    this.f32 = new Float32Array(this.x.memory.buffer);
    this.u8 = new Uint8Array(this.x.memory.buffer);
  }

  private put(ptr: number, v: ArrayLike<number>) {
    this.f32.set(v, ptr >> 2);
  }

  private getMat(ptr: number, out?: float4x4): float4x4 {
    const r = out ?? new Float32Array(16);
    r.set(this.f32.subarray(ptr >> 2, (ptr >> 2) + 16));
    return r;
  }

  private get3(ptr: number): float3 {
    const i = ptr >> 2;
    return [this.f32[i], this.f32[i + 1], this.f32[i + 2]];
  }

  private get4(ptr: number): quaternion {
    const i = ptr >> 2;
    return [this.f32[i], this.f32[i + 1], this.f32[i + 2], this.f32[i + 3]];
  }

  // ── float4x4 ──
  mul(a: ArrayLike<number>, b: ArrayLike<number>, out?: float4x4): float4x4 {
    this.put(S_A, a);
    this.put(S_B, b);
    this.x.f44_mul(S_OUT, S_A, S_B);
    return this.getMat(S_OUT, out);
  }

  /** 투영 후 w 로 나눈 점 */
  mulPoint(m: ArrayLike<number>, p: float3): float3 {
    this.put(S_A, m);
    this.put(S_V0, [p[0], p[1], p[2], 1]);
    this.x.f44_mul_f4(S_V1, S_A, S_V0);
    const r = this.get4(S_V1);
    return [r[0] / r[3], r[1] / r[3], r[2] / r[3]];
  }

  mulVector4(m: ArrayLike<number>, v: ArrayLike<number>): [number, number, number, number] {
    this.put(S_A, m);
    this.put(S_V0, v);
    this.x.f44_mul_f4(S_V1, S_A, S_V0);
    return this.get4(S_V1);
  }

  transpose(m: ArrayLike<number>, out?: float4x4): float4x4 {
    this.put(S_A, m);
    this.x.f44_transpose(S_OUT, S_A);
    return this.getMat(S_OUT, out);
  }

  inverse(m: ArrayLike<number>, out?: float4x4): float4x4 {
    this.put(S_A, m);
    this.x.f44_inverse(S_OUT, S_A);
    return this.getMat(S_OUT, out);
  }

  trs(t: float3, q: quaternion, s: float3, out?: float4x4): float4x4 {
    this.put(S_V0, t);
    this.put(S_V1, q);
    this.put(S_V2, s);
    this.x.f44_trs(S_OUT, S_V0, S_V1, S_V2);
    return this.getMat(S_OUT, out);
  }

  /** 카메라 위치/회전 → 뷰 행렬 */
  view(pos: float3, rot: quaternion, out?: float4x4): float4x4 {
    this.put(S_V0, pos);
    this.put(S_V1, rot);
    this.x.f44_view(S_OUT, S_V0, S_V1);
    return this.getMat(S_OUT, out);
  }

  lookAt(eye: float3, target: float3, up: float3, out?: float4x4): float4x4 {
    this.put(S_V0, eye);
    this.put(S_V1, target);
    this.put(S_V2, up);
    this.x.f44_look_at(S_OUT, S_V0, S_V1, S_V2);
    return this.getMat(S_OUT, out);
  }

  perspective(fovY: number, aspect: number, near: number, far: number, out?: float4x4): float4x4 {
    this.x.f44_perspective(S_OUT, fovY, aspect, near, far);
    return this.getMat(S_OUT, out);
  }

  ortho(l: number, r: number, b: number, t: number, n: number, f: number, out?: float4x4): float4x4 {
    this.x.f44_ortho(S_OUT, l, r, b, t, n, f);
    return this.getMat(S_OUT, out);
  }

  /** 절두체 6평면 (24 floats, 법선은 안쪽) */
  frustumPlanes(viewProj: ArrayLike<number>): Float32Array {
    this.put(S_A, viewProj);
    this.x.f44_frustum_planes(S_B, S_A);
    return this.f32.slice(S_B >> 2, (S_B >> 2) + 24);
  }

  /** spheres: [cx, cy, cz, r] × n → 절두체 안에 보이는지 (1/0) */
  cullSpheres(viewProj: ArrayLike<number>, spheres: Float32Array): Uint8Array {
    const n = spheres.length / 4;
    this.put(S_A, viewProj);
    this.x.f44_frustum_planes(S_B, S_A);
    const sp = this.alloc(spheres.byteLength);
    const out = this.alloc(n);
    this.f32.set(spheres, sp >> 2);
    this.x.cull_spheres(S_B, sp, n, out);
    const r = this.u8.slice(out, out + n);
    this.free(sp);
    return r;
  }

  /** A × B[i] 배치 곱 */
  mulBatch(a: ArrayLike<number>, bs: Float32Array): Float32Array {
    const n = bs.length / 16;
    const pa = this.alloc(64);
    const pb = this.alloc(bs.byteLength);
    const po = this.alloc(bs.byteLength);
    this.f32.set(a, pa >> 2);
    this.f32.set(bs, pb >> 2);
    this.x.f44_mul_batch(po, pa, pb, n);
    const r = this.f32.slice(po >> 2, (po >> 2) + n * 16);
    this.free(pa);
    return r;
  }

  /**
   * 인터리브 정점 배열의 position/normal 을 행렬로 제자리 변환 (SIMD 배치).
   * strideFloats: 정점당 float 수, normalOffset: normal 시작 float 인덱스(-1 이면 없음)
   */
  transformVertices(m: ArrayLike<number>, verts: Float32Array, strideFloats: number, normalOffset: number) {
    const count = verts.length / strideFloats;
    const pm = this.alloc(64);
    const pv = this.alloc(verts.byteLength + 16); // SIMD 로드가 마지막 정점 뒤를 읽는다
    this.f32.set(m, pm >> 2);
    this.f32.set(verts, pv >> 2);
    this.x.transform_vertices(pm, pv, strideFloats * 4, count, normalOffset < 0 ? -1 : normalOffset * 4);
    verts.set(this.f32.subarray(pv >> 2, (pv >> 2) + verts.length));
    this.free(pm);
  }

  // ── quaternion ──
  qmul(a: quaternion, b: quaternion): quaternion {
    this.put(S_V0, a);
    this.put(S_V1, b);
    this.x.quat_mul(S_V2, S_V0, S_V1);
    return this.get4(S_V2);
  }

  rotate(q: quaternion, v: float3): float3 {
    this.put(S_V0, q);
    this.put(S_V1, [v[0], v[1], v[2], 0]);
    this.x.quat_rotate(S_V2, S_V0, S_V1);
    return this.get3(S_V2);
  }

  qnormalize(q: quaternion): quaternion {
    this.put(S_V0, q);
    this.x.quat_normalize(S_V1, S_V0);
    return this.get4(S_V1);
  }

  /** Unity quaternion.EulerZXY (라디안) */
  eulerZXY(x: number, y: number, z: number): quaternion {
    this.x.quat_euler_zxy(S_V0, x, y, z);
    return this.get4(S_V0);
  }

  /** eulerZXY 의 역: 쿼터니언 → (x = pitch, y = yaw, z = roll) 라디안 */
  toEulerZXY(q: quaternion): float3 {
    this.put(S_V0, q);
    this.x.quat_to_euler_zxy(S_V1, S_V0);
    return this.get3(S_V1);
  }

  axisAngle(axis: float3, angle: number): quaternion {
    this.put(S_V0, [axis[0], axis[1], axis[2], 0]);
    this.x.quat_axis_angle(S_V1, S_V0, angle);
    return this.get4(S_V1);
  }

  lookRotation(forward: float3, up: float3 = [0, 1, 0]): quaternion {
    this.put(S_V0, [forward[0], forward[1], forward[2], 0]);
    this.put(S_V1, [up[0], up[1], up[2], 0]);
    this.x.quat_look_rotation(S_V2, S_V0, S_V1);
    return this.get4(S_V2);
  }

  slerp(a: quaternion, b: quaternion, t: number): quaternion {
    this.put(S_V0, a);
    this.put(S_V1, b);
    this.x.quat_slerp(S_V3, S_V0, S_V1, t);
    return this.get4(S_V3);
  }

  qconjugate(q: quaternion): quaternion {
    this.put(S_V0, q);
    this.x.quat_conjugate(S_V1, S_V0);
    return this.get4(S_V1);
  }

  /** 회전 행렬 (열우선 3열, 각 열 float3) — <참고_dq> Quaternion::toMat */
  quatToMat3(q: quaternion): [float3, float3, float3] {
    this.put(S_V0, q);
    this.x.quat_to_mat3(S_OUT, S_V0);
    return [this.get3(S_OUT), this.get3(S_OUT + 16), this.get3(S_OUT + 32)];
  }

  /** 회전 행렬(열 3개) → 쿼터니언 — <참고_dq> Quaternion::fromMat */
  quatFromMat3(cols: [float3, float3, float3]): quaternion {
    cols.forEach((c, i) => this.put(S_A + i * 16, [c[0], c[1], c[2], 0]));
    this.x.quat_from_mat3(S_V0, S_A);
    return this.get4(S_V0);
  }

  // ── dual quaternion (<참고_dq> UtilityCS.hlsl) ──
  // 곱셈 규약: dqMul(a, b) = a∘b (b 를 먼저 적용) — HLSL DualQuaternion::mul(b, a) 와 같은 결과
  private putDq(ptr: number, q: dualquaternion) {
    this.put(ptr, q.real);
    this.put(ptr + 16, q.dual);
  }

  private getDq(ptr: number): dualquaternion {
    return { real: this.get4(ptr), dual: this.get4(ptr + 16) };
  }

  /** 회전·이동 → DQ (fromRigidParam) */
  dqFromRT(r: quaternion, t: float3): dualquaternion {
    this.put(S_V0, r);
    this.put(S_V1, [t[0], t[1], t[2], 0]);
    this.x.dq_from_rt(S_OUT, S_V0, S_V1);
    return this.getDq(S_OUT);
  }

  /** 열우선 강체 행렬(스케일 없음) → DQ */
  dqFromMat4(m: ArrayLike<number>): dualquaternion {
    this.put(S_A, m);
    this.x.dq_from_mat4(S_OUT, S_A);
    return this.getDq(S_OUT);
  }

  /** DQ → 회전·이동 (toRigidParam) */
  dqToRT(q: dualquaternion): { r: quaternion; t: float3 } {
    this.putDq(S_A, q);
    this.x.dq_to_rt(S_V0, S_V1, S_A);
    return { r: this.get4(S_V0), t: this.get3(S_V1) };
  }

  /** DQ → 열우선 강체 행렬 */
  dqToMat4(q: dualquaternion, out?: float4x4): float4x4 {
    this.putDq(S_A, q);
    this.x.dq_to_mat4(S_OUT, S_A);
    return this.getMat(S_OUT, out);
  }

  /** 쿼터니언 켤레 (단위 DQ 의 역변환) */
  dqConjugate0(q: dualquaternion): dualquaternion {
    this.putDq(S_A, q);
    this.x.dq_conjugate0(S_OUT, S_A);
    return this.getDq(S_OUT);
  }

  /** 쿼터니언 켤레 + 듀얼 수 켤레 */
  dqConjugate1(q: dualquaternion): dualquaternion {
    this.putDq(S_A, q);
    this.x.dq_conjugate1(S_OUT, S_A);
    return this.getDq(S_OUT);
  }

  /** a∘b : b 를 먼저 적용한 뒤 a */
  dqMul(a: dualquaternion, b: dualquaternion): dualquaternion {
    this.putDq(S_A, a);
    this.putDq(S_B, b);
    this.x.dq_mul(S_OUT, S_A, S_B);
    return this.getDq(S_OUT);
  }

  /** 점 변환 R·v + t */
  dqTransform(q: dualquaternion, v: float3): float3 {
    this.putDq(S_A, q);
    this.put(S_V0, [v[0], v[1], v[2], 0]);
    this.x.dq_transform(S_V1, S_A, S_V0);
    return this.get3(S_V1);
  }

  dqScale(q: dualquaternion, s: number): dualquaternion {
    this.putDq(S_A, q);
    this.x.dq_scale(S_OUT, S_A, s);
    return this.getDq(S_OUT);
  }

  dqDot(a: dualquaternion, b: dualquaternion): number {
    this.putDq(S_A, a);
    this.putDq(S_B, b);
    return this.x.dq_dot(S_A, S_B);
  }

  /** 단위 DQ 로 정규화 (|real| = 1, real·dual = 0) */
  dqNormalize(q: dualquaternion): dualquaternion {
    this.putDq(S_A, q);
    this.x.dq_normalize(S_OUT, S_A);
    return this.getDq(S_OUT);
  }

  /** 이동은 선형, 회전은 slerp 로 따로 보간 (<참고_dq> Lerp) */
  dqLerp(a: dualquaternion, b: dualquaternion, t: number): dualquaternion {
    this.putDq(S_A, a);
    this.putDq(S_B, b);
    this.x.dq_lerp(S_OUT, S_A, S_B, t);
    return this.getDq(S_OUT);
  }

  dqToScrew(q: dualquaternion): screw {
    this.putDq(S_A, q);
    this.x.dq_to_screw(S_SCREW, S_A);
    const h = this.get4(S_SCREW);
    return { o: h[0], d: h[1], l: this.get3(S_SCREW + 16), m: this.get3(S_SCREW + 32) };
  }

  dqFromScrew(s: screw): dualquaternion {
    this.put(S_V0, [s.l[0], s.l[1], s.l[2], 0]);
    this.put(S_V1, [s.m[0], s.m[1], s.m[2], 0]);
    this.x.dq_from_screw(S_OUT, s.o, s.d, S_V0, S_V1);
    return this.getDq(S_OUT);
  }

  /**
   * 스크류 선형 보간 (ScLERP, <참고_dq> scLerp). a → b 를 하나의 나선 운동으로 등속 보간한다.
   * 원본과 달리 모든 각도에서 스크류를 쓰고, 회전이 거의 없으면 순수 이동으로 처리한다.
   */
  dqScLerp(a: dualquaternion, b: dualquaternion, t: number): dualquaternion {
    this.putDq(S_A, a);
    this.putDq(S_B, b);
    this.x.dq_sclerp(S_OUT, S_A, S_B, t);
    return this.getDq(S_OUT);
  }

  /** ScLERP + 디버그(<참고_dq> scLerp_debug): rp 스크류 축 위의 점, rb·rl 축 방향 이동의 시작·끝 (월드) */
  dqScLerpDebug(a: dualquaternion, b: dualquaternion, t: number): { q: dualquaternion; rp: float3; rb: float3; rl: float3 } {
    this.putDq(S_A, a);
    this.putDq(S_B, b);
    this.x.dq_sclerp_debug(S_OUT, S_DBG, S_A, S_B, t);
    return { q: this.getDq(S_OUT), rp: this.get3(S_DBG), rb: this.get3(S_DBG + 16), rl: this.get3(S_DBG + 32) };
  }

  /** 카메라 등에 쓰는 편의 함수: 두 위치·회전 사이를 ScLERP 로 보간 */
  scLerpPose(posA: float3, rotA: quaternion, posB: float3, rotB: quaternion, t: number): { pos: float3; rot: quaternion } {
    const q = this.dqScLerp(this.dqFromRT(rotA, posA), this.dqFromRT(rotB, posB), t);
    const r = this.dqToRT(q);
    return { pos: r.t, rot: r.r };
  }

  /** 회전의 forward(+z) 축 */
  forward(q: quaternion): float3 {
    return this.rotate(q, [0, 0, 1]);
  }

  // ── 배치 힙 (스택식 bump allocator) ──
  alloc(bytes: number): number {
    const ptr = this.heapTop;
    this.heapTop = (this.heapTop + bytes + 15) & ~15;
    const need = this.heapTop - this.x.memory.buffer.byteLength;
    if (need > 0) {
      this.x.memory.grow(Math.ceil(need / 65536));
      this.refreshViews();
    }
    return ptr;
  }

  /** ptr 이후 할당을 모두 해제 */
  free(ptr: number) {
    this.heapTop = Math.max(HEAP_BASE, ptr);
  }
}

const imports = {
  env: {
    sin: Math.sin,
    cos: Math.cos,
    acos: (x: number) => Math.acos(Math.min(1, Math.max(-1, x))),
    tan: Math.tan,
    atan2: Math.atan2,
  },
};

/** wasm SIMD 지원 여부 (v128 명령을 쓰는 최소 모듈 검증) */
export function simdSupported(): boolean {
  try {
    return WebAssembly.validate(
      new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
      ]),
    );
  } catch {
    return false;
  }
}

export async function instantiateMath(bytes: BufferSource): Promise<WasmMath> {
  if (!simdSupported()) throw new Error("이 브라우저는 WebAssembly SIMD 를 지원하지 않습니다.");
  const { instance } = await WebAssembly.instantiate(bytes, imports);
  return new WasmMath(instance);
}

let cached: Promise<WasmMath> | null = null;

export function loadMath(url = "/wasm/math.wasm"): Promise<WasmMath> {
  if (!cached) {
    cached = fetch(url).then(async (res) => {
      if (!res.ok) throw new Error(`${url} 로드 실패 (${res.status})`);
      return instantiateMath(await res.arrayBuffer());
    });
    cached.catch(() => (cached = null));
  }
  return cached;
}
