"use client";
// 조명·그림자·반사·렌더 설정 (Unity Lighting / Light Inspector 참고)
// 좌: Hierarchy(카메라 · 설정 · 조명 · 작품) · 가운데: 실시간 미리보기 · 우: Inspector
// Hierarchy 그룹·항목과 Inspector 패널은 끌어서 놓거나 ▲▼(Alt+↑/↓)로 표시 순서를 바꿀 수 있다 (useOrder, 화면 표시만)

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { OrbitController } from "@/gpu/controllers/orbit";
import { TourController } from "@/gpu/controllers/tour";
import type { Controller } from "@/gpu/engine";
import { ARTWORK_COUNT } from "@/scene/artworks";
import { GALLERY, gridPlacement, paintingCenter } from "@/scene/layout";
import { HERO_CAMERA_LIMITS, HERO_COLLIDER, heroPose } from "@/scene/heroCamera";
import { artworkStore, sizeForAspect } from "@/scene/artworkStore";
import { useArtworks } from "@/scene/useArtworks";
import { useSiteSettings } from "@/scene/useSiteSettings";
import {
  aimRotation,
  cssColorOfLight,
  defaultGallerySettings,
  defaultHeroSettings,
  settingsStore,
  type CameraSettings,
  type LightSettings,
  type SceneSettings,
  type ShadowType,
  REFLECTION_SCALES,
} from "@/scene/settings";
import { useSceneEngine, type ControllerFactory } from "@/components/three/useSceneEngine";
import Loader from "@/components/three/Loader";
import { ColorField, Panel, Select, Slider, Toggle, Vec3Field } from "./fields";
import { Sortable } from "./Sortable";
import { resetOrders, useOrder } from "./useOrder";
import styles from "./inspector.module.css";

type SceneKey = "gallery" | "hero";
type Selection = { kind: "light"; index: number } | { kind: "quality" } | { kind: "camera" } | { kind: "artwork"; index: number };
type PreviewRef = React.MutableRefObject<Controller | null>;

const useSettings = useSiteSettings;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** 저장 안 된 변경 (장면별). 서버 렌더에서는 false */
const NOT_DIRTY = { hero: false, gallery: false };
function useDirty() {
  return useSyncExternalStore(
    (l) => settingsStore.subscribe(l),
    () => settingsStore.dirty(),
    () => NOT_DIRTY,
  );
}

const GROUP_LABEL: Record<string, string> = { camera: "Main Camera", settings: "Settings", lights: "Lights", artworks: "Artworks" };

/** 패널 목록을 저장된 순서로 (끌기 손잡이 = 패널 제목줄) */
function PanelList({ orderKey, panels }: { orderKey: string; panels: [string, string, ReactNode][] }) {
  const [order, move] = useOrder(
    orderKey,
    panels.map(([id]) => id),
  );
  const byId = Object.fromEntries(panels.map(([id, , node]) => [id, node]));
  const label = Object.fromEntries(panels.map(([id, l]) => [id, l]));
  return <Sortable ids={order} onMove={move} handle="summary" controlsClassName={styles.panelCtl} itemLabel={(id) => label[id] ?? id} render={(id) => byId[id]} />;
}

/** Hierarchy 그룹 접힘 상태 (브라우저에 기억) */
type GroupKey = "lights" | "artworks" | "settings";
const GROUPS_KEY = "atelier.admin.hierarchy";
function useCollapsed() {
  const [closed, setClosed] = useState<Partial<Record<GroupKey, boolean>>>({});
  useEffect(() => {
    try {
      setClosed(JSON.parse(window.localStorage.getItem(GROUPS_KEY) ?? "{}"));
    } catch {
      /* 무시 */
    }
  }, []);
  const toggle = (k: GroupKey) =>
    setClosed((cur) => {
      const next = { ...cur, [k]: !cur[k] };
      window.localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
      return next;
    });
  return [closed, toggle] as const;
}

function GroupHead({ title, count, closed, onToggle }: { title: string; count?: number; closed: boolean; onToggle: () => void }) {
  return (
    <button className={styles.hGroup} onClick={onToggle} aria-expanded={!closed} data-group-handle="">
      <span className={styles.hCaret}>{closed ? "▸" : "▾"}</span>
      {title}
      {count !== undefined && <small>{count}</small>}
    </button>
  );
}

/** 레일: 작품 조명은 천장 레일(복도 방향 z), 그리드 조명은 끝 벽 앞 가로 레일(x). 0 = 비추는 작품(열)의 중심 */
function railOf(light: LightSettings): { axis: 0 | 2; center: number; min: number; max: number } | null {
  if (light.id.startsWith("spot-")) {
    const i = Number(light.id.slice(5)) - 1;
    if (i < 0 || i >= ARTWORK_COUNT) return null;
    return { axis: 2, center: paintingCenter(i)[2], min: 0.3, max: GALLERY.length - 0.3 };
  }
  if (light.id.startsWith("grid-")) {
    const k = Number(light.id.slice(5)) - 1;
    const cols = [-1.05, 0, 1.05];
    if (k < 0 || k >= cols.length) return null;
    return { axis: 0, center: cols[k], min: -GALLERY.width / 2 + 0.2, max: GALLERY.width / 2 - 0.2 };
  }
  return null;
}

/** 조명이 겨눌 곳 (작품 중심 / 그리드 열) */
function aimTargetOf(light: LightSettings, pos: [number, number, number]): [number, number, number] | null {
  if (light.id.startsWith("spot-")) {
    const i = Number(light.id.slice(5)) - 1;
    if (i < 0 || i >= ARTWORK_COUNT) return null;
    const c = paintingCenter(i);
    return [c[0], c[1] - 0.05, c[2]];
  }
  if (light.id.startsWith("grid-")) return [pos[0] * 0.9, gridPlacement(4).position[1], GALLERY.length];
  return null;
}

export default function SceneInspector() {
  const [scene, setScene] = useState<SceneKey>("hero");
  const all = useSettings();
  const s = all[scene];
  const [sel, setSel] = useState<Selection>({ kind: "light", index: 0 });
  const [saved, setSaved] = useState<string | null>(null);
  const preview: PreviewRef = useRef<Controller | null>(null);
  const arts = useArtworks();
  const dirty = useDirty();
  const anyDirty = dirty.hero || dirty.gallery;
  const [closed, toggleGroup] = useCollapsed();
  // 미리보기 카메라 조작 → Main Camera 값 연동 (기본 꺼짐)
  const [camSync, setCamSync] = useState(false);
  const syncRef = useRef(camSync);
  syncRef.current = camSync;

  // 저장하지 않은 채 페이지를 떠나면 경고
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  const update = (fn: (s: SceneSettings) => SceneSettings) => settingsStore.update(scene, fn);
  const setLight = (i: number, patch: Partial<LightSettings>) =>
    update((cur) => ({ ...cur, lights: cur.lights.map((l, k) => (k === i ? { ...l, ...patch } : l)) }));

  useEffect(() => setSel({ kind: "light", index: 0 }), [scene]);

  const light = sel.kind === "light" ? s.lights[sel.index] : undefined;

  // 표시 순서 (기본: Main Camera → Settings → Lights → Artworks)
  const [groupOrder, moveGroup] = useOrder(`hier.groups.${scene}`, scene === "gallery" ? ["camera", "settings", "lights", "artworks"] : ["camera", "settings", "lights"]);
  const [lightOrder, moveLight] = useOrder(`hier.lights.${scene}`, s.lights.map((l) => l.id));
  const [artOrder, moveArt] = useOrder("hier.artworks", arts.map((a) => a.id));

  return (
    <div className={styles.layout}>
      <div className={styles.toolbar}>
        <div className={styles.seg}>
          <button className={scene === "hero" ? styles.segOn : ""} onClick={() => setScene("hero")}>
            아틀리에 (Directional){dirty.hero && <span className={styles.dirtyDot} title="저장 안 된 변경" />}
          </button>
          <button className={scene === "gallery" ? styles.segOn : ""} onClick={() => setScene("gallery")}>
            전시실 (Spot · Forward+){dirty.gallery && <span className={styles.dirtyDot} title="저장 안 된 변경" />}
          </button>
        </div>
        <div className={styles.toolbarRight}>
          {anyDirty ? <span className={styles.unsaved}>저장 안 됨</span> : saved && <span className={styles.saved}>{saved}</span>}
          <button className="btn btn-sm btn-ghost" onClick={() => (settingsStore.reload(), setSaved("저장된 값으로 되돌림"))}>
            되돌리기
          </button>
          <button className="btn btn-sm btn-ghost" onClick={() => (settingsStore.reset(scene), setSaved("기본값 적용 (저장 전)"))}>
            기본값
          </button>
          <button
            className={`btn btn-sm ${anyDirty ? styles.saveDirty : ""}`}
            onClick={() => (settingsStore.save(), setSaved("저장했어요"))}
            title={anyDirty ? "저장하지 않은 변경이 있어요" : "저장된 상태"}
          >
            {anyDirty && <span className={styles.saveDot}>●</span>}
            저장
          </button>
        </div>
      </div>

      {/* Hierarchy */}
      <aside className={styles.hierarchy}>
        <div className={styles.hTitleRow}>
          <p className={styles.hTitle}>Hierarchy</p>
          <button className={styles.hReset} onClick={resetOrders} title="Hierarchy · Inspector 표시 순서를 기본으로">
            순서 초기화
          </button>
        </div>
        <Sortable
          ids={groupOrder}
          onMove={moveGroup}
          handle="[data-group-handle]"
          itemLabel={(id) => GROUP_LABEL[id] ?? id}
          render={(id) => {
            if (id === "camera")
              return (
                <button className={`${styles.hItem} ${sel.kind === "camera" ? styles.hOn : ""}`} onClick={() => setSel({ kind: "camera" })} data-group-handle="">
                  <span className={styles.icon}>◉</span>
                  Main Camera
                  <small>기본 시점</small>
                </button>
              );
            if (id === "settings")
              return (
                <>
                  <GroupHead title="Settings" closed={!!closed.settings} onToggle={() => toggleGroup("settings")} />
                  {!closed.settings && (
                    <button className={`${styles.hItem} ${sel.kind === "quality" ? styles.hOn : ""}`} onClick={() => setSel({ kind: "quality" })}>
                      <span className={styles.icon}>⚙</span>
                      그림자 · 반사 · 렌더
                    </button>
                  )}
                </>
              );
            if (id === "lights")
              return (
                <>
                  <GroupHead title="Lights" count={s.lights.length} closed={!!closed.lights} onToggle={() => toggleGroup("lights")} />
                  {!closed.lights && (
                    <Sortable
                      ids={lightOrder}
                      onMove={moveLight}
                      itemLabel={(lid) => s.lights.find((l) => l.id === lid)?.name ?? lid}
                      render={(lid) => {
                        const i = s.lights.findIndex((l) => l.id === lid);
                        const l = s.lights[i];
                        return (
                          <button
                            className={`${styles.hItem} ${sel.kind === "light" && sel.index === i ? styles.hOn : ""} ${!l.enabled ? styles.hOff : ""}`}
                            onClick={() => setSel({ kind: "light", index: i })}
                          >
                            <span className={styles.dot} style={{ background: cssColorOfLight(l) }} />
                            {l.name}
                            <small>{l.kind === "spot" ? "Spot" : "Dir"}</small>
                          </button>
                        );
                      }}
                    />
                  )}
                </>
              );
            return (
              <>
                <GroupHead title="Artworks" count={arts.length} closed={!!closed.artworks} onToggle={() => toggleGroup("artworks")} />
                {!closed.artworks && (
                  <Sortable
                    ids={artOrder}
                    onMove={moveArt}
                    itemLabel={(aid) => arts.find((a) => a.id === aid)?.title ?? aid}
                    render={(aid) => {
                      const i = arts.findIndex((a) => a.id === aid);
                      const a = arts[i];
                      return (
                        <button
                          className={`${styles.hItem} ${sel.kind === "artwork" && sel.index === i ? styles.hOn : ""}`}
                          onClick={() => {
                            setSel({ kind: "artwork", index: i });
                            if (preview.current instanceof TourController) preview.current.goTo(i);
                          }}
                        >
                          <span className={styles.icon}>▭</span>
                          {String(i + 1).padStart(2, "0")} {a.title}
                          <small>{Math.max(a.widthCm, a.heightCm)}cm</small>
                        </button>
                      );
                    }}
                  />
                )}
              </>
            );
          }}
        />
      </aside>

      {/* Preview */}
      <Preview scene={scene} key={scene} controllerRef={preview} syncRef={syncRef} />

      {/* Inspector */}
      <aside className={styles.inspector}>
        {light && sel.kind === "light" && <LightInspector scene={scene} light={light} index={sel.index} set={(p) => setLight(sel.index, p)} />}
        {sel.kind === "quality" && <QualityInspector scene={scene} s={s} update={update} />}
        {sel.kind === "camera" && (
          <CameraInspector
            scene={scene}
            cam={s.camera}
            set={(p) => update((cur) => ({ ...cur, camera: { ...cur.camera, ...p } }))}
            preview={preview}
            sync={camSync}
            onSync={setCamSync}
          />
        )}
        {sel.kind === "artwork" && arts[sel.index] && <ArtworkInspector index={sel.index} preview={preview} />}
      </aside>
    </div>
  );
}

function LightInspector({ scene, light, index, set }: { scene: SceneKey; light: LightSettings; index: number; set: (p: Partial<LightSettings>) => void }) {
  const spot = light.kind === "spot";
  const [aimLock, setAimLock] = useState(true);
  // 작품 조준: 조명 이름 순서대로 작품/그리드를 가리킨다
  const aim = () => {
    if (!spot) return;
    const target = aimTargetOf(light, light.position);
    if (target) set({ rotation: aimRotation(light.position, target) });
  };
  // 레일을 따라 좌우 이동 (비추는 작품 중심 기준 상대값)
  const rail = scene === "gallery" && spot ? railOf(light) : null;
  const moveOnRail = (offset: number) => {
    if (!rail) return;
    const pos: [number, number, number] = [...light.position];
    pos[rail.axis] = Math.min(rail.max, Math.max(rail.min, rail.center + offset));
    const target = aimLock ? aimTargetOf(light, pos) : null;
    set(target ? { position: pos, rotation: aimRotation(pos, target) } : { position: pos });
  };
  // 코드 초기값 (작품 위치에 맞춘 기본 배치)
  const def = (scene === "gallery" ? defaultGallerySettings() : defaultHeroSettings()).lights.find((l) => l.id === light.id);
  const transform = (
      <Panel title="Transform" icon="✥">
        {rail && (
          <>
            <Slider
              label="Rail Offset (m)"
              value={Math.round((light.position[rail.axis] - rail.center) * 100) / 100}
              min={-1.3}
              max={1.3}
              step={0.01}
              onChange={moveOnRail}
              hint={rail.axis === 2 ? "천장 레일을 따라 좌우 이동. 0 = 작품 중심, + = 화면 오른쪽(복도 안쪽)" : "끝 벽 앞 레일을 따라 좌우 이동. 0 = 열 중심"}
            />
            <Toggle label="작품 조준 유지" value={aimLock} onChange={setAimLock} />
          </>
        )}
        {spot && <Vec3Field label="Position" value={light.position} onChange={(v) => set({ position: v })} />}
        <Slider label="Rotation X" value={light.rotation.x} min={-90} max={90} step={0.5} onChange={(v) => set({ rotation: { ...light.rotation, x: v } })} hint="pitch (아래 방향이 +)" />
        <Slider label="Rotation Y" value={light.rotation.y} min={-180} max={180} step={0.5} onChange={(v) => set({ rotation: { ...light.rotation, y: v } })} hint="yaw" />
        {!spot && <Slider label="Auto Rotate (°/s)" value={light.autoRotate ?? 0} min={-60} max={60} step={1} onChange={(v) => set({ autoRotate: v })} />}
        <div className={styles.rowBtn}>
          {spot && scene === "gallery" && (
            <button className="btn btn-sm btn-ghost" onClick={aim}>
              작품 쪽으로 조준
            </button>
          )}
          {def && (
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => set({ position: [...def.position], rotation: { ...def.rotation } })}
              title="코드 초기값(작품 위치에 맞춘 기본 배치)의 위치·회전으로. 색·세기·그림자는 그대로"
            >
              기본 위치·회전으로
            </button>
          )}
        </div>
      </Panel>
  );
  const lightPanel = (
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
  );
  const shadows = (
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
  );
  return (
    <>
      <Panel
        title={light.name}
        icon="💡"
        right={<input type="checkbox" checked={light.enabled} onChange={(e) => set({ enabled: e.target.checked })} aria-label="활성" />}
      >
        <Row2 label="Type" value={spot ? "Spot" : "Directional"} />
      </Panel>
      <PanelList
        orderKey="insp.light"
        panels={[
          ["transform", "Transform", transform],
          ["light", "Light", lightPanel],
          ["shadows", "Shadows", shadows],
        ]}
      />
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

function QualityInspector({ scene, s, update }: { scene: SceneKey; s: SceneSettings; update: (fn: (s: SceneSettings) => SceneSettings) => void }) {
  const set = <K extends keyof SceneSettings>(key: K, patch: Partial<SceneSettings[K]>) =>
    update((cur) => ({ ...cur, [key]: { ...cur[key], ...patch } }));
  const shadows = (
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
  );
  const reflection = (
      <Panel title="Planar Reflection" icon="◇">
        <Toggle label="Enabled" value={s.reflection.enabled} onChange={(v) => set("reflection", { enabled: v })} />
        <Slider label="Strength" value={s.reflection.strength} min={0} max={1} onChange={(v) => set("reflection", { strength: v })} />
        <Select
          label="Resolution"
          value={s.reflection.resolutionScale}
          options={REFLECTION_SCALES}
          onChange={(v) => set("reflection", { resolutionScale: v })}
        />
        <Slider label="Blur Radius" value={s.reflection.blurRadius} min={0} max={12} step={0.5} onChange={(v) => set("reflection", { blurRadius: v })} />
        <Slider label="Fresnel" value={s.reflection.fresnel} min={0} max={1} onChange={(v) => set("reflection", { fresnel: v })} />
        <Slider label="Height Fade" value={s.reflection.fade} min={0} max={4} step={0.05} onChange={(v) => set("reflection", { fade: v })} hint="바닥에서 멀어질수록 반사가 옅어지는 정도" />
        <Slider label="Distortion" value={s.reflection.distortion} min={0} max={0.01} step={0.0005} onChange={(v) => set("reflection", { distortion: v })} />
      </Panel>
  );
  const ssao = (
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
  );
  const render = (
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
        <Toggle label="FPS 표시 (디버그)" value={s.render.showFps} onChange={(v) => set("render", { showFps: v })} />
        {scene === "gallery" && (
          <Toggle label="Frustum Culling" value={s.render.culling !== false} onChange={(v) => set("render", { culling: v })} />
        )}
        <Slider label="Exposure" value={s.render.exposure} min={0.2} max={3} onChange={(v) => set("render", { exposure: v })} />
        <Slider label="Ambient" value={s.render.ambient} min={0} max={1} onChange={(v) => set("render", { ambient: v })} />
        <Slider label="Vignette" value={s.render.vignette} min={0} max={1} onChange={(v) => set("render", { vignette: v })} />
        {scene === "gallery" && (
          <>
            <Slider label="Fixture Emission" value={s.render.emissive} min={0} max={20} step={0.1} onChange={(v) => set("render", { emissive: v })} />
            <Slider label="Varnish Gloss" value={s.render.gloss} min={0} max={1} onChange={(v) => set("render", { gloss: v })} />
          </>
        )}
      </Panel>
  );
  const paint = (
        <Panel title="Paint Surface" icon="▨">
          <Slider label="Height Scale (mm)" value={s.render.heightScale} min={0} max={12} step={0.1} onChange={(v) => set("render", { heightScale: v })} hint="물감 높낮이" />
          <Slider label="Gloss" value={s.render.gloss} min={0} max={1} onChange={(v) => set("render", { gloss: v })} />
          <Slider label="AO Strength" value={s.render.aoStrength} min={0} max={1} onChange={(v) => set("render", { aoStrength: v })} />
          <Toggle label="Heightfield Self-Shadow" value={s.render.microShadow} onChange={(v) => set("render", { microShadow: v })} />
          <p className={styles.note}>히어로 인스펙터 Render › Paint Surface 와 같은 항목입니다. 저장하면 방문자가 처음 보는 값이 됩니다.</p>
        </Panel>
  );
  const panels: [string, string, ReactNode][] = [
    ["shadows", "Shadows", shadows],
    ["reflection", "Planar Reflection", reflection],
    ["ssao", "SSAO", ssao],
    ["render", "Render", render],
  ];
  if (scene === "hero") panels.push(["paint", "Paint Surface", paint]);
  return (
    <>
      <PanelList orderKey={`insp.quality.${scene}`} panels={panels} />
      <p className={styles.note}>카메라 FOV · 기본 시점은 Hierarchy 의 Main Camera 에서 바꿉니다.</p>
      <p className={styles.note}>MSAA · Render Scale · Quality 변경 시 렌더 타깃을 다시 만듭니다. Quality 는 새로고침 후 적용돼요.</p>
    </>
  );
}

function Preview({ scene, controllerRef, syncRef }: { scene: SceneKey; controllerRef: PreviewRef; syncRef: React.MutableRefObject<boolean> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const make = useCallback<ControllerFactory<Controller>>(
    (math, engine, settings) => {
      if (scene === "gallery") {
        const c = new TourController(math, engine, settings.camera.fov, settings.camera);
        c.moveSpeed = settings.camera.moveSpeed;
        c.lookSpeed = settings.camera.lookSpeed;
        return { controller: c, cleanup: c.attach(canvasRef.current!) };
      }
      const c = new OrbitController(math, { ...heroPose(settings.camera), fov: settings.camera.fov }, HERO_CAMERA_LIMITS, () => engine.canvasAspect(), HERO_COLLIDER);
      return { controller: c, cleanup: c.attach(canvasRef.current!, { allowTouch: () => true }) };
    },
    [scene],
  );
  const h = useSceneEngine(scene, canvasRef, make);
  const tour = h.controller instanceof TourController ? h.controller : null;
  useEffect(() => {
    controllerRef.current = h.controller;
    return () => {
      controllerRef.current = null;
    };
  }, [h.controller, controllerRef]);

  // 직접 조작한 카메라 → Main Camera(기본 시점) 값. 초당 10회까지만 기록한다
  useEffect(() => {
    const c = h.controller;
    if (!(c instanceof TourController) && !(c instanceof OrbitController)) return;
    let last = 0;
    let timer: number | undefined;
    const write = () => {
      timer = undefined;
      last = performance.now();
      if (!syncRef.current) return;
      if (c instanceof TourController) {
        // 회전은 quat_to_euler_zxy (wasm) 로 yaw·pitch 를 얻는다
        const p = c.getPose();
        settingsStore.update("gallery", (cur) => ({
          ...cur,
          camera: { ...cur.camera, position: [r2(p.position[0]), r2(p.position[1]), r2(p.position[2])], yaw: r1(p.yaw), pitch: r1(p.pitch) },
        }));
      } else {
        const p = c.getPose();
        settingsStore.update("hero", (cur) => ({
          ...cur,
          camera: { ...cur.camera, position: [r2(p.target[0]), r2(p.target[1]), r2(p.target[2])], yaw: r1(p.yaw), pitch: r1(p.pitch), distance: r2(p.distance) },
        }));
      }
    };
    c.onUserMove = () => {
      if (timer !== undefined) return;
      timer = window.setTimeout(write, Math.max(0, 100 - (performance.now() - last)));
    };
    return () => {
      c.onUserMove = undefined;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [h.controller, syncRef]);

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
          {scene === "gallery" &&
            (h.stats.cull
              ? ` · 컬링: 보이는 작품 ${h.stats.cull.main}/${h.stats.cull.total} · 반사 ${h.stats.cull.refl} · 그림자 ${h.stats.cull.shadow}/${h.stats.cull.total * h.stats.cull.shadowViews}`
              : h.stats.cullSupported
                ? " · 컬링 꺼짐"
                : " · 컬링 미지원 기기")}
          {h.stats.gpu && ` · GPU ${h.stats.gpu.sum.toFixed(2)}ms`}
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

/** Main Camera: 기본 시점(처음 화면 · '처음 위치로' / '기본 시점' 버튼의 목적지) */
function CameraInspector({
  scene,
  cam,
  set,
  preview,
  sync,
  onSync,
}: {
  scene: SceneKey;
  cam: CameraSettings;
  set: (p: Partial<CameraSettings>) => void;
  preview: PreviewRef;
  sync: boolean;
  onSync: (v: boolean) => void;
}) {
  const L = HERO_CAMERA_LIMITS;
  const gallery = scene === "gallery";
  const jump = (c: CameraSettings) => {
    const ctrl = preview.current;
    if (ctrl instanceof TourController) ctrl.setHome(c, true);
    else if (ctrl instanceof OrbitController) ctrl.setHome(heroPose(c), true);
  };
  // 버튼: 지금 시점에서 기본 시점까지 ScLERP 로 이동 (값 편집은 위 jump 로 즉시 반영)
  const glide = (c: CameraSettings) => {
    const ctrl = preview.current;
    if (ctrl instanceof TourController) {
      ctrl.setHome(c);
      ctrl.goHome();
    } else if (ctrl instanceof OrbitController) {
      ctrl.setHome(heroPose(c));
      ctrl.reset(true);
    }
  };
  // 값을 바꾸면 미리보기도 그 시점으로 옮겨 바로 확인
  const apply = (p: Partial<CameraSettings>) => {
    set(p);
    jump({ ...cam, ...p });
  };
  const capture = () => {
    const ctrl = preview.current;
    if (ctrl instanceof TourController) {
      const p = ctrl.getPose();
      apply({ position: [r2(p.position[0]), r2(p.position[1]), r2(p.position[2])], yaw: r1(p.yaw), pitch: r1(p.pitch) });
    } else if (ctrl instanceof OrbitController) {
      const p = ctrl.getPose();
      apply({ position: [r2(p.target[0]), r2(p.target[1]), r2(p.target[2])], yaw: r1(p.yaw), pitch: r1(p.pitch), distance: r2(p.distance) });
    }
  };
  const main = (
      <Panel title="Main Camera" icon="◉">
        <Toggle label="미리보기와 연동" value={sync} onChange={onSync} />
        <Vec3Field label={gallery ? "Position" : "Pivot"} value={cam.position} step={0.01} onChange={(v) => apply({ position: v })} />
        <Slider label="Yaw" value={cam.yaw} min={gallery ? -180 : L.yaw[0]} max={gallery ? 180 : L.yaw[1]} step={0.5} onChange={(v) => apply({ yaw: v })} hint="0 = 정면(+z)" />
        <Slider label="Pitch" value={cam.pitch} min={gallery ? -35 : L.pitch[0]} max={gallery ? 35 : L.pitch[1]} step={0.5} onChange={(v) => apply({ pitch: v })} hint="아래를 볼수록 +" />
        {!gallery && <Slider label="Distance (m)" value={cam.distance} min={L.distance[0]} max={L.distance[1]} step={0.01} onChange={(v) => apply({ distance: v })} />}
        <Slider label="Field of View" value={cam.fov} min={20} max={80} step={0.5} onChange={(v) => set({ fov: v })} />
        <div className={styles.rowBtn}>
          <button className="btn btn-sm" onClick={capture}>
            현재 미리보기 시점을 기본으로
          </button>
          <button className="btn btn-sm btn-ghost" onClick={() => glide(cam)}>
            기본 시점으로 이동
          </button>
        </div>
        <p className={styles.note}>
          {gallery
            ? "전시실 시작 위치이자 '처음 위치로' 버튼의 목적지입니다. 위치는 복도 이동 범위 안으로 맞춰집니다."
            : "히어로 감상실 첫 화면이자 '기본 시점' 버튼의 목적지입니다. Pivot 은 회전 중심으로, 벽·캔버스 밖으로 맞춰지고 거리는 벽에 막히면 그 앞에서 멈춥니다."}{" "}
          {sync
            ? gallery
              ? "연동 중: 미리보기에서 직접 움직이면(드래그·WASD·휠) 값이 따라 바뀝니다. 작품을 눌러 자동으로 이동할 때는 바뀌지 않아요."
              : "연동 중: 미리보기에서 움직이면(드래그·휠·WASD) 값이 따라 바뀝니다."
            : ""}
          {" "}저장을 눌러야 사이트에 반영됩니다.
        </p>
      </Panel>
  );
  const controls = (
        <Panel title="Controls" icon="✥">
          <Slider label="Move Speed" value={cam.moveSpeed} min={0.5} max={6} step={0.1} onChange={(v) => set({ moveSpeed: v })} />
          <Slider label="Look Speed" value={cam.lookSpeed} min={0.05} max={0.5} step={0.01} onChange={(v) => set({ lookSpeed: v })} />
        </Panel>
  );
  const panels: [string, string, ReactNode][] = [["camera", "Main Camera", main]];
  if (gallery) panels.push(["controls", "Controls", controls]);
  return <PanelList orderKey={`insp.camera.${scene}`} panels={panels} />;
}

/** 작품 스케일: 긴 변 실제 길이(cm). 짧은 변은 사진 비율대로 — 미리보기에서 벽·조명과의 비율을 바로 확인 */
function ArtworkInspector({ index, preview }: { index: number; preview: PreviewRef }) {
  const a = useArtworks()[index];
  const aspect = a.widthCm / a.heightCm;
  const long = Math.max(a.widthCm, a.heightCm);
  const setLong = (v: number) => {
    if (v >= 10 && v <= 300) artworkStore.update(index, sizeForAspect(v, aspect));
  };
  return (
    <Panel title={`${String(index + 1).padStart(2, "0")} ${a.title}`} icon="▭">
      <div className={styles.artPreview}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.image} alt="" />
      </div>
      <Slider label="Scale (긴 변 cm)" value={long} min={10} max={300} step={1} onChange={setLong} />
      <Row2 label="Size" value={`${a.widthCm} × ${a.heightCm} cm`} />
      <Row2 label="Ratio" value={aspect >= 1 ? `${aspect.toFixed(2)} : 1` : `1 : ${(1 / aspect).toFixed(2)}`} />
      <div className={styles.rowBtn}>
        <button className="btn btn-sm btn-ghost" onClick={() => preview.current instanceof TourController && preview.current.goTo(index)}>
          이 작품 앞으로
        </button>
      </div>
      <p className={styles.note}>크기는 바로 저장됩니다(위쪽 저장 버튼과 별개). 제목·사진·작가의 한마디는 「전시 작품」 탭에서 바꿉니다.</p>
    </Panel>
  );
}
