// 씬 지오메트리 생성 (Web Worker 에서 실행 — src/workers/geometry.worker.ts)
// 조명 기구처럼 회전·배치가 필요한 메시는 wasm SIMD(transform_vertices)로 정점을 일괄 변환한다.
//
// 정점 포맷: position(3) normal(3) uv(2) material(1) param(1) = 40 bytes
// 캔버스 로컬 좌표: 뒷면 z = 0 (벽 쪽), 앞면 z = -depth (관람자 쪽), 앞면 법선 (0,0,-1)

import type { float3 } from "@/math/types";
import type { WasmMath } from "@/math/wasm";
import { CANVAS, GALLERY, HERO } from "@/scene/layout";

export const VERTEX_FLOATS = 10;
export const VERTEX_STRIDE = VERTEX_FLOATS * 4;

export const MAT = {
  wall: 0,
  floor: 1,
  side: 2,
  back: 3,
  photo: 4,
  impasto: 5,
  ceiling: 6,
  metal: 7,
  emissive: 8,
  trim: 9,
  endwall: 10,
} as const;

export interface Mesh {
  vertices: Float32Array;
  indices: Uint32Array;
  /** 와이어프레임용 line-list 인덱스 */
  edges: Uint32Array;
}

class MeshBuilder {
  verts: number[] = [];
  idx: number[] = [];

  get vertexCount() {
    return this.verts.length / VERTEX_FLOATS;
  }

  vertex(p: ArrayLike<number>, n: ArrayLike<number>, uv: ArrayLike<number>, mat: number, param = 0): number {
    this.verts.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], mat, param);
    return this.vertexCount - 1;
  }

  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number) {
    this.idx.push(a, b, c, a, c, d);
  }

  /** 다른 메시를 행렬로 변환해 붙인다 (wasm SIMD 배치 변환) */
  appendTransformed(math: WasmMath, mesh: { vertices: Float32Array; indices: Uint32Array }, m: Float32Array) {
    const v = mesh.vertices.slice();
    math.transformVertices(m, v, VERTEX_FLOATS, 3);
    const base = this.vertexCount;
    for (let i = 0; i < v.length; i++) this.verts.push(v[i]);
    for (let i = 0; i < mesh.indices.length; i++) this.idx.push(mesh.indices[i] + base);
  }

  /** 축 정렬 상자 (min, max) */
  box(min: float3, max: float3, mat: number, skipBottom = false) {
    const [x0, y0, z0] = min;
    const [x1, y1, z1] = max;
    const faces: { n: float3; c: float3[] }[] = [
      { n: [1, 0, 0], c: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]] },
      { n: [-1, 0, 0], c: [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]] },
      { n: [0, 1, 0], c: [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]] },
      { n: [0, -1, 0], c: [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]] },
      { n: [0, 0, 1], c: [[x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]] },
      { n: [0, 0, -1], c: [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]] },
    ];
    for (const f of faces) {
      if (skipBottom && f.n[1] < 0) continue;
      const ids = f.c.map((p, k) => this.vertex(p, f.n, [k & 1, k >> 1], mat));
      this.quad(ids[0], ids[1], ids[2], ids[3]);
    }
  }

  /** 평면 사각형: 원점 o, 두 변 u, v, 법선 n */
  plane(o: float3, u: float3, v: float3, n: float3, mat: number) {
    const p = (a: number, b: number): float3 => [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b];
    const a = this.vertex(p(0, 0), n, [0, 0], mat);
    const b = this.vertex(p(1, 0), n, [1, 0], mat);
    const c = this.vertex(p(1, 1), n, [1, 1], mat);
    const d = this.vertex(p(0, 1), n, [0, 1], mat);
    this.quad(a, b, c, d);
  }

  build(): Mesh {
    const indices = new Uint32Array(this.idx);
    return { vertices: new Float32Array(this.verts), indices, edges: buildEdges(indices) };
  }
}

/** 삼각형 인덱스 → 중복 없는 모서리(line-list) */
export function buildEdges(indices: Uint32Array): Uint32Array {
  const seen = new Set<number>();
  const out: number[] = [];
  const add = (a: number, b: number) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = lo * 4194304 + hi; // 2^22 정점까지 충돌 없음
    if (seen.has(key)) return;
    seen.add(key);
    out.push(lo, hi);
  };
  for (let i = 0; i + 2 < indices.length; i += 3) {
    add(indices[i], indices[i + 1]);
    add(indices[i + 1], indices[i + 2]);
    add(indices[i + 2], indices[i]);
  }
  return new Uint32Array(out);
}

// ── 캔버스 (두께 있는 3D 메시) ─────────────────────────────────
/**
 * 나무틀을 감싼 캔버스. 앞면 모서리는 1/4 원 베벨, 옆면은 그림 가장자리를 감싼다(gallery wrap).
 * withFront: 앞면(작품 사진) 포함 여부 — 히어로는 앞면을 하이트맵 그리드로 대신한다.
 */
export function buildCanvasMesh(w: number, h: number, withFront: boolean): Mesh {
  const m = new MeshBuilder();
  const r = CANVAS.bevel;
  const depth = CANVAS.depth;
  const hw = w / 2;
  const hh = h / 2;
  const a = hw - r;
  const b = hh - r;

  const edgeUV = (x: number, y: number) => [
    Math.min(1, Math.max(0, (x + a) / (2 * a))),
    Math.min(1, Math.max(0, 1 - (y + b) / (2 * b))),
  ];

  // 단면: 앞면 가장자리 → 1/4 원 베벨 → 옆면 → 뒷면. z 는 관람자 쪽이 음수
  const K = 5;
  const prof: { o: number; z: number; s: number; c: number }[] = [];
  for (let k = 0; k <= K; k++) {
    const t = (k / K) * (Math.PI / 2);
    prof.push({ o: r * Math.sin(t), z: -(depth - r + r * Math.cos(t)), s: Math.sin(t), c: Math.cos(t) });
  }
  prof.push({ o: r, z: 0, s: 1, c: 0 });

  const sides: { c0: [number, number]; c1: [number, number]; n: [number, number] }[] = [
    { c0: [-1, -1], c1: [1, -1], n: [0, -1] },
    { c0: [1, -1], c1: [1, 1], n: [1, 0] },
    { c0: [1, 1], c1: [-1, 1], n: [0, 1] },
    { c0: [-1, 1], c1: [-1, -1], n: [-1, 0] },
  ];
  for (const side of sides) {
    const rows: number[][] = [];
    for (const p of prof) {
      const row: number[] = [];
      for (const c of [side.c0, side.c1]) {
        const x = c[0] * (a + p.o);
        const y = c[1] * (b + p.o);
        row.push(m.vertex([x, y, p.z], [side.n[0] * p.s, side.n[1] * p.s, -p.c], edgeUV(x, y), MAT.side));
      }
      rows.push(row);
    }
    for (let k = 0; k < rows.length - 1; k++) m.quad(rows[k][0], rows[k][1], rows[k + 1][1], rows[k + 1][0]);
  }

  // 뒷면 (리넨)
  const bn = [0, 0, 1];
  const v0 = m.vertex([-hw, -hh, 0], bn, [0, 1], MAT.back);
  const v1 = m.vertex([hw, -hh, 0], bn, [1, 1], MAT.back);
  const v2 = m.vertex([hw, hh, 0], bn, [1, 0], MAT.back);
  const v3 = m.vertex([-hw, hh, 0], bn, [0, 0], MAT.back);
  m.quad(v0, v1, v2, v3);

  if (withFront) {
    const fn = [0, 0, -1];
    const f0 = m.vertex([-a, -b, -depth], fn, [0, 1], MAT.photo);
    const f1 = m.vertex([a, -b, -depth], fn, [1, 1], MAT.photo);
    const f2 = m.vertex([a, b, -depth], fn, [1, 0], MAT.photo);
    const f3 = m.vertex([-a, b, -depth], fn, [0, 0], MAT.photo);
    m.quad(f0, f1, f2, f3);
  }
  return m.build();
}

/** 히어로 그림 면 inset 영역 (로컬). size = 캔버스 가로·세로 (m), 작품마다 다르다 */
export function heroPaintRect(size: readonly [number, number] = [HERO.paintW, HERO.paintH]) {
  const a = size[0] / 2 - CANVAS.bevel;
  const b = size[1] / 2 - CANVAS.bevel;
  return { min: [-a, -b] as [number, number], size: [2 * a, 2 * b] as [number, number], frontZ: -CANVAS.depth };
}

// ── 조명 기구 (원통 하우징 + 발광면) ─────────────────────────────
function unitFixture(): { vertices: Float32Array; indices: Uint32Array } {
  // 로컬 +z 가 빛 방향. 길이 0.17m, 반경 0.048m
  const m = new MeshBuilder();
  const seg = 16;
  const R = 0.048;
  const L = 0.17;
  const ring = (z: number, rad: number, nzBias: number, mat: number) => {
    const ids: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      ids.push(m.vertex([c * rad, s * rad, z], [c, s, nzBias], [i / seg, z], mat));
    }
    return ids;
  };
  const r0 = ring(-0.02, R * 0.92, -0.2, MAT.metal);
  const r1 = ring(L, R, 0, MAT.metal);
  for (let i = 0; i < seg; i++) m.quad(r0[i], r0[i + 1], r1[i + 1], r1[i]);
  // 뒤 캡
  const cb = m.vertex([0, 0, -0.02], [0, 0, -1], [0, 0], MAT.metal);
  for (let i = 0; i < seg; i++) m.tri(cb, r0[i + 1], r0[i]);
  // 발광면 (안쪽으로 살짝 들어간 원판)
  const ce = m.vertex([0, 0, L - 0.01], [0, 0, 1], [0.5, 0.5], MAT.emissive);
  const re: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI * 2;
    re.push(m.vertex([Math.cos(t) * R * 0.82, Math.sin(t) * R * 0.82, L - 0.01], [0, 0, 1], [0, 0], MAT.emissive));
  }
  for (let i = 0; i < seg; i++) m.tri(ce, re[i], re[i + 1]);
  const mesh = m.build();
  return { vertices: mesh.vertices, indices: mesh.indices };
}

export interface FixtureSpec {
  position: float3;
  direction: float3;
}

function addFixtures(math: WasmMath, m: MeshBuilder, fixtures: FixtureSpec[], ceilingY: number) {
  const unit = unitFixture();
  for (const f of fixtures) {
    const q = math.lookRotation(f.direction, Math.abs(f.direction[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);
    const mat = math.trs(f.position, q, [1, 1, 1]);
    m.appendTransformed(math, unit, mat);
    // 레일에 연결되는 짧은 기둥
    const top = ceilingY - 0.035;
    if (top > f.position[1] + 0.01) {
      m.box([f.position[0] - 0.008, f.position[1], f.position[2] - 0.008], [f.position[0] + 0.008, top, f.position[2] + 0.008], MAT.metal);
    }
  }
}

// ── 전시실 복도 ──────────────────────────────────────────────
export function buildGalleryRoom(math: WasmMath, fixtures: FixtureSpec[]): Mesh {
  const m = new MeshBuilder();
  const { width: W, height: H, length: L } = GALLERY;
  const x0 = -W / 2;
  const x1 = W / 2;

  m.plane([x0, 0, 0], [W, 0, 0], [0, 0, L], [0, 1, 0], MAT.floor); // 바닥
  m.plane([x0, H, L], [W, 0, 0], [0, 0, -L], [0, -1, 0], MAT.ceiling); // 천장
  m.plane([x0, 0, L], [0, 0, -L], [0, H, 0], [1, 0, 0], MAT.wall); // 왼쪽 벽 (작품)
  m.plane([x1, 0, 0], [0, 0, L], [0, H, 0], [-1, 0, 0], MAT.wall); // 오른쪽 벽
  m.plane([x0, 0, 0], [W, 0, 0], [0, H, 0], [0, 0, 1], MAT.wall); // 시작 벽
  m.plane([x1, 0, L], [-W, 0, 0], [0, H, 0], [0, 0, -1], MAT.endwall); // 끝 벽 (3x3 그리드)

  // 걸레받이
  const bh = 0.085;
  const bd = 0.014;
  m.box([x0, 0, 0], [x0 + bd, bh, L], MAT.trim, true);
  m.box([x1 - bd, 0, 0], [x1, bh, L], MAT.trim, true);
  m.box([x0, 0, 0], [x1, bh, bd], MAT.trim, true);
  m.box([x0, 0, L - bd], [x1, bh, L], MAT.trim, true);

  // 천장 조명 레일 (작품이 걸린 왼쪽 벽 쪽)
  const railX = -W / 2 + 1.25;
  m.box([railX - 0.02, H - 0.035, 1.2], [railX + 0.02, H, L - 2.6], MAT.metal);
  m.box([-1.6, H - 0.035, L - 1.72], [1.6, H, L - 1.68], MAT.metal);

  addFixtures(math, m, fixtures, H);
  return m.build();
}

// ── 히어로 감상실 ────────────────────────────────────────────
// 전시실처럼 벽 4면 + 천장으로 닫힌 방. 작품 벽은 z = 0, 관람자 쪽은 -z.
// 벽·천장은 그림자를 드리우지 않으므로(그림자는 캔버스만) Directional 조명은 그대로 작품을 비춘다.
export function buildHeroRoom(): Mesh {
  const m = new MeshBuilder();
  const { wallHalfW: W, height: H, floorDepth: D } = HERO;
  m.plane([W, 0, 0], [-2 * W, 0, 0], [0, H, 0], [0, 0, -1], MAT.wall); // 작품 벽
  m.plane([-W, 0, -D], [2 * W, 0, 0], [0, 0, D], [0, 1, 0], MAT.floor); // 바닥
  m.plane([-W, H, 0], [2 * W, 0, 0], [0, 0, -D], [0, -1, 0], MAT.ceiling); // 천장
  m.plane([-W, 0, 0], [0, 0, -D], [0, H, 0], [1, 0, 0], MAT.wall); // 왼쪽 벽
  m.plane([W, 0, -D], [0, 0, D], [0, H, 0], [-1, 0, 0], MAT.wall); // 오른쪽 벽
  m.plane([-W, 0, -D], [2 * W, 0, 0], [0, H, 0], [0, 0, 1], MAT.wall); // 뒤쪽 벽
  // 걸레받이
  const bh = 0.085;
  const bd = 0.014;
  m.box([-W, 0, -bd], [W, bh, 0], MAT.trim, true);
  m.box([-W, 0, -D], [-W + bd, bh, 0], MAT.trim, true);
  m.box([W - bd, 0, -D], [W, bh, 0], MAT.trim, true);
  m.box([-W, 0, -D], [W, bh, -D + bd], MAT.trim, true);
  return m.build();
}

// ── 히어로 그림 면 그리드 (uv 만, 위치는 버텍스 셰이더에서 하이트맵으로) ──
// 칸이 정사각형이 되도록 가로 sx × 세로 sy 칸 (작품 비율대로). sy 를 생략하면 정사각형
export function buildPaintingGrid(sx: number, sy = sx) {
  const n = sx + 1;
  const rows = sy + 1;
  const uvs = new Float32Array(n * rows * 2);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 2;
      uvs[i] = x / sx;
      uvs[i + 1] = y / sy;
    }
  }
  const indices = new Uint32Array(sx * sy * 6);
  let k = 0;
  for (let y = 0; y < sy; y++) {
    for (let x = 0; x < sx; x++) {
      const i0 = y * n + x;
      const i1 = i0 + 1;
      const i2 = i0 + n;
      const i3 = i2 + 1;
      indices[k++] = i0;
      indices[k++] = i2;
      indices[k++] = i1;
      indices[k++] = i1;
      indices[k++] = i2;
      indices[k++] = i3;
    }
  }
  return { uvs, indices };
}

// ── 워커 요청 / 응답 ─────────────────────────────────────────
export interface GeometryRequest {
  kind: "gallery" | "hero";
  /** 캔버스 크기 (m). 갤러리: 벽 9점 + 그리드 9점, 히어로: 1점 */
  canvases: [number, number][];
  /** 앞면 포함 여부 (캔버스별) */
  withFront: boolean[];
  fixtures: FixtureSpec[];
  heroGridSegments: number;
  heroWireSegments: number;
}

export interface CanvasRange {
  baseVertex: number;
  firstIndex: number;
  indexCount: number;
  firstEdge: number;
  edgeCount: number;
}

export interface GeometryResult {
  room: Mesh;
  canvas: Mesh & { ranges: CanvasRange[] };
  heroGrid?: { uvs: Float32Array; indices: Uint32Array; wireUvs: Float32Array; wireIndices: Uint32Array };
  ms: number;
}

export function buildScene(math: WasmMath, req: GeometryRequest): GeometryResult {
  const t0 = performance.now();
  const room = req.kind === "gallery" ? buildGalleryRoom(math, req.fixtures) : buildHeroRoom();

  const parts = req.canvases.map(([w, h], i) => buildCanvasMesh(w, h, req.withFront[i]));
  let nv = 0;
  let ni = 0;
  let ne = 0;
  for (const p of parts) {
    nv += p.vertices.length;
    ni += p.indices.length;
    ne += p.edges.length;
  }
  const vertices = new Float32Array(nv);
  const indices = new Uint32Array(ni);
  const edges = new Uint32Array(ne);
  const ranges: CanvasRange[] = [];
  let ov = 0;
  let oi = 0;
  let oe = 0;
  for (const p of parts) {
    vertices.set(p.vertices, ov);
    indices.set(p.indices, oi);
    edges.set(p.edges, oe);
    ranges.push({
      baseVertex: ov / VERTEX_FLOATS,
      firstIndex: oi,
      indexCount: p.indices.length,
      firstEdge: oe,
      edgeCount: p.edges.length,
    });
    ov += p.vertices.length;
    oi += p.indices.length;
    oe += p.edges.length;
  }

  let heroGrid: GeometryResult["heroGrid"];
  if (req.kind === "hero") {
    // 긴 변 = 품질 설정 칸 수, 짧은 변은 비율대로 (칸이 정사각형 → 물감 질감 밀도가 작품마다 같다)
    const [cw, ch] = req.canvases[0];
    const cells = (n: number): [number, number] => {
      const a = cw / ch;
      return a >= 1 ? [n, Math.max(2, Math.round(n / a))] : [Math.max(2, Math.round(n * a)), n];
    };
    const g = buildPaintingGrid(...cells(req.heroGridSegments));
    const w = buildPaintingGrid(...cells(req.heroWireSegments));
    heroGrid = { uvs: g.uvs, indices: g.indices, wireUvs: w.uvs, wireIndices: buildEdges(w.indices) };
  }

  return { room, canvas: { vertices, indices, edges, ranges }, heroGrid, ms: performance.now() - t0 };
}

export function transferablesOf(r: GeometryResult): Transferable[] {
  const list: Transferable[] = [
    r.room.vertices.buffer,
    r.room.indices.buffer,
    r.room.edges.buffer,
    r.canvas.vertices.buffer,
    r.canvas.indices.buffer,
    r.canvas.edges.buffer,
  ];
  if (r.heroGrid) {
    list.push(r.heroGrid.uvs.buffer, r.heroGrid.indices.buffer, r.heroGrid.wireUvs.buffer, r.heroGrid.wireIndices.buffer);
  }
  return list as Transferable[];
}
