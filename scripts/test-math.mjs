// wasm SIMD 수학 라이브러리 검증: JS 스칼라 레퍼런스와 비교
// 실행: npm run test:math
import { readFileSync } from "node:fs";
import wabtInit from "wabt";

const bytes = readFileSync("public/wasm/math.wasm");
const { instance } = await WebAssembly.instantiate(bytes, {
  env: { sin: Math.sin, cos: Math.cos, acos: (x) => Math.acos(Math.min(1, Math.max(-1, x))), tan: Math.tan, atan2: Math.atan2 },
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

// quat_to_euler_zxy: eulerZXY 의 역 (각 → 쿼터니언 → 각, 쿼터니언 → 각 → 쿼터니언)
{
  let worstA = 0, worstQ = 0;
  for (let k = 0; k < 300; k++) {
    const e = [(Math.random() - 0.5) * 3.1, (Math.random() - 0.5) * 6.2, (Math.random() - 0.5) * 6.2];
    x.quat_euler_zxy(0, e[0], e[1], e[2]);
    const q = get(0, 4);
    x.quat_to_euler_zxy(16, 0);
    const r = get(16, 3);
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    worstA = Math.max(worstA, ...r.map((v, i) => Math.abs(wrap(v - e[i]))));
    x.quat_euler_zxy(32, r[0], r[1], r[2]);
    const q2 = get(32, 4);
    const s = q.reduce((a, v, i) => a + v * q2[i], 0) < 0 ? -1 : 1;
    worstQ = Math.max(worstQ, ...q.map((v, i) => Math.abs(v - s * q2[i])));
  }
  check(`quat_to_euler_zxy 각 왕복 (최대 ${worstA.toExponential(1)} rad)`, [worstA], [0], 1e-3);
  check(`quat_to_euler_zxy 쿼터니언 왕복 (최대 ${worstQ.toExponential(1)})`, [worstQ], [0], 1e-4);
  // 짐벌 락 (pitch ±90°): 같은 회전을 돌려줘야 한다
  for (const ex of [Math.PI / 2, -Math.PI / 2]) {
    x.quat_euler_zxy(0, ex, 0.7, 0.3);
    x.quat_to_euler_zxy(16, 0);
    const r = get(16, 3);
    x.quat_euler_zxy(32, r[0], r[1], r[2]);
    put(48, [0.3, -0.5, 0.8, 0]);
    x.quat_rotate(64, 0, 48);
    x.quat_rotate(80, 32, 48);
    check(`quat_to_euler_zxy 짐벌 락 ${ex > 0 ? "+" : "-"}90° (같은 회전)`, get(80, 3), get(64, 3), 2e-3);
  }
}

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

// ── dual quaternion (<참고_dq> UtilityCS.hlsl 포팅) ──────────────────────────
// H: HLSL 원본을 그대로 옮긴 JS 레퍼런스 (인자 순서·분기까지 원본과 같다)
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dot4 = (a, b) => dot3(a, b) + a[3] * b[3];
const H = {
  qmul(b, a) {
    const c = cross3(a, b);
    return [0, 1, 2].map((i) => b[i] * a[3] + b[3] * a[i] + c[i]).concat(-dot3(b, a) + b[3] * a[3]);
  },
  qrotate(v, q) {
    const t = cross3(q, v).map((x) => 2 * x);
    const c = cross3(q, t);
    return [0, 1, 2].map((i) => v[i] + c[i] + q[3] * t[i]);
  },
  slerp(a, b, t) {
    let dt = dot4(a, b);
    if (dt < 0) { dt = -dt; b = b.map((x) => -x); }
    if (dt < 0.9995) {
      const angle = Math.acos(dt), si = 1 / Math.sqrt(1 - dt * dt);
      const wa = Math.sin(angle * (1 - t)) * si, wb = Math.sin(angle * t) * si;
      return a.map((x, i) => x * wa + b[i] * wb);
    }
    return norm4(a.map((x, i) => x + (b[i] - x) * t));
  },
  fromRT(r, t) { return { real: r, dual: H.qmul(r, [...t, 0]).map((x) => 0.5 * x) }; },
  toRT(q) {
    const _r = [-q.real[0], -q.real[1], -q.real[2], q.real[3]];
    const c = cross3(q.dual, _r);
    return { r: q.real, t: [0, 1, 2].map((i) => 2 * (c[i] + _r[i] * q.dual[3] + q.dual[i] * _r[3])) };
  },
  conj0(q) { return { real: [-q.real[0], -q.real[1], -q.real[2], q.real[3]], dual: [-q.dual[0], -q.dual[1], -q.dual[2], q.dual[3]] }; },
  conj1(q) { return { real: [-q.real[0], -q.real[1], -q.real[2], q.real[3]], dual: [q.dual[0], q.dual[1], q.dual[2], -q.dual[3]] }; },
  mul(b, a) { return { real: H.qmul(b.real, a.real), dual: H.qmul(b.real, a.dual).map((x, i) => x + H.qmul(b.dual, a.real)[i]) }; },
  transform(v, q) { const { r, t } = H.toRT(q); return H.qrotate(v, r).map((x, i) => x + t[i]); },
  smul(s, a) { return { real: a.real.map((x) => s * x), dual: a.dual.map((x) => s * x) }; },
  Lerp(a, b, dt) {
    const A = H.toRT(a), B = H.toRT(b);
    return H.fromRT(H.slerp(A.r, B.r, dt), A.t.map((x, i) => x + (B.t[i] - x) * dt));
  },
  toScrew(q) {
    const i_s = 1 / Math.hypot(q.real[0], q.real[1], q.real[2]);
    const o = 2 * Math.acos(q.real[3]);
    const d = -2 * q.dual[3] * i_s;
    const l = q.real.slice(0, 3).map((x) => x * i_s);
    const m = [0, 1, 2].map((i) => (q.dual[i] - l[i] * d * q.real[3] * 0.5) * i_s);
    return { o, d, l, m };
  },
  fromScrew(o, d, l, m) {
    const s = Math.sin(o / 2), c = Math.cos(o / 2), d2 = d / 2;
    return { real: [...l.map((x) => s * x), c], dual: [...[0, 1, 2].map((i) => s * m[i] + d2 * c * l[i]), -d2 * s] };
  },
  // threshold: 원본 scLerp 0.9, scLerp_debug 1.0
  scLerp(a, b, t, threshold = 0.9, dbg = null) {
    const _b = dot4(a.real, b.real) < 0 ? H.smul(-1, b) : b;
    let dq = H.mul(_b, H.conj0(a));
    let q, S = null;
    if (dq.real[3] < threshold) {
      S = H.toScrew(dq);
      S.o *= t; S.d *= t;
      dq = H.fromScrew(S.o, S.d, S.l, S.m);
      q = H.mul(dq, a);
    } else q = H.Lerp(a, b, t);
    if (dbg && S) {
      const p = cross3(S.l, S.m);
      const tb = H.toRT(dq).t;
      dbg.rp = H.transform(p, a);
      dbg.rb = H.transform(tb.map((x, i) => x - S.d * S.l[i]), a);
      dbg.rl = H.transform(p.map((x, i) => x + S.d * S.l[i]), a);
    }
    return q;
  },
};
const flat = (q) => [...q.real, ...q.dual];
const unflat = (v) => ({ real: v.slice(0, 4), dual: v.slice(4, 8) });
// q 와 -q 는 같은 변환 → 부호를 맞춰 비교
const signed = (v, ref) => (dot4(v, ref) < 0 ? v.map((x) => -x) : v);
const randQ = () => norm4([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]);
const randT = () => [Math.random() * 6 - 3, Math.random() * 3, Math.random() * 6 - 3];
const D0 = 0, D1 = 32, D2 = 64, D3 = 96, DV = 160, DO = 192, DM = 256, DS = 384, DG = 448; // 3072~3135 은 wasm 내부 스크래치
const dqW = (ptr, q) => put(ptr, flat(q));
const dqR = (ptr) => get(ptr, 8);

// 고정 시드 대신 여러 번 반복 (최악 오차를 본다)
const worst = {};
const track = (name, a, b) => {
  const e = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  worst[name] = Math.max(worst[name] ?? 0, Number.isFinite(e) ? e : Infinity);
};
for (let k = 0; k < 200; k++) {
  const ra = randQ(), ta = randT(), rb = randQ(), tb = randT();
  const a = H.fromRT(ra, ta), b = H.fromRT(rb, tb);
  dqW(D0, a); dqW(D1, b);
  const v = randT();
  // 변환·곱
  put(DV, [...v, 0]); x.dq_transform(DO, D0, DV);
  track("dq_transform = HLSL transform", get(DO, 3), H.transform(v, a));
  x.dq_mul(D2, D0, D1);
  track("dq_mul(a,b) = HLSL mul(b,a)", dqR(D2), flat(H.mul(b, a)));
  x.dq_transform(DO, D2, DV);
  track("dq_mul: a∘b 는 b 먼저", get(DO, 3), H.transform(H.transform(v, b), a));
  // 켤레
  x.dq_conjugate0(D2, D0); track("dq_conjugate0", dqR(D2), flat(H.conj0(a)));
  x.dq_conjugate1(D2, D0); track("dq_conjugate1", dqR(D2), flat(H.conj1(a)));
  x.dq_conjugate0(D2, D0); x.dq_mul(D3, D0, D2);
  track("a∘conj0(a) = 항등", signed(dqR(D3), [0, 0, 0, 1, 0, 0, 0, 0]), [0, 0, 0, 1, 0, 0, 0, 0]);
  // rigid 변환
  put(DV, ra); put(DV + 16, [...ta, 0]); x.dq_from_rt(D2, DV, DV + 16);
  track("dq_from_rt", dqR(D2), flat(a));
  x.dq_to_rt(DV, DV + 16, D0);
  track("dq_to_rt", [...get(DV, 4), ...get(DV + 16, 3)], [...ra, ...ta]);
  x.dq_to_mat4(DM, D0); x.dq_from_mat4(D2, DM);
  track("dq_to_mat4 → dq_from_mat4", signed(dqR(D2), flat(a)), flat(a));
  const M4 = get(DM, 16);
  track("dq_to_mat4 × 점", [0, 1, 2].map((r) => M4[r] * v[0] + M4[4 + r] * v[1] + M4[8 + r] * v[2] + M4[12 + r]), H.transform(v, a));
  put(DV, [...ta, 0]); x.dq_from_mat3(D2, DM, DV);
  track("dq_from_mat3", signed(dqR(D2), flat(a)), flat(a));
  put(DV, ra); x.quat_to_mat3(DM, DV); x.quat_from_mat3(DV + 16, DM);
  track("quat_to_mat3 → quat_from_mat3", signed(get(DV + 16, 4), ra), ra);
  // 스케일·dot·정규화
  x.dq_scale(D2, D0, 2.5); track("dq_scale (smul)", dqR(D2), flat(H.smul(2.5, a)));
  track("dq_dot", [x.dq_dot(D0, D1)], [dot4(ra, rb)]);
  x.dq_normalize(D3, D2);
  track("dq_normalize (스케일 2.5 → 원래)", dqR(D3), flat(a));
  const noisy = flat(a).map((x) => x * 1.7 + (Math.random() - 0.5) * 0.02);
  put(D2, noisy); x.dq_normalize(D3, D2);
  const nq = dqR(D3);
  track("dq_normalize: |real|=1, real·dual=0", [dot4(nq.slice(0, 4), nq.slice(0, 4)), dot4(nq.slice(0, 4), nq.slice(4))], [1, 0]);
  // Lerp
  x.dq_lerp(D2, D0, D1, 0.37);
  track("dq_lerp = HLSL Lerp", signed(dqR(D2), flat(H.Lerp(a, b, 0.37))), flat(H.Lerp(a, b, 0.37)));
  // 스크류 파라미터 왕복
  x.dq_to_screw(DS, D0);
  const sc = get(DS, 12);
  const hs = H.toScrew(a);
  track("dq_to_screw = HLSL toScrewParam", [sc[0], sc[1], ...sc.slice(4, 7), ...sc.slice(8, 11)], [hs.o, hs.d, ...hs.l, ...hs.m]);
  x.dq_from_screw(D2, sc[0], sc[1], DS + 16, DS + 32);
  track("dq_from_screw(dq_to_screw(q)) = q", signed(dqR(D2), flat(a)), flat(a));

  // scLerp: 상대 회전이 52° 이상(rel.real.w < 0.9)이면 원본과 같은 결과여야 한다
  const t = Math.random();
  const rel = H.mul(dot4(ra, rb) < 0 ? H.smul(-1, b) : b, H.conj0(a));
  x.dq_sclerp(D2, D0, D1, t);
  const mine = dqR(D2);
  if (rel.real[3] < 0.9) track("dq_sclerp = HLSL scLerp (상대 회전 ≥ 52°)", signed(mine, flat(H.scLerp(a, b, t))), flat(H.scLerp(a, b, t)));
  // 모든 각도: 원본 scLerp_debug(분기 1.0 = 항상 스크류)와 같아야 한다
  const ref1 = H.scLerp(a, b, t, 1.0);
  track("dq_sclerp = HLSL 스크류 (모든 각도)", signed(mine, flat(ref1)), flat(ref1));
  // debug 출력
  const dbg = {};
  H.scLerp(a, b, t, 1.0, dbg);
  x.dq_sclerp_debug(D3, DG, D0, D1, t);
  track("dq_sclerp_debug rp·rb·rl", [...get(DG, 3), ...get(DG + 16, 3), ...get(DG + 32, 3)], [...dbg.rp, ...dbg.rb, ...dbg.rl]);
  track("dq_sclerp_debug q = dq_sclerp", dqR(D3), mine);
  // 끝점
  x.dq_sclerp(D2, D0, D1, 0); track("dq_sclerp t=0 → a", signed(dqR(D2), flat(a)), flat(a));
  x.dq_sclerp(D2, D0, D1, 1); track("dq_sclerp t=1 → b", signed(dqR(D2), flat(b)), flat(b));
  // 등속: 같은 간격의 t 사이 상대 변환이 모두 같다 (스크류 운동)
  const steps = [0, 0.25, 0.5, 0.75, 1].map((s) => { x.dq_sclerp(D2, D0, D1, s); return unflat(dqR(D2)); });
  const r0 = flat(H.mul(steps[1], H.conj0(steps[0])));
  for (let i = 1; i < 4; i++) {
    const ri = flat(H.mul(steps[i + 1], H.conj0(steps[i])));
    track("dq_sclerp 등속 (구간별 상대 변환 동일)", signed(ri, r0), r0);
  }
}
// 특수한 경우
{
  // 회전 없이 이동만: 위치가 직선 보간, NaN 없음 (원본은 이 경우 toScrewParam 이 0 으로 나눈다)
  const r = randQ();
  const a = H.fromRT(r, [0, 1, 0]), b = H.fromRT(r, [4, 1, -2]);
  dqW(D0, a); dqW(D1, b);
  x.dq_sclerp(D2, D0, D1, 0.25); x.dq_to_rt(DV, DV + 16, D2);
  track("dq_sclerp 순수 이동 (직선)", [...get(DV, 4), ...get(DV + 16, 3)], [...r, 1, 1, -0.5]);
  // 같은 변환끼리
  x.dq_sclerp(D2, D0, D0, 0.6); track("dq_sclerp a→a", dqR(D2), flat(a));
  // 아주 작은 회전 (0.01°): 원본 분기 밖, 결과가 유한하고 끝점이 맞는지
  const b2 = H.fromRT(H.qmul([0, Math.sin(0.0000873), 0, Math.cos(0.0000873)], r), [4, 1, -2]);
  dqW(D1, b2);
  x.dq_sclerp(D2, D0, D1, 1); track("dq_sclerp 아주 작은 회전 t=1 → b", signed(dqR(D2), flat(b2)), flat(b2));
  x.dq_sclerp(D2, D0, D1, 0.5); x.dq_to_rt(DV, DV + 16, D2);
  track("dq_sclerp 아주 작은 회전 중간 위치", get(DV + 16, 3), [2, 1, -1]);
  // 180° (y 축) + 이동
  const c = H.fromRT([0, 0, 0, 1], [0, 0, 0]), d = H.fromRT([0, 1, 0, 0], [2, 0, 0]);
  dqW(D0, c); dqW(D1, d);
  x.dq_sclerp(D2, D0, D1, 0.5);
  const h = dqR(D2);
  track("dq_sclerp 180° 유한", [h.every(Number.isFinite) ? 1 : 0], [1]);
  track("dq_sclerp 180° 중간 = 90° 회전", signed(h.slice(0, 4), [0, Math.SQRT1_2, 0, Math.SQRT1_2]), [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
}
for (const [name, e] of Object.entries(worst)) check(`${name} (최대 오차 ${e.toExponential(1)})`, [e], [0], 2e-3);

console.log(fails ? `\n${fails} failed` : "\nall passed");
process.exit(fails ? 1 : 0);
