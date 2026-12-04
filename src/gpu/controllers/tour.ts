// 전시실 카메라: 작품 투어(자동 이동) + PC 수동 조작(키보드/마우스) + 터치 자유 조작(「3D 조작」), 이동 범위 제한
//
// 작품을 누르면
//   ① 가는 방향의 복도 끝(좁은 벽)을 바라보도록 회전
//   ② 복도를 따라 이동
//   ③ 작품을 바라보도록 회전 — 다음 작품의 가장자리가 화면 끝에 살짝 걸리게 각도를 잡는다
// 9점을 모두 보면 끝 벽의 3x3 그리드가 나타난다.
// 모아보기(그리드 앞)에서 처음 위치로 갈 때는 회전 없이 복도를 바라본 채 뒤로 물러나며
// 살짝 떠올랐다 내려온다(크레인) — 이동하는 동안 전시실 전체가 한 화면에 보이게.
// 보간은 듀얼 쿼터니언 ScLERP(<참고_dq> scLerp, wasm SIMD)로 위치·회전을 함께 한다.
//  - 가까운 이동(이전/다음 작품 등)은 ScLERP 한 번 — 벽을 바라본 채 옆으로 미끄러지며 방향을 트는 하나의 곡선
//  - 멀거나 경로가 복도를 벗어나면 ①②③ 복도 경로 (각 구간도 ScLERP. 제자리 회전·직선 이동이라 slerp·lerp 와 같은 결과)

import type { dualquaternion, float3, quaternion } from "@/math/types";
import { DEG, clamp, easeInOutCubic, f3 } from "@/math/types";
import type { WasmMath } from "@/math/wasm";
import { ARTWORK_COUNT } from "@/scene/artworks";
import { GALLERY, GALLERY_BOUNDS, WALL_INWARD, gridViewpoint, paintingCenter, paintingSize, startViewpoint } from "@/scene/layout";
import type { CameraState, Controller, Engine } from "../engine";

interface Pose {
  pos: float3;
  rot: quaternion;
}

interface Segment {
  from: Pose;
  to: Pose;
  /** from / to 의 듀얼 쿼터니언 (구간 시작 시 한 번 만든다) */
  a: dualquaternion;
  b: dualquaternion;
  duration: number;
  t: number;
  /** 크레인: 구간 중간에서 가장 높이(m) 떠오르고, 그만큼 시선을 아래로(rad) — sin(πe) 모양 */
  lift?: number;
  tilt?: number;
  /** 위치는 직선(from → to)으로 — 먼 거리에서 회전이 섞이면 스크류 경로가 옆으로 크게 휘므로. 회전은 ScLERP 의 회전부(= slerp) */
  straight?: boolean;
}

/** ScLERP 한 번으로 갈 수 있는 최대 거리(m)·회전(rad) */
const DIRECT_MAX_DIST = 4;
const DIRECT_MAX_ANGLE = Math.PI / 2;
/** 경로 검사 샘플 수 · 복도 범위 여유(m) */
const PATH_SAMPLES = 24;
const BOUNDS_SLACK = 0.05;
/** 모아보기 → 처음 위치 크레인 이동: 최고 높이 · 시선 숙임 */
const CRANE_LIFT = 0.35;
const CRANE_TILT = 6 * DEG;
/** 터치 자유 조작: 화면 높이만큼 손가락을 벌리면 앞으로(m) · 두 손가락을 화면 높이만큼 끌면 옆·위아래로(m) */
const TOUCH_DOLLY_M = 4;
const TOUCH_PAN_M = 2;

/** 두 회전 사이의 각(rad) */
function rotAngle(a: quaternion, b: quaternion): number {
  const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return 2 * Math.acos(Math.min(1, d));
}

/** 시작(처음 위치) 시점 — 관리자 설정 camera.position / yaw / pitch */
export interface TourStart {
  position: float3;
  yaw: number;
  pitch: number;
}

export interface TourState {
  focus: number | null;
  moving: boolean;
  visited: boolean[];
  revealed: boolean;
  atGrid: boolean;
  atHome: boolean;
}

const N = ARTWORK_COUNT;

export class TourController implements Controller {
  camera: CameraState;
  moveSpeed = 2.2;
  lookSpeed = 0.18;
  /** 그리드 작품(9 + i)을 눌렀을 때 */
  onOpenImage?: (index: number) => void;
  onState?: (s: TourState) => void;
  /** 관람으로 9점을 모두 봐서 그리드가 공개될 때 (디버그·복원 공개는 제외) — 성공 기억용 */
  onRevealed?: () => void;
  /** 사용자가 직접(키보드·드래그·휠) 카메라를 움직였을 때 — 자동 투어 이동은 제외 (관리자 미리보기 연동) */
  onUserMove?: () => void;
  private userMoved = false;

  private segs: Segment[] = [];
  private pending: (() => void) | null = null;
  private keys = new Set<string>();
  private home: Pose;
  private revealT = 0;
  private revealing = false;
  private state: TourState = {
    focus: null,
    moving: false,
    visited: new Array(N).fill(false),
    revealed: false,
    atGrid: false,
    atHome: true,
  };

  constructor(
    private math: WasmMath,
    private engine: Engine,
    fov: number,
    start?: TourStart,
  ) {
    if (start) this.home = this.poseFrom(start);
    else {
      const s = startViewpoint();
      this.home = { pos: s.pos, rot: this.look(s.pos, s.target) };
    }
    this.camera = { position: [...this.home.pos], rotation: [...this.home.rot], fovY: fov };
  }

  private poseFrom(s: TourStart): Pose {
    const pos = f3.clamp(s.position, GALLERY_BOUNDS.min, GALLERY_BOUNDS.max);
    return { pos, rot: this.math.eulerZXY(clamp(s.pitch, -35, 35) * DEG, s.yaw * DEG, 0) };
  }

  /** 처음 위치 변경 (관리자 설정). jump 면 바로 그 시점으로 옮긴다 */
  setHome(s: TourStart, jump = false) {
    this.home = this.poseFrom(s);
    if (!jump) return;
    this.segs = [];
    this.pending = null;
    this.camera.position = [...this.home.pos];
    this.camera.rotation = [...this.home.rot];
    this.emit({ moving: false, focus: null, atHome: true, atGrid: false });
    this.engine.requestRender();
  }

  /** 지금 시점을 바로 옮긴다 (관리자 Transform). 처음 위치(목적지)는 그대로 */
  setPose(s: TourStart) {
    const p = this.poseFrom(s);
    this.segs = [];
    this.pending = null;
    this.camera.position = [...p.pos];
    this.camera.rotation = [...p.rot];
    this.emit({ moving: false, focus: null, atHome: false, atGrid: false });
    this.engine.requestRender();
  }

  /** 현재 카메라 시점 (위치 · yaw · pitch, 도) — 회전은 quat_to_euler_zxy (x = pitch, y = yaw) */
  getPose(): TourStart {
    const e = this.math.toEulerZXY(this.camera.rotation);
    return { position: [...this.camera.position], yaw: e[1] / DEG, pitch: e[0] / DEG };
  }

  getState() {
    return this.state;
  }

  private emit(patch: Partial<TourState>) {
    this.state = { ...this.state, ...patch };
    this.onState?.(this.state);
  }

  private look(from: float3, to: float3): quaternion {
    return this.math.lookRotation(f3.sub(to, from), [0, 1, 0]);
  }

  private aspect(): number {
    return this.engine.canvasAspect();
  }

  /**
   * 작품 i 를 보는 위치/회전. 작품은 왼쪽 벽에 있어 카메라는 복도 쪽(+x)에서 -x 를 바라본다.
   * 다음 작품(+z, 화면 오른쪽)의 앞 가장자리가 화면 끝에 살짝 걸리도록 yaw 를 준다.
   * 화면이 좁으면 현재 작품이 한쪽으로 치우치지 않도록 회전량을 제한한다.
   */
  viewFor(i: number): Pose {
    const c = paintingCenter(i);
    const [w] = paintingSize(i);
    const aspect = this.aspect();
    const portrait = aspect < 1;
    const D = portrait ? 2.6 : 1.85;
    const halfH = Math.atan(Math.tan((this.camera.fovY * DEG) / 2) * aspect);
    const back = portrait ? 0 : 0.3;
    const pos: float3 = [c[0] + WALL_INWARD * D, GALLERY.eyeY, c[2] - back];
    let theta = 0;
    if (i < N - 1) {
      const n = paintingCenter(i + 1);
      const [wn] = paintingSize(i + 1);
      const nearEdge = Math.atan2(n[2] - wn / 2 + 0.12 - pos[2], D);
      const want = nearEdge - halfH * 0.94;
      // 현재 작품의 -z 쪽(화면 왼쪽) 가장자리가 화면 안에 남도록 제한
      const farEdge = Math.atan2(c[2] - w / 2 - 0.08 - pos[2], D);
      const maxTheta = farEdge + halfH * 0.96;
      // 현재 작품 중심이 화면 가운데에서 반폭의 35% 이상 벗어나지 않게
      const centerAngle = Math.atan2(c[2] - pos[2], D);
      const keepCentered = centerAngle + halfH * 0.35;
      theta = clamp(Math.min(want, maxTheta, keepCentered), 0, 28 * DEG);
    }
    const dir: float3 = [-WALL_INWARD * Math.cos(theta), (c[1] - GALLERY.eyeY) / D * 0.6, Math.sin(theta)];
    return { pos, rot: this.math.lookRotation(dir, [0, 1, 0]) };
  }

  private homePose(): Pose {
    return { pos: [...this.home.pos], rot: [...this.home.rot] };
  }

  private gridPose(): Pose {
    const g = gridViewpoint();
    return { pos: g.pos, rot: this.look(g.pos, g.target) };
  }

  /** 회전 → 이동 → 회전 경로 */
  private seg(from: Pose, to: Pose, duration: number): Segment {
    return { from, to, a: this.math.dqFromRT(from.rot, from.pos), b: this.math.dqFromRT(to.rot, to.pos), duration, t: 0 };
  }

  /** 구간 보간 결과 (ScLERP) */
  private sample(s: Segment, e: number): Pose {
    const r = this.math.dqToRT(this.math.dqScLerp(s.a, s.b, e));
    // 시선 방향은 ScLERP 결과 그대로, 회전은 롤(수평 기울어짐) 없이 다시 만든다 — 이동 중 조작해도 화면이 튀지 않게
    const f = this.math.forward(r.r);
    let pitch = Math.asin(clamp(-f[1], -1, 1));
    const pos: float3 = s.straight ? f3.lerp(s.from.pos, s.to.pos, e) : [r.t[0], r.t[1], r.t[2]];
    if (s.lift || s.tilt) {
      const bump = Math.sin(Math.PI * e);
      pos[1] = Math.min(pos[1] + (s.lift ?? 0) * bump, Math.max(GALLERY_BOUNDS.max[1], s.from.pos[1], s.to.pos[1]));
      pitch += (s.tilt ?? 0) * bump;
    }
    return { pos, rot: this.math.eulerZXY(pitch, Math.atan2(f[0], f[2]), 0) };
  }

  /** ScLERP 경로가 복도 이동 범위 안에 있고 카메라가 뒤집히지 않는지 */
  private pathInside(s: Segment): boolean {
    const { min, max } = GALLERY_BOUNDS;
    for (let k = 0; k <= PATH_SAMPLES; k++) {
      const p = this.sample(s, k / PATH_SAMPLES);
      for (let a = 0; a < 3; a++) {
        if (p.pos[a] < min[a] - BOUNDS_SLACK || p.pos[a] > max[a] + BOUNDS_SLACK) return false;
      }
      if (this.math.rotate(p.rot, [0, 1, 0])[1] < 0.5) return false;
    }
    return true;
  }

  /** 이동 경로: 가까우면 ScLERP 한 번, 아니면 복도 경로 (개발 검증에서도 호출) */
  planPath(cur: Pose, dest: Pose): Segment[] {
    const ang = rotAngle(cur.rot, dest.rot);
    const dist = f3.distance(cur.pos, dest.pos);
    if (dist <= DIRECT_MAX_DIST && ang <= DIRECT_MAX_ANGLE) {
      const direct = this.seg(cur, dest, Math.min(2.4, 0.6 + dist * 0.3 + ang * 0.4));
      if (this.pathInside(direct)) return [direct];
    }
    const dz = dest.pos[2] - cur.pos[2];
    const face = this.math.lookRotation([0, 0, Math.sign(dz) || 1], [0, 1, 0]);
    const mid1: Pose = { pos: cur.pos, rot: face };
    const mid2: Pose = { pos: dest.pos, rot: face };
    const segs: Segment[] = [];
    const a1 = rotAngle(cur.rot, face);
    if (a1 > 0.02) segs.push(this.seg(cur, mid1, 0.35 + a1 * 0.38));
    segs.push(this.seg(mid1, mid2, Math.min(3.6, 0.55 + Math.abs(dz) * 0.3)));
    segs.push(this.seg(mid2, dest, 0.45 + rotAngle(face, dest.rot) * 0.4));
    return segs;
  }

  private travel(dest: Pose, done: () => void) {
    const cur: Pose = { pos: [...this.camera.position], rot: [...this.camera.rotation] };
    this.segs = this.planPath(cur, dest);
    this.pending = done;
    this.emit({ moving: true, focus: null, atGrid: false, atHome: false });
  }

  goTo(i: number) {
    if (i < 0 || i >= N) return;
    this.travel(this.viewFor(i), () => {
      const visited = this.state.visited.slice();
      visited[i] = true;
      this.emit({ focus: i, moving: false, visited });
      if (visited.every(Boolean) && !this.state.revealed) {
        this.revealing = true;
        this.emit({ revealed: true });
        this.onRevealed?.();
      }
    });
  }

  next() {
    const f = this.state.focus ?? -1;
    this.goTo(Math.min(N - 1, f + 1));
  }

  prev() {
    const f = this.state.focus ?? 1;
    this.goTo(Math.max(0, f - 1));
  }

  goHome() {
    const home = this.homePose();
    const crane = this.state.atGrid ? this.cranePath(home) : null;
    if (crane) {
      this.segs = [crane];
      this.pending = () => this.emit({ moving: false, atHome: true });
      this.emit({ moving: true, focus: null, atGrid: false, atHome: false });
      return;
    }
    this.travel(home, () => this.emit({ moving: false, atHome: true }));
  }

  /**
   * 모아보기(그리드 앞) → 처음 위치: 복도를 바라본 채 뒤로 물러나는 한 번의 이동 — 위치는 직선 + 크레인(떠올랐다 내려옴),
   * 회전은 ScLERP 회전부(slerp) + 시선 살짝 아래.
   * 처음 위치가 뒤쪽이 아니거나 바라보는 방향이 많이 다르면, 또는 경로가 복도를 벗어나면 null (기존 복도 경로)
   */
  cranePath(dest: Pose): Segment | null {
    const cur: Pose = { pos: [...this.camera.position], rot: [...this.camera.rotation] };
    const back = cur.pos[2] - dest.pos[2];
    const fc = this.math.forward(cur.rot);
    const fd = this.math.forward(dest.rot);
    if (back < 2 || fc[2] < 0.6 || fd[2] < 0.6) return null;
    const dist = f3.distance(cur.pos, dest.pos);
    const s = this.seg(cur, dest, clamp(2.5 + dist * 0.09, 3, 5));
    s.straight = true;
    // 높이가 다를 때도 중간이 양 끝보다 CRANE_LIFT 만큼 위로 지나가게
    s.lift = CRANE_LIFT;
    s.tilt = CRANE_TILT;
    return this.pathInside(s) ? s : null;
  }

  goGrid() {
    this.travel(this.gridPose(), () => this.emit({ moving: false, atGrid: true }));
  }

  /** 개발/관리자용: 그리드를 즉시 공개 (성공 기억은 하지 않는다) */
  revealNow() {
    this.revealing = true;
    this.emit({ revealed: true, visited: new Array(N).fill(true) });
  }

  /** 기억된 모아보기 성공 복원: 애니메이션 없이 공개된 상태로 시작 */
  restoreRevealed() {
    this.revealing = false;
    this.revealT = 1;
    this.engine.setReveal(1);
    this.emit({ revealed: true, visited: new Array(N).fill(true) });
    this.engine.requestRender();
  }

  /** 디버그: 그리드를 숨기고 감상 기록을 처음으로 (성공 기억은 건드리지 않는다) */
  hideGrid() {
    this.revealing = false;
    this.revealT = 0;
    this.engine.setReveal(0);
    if (this.state.atGrid) this.emit({ atGrid: false });
    this.emit({ revealed: false, visited: new Array(N).fill(false) });
    this.engine.requestRender();
  }

  // ── 프레임 갱신 ──
  update(dt: number): boolean {
    let changed = false;

    // 수동 조작 (키보드)
    if (this.keys.size) {
      const k = this.keys;
      const run = k.has("shift") ? 2 : 1;
      const f = this.math.forward(this.camera.rotation);
      const fwd = f3.normalize([f[0], 0, f[2]]);
      const right: float3 = [fwd[2], 0, -fwd[0]];
      let mv: float3 = [0, 0, 0];
      if (k.has("w") || k.has("arrowup")) mv = f3.add(mv, fwd);
      if (k.has("s") || k.has("arrowdown")) mv = f3.sub(mv, fwd);
      if (k.has("d")) mv = f3.add(mv, right);
      if (k.has("a")) mv = f3.sub(mv, right);
      if (k.has("e")) mv = f3.add(mv, [0, 1, 0]);
      if (k.has("q")) mv = f3.sub(mv, [0, 1, 0]);
      let yawDelta = 0;
      if (k.has("arrowleft")) yawDelta -= 70 * dt;
      if (k.has("arrowright")) yawDelta += 70 * dt;
      if (f3.length(mv) > 0 || yawDelta) {
        this.interrupt();
        if (f3.length(mv) > 0) this.moveBy(f3.scale(f3.normalize(mv), this.moveSpeed * run * dt));
        if (yawDelta) this.rotateBy(yawDelta, 0);
        changed = true;
        this.userMoved = true;
      }
    }

    // 자동 이동
    if (this.segs.length) {
      const s = this.segs[0];
      s.t = Math.min(1, s.t + dt / s.duration);
      // 끝에서는 목적지 값을 그대로 (보간 반올림 오차가 쌓이지 않게)
      const p = s.t >= 1 ? s.to : this.sample(s, easeInOutCubic(s.t));
      this.camera.position = p.pos;
      this.camera.rotation = p.rot;
      if (s.t >= 1) {
        this.segs.shift();
        if (!this.segs.length && this.pending) {
          const p = this.pending;
          this.pending = null;
          p();
        }
      }
      changed = true;
    }

    // 3x3 그리드 공개
    if (this.revealing) {
      this.revealT = Math.min(1, this.revealT + dt / 2.4);
      this.engine.setReveal(easeInOutCubic(this.revealT));
      if (this.revealT >= 1) this.revealing = false;
      changed = true;
    }
    if (this.userMoved) {
      this.userMoved = false;
      this.onUserMove?.();
    }
    return changed;
  }

  private interrupt() {
    if (this.segs.length || this.state.focus !== null || this.state.atHome || this.state.atGrid) {
      this.segs = [];
      this.pending = null;
      this.emit({ moving: false, focus: null, atHome: false, atGrid: false });
    }
  }

  private moveBy(d: float3) {
    this.camera.position = f3.clamp(f3.add(this.camera.position, d), GALLERY_BOUNDS.min, GALLERY_BOUNDS.max);
  }

  private rotateBy(dYaw: number, dPitch: number) {
    const f = this.math.forward(this.camera.rotation);
    const yaw = Math.atan2(f[0], f[2]) / DEG + dYaw;
    const pitch = clamp(Math.asin(clamp(-f[1], -1, 1)) / DEG + dPitch, -35, 35);
    this.camera.rotation = this.math.eulerZXY(pitch * DEG, yaw * DEG, 0);
  }

  /**
   * 터치 자유 조작 한 단계 — 화면을 「잡고 끄는」 느낌 (스트리트 뷰와 같은 방향)
   *  - look: 한 손가락 이동량(px) → 둘러보기 (오른쪽으로 끌면 왼쪽을 봄)
   *  - spread: 두 손가락 사이 거리 변화(px) → 앞뒤 이동 (벌리면 앞으로)
   *  - pan: 두 손가락 가운데 이동량(px) → 좌우·높이 이동 (오른쪽으로 끌면 왼쪽으로, 위로 끌면 아래로)
   *  - viewH: 화면 높이(px). 이동량은 화면 높이 기준이라 기기 크기와 상관없이 같은 손짓 = 같은 거리
   */
  touchStep(viewH: number, look: { dx: number; dy: number } | null, spread = 0, pan = { dx: 0, dy: 0 }) {
    this.interrupt();
    if (look) this.rotateBy(-look.dx * this.lookSpeed, -look.dy * this.lookSpeed);
    if (spread || pan.dx || pan.dy) {
      const h = Math.max(viewH, 1);
      const f = this.math.forward(this.camera.rotation);
      const fwd = f3.normalize([f[0], 0, f[2]]);
      const right: float3 = [fwd[2], 0, -fwd[0]];
      const s = this.moveSpeed / 2.2; // 관리자 Move Speed 를 그대로 따름 (기본 2.2 = 1배)
      const ahead = ((spread * TOUCH_DOLLY_M) / h) * s;
      const side = ((-pan.dx * TOUCH_PAN_M) / h) * s;
      const up = ((pan.dy * TOUCH_PAN_M) / h) * s;
      this.moveBy(f3.add(f3.add(f3.scale(fwd, ahead), f3.scale(right, side)), [0, up, 0]));
    }
    this.userMoved = true;
    this.engine.requestRender();
  }

  // ── 입력 ──
  /** 터치 자유 조작(「3D 조작」 켬): 한 손가락 둘러보기 · 두 손가락 핀치 앞뒤 · 두 손가락 끌기 좌우·높이. 끄면 탭·스와이프 투어 */
  freeTouch = false;

  attach(el: HTMLElement): () => void {
    let down: { id: number; x: number; y: number; t: number; type: string } | null = null;
    let dragged = false;
    let last = { x: 0, y: 0 };
    // 자유 조작 중인 손가락들 · 두 손가락 상태 · 이번 손짓에 두 손가락을 썼는지(그러면 탭으로 보지 않음)
    const touches = new Map<number, { x: number; y: number }>();
    let pinch = { dist: 0, cx: 0, cy: 0 };
    let multi = false;
    const pinchState = () => {
      const [a, b] = [...touches.values()];
      return a && b ? { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 } : { dist: 0, cx: 0, cy: 0 };
    };

    const ndc = (e: PointerEvent): [number, number] => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2];
    };

    const tap = (e: PointerEvent) => {
      const [x, y] = ndc(e);
      const hit = this.engine.pick(x, y);
      if (hit !== null) {
        if (hit >= N) this.onOpenImage?.(hit - N);
        else if (hit === this.state.focus) this.onOpenImage?.(hit);
        else this.goTo(hit);
      }
    };

    // ── 터치 자유 조작 ──
    const freeDown = (e: PointerEvent) => {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture(e.pointerId);
      if (touches.size === 1) {
        down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType };
        last = { x: e.clientX, y: e.clientY };
        dragged = false;
        multi = false;
      } else {
        multi = true;
        pinch = pinchState();
      }
    };
    const freeMove = (e: PointerEvent) => {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const h = el.clientHeight;
      if (touches.size >= 2) {
        const p = pinchState();
        if (pinch.dist > 0 && p.dist > 0) this.touchStep(h, null, p.dist - pinch.dist, { dx: p.cx - pinch.cx, dy: p.cy - pinch.cy });
        pinch = p;
        return;
      }
      if (!down || e.pointerId !== down.id) return;
      if (!dragged && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) dragged = true;
      if (dragged) this.touchStep(h, { dx: e.clientX - last.x, dy: e.clientY - last.y });
      last = { x: e.clientX, y: e.clientY };
    };
    const freeUp = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      pinch = { dist: 0, cx: 0, cy: 0 };
      if (touches.size === 0) {
        if (down && !dragged && !multi) tap(e);
        down = null;
        return;
      }
      if (touches.size === 1) {
        // 두 손가락 → 한 손가락: 남은 손가락으로 이어서 둘러보기 (튀지 않게 기준점을 다시 잡음)
        const [[id, p]] = [...touches.entries()];
        down = { id, x: p.x, y: p.y, t: performance.now(), type: "touch" };
        last = { ...p };
        dragged = true;
      } else pinch = pinchState();
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "touch" && (this.freeTouch || touches.size)) return freeDown(e);
      if (down) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType };
      last = { x: e.clientX, y: e.clientY };
      dragged = false;
      el.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (touches.has(e.pointerId)) return freeMove(e);
      if (!down) {
        // 호버: 커서 모양
        if (e.pointerType === "mouse") {
          const [x, y] = ndc(e);
          const hit = this.engine.pick(x, y);
          el.style.cursor = hit !== null ? "pointer" : "grab";
          this.engine.setHighlight(hit ?? -1);
        }
        return;
      }
      if (e.pointerId !== down.id) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) dragged = true;
      if (dragged && down.type === "mouse") {
        this.interrupt();
        this.rotateBy((e.clientX - last.x) * this.lookSpeed, (e.clientY - last.y) * this.lookSpeed);
        this.userMoved = true;
        el.style.cursor = "grabbing";
        this.engine.requestRender();
      }
      last = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (touches.has(e.pointerId)) return freeUp(e);
      if (!down || e.pointerId !== down.id) return;
      const d = down;
      down = null;
      if (!dragged) tap(e);
      else if (d.type !== "mouse") {
        // 터치 스와이프: 왼쪽 → 다음, 오른쪽 → 이전
        const dx = e.clientX - d.x;
        const dt = performance.now() - d.t;
        if (Math.abs(dx) > 50 && dt < 700) {
          if (dx < 0) this.next();
          else this.prev();
        }
      }
      el.style.cursor = "grab";
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.interrupt();
      const f = this.math.forward(this.camera.rotation);
      this.moveBy(f3.scale(f3.normalize([f[0], 0, f[2]]), -e.deltaY * 0.0025));
      this.userMoved = true;
      this.engine.requestRender();
    };
    const isTyping = () => {
      const a = document.activeElement;
      return a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || a instanceof HTMLSelectElement;
    };
    const onKey = (e: KeyboardEvent) => {
      if (isTyping()) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "q", "e", "shift", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        if (k.startsWith("arrow")) e.preventDefault();
        this.keys.add(k);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
    const onBlur = () => this.keys.clear();

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    el.style.cursor = "grab";
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }
}
