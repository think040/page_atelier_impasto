// 개발용: math.wgsl 의 듀얼 쿼터니언(<참고_dq> 포팅)을 compute 셰이더로 계산해 wasm(dq_*) 결과와 비교한다.
// 브라우저 콘솔에서 `await __atelier.dqCheck()` (개발 모드에서만 노출, 프로덕션 번들에는 포함되지 않음)
import mathWGSL from "@/gpu/shaders/math.wgsl";
import type { dualquaternion, float3, quaternion } from "./types";
import type { WasmMath } from "./wasm";

const IN_STRIDE = 6; // vec4: a.real a.dual b.real b.dual (t,0,0,0) (v,0)
const OUT_STRIDE = 29; // vec4 개수 (아래 kernel 의 o 순서)

const KERNEL = /* wgsl */ `
@group(0) @binding(0) var<storage, read> inp: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> outp: array<vec4f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i * ${IN_STRIDE}u >= arrayLength(&inp)) { return; }
  let b0 = i * ${IN_STRIDE}u;
  let a = DualQuaternion(inp[b0], inp[b0 + 1u]);
  let b = DualQuaternion(inp[b0 + 2u], inp[b0 + 3u]);
  let t = inp[b0 + 4u].x;
  let v = inp[b0 + 5u].xyz;
  var o = i * ${OUT_STRIDE}u;
  let sc = dq_sclerp(a, b, t);
  outp[o] = sc.real; outp[o + 1u] = sc.dual;
  let dbg = dq_sclerp_debug(a, b, t);
  outp[o + 2u] = vec4f(dbg.rp, 0.0); outp[o + 3u] = vec4f(dbg.rb, 0.0); outp[o + 4u] = vec4f(dbg.rl, 0.0);
  let lp = dq_lerp(a, b, t);
  outp[o + 5u] = lp.real; outp[o + 6u] = lp.dual;
  let mu = dq_mul(a, b);
  outp[o + 7u] = mu.real; outp[o + 8u] = mu.dual;
  outp[o + 9u] = vec4f(dq_transform(a, v), 0.0);
  let nz = dq_normalize(dq_scale(a, 1.7));
  outp[o + 10u] = nz.real; outp[o + 11u] = nz.dual;
  let mm = dq_from_mat4(dq_to_mat4(a));
  outp[o + 12u] = mm.real; outp[o + 13u] = mm.dual;
  let s = dq_to_screw(a);
  outp[o + 14u] = vec4f(s.o, s.d, 0.0, 0.0); outp[o + 15u] = vec4f(s.l, 0.0); outp[o + 16u] = vec4f(s.m, 0.0);
  let fs = dq_from_screw(s);
  outp[o + 17u] = fs.real; outp[o + 18u] = fs.dual;
  let c0 = dq_conjugate0(a);
  outp[o + 19u] = c0.real; outp[o + 20u] = c0.dual;
  let c1 = dq_conjugate1(a);
  outp[o + 21u] = c1.real; outp[o + 22u] = c1.dual;
  outp[o + 23u] = vec4f(dq_translation(a), 0.0);
  outp[o + 24u] = quat_from_mat3(float3x3_from_quat(a.real));
  let fr = dq_from_rt(b.real, dq_translation(b));
  outp[o + 25u] = fr.real; outp[o + 26u] = fr.dual;
  outp[o + 27u] = vec4f(dq_dot(a, b), 0.0, 0.0, 0.0);
  outp[o + 28u] = quat_euler_zxy(quat_to_euler_zxy(a.real));
}
`;

const norm4 = (q: number[]): quaternion => {
  const l = Math.hypot(...q);
  return q.map((x) => x / l) as quaternion;
};

/** onlyKind: 0 순수 이동 · 1 아주 작은 회전 · 2 거의 180° · 3·4 임의 (생략하면 섞어서) */
export async function runDqGpuCheck(math: WasmMath, count = 256, onlyKind?: number) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error("WebGPU 를 쓸 수 없습니다");
  const device = await adapter.requestDevice();
  const module = device.createShaderModule({ code: mathWGSL + KERNEL });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === "error").map((m) => `${m.lineNum}:${m.linePos} ${m.message}`);
  if (errors.length) return { ok: false, errors };

  // 입력: 회전 차이가 큰 경우·작은 경우·순수 이동·같은 변환·180° 를 섞는다
  const cases: { a: dualquaternion; b: dualquaternion; t: number; v: float3 }[] = [];
  const rq = () => norm4([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]);
  const rt = (): float3 => [Math.random() * 6 - 3, Math.random() * 3, Math.random() * 6 - 3];
  for (let k = 0; k < count; k++) {
    const ra = rq();
    const kind = onlyKind ?? k % 5;
    const rb =
      kind === 0 ? ra // 순수 이동
      : kind === 1 ? math.qmul(math.axisAngle([0, 1, 0], 0.002 * Math.random()), ra) // 아주 작은 회전
      : kind === 2 ? math.qmul(math.axisAngle([0, 1, 0], 3.1), ra) // 거의 180° (정확히 180° 는 최단 경로 부호가 반올림에 따라 갈려 비교 불가)
      : rq();
    cases.push({ a: math.dqFromRT(ra, rt()), b: math.dqFromRT(rb, kind === 3 && k % 2 ? [0, 0, 0] : rt()), t: Math.random(), v: rt() });
  }
  const inData = new Float32Array(count * IN_STRIDE * 4);
  cases.forEach((c, i) => {
    inData.set([...c.a.real, ...c.a.dual, ...c.b.real, ...c.b.dual, c.t, 0, 0, 0, ...c.v, 0], i * IN_STRIDE * 4);
  });
  const inBuf = device.createBuffer({ size: inData.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(inBuf, 0, inData);
  const outSize = count * OUT_STRIDE * 16;
  const outBuf = device.createBuffer({ size: outSize, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const readBuf = device.createBuffer({ size: outSize, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const pipeline = device.createComputePipeline({ layout: "auto", compute: { module, entryPoint: "main" } });
  const bind = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: inBuf } },
      { binding: 1, resource: { buffer: outBuf } },
    ],
  });
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bind);
  pass.dispatchWorkgroups(Math.ceil(count / 64));
  pass.end();
  enc.copyBufferToBuffer(outBuf, 0, readBuf, 0, outSize);
  device.queue.submit([enc.finish()]);
  await readBuf.mapAsync(GPUMapMode.READ);
  const gpu = new Float32Array(readBuf.getMappedRange().slice(0));
  readBuf.unmap();
  device.destroy();

  // wasm 기대값 (같은 vec4 배치)
  const dq = (q: dualquaternion) => [...q.real, ...q.dual];
  const v4 = (v: float3, w = 0) => [v[0], v[1], v[2], w];
  const names = ["sclerp", "sclerp_debug", "lerp", "mul", "transform", "normalize", "mat4 왕복", "to_screw", "from_screw", "conjugate0", "conjugate1", "translation", "quat mat3 왕복", "from_rt", "dot", "euler 왕복"];
  const spans = [8, 12, 8, 8, 4, 8, 8, 12, 8, 8, 8, 4, 4, 8, 4, 4];
  const worst = new Array(names.length).fill(0);
  cases.forEach((c, i) => {
    const d = math.dqScLerpDebug(c.a, c.b, c.t);
    const sa = math.dqToScrew(c.a);
    const expect = [
      ...dq(math.dqScLerp(c.a, c.b, c.t)),
      ...v4(d.rp), ...v4(d.rb), ...v4(d.rl),
      ...dq(math.dqLerp(c.a, c.b, c.t)),
      ...dq(math.dqMul(c.a, c.b)),
      ...v4(math.dqTransform(c.a, c.v)),
      ...dq(math.dqNormalize(math.dqScale(c.a, 1.7))),
      ...dq(math.dqFromMat4(math.dqToMat4(c.a))),
      sa.o, sa.d, 0, 0, ...v4(sa.l), ...v4(sa.m),
      ...dq(math.dqFromScrew(sa)),
      ...dq(math.dqConjugate0(c.a)),
      ...dq(math.dqConjugate1(c.a)),
      ...v4(math.dqToRT(c.a).t),
      ...math.quatFromMat3(math.quatToMat3(c.a.real)),
      ...dq(math.dqFromRT(c.b.real, math.dqToRT(c.b).t)),
      math.dqDot(c.a, c.b), 0, 0, 0,
      ...c.a.real,
    ];
    let off = 0;
    spans.forEach((n, k) => {
      const g = Array.from(gpu.subarray(i * OUT_STRIDE * 4 + off, i * OUT_STRIDE * 4 + off + n));
      const e = expect.slice(off, off + n);
      // q 와 -q 는 같은 회전 → 쿼터니언 계열은 부호를 맞춰 비교
      const flip = n === 8 || k === 12 || k === 15 ? (g[0] * e[0] + g[1] * e[1] + g[2] * e[2] + g[3] * e[3] < 0 ? -1 : 1) : 1;
      // 디버그 점(rp·rb·rl)은 회전이 작으면 스크류 축이 멀리(수 km) 있으므로 크기 대비 상대 오차로 본다
      const scale = k === 1 ? Math.max(1, ...e.map(Math.abs)) : 1;
      const err = Math.max(...g.map((x, j) => Math.abs(x * flip - e[j]))) / scale;
      worst[k] = Math.max(worst[k], Number.isFinite(err) ? err : Infinity);
      off += n;
    });
  });
  const report = Object.fromEntries(names.map((n, k) => [n, worst[k]]));
  return { ok: worst.every((e) => e < 1e-3), cases: count, worstError: report };
}
