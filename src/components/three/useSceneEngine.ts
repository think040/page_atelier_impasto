"use client";

import { useEffect, useRef, useState } from "react";
import { Engine, type Controller, type EngineStats } from "@/gpu/engine";
import { loadMath, type WasmMath } from "@/math/wasm";
import { resolveQuality } from "@/scene/quality";
import { settingsStore, type SceneSettings } from "@/scene/settings";
import { gallerySetup, heroSetup } from "@/scene/setups";
import { artworkStore } from "@/scene/artworkStore";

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
        // 전시실: 관리자가 바꾼 작품 정보·사진(IndexedDB)을 먼저 불러온다
        if (kind === "gallery") await artworkStore.load();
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
        const unsubs: (() => void)[] = [];
        if (followStore) unsubs.push(settingsStore.subscribe((s) => eng?.setSettings(s[kind])));
        // 전시 작품 정보·사진이 바뀌면 캔버스 크기·메시·텍스처만 갱신
        if (kind === "gallery") {
          // 제목·글만 바뀐 경우는 3D 를 다시 만들 필요가 없으므로 크기·사진이 바뀔 때만 갱신
          const sig = () => artworkStore.get().map((a) => `${a.image}|${a.widthCm}|${a.heightCm}`).join(";");
          let last = sig();
          // 스케일 슬라이더처럼 연달아 바뀔 때는 진행 중인 갱신이 끝난 뒤 최신 값으로 한 번만 다시 만든다
          let busy = false;
          let again = false;
          const rebuild = async () => {
            if (busy) {
              again = true;
              return;
            }
            busy = true;
            do {
              again = false;
              await eng?.updateArtworks(gallerySetup(math));
            } while (again && !cancelled);
            busy = false;
          };
          unsubs.push(
            artworkStore.subscribe(() => {
              const next = sig();
              if (next === last) return;
              last = next;
              void rebuild();
            }),
          );
        }
        unsub = () => unsubs.forEach((u) => u());
        eng.requestRender();
        if (process.env.NODE_ENV !== "production") {
          (window as unknown as { __atelier?: unknown }).__atelier = {
            engine: eng,
            controller: made.controller,
            settingsStore,
            // WGSL 듀얼 쿼터니언 검증 (await __atelier.dqCheck())
            dqCheck: (n?: number, kind?: number) => import("@/math/dqGpuCheck").then((m) => m.runDqGpuCheck(math, n, kind)),
          };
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
