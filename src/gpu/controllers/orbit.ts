// 히어로 감상실 오빗 카메라 — <참고1>(page_wgpu_hmap / src/gpu/controls.ts)과 같은 조작 방식
//  - 좌클릭 드래그: 회전 / 우클릭·중클릭·Shift+드래그: 이동(팬)
//  - 캔버스 포커스 시: 휠 줌, W A S D 이동(수평), Q E 상하, 방향키 회전, Esc 조작 해제
//  - 터치(3D 조작 켰을 때): 한 손가락 회전, 두 손가락 핀치 줌 + 이동
//  - 입력은 보간 없이 바로 반영한다
//  - '기본 시점' 전환(reset(true))만 듀얼 쿼터니언 ScLERP(<참고_dq> scLerp)로 부드럽게 옮긴다.
//    보간 대상은 카메라 자체가 아니라 오빗 리그(회전 중심 위치 + 시선 회전)이고, 카메라는 매 프레임 스프링 암으로 둔다.
//    → 회전 중심을 도는 호를 그리며, 카메라 경로가 캔버스·벽을 가로지르지 않는다. 조작하면 그 자리에서 멈춘다.
//  - 충돌(선택, collider): 회전 중심·카메라에 작은 구 충돌체 → 벽·캔버스에 닿으면 면을 따라 미끄러지고(collide & slide),
//    회전 중심 → 카메라 사이에 막힌 곳이 있으면 그 앞에서 멈춘다(스프링 암). 튕겨 나가지 않는다.
// 회전은 wasm 쿼터니언(EulerZXY)으로 계산한다. 좌표계: 왼손, yaw 0 = 벽(+z)을 정면으로 봄.
// <참고1>은 오른손 좌표계라 yaw 부호가 반대이며, 화면에서 보이는 움직임은 같다.

import type { dualquaternion, float3, quaternion } from "@/math/types";
import { DEG, clamp, easeInOutCubic, f3 } from "@/math/types";
import type { WasmMath } from "@/math/wasm";
import type { CameraState, Controller } from "../engine";

export interface OrbitPose {
  target: float3;
  yaw: number;
  pitch: number;
  distance: number;
}

export interface OrbitLimits {
  yaw: [number, number];
  pitch: [number, number];
  distance: [number, number];
}

/** 구 충돌체 기반 공간 제약 */
export interface OrbitCollider {
  /** 구 중심 p 가 들어갈 수 없는 곳이면 가장 가까운 허용 위치로 밀어낸다 (면을 따라 미끄러짐) */
  resolve(p: float3): float3;
  /** origin 에서 단위 방향 dir 로 maxLen 까지 갈 때 구가 막히기 전까지의 거리 */
  cast(origin: float3, dir: float3, maxLen: number): number;
}

export class OrbitController implements Controller {
  camera: CameraState;
  enabled = true;
  /** 수직 FOV(도). 세로 화면에서는 짧은 변(가로) 기준으로 적용한다 */
  fov: number;
  private pose: OrbitPose;
  private home: OrbitPose;
  private pointers = new Map<number, { x: number; y: number }>();
  private mode: "rotate" | "pan" = "rotate";
  private pinch = { dist: 0, cx: 0, cy: 0 };
  private keys = new Set<string>();
  private dirty = true;
  private el: HTMLElement | null = null;
  /** 사용자가 직접(드래그·휠·키보드·터치) 카메라를 움직였을 때 — 기본 시점 전환은 제외 (관리자 미리보기 연동) */
  onUserMove?: () => void;
  private userMoved = false;
  /** 기본 시점 전환 애니메이션 (ScLERP) */
  private anim: {
    a: dualquaternion; // 시작 리그 (회전, 회전 중심)
    b: dualquaternion; // 기본 시점 리그
    to: OrbitPose;
    fromDist: number;
    t: number;
    duration: number;
    target: float3; // 현재 회전 중심 (중단 시 이어받는다)
    dist: number;
  } | null = null;

  constructor(
    private math: WasmMath,
    init: OrbitPose & { fov: number },
    private limits: OrbitLimits,
    private getAspect: () => number,
    private collider?: OrbitCollider,
  ) {
    const { fov, ...pose } = init;
    this.fov = fov;
    if (collider) pose.target = collider.resolve(pose.target);
    this.pose = { ...pose, target: [...pose.target] };
    this.home = { ...pose, target: [...pose.target] };
    this.camera = { position: [0, 0, 0], rotation: [0, 0, 0, 1], fovY: fov };
    this.apply();
  }

  /** 설정 FOV 를 화면의 짧은 변 기준으로 적용 (<참고1> effectiveFovY) */
  private effectiveFov(): number {
    const aspect = this.getAspect();
    const f = this.fov * DEG;
    return (aspect >= 1 ? f : 2 * Math.atan(Math.tan(f / 2) / aspect)) / DEG;
  }

  /** 포즈 → 카메라 위치·회전 */
  private cameraFor(pose: OrbitPose): { pos: float3; rot: quaternion } {
    const rot = this.math.eulerZXY(pose.pitch * DEG, pose.yaw * DEG, 0);
    const fwd = this.math.forward(rot);
    // 스프링 암: 회전 중심 → 카메라 방향으로 막히는 곳이 있으면 그 앞까지만
    const arm = this.armLength(fwd, pose);
    const pos = f3.sub(pose.target, f3.scale(fwd, arm));
    return { pos: this.collider ? this.collider.resolve(pos) : pos, rot };
  }

  private apply() {
    const c = this.cameraFor(this.pose);
    this.camera.rotation = c.rot;
    this.camera.position = c.pos;
    this.camera.fovY = this.effectiveFov();
  }

  private armLength(fwd: float3, pose: OrbitPose = this.pose): number {
    if (!this.collider) return pose.distance;
    return this.collider.cast(pose.target, f3.scale(fwd, -1), pose.distance);
  }

  /**
   * 전환 도중 조작이 들어오면 지금 보이는 화면에서 이어서 조작하도록 포즈를 되돌려 맞추고 전환을 멈춘다.
   * (yaw·pitch 는 현재 시선에서, 거리는 전환 진행률로 보간, 회전 중심은 시선 방향으로 그 거리만큼 앞)
   */
  private stopAnim() {
    const a = this.anim;
    if (!a) return;
    this.anim = null;
    const f = this.math.forward(this.camera.rotation);
    const L = this.limits;
    const dist = a.dist;
    this.pose = {
      target: [...a.target],
      yaw: clamp(Math.atan2(f[0], f[2]) / DEG, L.yaw[0], L.yaw[1]),
      pitch: clamp(Math.asin(clamp(-f[1], -1, 1)) / DEG, L.pitch[0], L.pitch[1]),
      distance: clamp(dist, L.distance[0], L.distance[1]),
    };
    this.dirty = true;
  }

  private patch(p: Partial<OrbitPose>) {
    this.stopAnim();
    const L = this.limits;
    if (p.target) this.pose.target = this.collider ? this.collider.resolve(p.target) : [...p.target];
    if (p.yaw !== undefined) this.pose.yaw = clamp(p.yaw, L.yaw[0], L.yaw[1]);
    if (p.pitch !== undefined) this.pose.pitch = clamp(p.pitch, L.pitch[0], L.pitch[1]);
    if (p.distance !== undefined) this.pose.distance = clamp(p.distance, L.distance[0], L.distance[1]);
    this.dirty = true;
  }

  private basis() {
    const q = this.camera.rotation;
    return { right: this.math.rotate(q, [1, 0, 0]), up: this.math.rotate(q, [0, 1, 0]), fwd: this.math.forward(q) };
  }

  /** 키보드 연속 입력 처리 (매 프레임) */
  update(dt: number): boolean {
    if (this.anim && !this.keys.size) {
      const a = this.anim;
      a.t = Math.min(1, a.t + dt / a.duration);
      if (a.t >= 1) {
        // 끝: 기본 시점 포즈로 확정 (이후 조작은 여기서 이어진다)
        this.anim = null;
        this.pose = { ...a.to, target: [...a.to.target] };
        this.apply();
        return true;
      }
      const e = easeInOutCubic(a.t);
      const r = this.math.dqToRT(this.math.dqScLerp(a.a, a.b, e));
      a.target = this.collider ? this.collider.resolve(r.t) : r.t;
      a.dist = a.fromDist + (a.to.distance - a.fromDist) * e;
      // 시선 방향은 ScLERP 결과를 쓰고, 회전은 롤(수평 기울어짐) 없이 다시 만든다
      //  (slerp 는 두 수평 시점 사이에서도 약간의 롤을 만들어 중단 시 화면이 2~3° 튄다)
      const f = this.math.forward(r.r);
      const rot = this.math.eulerZXY(Math.asin(clamp(-f[1], -1, 1)), Math.atan2(f[0], f[2]), 0);
      const fwd = this.math.forward(rot);
      const arm = this.armLength(fwd, { target: a.target, yaw: 0, pitch: 0, distance: a.dist });
      const pos = f3.sub(a.target, f3.scale(fwd, arm));
      this.camera.position = this.collider ? this.collider.resolve(pos) : pos;
      this.camera.rotation = rot;
      this.camera.fovY = this.effectiveFov();
      this.dirty = false;
      return true;
    }
    if (this.keys.size) {
      this.stopAnim();
      const k = (code: string) => (this.keys.has(code) ? 1 : 0);
      const c = this.pose;
      const speed = Math.max(c.distance, 0.3) * 0.8 * dt;
      const { fwd, right } = this.basis();
      const flatFwd = f3.normalize([fwd[0], 0, fwd[2]]);
      const mf = k("KeyW") - k("KeyS");
      const mr = k("KeyD") - k("KeyA");
      const mu = k("KeyE") - k("KeyQ");
      const move = f3.add(f3.add(f3.scale(flatFwd, mf * speed), f3.scale(right, mr * speed)), [0, mu * speed, 0]);
      const rot = 60 * dt;
      const want = f3.add(c.target, move);
      this.patch({
        target: want,
        yaw: c.yaw - (k("ArrowLeft") - k("ArrowRight")) * rot,
        pitch: c.pitch + (k("ArrowUp") - k("ArrowDown")) * rot,
      });
      this.userMoved = true;
      // 회전 중심이 벽·캔버스에 막혀 못 간 전진량(W)은 시선 방향으로 다가가는 데 쓴다 → 멈추지 않고 표면 가까이까지 접근
      if (this.collider && mf > 0) {
        const blocked = f3.dot(f3.sub(want, this.pose.target), flatFwd);
        if (blocked > 1e-5) this.patch({ distance: this.pose.distance - blocked });
      }
    }
    const changed = this.dirty;
    this.dirty = false;
    if (changed) this.apply();
    if (this.userMoved) {
      this.userMoved = false;
      this.onUserMove?.();
    }
    return changed;
  }

  /** 화면 픽셀 이동량만큼 타깃을 카메라 평면에서 이동 */
  private pan(dx: number, dy: number) {
    const h = Math.max(this.el?.clientHeight ?? 1, 1);
    const scale = (2 * this.pose.distance * Math.tan((this.effectiveFov() * DEG) / 2)) / h;
    const { right, up } = this.basis();
    this.patch({ target: f3.add(this.pose.target, f3.add(f3.scale(right, -dx * scale), f3.scale(up, dy * scale))) });
  }

  private pinchState() {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return { dist: 0, cx: 0, cy: 0 };
    const [a, b] = pts;
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }

  /**
   * 입력 연결. allowTouch 가 false 면 터치는 페이지 스크롤에 양보한다.
   * allowWheel 을 주면 휠 줌은 그 값이 true 일 때만(PC 「3D 조작」 켜짐) — 꺼져 있으면 휠은 늘 페이지 스크롤.
   * 주지 않으면 예전처럼 캔버스가 포커스된 경우에만 줌.
   */
  attach(el: HTMLElement, opts: { allowTouch: () => boolean; allowWheel?: () => boolean }): () => void {
    this.el = el;
    const abort = new AbortController();
    const o = { signal: abort.signal };
    if (!el.hasAttribute("tabindex")) el.tabIndex = 0;

    el.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.enabled) return;
        if (e.pointerType === "touch" && !opts.allowTouch()) return;
        el.focus({ preventScroll: true });
        el.setPointerCapture(e.pointerId);
        this.stopAnim();
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.mode = e.button === 1 || e.button === 2 || e.shiftKey ? "pan" : "rotate";
        if (this.pointers.size === 2) this.pinch = this.pinchState();
      },
      o,
    );
    el.addEventListener(
      "pointermove",
      (e) => {
        const prev = this.pointers.get(e.pointerId);
        if (!prev) return;
        this.userMoved = true;
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.pointers.size >= 2) {
          const next = this.pinchState();
          if (this.pinch.dist > 0 && next.dist > 0) {
            this.zoom((this.pose.distance * this.pinch.dist) / next.dist);
            this.pan(next.cx - this.pinch.cx, next.cy - this.pinch.cy);
          }
          this.pinch = next;
          return;
        }
        if (this.mode === "pan") this.pan(dx, dy);
        else this.patch({ yaw: this.pose.yaw + dx * 0.25, pitch: this.pose.pitch + dy * 0.25 });
      },
      o,
    );
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch.dist = 0;
    };
    el.addEventListener("pointerup", up, o);
    el.addEventListener("pointercancel", up, o);
    el.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    el.addEventListener(
      "wheel",
      (e) => {
        // 페이지 스크롤을 막지 않도록: 3D 조작이 켜졌을 때만(또는 포커스된 경우에만) 줌
        if (!this.enabled) return;
        if (opts.allowWheel ? !opts.allowWheel() : document.activeElement !== el) return;
        e.preventDefault();
        this.stopAnim();
        this.userMoved = true;
        this.zoom(this.pose.distance * Math.exp(e.deltaY * 0.0012));
      },
      { signal: abort.signal, passive: false },
    );
    el.addEventListener(
      "keydown",
      (e) => {
        if (e.code === "Escape") {
          el.blur();
          return;
        }
        // PC 「3D 조작」이 꺼져 있으면 방향키·스페이스 등은 페이지 스크롤에 양보
        if (opts.allowWheel && !opts.allowWheel()) return;
        const handled = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
        if (handled.includes(e.code)) {
          e.preventDefault();
          this.keys.add(e.code);
        }
      },
      o,
    );
    el.addEventListener("keyup", (e) => this.keys.delete(e.code), o);
    el.addEventListener("blur", () => this.keys.clear(), o);
    return () => {
      abort.abort();
      this.el = null;
    };
  }

  /**
   * 줌: 벽에 막혀 더 물러날 수 없으면 거리를 막힌 지점까지만 늘린다.
   * (보이지 않게 거리 값만 커져서 다시 줌인할 때 반응이 없어지는 것을 막는다)
   */
  private zoom(distance: number) {
    this.patch({ distance });
    if (!this.collider) return;
    const fwd = this.math.forward(this.math.eulerZXY(this.pose.pitch * DEG, this.pose.yaw * DEG, 0));
    const arm = this.armLength(fwd);
    if (arm < this.pose.distance) this.pose.distance = Math.max(this.limits.distance[0], arm);
  }

  /** 시점 프리셋 */
  setPose(p: Partial<OrbitPose>) {
    this.patch(p);
  }

  /** 기본 시점으로. animate 면 ScLERP 로 부드럽게 (거리·회전량에 따라 0.8~1.4초) */
  reset(animate = false) {
    if (!animate) {
      this.patch({ ...this.home });
      return;
    }
    this.stopAnim();
    const to: OrbitPose = { ...this.home, target: [...this.home.target] };
    const dest = this.cameraFor(to);
    const fromRot = [...this.camera.rotation] as quaternion;
    const d = Math.abs(fromRot[0] * dest.rot[0] + fromRot[1] * dest.rot[1] + fromRot[2] * dest.rot[2] + fromRot[3] * dest.rot[3]);
    const angle = 2 * Math.acos(Math.min(1, d));
    const dist = f3.distance(this.camera.position, dest.pos);
    if (dist < 1e-3 && angle < 1e-3) {
      this.patch(to);
      return;
    }
    const fromDist = this.getPose().distance;
    this.anim = {
      a: this.math.dqFromRT(fromRot, this.pose.target),
      b: this.math.dqFromRT(dest.rot, to.target),
      to,
      fromDist,
      t: 0,
      duration: Math.min(1.4, 0.8 + dist * 0.15 + angle * 0.25),
      target: [...this.pose.target],
      dist: fromDist,
    };
  }

  /** 기본 시점 변경 (관리자 설정). jump 면 바로 그 시점으로 옮긴다 */
  setHome(p: OrbitPose, jump = false) {
    const L = this.limits;
    const target = this.collider ? this.collider.resolve(p.target) : ([...p.target] as float3);
    this.home = {
      target,
      yaw: clamp(p.yaw, L.yaw[0], L.yaw[1]),
      pitch: clamp(p.pitch, L.pitch[0], L.pitch[1]),
      distance: clamp(p.distance, L.distance[0], L.distance[1]),
    };
    if (jump) this.reset();
  }

  /** 기본 시점에 있는가 (조작하지 않았는가). 기본 시점으로 이동 중이면 목적지 기준 */
  atHome(): boolean {
    const p = this.anim ? this.anim.to : this.pose;
    const h = this.home;
    return (
      Math.abs(p.yaw - h.yaw) < 0.05 &&
      Math.abs(p.pitch - h.pitch) < 0.05 &&
      Math.abs(p.distance - h.distance) < 0.01 &&
      f3.distance(p.target, h.target) < 0.005
    );
  }

  /** 현재 시점 (막힌 경우 실제 카메라까지의 거리) */
  getPose(): OrbitPose {
    const fwd = this.math.forward(this.math.eulerZXY(this.pose.pitch * DEG, this.pose.yaw * DEG, 0));
    return { target: [...this.pose.target], yaw: this.pose.yaw, pitch: this.pose.pitch, distance: Math.min(this.pose.distance, this.armLength(fwd)) };
  }

  /** FOV 변경 (설정 연동) */
  setFov(fov: number) {
    this.fov = fov;
    this.dirty = true;
  }
}
