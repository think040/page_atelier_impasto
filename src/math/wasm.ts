// WebAssembly SIMD 수학 라이브러리 래퍼 (wasm/math.wat → public/wasm/math.wasm)
// 메인 스레드와 Web Worker 양쪽에서 같은 모듈을 쓴다.
//
// 메모리 배치
//   [0, 4096)      스크래치 슬롯 (단일 연산 인자/결과)
//   [65536, ...)   배치 힙 (정점 버퍼, 행렬 배열 등) — alloc()/free() 로 관리
import type { float3, float4x4, quaternion } from "./types";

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
}

// 스크래치 슬롯 (바이트 오프셋, 16B 정렬)
const S_A = 0;
const S_B = 64;
const S_OUT = 192;
const S_V0 = 512;
const S_V1 = 528;
const S_V2 = 544;
const S_V3 = 560;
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
