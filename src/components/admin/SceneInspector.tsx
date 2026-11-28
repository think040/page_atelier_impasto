"use client";
// 조명·그림자·반사·렌더 설정 (Unity Lighting / Light Inspector 참고)
// 좌: Hierarchy(조명 목록) · 가운데: 실시간 미리보기 · 우: Inspector

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { OrbitController } from "@/gpu/controllers/orbit";
import { TourController } from "@/gpu/controllers/tour";
import type { Controller } from "@/gpu/engine";
import { ARTWORKS } from "@/scene/artworks";
import { GALLERY, gridPlacement, paintingCenter } from "@/scene/layout";
import { HERO_CAMERA_DEFAULT, HERO_CAMERA_LIMITS } from "@/scene/heroCamera";
import {
  aimRotation,
  cssColorOfLight,
  settingsStore,
  type LightSettings,
  type SceneSettings,
  type ShadowType,
} from "@/scene/settings";
import { useSceneEngine, type ControllerFactory } from "@/components/three/useSceneEngine";
import Loader from "@/components/three/Loader";
import { ColorField, Panel, Select, Slider, Toggle, Vec3Field } from "./fields";
import styles from "./inspector.module.css";

type SceneKey = "gallery" | "hero";
type Selection = { kind: "light"; index: number } | { kind: "quality" };

function useSettings() {
  return useSyncExternalStore(
    (l) => settingsStore.subscribe(l),
    () => settingsStore.get(),
    () => settingsStore.get(),
  );
}

export default function SceneInspector() {
  const [scene, setScene] = useState<SceneKey>("gallery");
  const all = useSettings();
  const s = all[scene];
  const [sel, setSel] = useState<Selection>({ kind: "light", index: 0 });
  const [saved, setSaved] = useState<string | null>(null);

  const update = (fn: (s: SceneSettings) => SceneSettings) => settingsStore.update(scene, fn);
  const setLight = (i: number, patch: Partial<LightSettings>) =>
    update((cur) => ({ ...cur, lights: cur.lights.map((l, k) => (k === i ? { ...l, ...patch } : l)) }));

  useEffect(() => setSel({ kind: "light", index: 0 }), [scene]);

  const light = sel.kind === "light" ? s.lights[sel.index] : undefined;

  return (
    <div className={styles.layout}>
      <div className={styles.toolbar}>
        <div className={styles.seg}>
          <button className={scene === "gallery" ? styles.segOn : ""} onClick={() => setScene("gallery")}>
            전시실 (Spot · Forward+)
          </button>
          <button className={scene === "hero" ? styles.segOn : ""} onClick={() => setScene("hero")}>
            소개 감상실 (Directional)
          </button>
        </div>
        <div className={styles.toolbarRight}>
          {saved && <span className={styles.saved}>{saved}</span>}
          <button className="btn btn-sm btn-ghost" onClick={() => (settingsStore.reload(), setSaved("저장된 값으로 되돌림"))}>
            되돌리기
          </button>
          <button className="btn btn-sm btn-ghost" onClick={() => (settingsStore.reset(scene), setSaved("기본값 적용 (저장 전)"))}>
            기본값
          </button>
          <button className="btn btn-sm" onClick={() => (settingsStore.save(), setSaved("저장했어요"))}>
            저장
          </button>
        </div>
      </div>

      {/* Hierarchy */}
      <aside className={styles.hierarchy}>
        <p className={styles.hTitle}>Hierarchy</p>
        {s.lights.map((l, i) => (
          <button
            key={l.id}
            className={`${styles.hItem} ${sel.kind === "light" && sel.index === i ? styles.hOn : ""} ${!l.enabled ? styles.hOff : ""}`}
            onClick={() => setSel({ kind: "light", index: i })}
          >
            <span className={styles.dot} style={{ background: cssColorOfLight(l) }} />
            {l.name}
            <small>{l.kind === "spot" ? "Spot" : "Dir"}</small>
          </button>
        ))}
        <p className={styles.hTitle} style={{ marginTop: 12 }}>
          Settings
        </p>
        <button className={`${styles.hItem} ${sel.kind === "quality" ? styles.hOn : ""}`} onClick={() => setSel({ kind: "quality" })}>
          <span className={styles.icon}>⚙</span>
          그림자 · 반사 · 렌더
        </button>
      </aside>

      {/* Preview */}
      <Preview scene={scene} key={scene} />

      {/* Inspector */}
      <aside className={styles.inspector}>
        {light && sel.kind === "light" && <LightInspector scene={scene} light={light} index={sel.index} set={(p) => setLight(sel.index, p)} />}
        {sel.kind === "quality" && <QualityInspector s={s} update={update} />}
      </aside>
    </div>
  );
}

function LightInspector({ scene, light, index, set }: { scene: SceneKey; light: LightSettings; index: number; set: (p: Partial<LightSettings>) => void }) {
  const spot = light.kind === "spot";
  // 작품 조준: 조명 이름 순서대로 작품/그리드를 가리킨다
  const aim = () => {
    if (!spot) return;
    let target: [number, number, number] | null = null;
    if (light.id.startsWith("spot-")) {
      const i = Number(light.id.slice(5)) - 1;
      if (i >= 0 && i < ARTWORKS.length) {
        const c = paintingCenter(i);
        target = [c[0], c[1] - 0.05, c[2]];
      }
    } else if (light.id.startsWith("grid-")) {
      const g = gridPlacement(4);
      target = [light.position[0] * 0.9, g.position[1], GALLERY.length];
    }
    if (target) set({ rotation: aimRotation(light.position, target) });
  };
  return (
    <>
      <Panel
        title={light.name}
        icon="💡"
        right={<input type="checkbox" checked={light.enabled} onChange={(e) => set({ enabled: e.target.checked })} aria-label="활성" />}
      >
        <Row2 label="Type" value={spot ? "Spot" : "Directional"} />
        {spot && <Vec3Field label="Position" value={light.position} onChange={(v) => set({ position: v })} />}
        <Slider label="Rotation X" value={light.rotation.x} min={-90} max={90} step={0.5} onChange={(v) => set({ rotation: { ...light.rotation, x: v } })} hint="pitch (아래 방향이 +)" />
        <Slider label="Rotation Y" value={light.rotation.y} min={-180} max={180} step={0.5} onChange={(v) => set({ rotation: { ...light.rotation, y: v } })} hint="yaw" />
        {!spot && <Slider label="Auto Rotate (°/s)" value={light.autoRotate ?? 0} min={-60} max={60} step={1} onChange={(v) => set({ autoRotate: v })} />}
        {spot && scene === "gallery" && (
          <div className={styles.rowBtn}>
            <button className="btn btn-sm btn-ghost" onClick={aim}>
              작품 쪽으로 조준
            </button>
          </div>
        )}
      </Panel>
      <Panel title="Light" icon="☀">
        <ColorField label="Color" value={light.color} onChange={(v) => set({ color: v })} preview={cssColorOfLight(light)} />
        <Toggle label="Use Temperature" value={light.useTemperature} onChange={(v) => set({ useTemperature: v })} />
        {light.useTemperature && <Slider label="Temperature (K)" value={light.temperature} min={1500} max={12000} step={50} onChange={(v) => set({ temperature: v })} />}
        <Slider label="Intensity" value={light.intensity} min={0} max={spot ? 8 : 4} step={0.01} onChange={(v) => set({ intensity: v })} />
        {spot && (
          <>
            <Slider label="Range" value={light.range} min={0.5} max={12} step={0.05} onChange={(v) => set({ range: v })} />
            <Slider label="Spot Angle" value={light.spotAngle} min={1} max={150} step={0.5} onChange={(v) => set({ spotAngle: v, innerSpotAngle: Math.min(light.innerSpotAngle, v - 0.5) })} />
            <Slider label="Inner Spot Angle" value={light.innerSpotAngle} min={0} max={light.spotAngle} step={0.5} onChange={(v) => set({ innerSpotAngle: v })} />
          </>
        )}
      </Panel>
      <Panel title="Shadows" icon="◐">
        <Select<ShadowType>
          label="Shadow Type"
          value={light.shadowType}
          options={[
            ["none", "No Shadows"],
            ["hard", "Hard Shadows"],
            ["soft", "Soft Shadows (PCSS)"],
          ]}
          onChange={(v) => set({ shadowType: v })}
        />
        {light.shadowType !== "none" && (
          <>
            <Slider label="Strength" value={light.shadowStrength} min={0} max={1} onChange={(v) => set({ shadowStrength: v })} />
            <Slider label="Bias" value={light.bias} min={0} max={4} step={0.05} onChange={(v) => set({ bias: v })} hint="섀도우맵 텍셀 단위" />
            <Slider label="Normal Bias" value={light.normalBias} min={0} max={4} step={0.05} onChange={(v) => set({ normalBias: v })} />
            <Slider label="Near Plane" value={light.nearPlane} min={0.02} max={1} step={0.01} onChange={(v) => set({ nearPlane: v })} />
            {light.shadowType === "soft" && <Slider label="Softness" value={light.softness} min={0} max={1} onChange={(v) => set({ softness: v })} hint="광원 크기 → 반그림자 폭" />}
          </>
        )}
      </Panel>
      <p className={styles.foot}>#{index + 1} · {light.id}</p>
    </>
  );
}

function Row2({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.row}>
      <span className={styles.label}>{label}</span>
      <div className={styles.control}>
        <span className={styles.static}>{value}</span>
      </div>
    </div>
  );
}

function QualityInspector({ s, update }: { s: SceneSettings; update: (fn: (s: SceneSettings) => SceneSettings) => void }) {
  const set = <K extends keyof SceneSettings>(key: K, patch: Partial<SceneSettings[K]>) =>
    update((cur) => ({ ...cur, [key]: { ...cur[key], ...patch } }));
  return (
    <>
      <Panel title="Shadows (Quality)" icon="◐">
        <Select
          label="Shadow Resolution"
          value={s.shadows.resolution}
          options={[
            [512, "512"],
            [1024, "1024"],
            [2048, "2048"],
            [4096, "4096"],
          ]}
          onChange={(v) => set("shadows", { resolution: v })}
        />
        <Select
          label="PCSS Samples"
          value={s.shadows.pcfSamples}
          options={[
            [8, "8"],
            [12, "12"],
            [16, "16"],
          ]}
          onChange={(v) => set("shadows", { pcfSamples: v })}
        />
        <p className={styles.note}>그림자: 조명별 depth texture array + PCSS(차폐물 거리 기반 반그림자). 기기 품질에 따라 상한이 적용됩니다.</p>
      </Panel>
      <Panel title="Planar Reflection" icon="◇">
        <Toggle label="Enabled" value={s.reflection.enabled} onChange={(v) => set("reflection", { enabled: v })} />
        <Slider label="Strength" value={s.reflection.strength} min={0} max={1} onChange={(v) => set("reflection", { strength: v })} />
        <Select
          label="Resolution"
          value={s.reflection.resolutionScale}
          options={[
            [0.25, "1/4"],
            [0.5, "1/2"],
            [0.75, "3/4"],
            [1, "Full"],
          ]}
          onChange={(v) => set("reflection", { resolutionScale: v })}
        />
        <Slider label="Blur Radius" value={s.reflection.blurRadius} min={0} max={12} step={0.5} onChange={(v) => set("reflection", { blurRadius: v })} />
        <Slider label="Fresnel" value={s.reflection.fresnel} min={0} max={1} onChange={(v) => set("reflection", { fresnel: v })} />
        <Slider label="Height Fade" value={s.reflection.fade} min={0} max={4} step={0.05} onChange={(v) => set("reflection", { fade: v })} hint="바닥에서 멀어질수록 반사가 옅어지는 정도" />
        <Slider label="Distortion" value={s.reflection.distortion} min={0} max={0.01} step={0.0005} onChange={(v) => set("reflection", { distortion: v })} />
      </Panel>
      <Panel title="SSAO (Ambient Occlusion)" icon="◒">
        <Toggle label="Enabled" value={s.ssao.enabled} onChange={(v) => set("ssao", { enabled: v })} />
        <Slider label="Radius (m)" value={s.ssao.radius} min={0.05} max={2} step={0.01} onChange={(v) => set("ssao", { radius: v })} hint="클수록 모서리 음영이 넓게 퍼진다" />
        <Slider label="Intensity" value={s.ssao.intensity} min={0.2} max={4} step={0.05} onChange={(v) => set("ssao", { intensity: v })} />
        <Slider label="Direct Light 영향" value={s.ssao.directInfluence} min={0} max={1} onChange={(v) => set("ssao", { directInfluence: v })} hint="0 = 환경광에만, 1 = 스포트 조명에도 그대로" />
        <Select
          label="Samples"
          value={s.ssao.samples}
          options={[
            [8, "8"],
            [16, "16"],
            [24, "24"],
            [32, "32"],
          ]}
          onChange={(v) => set("ssao", { samples: v })}
        />
        <Slider label="Bias (m)" value={s.ssao.bias} min={0} max={0.2} step={0.005} onChange={(v) => set("ssao", { bias: v })} />
        <Slider label="Blur Radius" value={s.ssao.blurRadius} min={0} max={12} step={0.5} onChange={(v) => set("ssao", { blurRadius: v })} />
        <Select
          label="Resolution"
          value={s.ssao.resolutionScale}
          options={[
            [0.5, "1/2"],
            [0.75, "3/4"],
            [1, "Full"],
          ]}
          onChange={(v) => set("ssao", { resolutionScale: v })}
        />
        <Toggle label="AO 만 보기" value={s.ssao.debugView} onChange={(v) => set("ssao", { debugView: v })} />
        <p className={styles.note}>깊이·노멀 사전 패스 → compute 반구 샘플링 → 깊이 경계 보존 블러. 사전 패스 깊이는 Forward+ 타일 깊이 범위 컬링에도 쓰입니다.</p>
      </Panel>
      <Panel title="Render" icon="▣">
        <Select
          label="Quality"
          value={s.render.quality}
          options={[
            ["auto", "Auto (기기 판정)"],
            ["high", "High"],
            ["medium", "Medium"],
            ["low", "Low"],
          ]}
          onChange={(v) => set("render", { quality: v })}
        />
        <Select
          label="MSAA"
          value={s.render.msaa}
          options={[
            [1, "Off"],
            [4, "4x"],
          ]}
          onChange={(v) => set("render", { msaa: v })}
        />
        <Slider label="Render Scale" value={s.render.renderScale} min={0.5} max={1.5} step={0.05} onChange={(v) => set("render", { renderScale: v })} />
        <Select
          label="Wireframe"
          value={s.render.wireframe}
          options={[
            ["off", "Off"],
            ["overlay", "Shaded + Wire"],
            ["only", "Wireframe"],
          ]}
          onChange={(v) => set("render", { wireframe: v })}
        />
        <Toggle label="Light Gizmos" value={s.render.showGizmos} onChange={(v) => set("render", { showGizmos: v })} />
        <Slider label="Exposure" value={s.render.exposure} min={0.2} max={3} onChange={(v) => set("render", { exposure: v })} />
        <Slider label="Ambient" value={s.render.ambient} min={0} max={1} onChange={(v) => set("render", { ambient: v })} />
        <Slider label="Vignette" value={s.render.vignette} min={0} max={1} onChange={(v) => set("render", { vignette: v })} />
        <Slider label="Fixture Emission" value={s.render.emissive} min={0} max={20} step={0.1} onChange={(v) => set("render", { emissive: v })} />
        <Slider label="Varnish Gloss" value={s.render.gloss} min={0} max={1} onChange={(v) => set("render", { gloss: v })} />
      </Panel>
      <Panel title="Camera" icon="◉">
        <Slider label="Field of View" value={s.camera.fov} min={20} max={80} step={0.5} onChange={(v) => set("camera", { fov: v })} />
        <Slider label="Move Speed" value={s.camera.moveSpeed} min={0.5} max={6} step={0.1} onChange={(v) => set("camera", { moveSpeed: v })} />
        <Slider label="Look Speed" value={s.camera.lookSpeed} min={0.05} max={0.5} step={0.01} onChange={(v) => set("camera", { lookSpeed: v })} />
      </Panel>
      <p className={styles.note}>MSAA · Render Scale · Quality 변경 시 렌더 타깃을 다시 만듭니다. Quality 는 새로고침 후 적용돼요.</p>
    </>
  );
}

function Preview({ scene }: { scene: SceneKey }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const make = useCallback<ControllerFactory<Controller>>(
    (math, engine, settings) => {
      if (scene === "gallery") {
        const c = new TourController(math, engine, settings.camera.fov);
        c.moveSpeed = settings.camera.moveSpeed;
        c.lookSpeed = settings.camera.lookSpeed;
        return { controller: c, cleanup: c.attach(canvasRef.current!) };
      }
      const c = new OrbitController(math, { ...HERO_CAMERA_DEFAULT, fov: settings.camera.fov }, HERO_CAMERA_LIMITS, () => engine.canvasAspect());
      return { controller: c, cleanup: c.attach(canvasRef.current!, { allowTouch: () => true }) };
    },
    [scene],
  );
  const h = useSceneEngine(scene, canvasRef, make);
  const tour = h.controller instanceof TourController ? h.controller : null;

  // 카메라 FOV 를 설정과 동기화
  const fov = useSettings()[scene].camera.fov;
  useEffect(() => {
    if (h.controller) {
      if (h.controller instanceof OrbitController) h.controller.setFov(fov);
      else h.controller.camera.fovY = fov;
      h.engine?.requestRender();
    }
  }, [fov, h.controller, h.engine]);

  return (
    <div className={styles.preview}>
      <canvas ref={canvasRef} className={styles.previewCanvas} />
      {h.status === "loading" && <Loader ratio={h.progress.ratio} label={h.progress.label} dark />}
      {h.status === "error" && <p className={styles.previewErr}>{h.error}</p>}
      {h.stats && (
        <div className={styles.stats}>
          {h.stats.fps.toFixed(0)} fps · {h.stats.rtWidth}×{h.stats.rtHeight} · MSAA {h.stats.msaa}x · 조명 {h.stats.lights} · 그림자 {h.stats.shadowLayers} · 타일 {h.stats.tiles} · 지오메트리 {h.stats.geometryThread === "worker" ? "Web Worker" : "메인 스레드"} {h.stats.geometryMs.toFixed(1)}ms
        </div>
      )}
      {tour && (
        <div className={styles.previewBtns}>
          <button className={styles.chip} onClick={() => tour.goHome()}>
            시작 위치
          </button>
          <button className={styles.chip} onClick={() => tour.goTo(0)}>
            작품 1
          </button>
          <button className={styles.chip} onClick={() => (tour.revealNow(), tour.goGrid())}>
            그리드 보기
          </button>
          <span className={styles.previewHint}>WASD · QE · 드래그 · 휠</span>
        </div>
      )}
    </div>
  );
}
