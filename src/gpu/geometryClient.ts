// 메인 스레드 ↔ 지오메트리 워커. 워커를 만들 수 없는 환경이면 메인 스레드에서 같은 코드를 실행한다.
import { buildScene, type GeometryRequest, type GeometryResult } from "./geometry";
import { loadMath } from "@/math/wasm";

const WASM_PATH = "/wasm/math.wasm";

let worker: Worker | null = null;
let workerFailed = false;
let seq = 0;
const pending = new Map<number, { resolve: (r: GeometryResult) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (workerFailed) return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("../workers/geometry.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: GeometryResult; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok && e.data.result) p.resolve(e.data.result);
      else p.reject(new Error(e.data.error ?? "geometry worker error"));
    };
    worker.onerror = (e) => {
      console.warn("[geometry] 워커 오류 → 메인 스레드로 전환", e.message);
      workerFailed = true;
      worker?.terminate();
      worker = null;
      for (const p of pending.values()) p.reject(new Error("worker failed"));
      pending.clear();
    };
    return worker;
  } catch (err) {
    console.warn("[geometry] 워커 생성 실패 → 메인 스레드에서 생성", err);
    workerFailed = true;
    return null;
  }
}

async function buildOnMain(req: GeometryRequest): Promise<GeometryResult> {
  const math = await loadMath(WASM_PATH);
  return buildScene(math, req);
}

export async function requestGeometry(req: GeometryRequest): Promise<GeometryResult & { thread: "worker" | "main" }> {
  const w = getWorker();
  if (w) {
    try {
      const id = ++seq;
      const result = await new Promise<GeometryResult>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        w.postMessage({ id, wasmUrl: new URL(WASM_PATH, location.href).href, req });
      });
      return { ...result, thread: "worker" };
    } catch {
      // 워커가 중간에 실패하면 메인 스레드로 재시도
    }
  }
  return { ...(await buildOnMain(req)), thread: "main" };
}
