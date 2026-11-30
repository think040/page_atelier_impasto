"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { OrbitController } from "@/gpu/controllers/orbit";
import { HeroInspector } from "@/components/hero/HeroInspector";
import { HERO_ARTWORK } from "@/scene/artworks";
import { HERO_CAMERA_LIMITS, HERO_COLLIDER, heroPose } from "@/scene/heroCamera";
import { resolveQuality } from "@/scene/quality";
import { settingsStore, type SceneSettings } from "@/scene/settings";
import { useSiteSettings } from "@/scene/useSiteSettings";
import { useSession } from "@/data/session";
import { useSceneEngine, type ControllerFactory } from "./useSceneEngine";
import Loader from "./Loader";
import FpsBadge from "./FpsBadge";
import styles from "./hero.module.css";

/**
 * 소개 페이지 히어로: 임파스토 작품 한 점을 위한 3D 감상실 (Raster + Directional + 바닥 반사)
 * 카메라·인스펙터는 <참고1>(page_wgpu_hmap)과 같은 방식. 인스펙터 값은 저장되지 않는 체험용이다.
 */
export default function HeroView() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [touch3d, setTouch3d] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const touchRef = useRef(false);
  touchRef.current = touch3d;

  // 체험용 로컬 설정 (저장된 사이트 설정에서 시작)
  const [local, setLocal] = useState<SceneSettings>(() => settingsStore.get().hero);
  const [dirty, setDirty] = useState(false);
  const localRef = useRef(local);
  localRef.current = local;

  // 사용자가 손대기 전이면 관리자가 저장한 값을 따라간다
  useEffect(() => {
    if (dirty) return;
    setLocal(settingsStore.get().hero);
    return settingsStore.subscribe((s) => setLocal(s.hero));
  }, [dirty]);

  const make = useCallback<ControllerFactory<OrbitController>>((math, engine, settings) => {
    const c = new OrbitController(math, { ...heroPose(settings.camera), fov: settings.camera.fov }, HERO_CAMERA_LIMITS, () => engine.canvasAspect(), HERO_COLLIDER);
    const detach = c.attach(canvasRef.current!, { allowTouch: () => touchRef.current });
    return { controller: c, cleanup: detach };
  }, []);

  const h = useSceneEngine("hero", canvasRef, make, {
    followStore: false,
    initialSettings: () => localRef.current,
    restartKey: local.render.quality,
  });

  useEffect(() => {
    h.engine?.setSettings(local);
  }, [local, h.engine]);

  // 관리자가 기본 시점을 바꾸면 '기본 시점' 버튼의 목적지를 갱신 (fps 표시도 관리자 설정을 따른다)
  const site = useSiteSettings().hero;
  // FPS 표시는 설정이 켜져 있어도 관리자(강사) 계정에게만
  const isAdmin = useSession().user?.role === "instructor";
  const cam = site.camera;
  useEffect(() => {
    h.controller?.setHome(heroPose(cam));
  }, [h.controller, cam]);

  const change = (next: SceneSettings) => {
    setLocal(next);
    setDirty(true);
  };

  return (
    <div className={styles.stage}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        style={{ touchAction: touch3d ? "none" : "pan-y" }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label={`3D 작품 감상실: ${HERO_ARTWORK.title}. 드래그해서 각도를 바꾸고, 클릭 후 휠로 가까이 볼 수 있습니다.`}
      />
      {site.render.showFps && isAdmin && h.status === "ready" && <FpsBadge stats={h.stats} />}
      {h.status === "loading" && <Loader ratio={h.progress.ratio} label={h.progress.label} dark />}
      {h.status === "error" && (
        <div className={styles.fallback}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={HERO_ARTWORK.color} alt={HERO_ARTWORK.title} />
        </div>
      )}
      {h.status === "ready" && (
        <div className={styles.controls}>
          <span className={styles.plate}>
            {HERO_ARTWORK.title}, {HERO_ARTWORK.year} · {HERO_ARTWORK.medium}
            <span className={styles.hint}>
              {focused ? " · 휠 줌 · 우클릭 이동 · WASD/QE · Esc 해제" : " · 드래그 회전 · 클릭 후 휠로 가까이"}
            </span>
          </span>
          <div className={styles.buttons}>
            <button className={`${styles.chip} ${styles.touchOnly} ${touch3d ? styles.chipOn : ""}`} onClick={() => setTouch3d((v) => !v)} aria-pressed={touch3d}>
              {touch3d ? "3D 조작 켜짐" : "3D 조작"}
            </button>
            <button className={styles.chip} onClick={() => h.controller?.reset(true)}>
              기본 시점
            </button>
            {!panelOpen && (
              <button className={styles.chip} onClick={() => setPanelOpen(true)}>
                조명 · 렌더 설정
              </button>
            )}
          </div>
        </div>
      )}
      {h.status === "ready" && panelOpen && (
        <HeroInspector
          settings={local}
          onChange={change}
          stats={h.stats}
          profile={resolveQuality(local.render.quality)}
          dirty={dirty}
          onReset={() => {
            setLocal(settingsStore.get().hero);
            setDirty(false);
          }}
          onClose={() => setPanelOpen(false)}
        />
      )}
    </div>
  );
}
