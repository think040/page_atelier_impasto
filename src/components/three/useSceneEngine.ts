"use client";

import { useEffect, useRef, useState } from "react";
import { Engine, type Controller, type EngineStats } from "@/gpu/engine";
import { loadMath, type WasmMath } from "@/math/wasm";
import { resolveQuality } from "@/scene/quality";
import { settingsStore, type SceneSettings } from "@/scene/settings";
import { gallerySetup, heroSetup } from "@/scene/setups";

export type EngineStatus = "loading" | "ready" | "error";

export type ControllerFactory<C extends Controller> = (
  math: WasmMath,
  engine: Engine,
  settings: SceneSettings,
) => { controller: C; cleanup?: () => void };

export interface SceneEngineHandle<C extends Controller> {
  status: EngineStatus;
  progress: { ratio: number; label: string };
  error: string | null;
  stats: EngineStats | null;
  engine: Engine | null;
  controller: C | null;
}

/**
 * 캔버스에 히어로/전시실 엔진을 붙이는 훅.
 * makeController 는 엔진 생성 직후 한 번 호출되며, 반환한 정리 함수는 언마운트 시 실행된다.
 */
export function useSceneEngine<C extends Controller>(
  kind: "hero" | "gallery",
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  makeController: ControllerFactory<C>,
  opts: {
    enabled?: boolean;
    /** 엔진 생성 시 쓸 설정 (없으면 저장된 사이트 설정) */
    initialSettings?: () => SceneSettings;
    /** 사이트 설정 스토어 변경을 따라갈지 (히어로 체험 패널은 false) */
    followStore?: boolean;
    /** 바뀌면 엔진을 다시 만든다 (품질 프리셋 변경 등) */
    restartKey?: string;
  } = {},
): SceneEngineHandle<C> {
  const [status, setStatus] = useState<EngineStatus>("loading");
  const [progress, setProgress] = useState({ ratio: 0, label: "준비 중" });
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<EngineStats | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [controller, setController] = useState<C | null>(null);
  const makeRef = useRef(makeController);
  makeRef.current = makeController;
  const enabled = opts.enabled ?? true;
  const followStore = opts.followStore ?? true;
  const initialRef = useRef(opts.initialSettings);
  initialRef.current = opts.initialSettings;
  const restartKey = opts.restartKey ?? "";

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let eng: Engine | null = null;
    let cleanup: (() => void) | undefined;
    let unsub: (() => void) | undefined;
    setStatus("loading");

    (async () => {
      try {
        const math = await loadMath();
        const setup = kind === "hero" ? heroSetup(math) : gallerySetup(math);
        const settings = initialRef.current?.() ?? settingsStore.get()[kind];
        const quality = resolveQuality(settings.render.quality);
        eng = await Engine.create({
          canvas,
          setup,
          settings,
          quality,
          onProgress: (ratio, label) => !cancelled && setProgress({ ratio, label }),
          onStats: (s) => !cancelled && setStats(s),
          onError: (m) => {
            if (cancelled) return;
            setError(m);
            setStatus("error");
          },
        });
        if (cancelled) {
          eng.dispose();
          return;
        }
        const made = makeRef.current(math, eng, settings);
        eng.controller = made.controller;
        cleanup = made.cleanup;
        if (followStore) unsub = settingsStore.subscribe((s) => eng?.setSettings(s[kind]));
        eng.requestRender();
        if (process.env.NODE_ENV !== "production") {
          (window as unknown as { __atelier?: unknown }).__atelier = { engine: eng, controller: made.controller, settingsStore };
        }
        setEngine(eng);
        setController(made.controller);
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        setError(err instanceof Error ? err.message : String(err));
        setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      cleanup?.();
      unsub?.();
      eng?.dispose();
      setEngine(null);
      setController(null);
    };
  }, [kind, canvasRef, enabled, followStore, restartKey]);

  return { status, progress, error, stats, engine, controller };
}
