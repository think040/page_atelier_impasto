// 히어로 감상실 오빗 카메라 — <참고1>(page_wgpu_hmap / src/gpu/controls.ts)과 같은 조작 방식
//  - 좌클릭 드래그: 회전 / 우클릭·중클릭·Shift+드래그: 이동(팬)
//  - 캔버스 포커스 시: 휠 줌, W A S D 이동(수평), Q E 상하, 방향키 회전, Esc 조작 해제
//  - 터치(3D 조작 켰을 때): 한 손가락 회전, 두 손가락 핀치 줌 + 이동
//  - 입력은 보간 없이 바로 반영하고, 이동 범위·충돌 제한은 두지 않는다 (yaw/pitch/distance 범위만)
// 회전은 wasm 쿼터니언(EulerZXY)으로 계산한다. 좌표계: 왼손, yaw 0 = 벽(+z)을 정면으로 봄.
// <참고1>은 오른손 좌표계라 yaw 부호가 반대이며, 화면에서 보이는 움직임은 같다.

import type { float3 } from "@/math/types";
import { DEG, clamp, f3 } from "@/math/types";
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

  constructor(
    private math: WasmMath,
    init: OrbitPose & { fov: number },
    private limits: OrbitLimits,
    private getAspect: () => number,
  ) {
    const { fov, ...pose } = init;
    this.fov = fov;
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

  private apply() {
    const q = this.math.eulerZXY(this.pose.pitch * DEG, this.pose.yaw * DEG, 0);
    this.camera.rotation = q;
    this.camera.position = f3.sub(this.pose.target, f3.scale(this.math.forward(q), this.pose.distance));
    this.camera.fovY = this.effectiveFov();
  }

  private patch(p: Partial<OrbitPose>) {
    const L = this.limits;
    if (p.target) this.pose.target = [...p.target];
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
    if (this.keys.size) {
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
      this.patch({
        target: f3.add(c.target, move),
        yaw: c.yaw - (k("ArrowLeft") - k("ArrowRight")) * rot,
        pitch: c.pitch + (k("ArrowUp") - k("ArrowDown")) * rot,
      });
    }
    const changed = this.dirty;
    this.dirty = false;
    if (changed) this.apply();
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

  /** 입력 연결. allowTouch 가 false 면 터치는 페이지 스크롤에 양보한다 */
  attach(el: HTMLElement, opts: { allowTouch: () => boolean }): () => void {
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
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.pointers.size >= 2) {
          const next = this.pinchState();
          if (this.pinch.dist > 0 && next.dist > 0) {
            this.patch({ distance: (this.pose.distance * this.pinch.dist) / next.dist });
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
        // 페이지 스크롤을 막지 않도록, 캔버스가 포커스된 경우에만 줌
        if (!this.enabled || document.activeElement !== el) return;
        e.preventDefault();
        this.patch({ distance: this.pose.distance * Math.exp(e.deltaY * 0.0012) });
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

  /** 시점 프리셋 */
  setPose(p: Partial<OrbitPose>) {
    this.patch(p);
  }

  reset() {
    this.patch({ ...this.home });
  }

  /** FOV 변경 (설정 연동) */
  setFov(fov: number) {
    this.fov = fov;
    this.dirty = true;
  }
}
