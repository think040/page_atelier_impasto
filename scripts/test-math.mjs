// wasm SIMD 수학 라이브러리 검증: JS 스칼라 레퍼런스와 비교
// 실행: npm run test:math
import { readFileSync } from "node:fs";
import wabtInit from "wabt";

const bytes = readFileSync("public/wasm/math.wasm");
const { instance } = await WebAssembly.instantiate(bytes, {
  env: { sin: Math.sin, cos: Math.cos, acos: (x) => Math.acos(Math.min(1, Math.max(-1, x))), tan: Math.tan },
});
const x = instance.exports;
const f32 = () => new Float32Array(x.memory.buffer);
const put = (ptr, v) => f32().set(v, ptr >> 2);
const get = (ptr, n) => Array.from(f32().subarray(ptr >> 2, (ptr >> 2) + n));

let fails = 0;
function check(name, a, b, eps = 1e-4) {
  const bad = a.length !== b.length || a.some((v, i) => Math.abs(v - b[i]) > eps);
  if (bad) {
    fails++;
    console.log(`✗ ${name}\n   wasm: ${a.map((v) => v.toFixed(5)).join(", ")}\n   ref : ${b.map((v) => v.toFixed(5)).join(", ")}`);
  } else console.log(`✓ ${name}`);
}

// ── JS 레퍼런스 (열우선) ──
const mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const rnd = () => Array.from({ length: 16 }, () => Math.random() * 2 - 1);
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] + a[1] * b[3] + a[2] * b[0] - a[0] * b[2],
  a[3] * b[2] + a[2] * b[3] + a[0] * b[1] - a[1] * b[0],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qrot = (q, v) => {
  const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
  return p.slice(0, 3);
};
const norm4 = (q) => {
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
};

// f44_mul
const A = rnd(), B = rnd();
put(0, A); put(64, B); x.f44_mul(128, 0, 64);
check("f44_mul", get(128, 16), mul(A, B));
// aliasing out == a
put(0, A); x.f44_mul(0, 0, 64);
check("f44_mul (out==a)", get(0, 16), mul(A, B));

// transpose
put(0, A); x.f44_transpose(128, 0);
check("f44_transpose", get(128, 16), A.map((_, i) => A[(i % 4) * 4 + Math.floor(i / 4)]));

// inverse
const M = [2, 0.3, 0.1, 0, -0.2, 1.5, 0.4, 0, 0.1, -0.3, 1.2, 0, 3, -2, 1, 1];
put(0, M); x.f44_inverse(64, 0);
const I = mul(M, get(64, 16));
check("f44_inverse (M * M^-1 = I)", I, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

// batch
const Bs = [...rnd(), ...rnd(), ...rnd()];
put(0, A); put(1024, Bs); x.f44_mul_batch(4096, 0, 1024, 3);
check("f44_mul_batch", get(4096, 48), [...mul(A, Bs.slice(0, 16)), ...mul(A, Bs.slice(16, 32)), ...mul(A, Bs.slice(32, 48))]);

// quaternion
const qa = norm4([0.3, -0.5, 0.2, 0.8]), qb = norm4([-0.1, 0.7, 0.4, 0.5]);
put(0, qa); put(16, qb); x.quat_mul(32, 0, 16);
check("quat_mul", get(32, 4), qmul(qa, qb));
put(48, [0.3, 1.2, -0.7, 0]); x.quat_rotate(64, 0, 48);
check("quat_rotate", get(64, 3), qrot(qa, [0.3, 1.2, -0.7]));

// EulerZXY: y 축 90° → forward(0,0,1) 이 (1,0,0) 으로
x.quat_euler_zxy(0, 0, Math.PI / 2, 0);
put(16, [0, 0, 1, 0]); x.quat_rotate(32, 0, 16);
check("quat_euler_zxy (yaw 90° → +x)", get(32, 3), [1, 0, 0]);
// pitch +30° (x 축) → forward 가 아래(-y)로 (Unity 규약)
x.quat_euler_zxy(0, Math.PI / 6, 0, 0);
x.quat_rotate(32, 0, 16);
check("quat_euler_zxy (pitch 30° → down)", get(32, 3), [0, -0.5, Math.sqrt(3) / 2]);

// LookRotation: forward 를 +z 로 보낸다
put(0, [1, 0.2, -0.5, 0]); put(16, [0, 1, 0, 0]); x.quat_look_rotation(32, 0, 16);
put(48, [0, 0, 1, 0]); x.quat_rotate(64, 32, 48);
const f = [1, 0.2, -0.5], fl = Math.hypot(...f);
check("quat_look_rotation", get(64, 3), f.map((v) => v / fl));

// slerp 중간점
put(0, qa); put(16, qb); x.quat_slerp(32, 0, 16, 0.5);
const d = qa.reduce((s, v, i) => s + v * qb[i], 0);
const sgn = d < 0 ? -1 : 1;
check("quat_slerp t=0.5", get(32, 4), norm4(qa.map((v, i) => v + sgn * qb[i])));

// TRS
put(0, [1, 2, 3, 0]); put(16, qa); put(32, [2, 2, 2, 0]); x.f44_trs(64, 0, 16, 32);
const trs = get(64, 16);
const p = [0.5, -0.25, 1];
const ref = qrot(qa, p).map((v, i) => v * 2 + [1, 2, 3][i]);
check("f44_trs × point", [0, 1, 2].map((r) => trs[r] * p[0] + trs[4 + r] * p[1] + trs[8 + r] * p[2] + trs[12 + r]), ref);

// look_at: 카메라 앞의 target 이 뷰공간 +z 에 있어야 한다
put(0, [1, 1.5, -3, 0]); put(16, [1, 1.5, 2, 0]); put(32, [0, 1, 0, 0]); x.f44_look_at(64, 0, 16, 32);
const V = get(64, 16);
const t = [1, 1.5, 2];
check("f44_look_at (target → +z)", [0, 1, 2].map((r) => V[r] * t[0] + V[4 + r] * t[1] + V[8 + r] * t[2] + V[12 + r]), [0, 0, 5]);
// view: 오른쪽(+x 월드)이 뷰공간 +x
const r1 = [2, 1.5, -3];
check("f44_look_at (right → +x)", [0, 1, 2].map((r) => V[r] * r1[0] + V[4 + r] * r1[1] + V[8 + r] * r1[2] + V[12 + r]), [1, 0, 0]);

// perspective: near → z 0, far → z 1
x.f44_perspective(0, Math.PI / 3, 1.5, 0.1, 50);
const P = get(0, 16);
const proj = (z) => {
  const c = [0, 1, 2, 3].map((r) => P[8 + r] * z + P[12 + r]);
  return c[2] / c[3];
};
check("f44_perspective depth range", [proj(0.1), proj(50)], [0, 1]);

// frustum + cull
x.f44_perspective(0, Math.PI / 3, 1, 0.1, 50);
x.f44_frustum_planes(64, 0);
put(256, [0, 0, 10, 1, /**/ 0, 0, -10, 1, /**/ 100, 0, 10, 1, /**/ 0, 0, 51, 1.5]);
const n = x.cull_spheres(64, 256, 4, 512);
check("cull_spheres", Array.from(new Uint8Array(x.memory.buffer, 512, 4)), [1, 0, 0, 1]);
check("cull_spheres count", [n], [2]);

// transform_vertices (stride 10 floats, normal at 3)
const verts = [1, 0, 0, 1, 0, 0, 9, 9, 9, 9, 0, 1, 0, 0, 1, 0, 8, 8, 8, 8];
put(0, [0, 0, 0, 0]); // pad
x.quat_euler_zxy(16, 0, Math.PI / 2, 0);
put(32, [5, 0, 0, 0]); put(48, [1, 1, 1, 0]); x.f44_trs(64, 32, 16, 48);
put(1024, verts);
x.transform_vertices(64, 1024, 40, 2, 12);
check("transform_vertices", get(1024, 20), [5, 0, -1, 0, 0, -1, 9, 9, 9, 9, 5, 1, 0, 0, 1, 0, 8, 8, 8, 8]);

// simdSupported() 에 넣은 최소 SIMD 모듈 바이트 검증
const probe = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
const wabt = await wabtInit();
const probeMod = wabt.parseWat("p.wat", "(module (func (result v128) (i8x16.popcnt (i8x16.splat (i32.const 0)))))", { simd: true });
const probeRef = new Uint8Array(probeMod.toBinary({}).buffer);
check("SIMD probe validates", [WebAssembly.validate(probe) ? 1 : 0], [1]);
check("SIMD probe bytes", Array.from(probe), Array.from(probeRef), 0);

console.log(fails ? `\n${fails} failed` : "\nall passed");
process.exit(fails ? 1 : 0);
