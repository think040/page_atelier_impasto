/// <reference lib="webworker" />
// 지오메트리 워커: 메인 스레드를 막지 않고 메시를 만든다.
// 워커 안에서 wasm SIMD 수학 모듈을 따로 인스턴스화해 정점 일괄 변환에 쓴다.

import { buildScene, transferablesOf, type GeometryRequest } from "@/gpu/geometry";
import { loadMath } from "@/math/wasm";

interface InMsg {
  id: number;
  wasmUrl: string;
  req: GeometryRequest;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (e: MessageEvent<InMsg>) => {
  const { id, wasmUrl, req } = e.data;
  try {
    const math = await loadMath(wasmUrl);
    const result = buildScene(math, req);
    ctx.postMessage({ id, ok: true, result }, transferablesOf(result));
  } catch (err) {
    ctx.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
