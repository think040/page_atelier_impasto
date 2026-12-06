// 페이지 전체가 같이 쓰는 WebGPU 장치 하나 (참조 횟수).
//  - 홈에서는 히어로 3D 엔진과 「빛」 섹션(LightRelight)이 같은 장치를 쓴다 → 어댑터·장치 초기화를 한 번만
//  - 장치 하나에 캔버스 여러 개를 연결하는 것은 WebGPU 표준 사용법 (캔버스마다 context.configure)
//  - 마지막 사용자가 release 하면 device.destroy() → GPU 메모리를 바로 돌려준다 (예전 엔진 dispose 와 같은 효과).
//    아직 다른 사용자가 있으면 장치는 두고, 떠난 쪽의 GPU 객체는 참조가 끊겨 가비지 컬렉션으로 정리된다
//  - 장치가 잃어지면(lost) 다음 요청에서 새로 만든다

const WANT: GPUFeatureName[] = ["indirect-first-instance", "timestamp-query"];

interface Shared {
  promise: Promise<GPUDevice>;
  refs: number;
  dead: boolean;
}
type Holder = { __atelierGpuDevice?: Shared | null };
const g = globalThis as Holder;

export function webgpuAvailable(): boolean {
  return typeof navigator !== "undefined" && "gpu" in navigator && !!navigator.gpu;
}

async function create(): Promise<GPUDevice> {
  if (!webgpuAvailable()) throw new Error("이 브라우저는 WebGPU 를 지원하지 않습니다.");
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("WebGPU 어댑터를 찾을 수 없습니다.");
  // 작품 컬링(간접 그리기의 firstInstance)·GPU 시간 측정 기능은 지원할 때만 켠다
  return adapter.requestDevice({ requiredFeatures: WANT.filter((x) => adapter.features.has(x)) });
}

export interface DeviceLease {
  device: GPUDevice;
  /** 한 번만 호출. 마지막 사용자면 장치를 해제한다 */
  release: () => void;
}

export async function acquireDevice(): Promise<DeviceLease> {
  let s = g.__atelierGpuDevice;
  if (!s || s.dead) {
    const shared: Shared = { promise: create(), refs: 0, dead: false };
    s = g.__atelierGpuDevice = shared;
    shared.promise.then(
      (d) =>
        d.lost.then(() => {
          shared.dead = true;
          if (g.__atelierGpuDevice === shared) g.__atelierGpuDevice = null;
        }),
      () => {
        shared.dead = true;
        if (g.__atelierGpuDevice === shared) g.__atelierGpuDevice = null;
      },
    );
  }
  const shared = s;
  shared.refs++;
  let device: GPUDevice;
  try {
    device = await shared.promise;
  } catch (e) {
    shared.refs--;
    throw e;
  }
  let released = false;
  return {
    device,
    release: () => {
      if (released) return;
      released = true;
      shared.refs--;
      if (shared.refs <= 0) {
        shared.dead = true;
        if (g.__atelierGpuDevice === shared) g.__atelierGpuDevice = null;
        device.destroy();
      }
    },
  };
}
