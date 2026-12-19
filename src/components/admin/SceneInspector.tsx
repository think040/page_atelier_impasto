"use client";
// 조명·그림자·반사·렌더 설정 (Unity Lighting / Light Inspector 참고)
// 좌: Hierarchy(카메라 · 설정 · 조명 · 작품) · 가운데: 실시간 미리보기 · 우: Inspector
// Hierarchy 그룹·항목과 Inspector 패널은 끌어서 놓거나 ▲▼(Alt+↑/↓)로 표시 순서를 바꿀 수 있다 (useOrder, 화면 표시만)

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { OrbitController } from "@/gpu/controllers/orbit";
import { TourController } from "@/gpu/controllers/tour";
import type { Controller, Engine } from "@/gpu/engine";
import { ANIM_AXES, animActive, defaultAnimation, defaultOrbitAnimation, type CurveAxis, type LightAnimation } from "@/scene/lightCurve";
import type { LiveLightPose } from "@/gpu/engine";
import { CurveEditor } from "./CurveEditor";
import { lightDebug } from "@/scene/lightDebug";
import { PanelSplitter, usePanelWidths } from "./PanelSplitter";
import { HeroArtworkInspector, HeroPlaylistInspector, playlistBadge, useHeroGallery, useHeroPreviewId } from "./HeroArtworkPanels";
import { useHeroArtwork, useHeroHomeFit } from "@/components/three/useHeroArtwork";
import { featuredArtwork, heroArtworkStore } from "@/scene/heroArtworks";
import { PAINT_KEYS, PAINT_LABELS } from "@/scene/paintSurface";
import curveStyles from "./curve.module.css";
import heroStyles from "./heroArt.module.css";
import { ARTWORK_COUNT } from "@/scene/artworks";
import { GALLERY, gridPlacement, paintingCenter } from "@/scene/layout";
import { HERO_CAMERA_LIMITS, HERO_COLLIDER, currentHeroFit, heroPose } from "@/scene/heroCamera";
import { useArtworks } from "@/scene/useArtworks";
import { GalleryArtworkInspector } from "./GalleryArtworkPanels";
import { useSiteSettings } from "@/scene/useSiteSettings";
import {
  aimRotation,
  clampAxis,
  clampOrbit,
  isFrontAxis,
  orbitAxisVector,
  orbitWallRadius,
  ORBIT_FREE_LIMITS,
  SPOT_ANGLE_LIMITS,
  cssColorOfLight,
  orbitMaxRadius,
  orbitPosition,
  ORBIT_LIMITS,
  ORBIT_ORIGIN,
  SHADOW_RESOLUTIONS,
  type LightOrbit,
  type ShadowResolution,
  defaultGallerySettings,
  defaultHeroSettings,
  defaultMaterials,
  settingsStore,
  MATERIAL_KEYS,
  MATERIAL_LABEL,
  DURATION_UNITS,
  rememberMs,
  type CameraSettings,
  type DurationUnit,
  type LightSettings,
  type MaterialKey,
  type MaterialSettings,
  type SceneSettings,
  type ShadowType,
  REFLECTION_SCALES,
} from "@/scene/settings";
import { useSceneEngine, type ControllerFactory } from "@/components/three/useSceneEngine";
import Loader from "@/components/three/Loader";
import { ColorField, NumberBox, Panel, Row, Select, Slider, Toggle, Vec3Field } from "./fields";
import { forgetReveal } from "@/scene/tourMemory";
import { Sortable } from "./Sortable";
import { PresetBar } from "./PresetBar";
import { resetOrders, useOrder } from "./useOrder";
import styles from "./inspector.module.css";

type SceneKey = "gallery" | "hero";
type Selection =
  | { kind: "light"; index: number }
  | { kind: "quality" }
  | { kind: "camera" }
  | { kind: "artwork"; index: number }
  | { kind: "material"; key: MaterialKey }
  | { kind: "heroPlaylist" }
  | { kind: "heroArt"; id: string };
type PreviewRef = React.MutableRefObject<Controller | null>;
type EngineRef = React.MutableRefObject<Engine | null>;

/** 미리보기 카메라를 지금 시점에서 기본 시점 c 로 부드럽게(ScLERP) 옮긴다 */
function glideHome(preview: PreviewRef, c: CameraSettings) {
  const ctrl = preview.current;
  if (ctrl instanceof TourController) {
    ctrl.setHome(c);
    ctrl.goHome();
  } else if (ctrl instanceof OrbitController) {
    ctrl.setHome(heroPose(c, currentHeroFit()));
    ctrl.reset(true);
  }
}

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

const GROUP_LABEL: Record<string, string> = { camera: "Cameras", settings: "Settings", lights: "Lights", materials: "Materials", artworks: "Artworks" };
const MATERIAL_HINT: Record<MaterialKey, string> = { wall: "회반죽", ceiling: "무광", floor: "원목·도장", canvas: "물감·바니시" };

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
type GroupKey = "camera" | "lights" | "artworks" | "settings" | "materials";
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
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    const r = await settingsStore.save();
    setSaving(false);
    setSaved(r.ok ? "저장했어요 · 사이트에 반영" : r.error);
  };
  const preview: PreviewRef = useRef<Controller | null>(null);
  const engineRef: EngineRef = useRef<Engine | null>(null);
  const arts = useArtworks();
  const heroGallery = useHeroGallery();
  const heroPreviewId = useHeroPreviewId();
  const heroShowing = heroPreviewId ?? featuredArtwork(heroGallery).id;
  const dirty = useDirty();
  const anyDirty = dirty.hero || dirty.gallery;
  const [closed, toggleGroup] = useCollapsed();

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

  // 표시 순서 (기본: Cameras → Settings → Lights → Materials → Artworks)
  const [groupOrder, moveGroup] = useOrder(
    `hier.groups.${scene}`,
    ["camera", "settings", "lights", "materials", "artworks"],
  );
  const [lightOrder, moveLight] = useOrder(`hier.lights.${scene}`, s.lights.map((l) => l.id));
  const [artOrder, moveArt] = useOrder("hier.artworks", arts.map((a) => a.id));
  const [heroArtOrder, moveHeroArt] = useOrder("hier.heroArtworks", heroGallery.items.map((a) => a.id));
  // Hierarchy · Inspector 너비 (경계선 끌기)
  const layoutRef = useRef<HTMLDivElement>(null);
  const panelW = usePanelWidths(layoutRef);

  return (
    <div className={styles.layout} ref={layoutRef} style={panelW.style}>
      <div className={styles.toolbar}>
        <div className={styles.seg}>
          <button className={scene === "hero" ? styles.segOn : ""} onClick={() => setScene("hero")}>
            아틀리에 (Dir · Point · Spot){dirty.hero && <span className={styles.dirtyDot} title="저장 안 된 변경" />}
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
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => (settingsStore.reset(scene), setSaved("코드 초기값 적용 (저장 전)"))}
            title="코드에 정한 처음 값으로 (FPS·디버그 표시는 그대로)"
          >
            초기값(코드)
          </button>
          <button
            className={`btn btn-sm ${anyDirty ? styles.saveDirty : ""}`}
            onClick={save}
            disabled={saving}
            title={anyDirty ? "저장하지 않은 변경이 있어요" : "저장된 상태"}
          >
            {anyDirty && <span className={styles.saveDot}>●</span>}
            {saving ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>

      <PresetBar scene={scene} current={s} onMessage={setSaved} onLoaded={(next) => glideHome(preview, next.camera)} />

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
          reserve={44}
          controlsClassName={styles.groupCtl}
          itemLabel={(id) => GROUP_LABEL[id] ?? id}
          render={(id) => {
            if (id === "camera")
              return (
                <>
                  <GroupHead title="Cameras" count={1} closed={!!closed.camera} onToggle={() => toggleGroup("camera")} />
                  {!closed.camera && (
                    <button className={`${styles.hItem} ${sel.kind === "camera" ? styles.hOn : ""}`} onClick={() => setSel({ kind: "camera" })}>
                      <span className={styles.icon}>◉</span>
                      Main Camera
                      <small>Camera</small>
                    </button>
                  )}
                </>
              );
            if (id === "settings")
              return (
                <>
                  <GroupHead title="Settings" closed={!!closed.settings} onToggle={() => toggleGroup("settings")} />
                  {!closed.settings && (
                    <button className={`${styles.hItem} ${sel.kind === "quality" ? styles.hOn : ""}`} onClick={() => setSel({ kind: "quality" })}>
                      <span className={styles.icon}>⚙</span>
                      {scene === "gallery" ? "그림자 · 반사 · 렌더 · 관람" : "그림자 · 반사 · 렌더"}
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
                      reserve={44}
                      controlsClassName={styles.rowCtl}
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
                            <small>{l.kind === "spot" ? "Spot" : l.kind === "point" ? "Point" : "Dir"}</small>
                          </button>
                        );
                      }}
                    />
                  )}
                </>
              );
            if (id === "materials")
              return (
                <>
                  <GroupHead title="Materials" count={MATERIAL_KEYS.length} closed={!!closed.materials} onToggle={() => toggleGroup("materials")} />
                  {!closed.materials &&
                    MATERIAL_KEYS.map((k) => (
                      <button
                        key={k}
                        className={`${styles.hItem} ${sel.kind === "material" && sel.key === k ? styles.hOn : ""}`}
                        onClick={() => setSel({ kind: "material", key: k })}
                      >
                        <span className={styles.dot} style={{ background: s.materials[k].color }} />
                        {MATERIAL_LABEL[k]}
                        <small>{MATERIAL_HINT[k]}</small>
                      </button>
                    ))}
                </>
              );
            if (scene === "hero")
              return (
                <>
                  <GroupHead title="Artworks" count={heroGallery.items.length} closed={!!closed.artworks} onToggle={() => toggleGroup("artworks")} />
                  {!closed.artworks && (
                    <>
                      <button
                        className={`${styles.hItem} ${sel.kind === "heroPlaylist" ? styles.hOn : ""}`}
                        onClick={() => setSel({ kind: "heroPlaylist" })}
                      >
                        <span className={styles.icon}>▶</span>
                        재생 목록 · 재생 설정
                        <small>{heroGallery.autoplay && heroGallery.playlist.length > 1 ? `${heroGallery.playlist.length}점 · 켜짐` : `${heroGallery.playlist.length}점`}</small>
                      </button>
                      <Sortable
                        ids={heroArtOrder}
                        reserve={44}
                        controlsClassName={styles.rowCtl}
                        onMove={moveHeroArt}
                        itemLabel={(aid) => heroGallery.items.find((a) => a.id === aid)?.title ?? aid}
                        render={(aid) => {
                          const a = heroGallery.items.find((x) => x.id === aid)!;
                          return (
                            <button
                              className={`${styles.hItem} ${sel.kind === "heroArt" && sel.id === aid ? styles.hOn : ""} ${heroGallery.playlist.includes(aid) ? "" : styles.hOff}`}
                              onClick={() => setSel({ kind: "heroArt", id: aid })}
                              onDoubleClick={() => heroArtworkStore.setPreview(aid)}
                              title="더블클릭 = 미리보기에 걸기"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={a.color} alt="" className={heroStyles.hThumb} />
                              {heroShowing === aid ? <b>{a.title}</b> : a.title}
                              <small>{playlistBadge(heroGallery, aid)}</small>
                            </button>
                          );
                        }}
                      />
                    </>
                  )}
                </>
              );
            return (
              <>
                <GroupHead title="Artworks" count={arts.length} closed={!!closed.artworks} onToggle={() => toggleGroup("artworks")} />
                {!closed.artworks && (
                  <Sortable
                    ids={artOrder}
                    reserve={44}
                    controlsClassName={styles.rowCtl}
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
      <PanelSplitter side="hier" width={panelW.widths.hier} onChange={panelW.set} />

      {/* Preview */}
      <Preview scene={scene} key={scene} controllerRef={preview} engineRef={engineRef} />
      <PanelSplitter side="insp" width={panelW.widths.insp} onChange={panelW.set} />

      {/* Inspector */}
      <aside className={styles.inspector}>
        {light && sel.kind === "light" && (
          <LightInspector scene={scene} light={light} index={sel.index} set={(p) => setLight(sel.index, p)} engineRef={engineRef} />
        )}
        {sel.kind === "heroPlaylist" && scene === "hero" && <HeroPlaylistInspector onSelect={(id) => setSel({ kind: "heroArt", id })} />}
        {sel.kind === "heroArt" && scene === "hero" && <HeroArtworkInspector
            id={sel.id}
            onDeleted={() => setSel({ kind: "heroPlaylist" })}
            onOpenSettings={() => {
              // Settings 를 고르고 Paint Surface 패널(「모든 작품에 적용」)이 보이게 스크롤
              setSel({ kind: "quality" });
              setTimeout(() => document.querySelector("[data-paint-settings]")?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
            }}
          />}
        {sel.kind === "quality" && <QualityInspector scene={scene} s={s} update={update} />}
        {sel.kind === "camera" && (
          <CameraInspector
            scene={scene}
            cam={s.camera}
            set={(p) => update((cur) => ({ ...cur, camera: { ...cur.camera, ...p } }))}
            preview={preview}
          />
        )}
        {sel.kind === "artwork" && arts[sel.index] && <GalleryArtworkInspector index={sel.index} preview={preview} />}
        {sel.kind === "material" && (
          <MaterialInspector
            scene={scene}
            mkey={sel.key}
            m={s.materials[sel.key]}
            pbr={s.render.pbr}
            set={(p) => update((cur) => ({ ...cur, materials: { ...cur.materials, [sel.key]: { ...cur.materials[sel.key], ...p } } }))}
            setPbr={(v) => update((cur) => ({ ...cur, render: { ...cur.render, pbr: v } }))}
          />
        )}
      </aside>
    </div>
  );
}

/**
 * 애니메이션 중인 조명의 지금 회전 (미리보기 엔진이 곡선 → 쿼터니언 → 오일러로 계산한 값). 초당 10회.
 * 애니메이션이 아니면 null
 */
function useLiveLightRotation(engineRef: EngineRef, index: number, on: boolean): { x: number; y: number } | null {
  const [rot, setRot] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!on) {
      setRot(null);
      return;
    }
    let last = "";
    const read = () => {
      const r = engineRef.current?.getLightRotation(index) ?? null;
      const v = r ? { x: r1(r.x), y: r1(r.y) } : null;
      const key = JSON.stringify(v);
      if (key !== last) {
        last = key;
        setRot(v);
      }
    };
    read();
    const id = window.setInterval(read, 100);
    return () => window.clearInterval(id);
  }, [engineRef, index, on]);
  return rot;
}

/** 애니메이션 · 작품 향하기 중인 Point · Spot 의 지금 값 (미리보기 엔진). 초당 10회. 끄면 null */
function useLivePoseOf(engineRef: EngineRef, index: number, on: boolean): LiveLightPose | null {
  const [pose, setPose] = useState<LiveLightPose | null>(null);
  useEffect(() => {
    if (!on) {
      setPose(null);
      return;
    }
    let last = "";
    const read = () => {
      const p = engineRef.current?.getLightPose(index) ?? null;
      const key = p ? [p.radius, p.theta, p.phi, p.rotation.x, p.rotation.y, p.spotAngle].map((v) => v.toFixed(2)).join(",") : "";
      if (key !== last) {
        last = key;
        setPose(p);
      }
    };
    read();
    const id = window.setInterval(read, 100);
    return () => window.clearInterval(id);
  }, [engineRef, index, on]);
  return pose;
}

/** 읽기 전용 슬라이더 (애니메이션이 값을 정하는 동안) */
function LiveSlider({ label, value, min, max, hint, digits = 1 }: { label: string; value: number; min: number; max: number; hint?: string; digits?: number }) {
  return (
    <Row label={label} hint={hint}>
      <input className={`${styles.range} ${styles.rangeLive}`} type="range" min={min} max={max} step={0.01} value={Math.min(max, Math.max(min, value))} disabled readOnly />
      <span className={`${styles.num} ${styles.numLive}`}>{value.toFixed(digits)}</span>
    </Row>
  );
}

function LightInspector({
  scene,
  light,
  index,
  set,
  engineRef,
}: {
  scene: SceneKey;
  light: LightSettings;
  index: number;
  set: (p: Partial<LightSettings>) => void;
  engineRef: EngineRef;
}) {
  const spot = light.kind === "spot";
  const point = light.kind === "point";
  const kind = spot ? "spot" : point ? "point" : "directional";
  const orbit = light.orbit;
  const animOn = light.enabled && animActive(light.animation, kind);
  const live = useLiveLightRotation(engineRef, index, animOn && kind === "directional");
  const livePose = useLivePoseOf(engineRef, index, !!orbit && animOn);
  // 디버그: 벽 통과 (저장하지 않음) · 기즈모는 지금 고른 조명을 진하게
  const free = useSyncExternalStore(
    lightDebug.subscribe,
    () => lightDebug.wallPass(light.id),
    () => false,
  );
  useEffect(() => {
    lightDebug.setSelected(light.id);
    return () => lightDebug.setSelected(null);
  }, [light.id]);
  const thetaMax = free ? ORBIT_FREE_LIMITS.thetaMax : ORBIT_LIMITS.thetaMax;
  // 구좌표: 고치면 범위 안으로 제한하고 위치(·작품 향하기면 회전)도 같이 적어 둔다
  const setOrbit = (patch: Partial<LightOrbit>) => {
    if (!orbit) return;
    const o = clampOrbit({ ...orbit, ...patch }, free);
    const r2o: LightOrbit = { radius: r2(o.radius), theta: r1(o.theta), phi: r1(o.phi), ...(o.axis ? { axis: { theta: r1(o.axis.theta), phi: r1(o.axis.phi) } } : {}) };
    const pos = orbitPosition(r2o, free);
    set(spot && light.aim ? { orbit: r2o, position: pos, rotation: aimRotation(pos, ORBIT_ORIGIN) } : { orbit: r2o, position: pos });
  };
  const maxR = orbit ? orbitMaxRadius(orbit.theta, orbit.phi, orbit.axis, free) : 0;
  const wallR = orbit ? orbitWallRadius(Math.min(orbit.theta, thetaMax), orbit.phi, orbit.axis, free) : 0;
  const frontAxis = isFrontAxis(orbit?.axis);
  const axisNow = orbit?.axis ? clampAxis(orbit.axis) : { theta: 0, phi: 0 };
  const axisWord = spot ? "기준 축" : "작품 정면 축";
  const [bigCurve, setBigCurve] = useState(false);
  const setAnim = (a: LightAnimation) => set({ animation: a });
  // 크게 편집 창: 어디에 포커스가 있든 Esc 로 닫는다
  useEffect(() => {
    if (!bigCurve) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setBigCurve(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bigCurve]);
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
  const aimedSpot = spot && !!light.aim;
  const orbitTransform = orbit && (
    <Panel title="Transform (구좌표)" icon="✥">
      <Toggle label="벽 통과 (디버그)" value={free} onChange={(v) => lightDebug.setWallPass(light.id, v)} />
      {free ? (
        <p className={styles.note}>
          미리보기 전용 — 벽·바닥·천장·작품 뒤 제한 없이 반지름 {ORBIT_FREE_LIMITS.radiusMax}m · θ {ORBIT_FREE_LIMITS.thetaMax}° 까지 움직입니다. 저장되지 않고(새로고침하면 꺼짐), 저장해도 사이트에서는 벽 안쪽으로 당겨서
          보입니다. 방 밖의 조명은 벽이 그림자로 막아요(그림자를 끄면 뚫고 비춤). 기즈모의 빨간 십자 = 이 방향의 벽 한계.
        </p>
      ) : null}
      <p className={styles.note}>기즈모: 「그림자 · 반사 · 렌더」의 Light Gizmos 를 켜면 원뿔·Range 구·φ 궤도·벽 한계가 보입니다 (고른 조명은 진하게, 가려진 선은 옅게).</p>
      {spot && (
        <>
          <Slider
            label="Axis θ (축 기울기 °)"
            value={axisNow.theta}
            min={0}
            max={ORBIT_LIMITS.thetaMax}
            step={0.5}
            onChange={(v) => setOrbit({ axis: { ...axisNow, theta: v } })}
            hint={`임의 축이 기준축(작품 평면에 수직인 정면 축)에서 기울어진 각 (원뿔면). 0 = 기준축, ${ORBIT_LIMITS.thetaMax}° 까지`}
          />
          <Slider
            label="Axis φ (축 방향 °)"
            value={axisNow.phi}
            min={-180}
            max={180}
            step={0.5}
            onChange={(v) => setOrbit({ axis: { ...axisNow, phi: v } })}
            hint="기준축을 도는 각 (평면). 0 = 위 · 90 = 오른쪽 · ±180 = 아래 · −90 = 왼쪽. Axis θ 가 0 이면 쓰이지 않음"
          />
          <Vec3Field label="Axis (X·Y·Z)" value={orbitAxisVector(orbit.axis)} step={0.001} readOnly hint="표시만 — Axis θ · φ 로 계산한 길이 1 벡터. +X 오른쪽 · +Y 위 · +Z 작품 정면(관람자 쪽)" />
          <p className={styles.note}>
            아래 Theta θ · Phi φ 는 이 임의 축 기준입니다{frontAxis ? " (지금: 기준축)" : ""}. 작품 뒤로 가는 방향은 벽면에서 {ORBIT_LIMITS.frontMin}° 앞쪽으로 밀어냅니다.
          </p>
          {!frontAxis && (
            <div className={styles.rowBtn}>
              <button className="btn btn-sm btn-ghost" onClick={() => setOrbit({ axis: { theta: 0, phi: 0 } })}>
                기준축으로 (0°, 0°)
              </button>
            </div>
          )}
        </>
      )}
      {animOn && livePose ? (
        <>
          <LiveSlider label="Radius (m)" value={livePose.radius} min={ORBIT_LIMITS.radiusMin} max={Math.max(livePose.maxRadius, ORBIT_LIMITS.radiusMin + 0.01)} digits={2} hint={`애니메이션이 정하는 값 · 이 방향 최대 ${livePose.maxRadius.toFixed(2)}m`} />
          <LiveSlider label="Theta θ (°)" value={livePose.theta} min={0} max={thetaMax} hint="애니메이션이 정하는 값" />
          <LiveSlider label="Phi φ (°)" value={livePose.phi} min={-180} max={180} hint="애니메이션이 정하는 값" />
        </>
      ) : (
        <>
          <Slider
            label="Radius (m)"
            value={Math.min(orbit.radius, maxR)}
            min={ORBIT_LIMITS.radiusMin}
            max={Math.round(maxR * 100) / 100}
            step={0.01}
            onChange={(v) => setOrbit({ radius: v })}
            hint={
              free
                ? `작품 중심 → 조명 거리. 벽 통과 중 — ${maxR}m 까지 (이 방향 벽은 ${wallR.toFixed(2)}m)`
                : `작품 중심 → 조명 거리. 이 방향(θ·φ)으로는 ${maxR.toFixed(2)}m 까지 — 벽·바닥·천장에서 ${ORBIT_LIMITS.wallMargin * 100}cm 안쪽`
            }
          />
          <Slider
            label="Theta θ (°)"
            value={Math.min(orbit.theta, thetaMax)}
            min={0}
            max={thetaMax}
            step={0.5}
            onChange={(v) => setOrbit({ theta: v })}
            hint={free ? `${axisWord}에서 벌어진 각 (원뿔면). 벽 통과 중 — ${thetaMax}° 까지 (작품 뒤 포함)` : `${axisWord}에서 벌어진 각 (원뿔면). 0 = 축 위, ${thetaMax}° 까지 — 작품 벽 뒤로는 못 감`}
          />
          <Slider label="Phi φ (°)" value={orbit.phi} min={-180} max={180} step={0.5} onChange={(v) => setOrbit({ phi: v })} hint={`${axisWord}을 도는 각 (반원). 0 = 위 · 90 = 오른쪽 · ±180 = 아래 · −90 = 왼쪽`} />
        </>
      )}
      {spot && (
        <>
          <Toggle
            label="작품 향하기"
            value={aimedSpot}
            onChange={(v) => {
              // 끌 때는 지금 겨눈 방향을 회전 값으로 남긴다
              const pos = orbitPosition(orbit, free);
              set(v ? { aim: true, rotation: aimRotation(pos, ORBIT_ORIGIN) } : { aim: false, rotation: aimRotation(pos, ORBIT_ORIGIN) });
            }}
          />
          {aimedSpot ? (
            <p className={styles.note}>위치가 바뀌어도(애니메이션 포함) 작품 중심을 비춥니다. 끄면 그때 방향이 Rotation X · Y 로 남고 직접 돌릴 수 있어요.</p>
          ) : animOn && livePose ? (
            <>
              <LiveSlider label="Rotation X" value={livePose.rotation.x} min={-90} max={90} hint="애니메이션이 정하는 값" />
              <LiveSlider label="Rotation Y" value={livePose.rotation.y} min={-180} max={180} hint="애니메이션이 정하는 값" />
            </>
          ) : (
            <>
              <Slider label="Rotation X" value={light.rotation.x} min={-90} max={90} step={0.5} onChange={(v) => set({ rotation: { ...light.rotation, x: v } })} hint="pitch (아래 방향이 +)" />
              <Slider label="Rotation Y" value={light.rotation.y} min={-180} max={180} step={0.5} onChange={(v) => set({ rotation: { ...light.rotation, y: v } })} hint="yaw (0 = 작품 벽 쪽)" />
            </>
          )}
        </>
      )}
      <div className={styles.rowBtn}>
        {spot && !aimedSpot && (
          <button className="btn btn-sm btn-ghost" onClick={() => set({ rotation: aimRotation(orbitPosition(orbit, free), ORBIT_ORIGIN) })}>
            작품 쪽으로 조준
          </button>
        )}
        {def?.orbit && (
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => set({ orbit: { ...def.orbit! }, position: [...def.position], rotation: { ...def.rotation }, aim: def.aim })}
            title="코드 초기값의 위치·방향으로. 색·세기·그림자는 그대로"
          >
            기본 위치·방향으로
          </button>
        )}
      </div>
    </Panel>
  );
  const transform = orbitTransform || (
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
        {animOn && live ? (
          <>
            <LiveSlider label="Rotation X" value={live.x} min={-90} max={90} hint="애니메이션이 정하는 값 (쿼터니언 → 오일러)" />
            <LiveSlider label="Rotation Y" value={live.y} min={-180} max={180} hint="애니메이션이 정하는 값 (쿼터니언 → 오일러)" />
            <p className={styles.note}>
              애니메이션 실행 중 — 곡선 값으로 만든 회전 쿼터니언을 <code>quat_to_euler_zxy</code> 로 되돌린 값입니다(초당 10회). 애니메이션을 끄면 저장된 회전(X {light.rotation.x}° · Y {light.rotation.y}°)으로 돌아가고 다시 편집할 수 있어요.
            </p>
          </>
        ) : (
          <>
            <Slider label="Rotation X" value={light.rotation.x} min={-90} max={90} step={0.5} onChange={(v) => set({ rotation: { ...light.rotation, x: v } })} hint="pitch (아래 방향이 +)" />
            <Slider label="Rotation Y" value={light.rotation.y} min={-180} max={180} step={0.5} onChange={(v) => set({ rotation: { ...light.rotation, y: v } })} hint="yaw" />
          </>
        )}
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
        <Slider label="Intensity" value={light.intensity} min={0} max={spot || point ? 8 : 4} step={0.01} onChange={(v) => set({ intensity: v })} />
        {point && <Slider label="Range" value={light.range} min={0.3} max={12} step={0.05} onChange={(v) => set({ range: v })} hint="빛이 닿는 거리 (m). 이 거리에서 0 으로 줄어듦" />}
        {spot && (
          <>
            <Slider label="Range" value={light.range} min={0.5} max={12} step={0.05} onChange={(v) => set({ range: v })} hint="Spot 이 닿는 거리 (m)" />
            {animOn && livePose && orbit && curveOn(light.animation, "angle") ? (
              <>
                <LiveSlider label="Spot Angle" value={livePose.spotAngle} min={SPOT_ANGLE_LIMITS.min} max={SPOT_ANGLE_LIMITS.max} hint="애니메이션이 정하는 값" />
                <LiveSlider label="Inner Spot Angle" value={livePose.innerSpotAngle} min={0} max={SPOT_ANGLE_LIMITS.max} hint="Spot Angle 과의 비율 유지" />
              </>
            ) : (
              <>
                <Slider
                  label="Spot Angle"
                  value={light.spotAngle}
                  min={orbit ? SPOT_ANGLE_LIMITS.min : 1}
                  max={orbit ? SPOT_ANGLE_LIMITS.max : 150}
                  step={0.5}
                  onChange={(v) => set({ spotAngle: v, innerSpotAngle: Math.min(light.innerSpotAngle, v - 0.5) })}
                />
                <Slider label="Inner Spot Angle" value={light.innerSpotAngle} min={0} max={light.spotAngle} step={0.5} onChange={(v) => set({ innerSpotAngle: v })} />
              </>
            )}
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
            {scene === "hero" && (
              <Select<string>
                label="Resolution"
                value={String(light.shadowResolution ?? "scene")}
                options={[["scene", "장면 공통 (렌더 설정)"], ...SHADOW_RESOLUTIONS.map((r) => [String(r), `${r} × ${r}`] as [string, string])]}
                onChange={(v) => set({ shadowResolution: v === "scene" ? undefined : (Number(v) as ShadowResolution) })}
                hint={point ? "그림자 텍스처 한 변. Point 는 6면(큐브)이라 메모리가 6배 — 1024 권장. 기기 품질이 낮으면 자동으로 줄어듦" : "그림자 텍스처 한 변. 클수록 선명하지만 메모리·부하 증가. 기기 품질이 낮으면 자동으로 줄어듦"}
              />
            )}
            {light.shadowType === "soft" && <Slider label="Softness" value={light.softness} min={0} max={1} onChange={(v) => set({ softness: v })} hint="광원 크기 → 반그림자 폭" />}
          </>
        )}
      </Panel>
  );
  const anim = light.animation;
  // 곡선 프리셋 중심 기본값 = 지금 Transform 값
  const animBase: Partial<Record<CurveAxis, number>> = {
    x: light.rotation.x,
    y: light.rotation.y,
    r: orbit?.radius,
    theta: orbit?.theta,
    phi: orbit?.phi,
    angle: light.spotAngle,
  };
  const animOff: CurveAxis[] = aimedSpot ? ["x", "y"] : [];
  const animation = (
    <Panel
      title="Animation (Spline)"
      icon="∿"
      right={
        anim && (
          <input type="checkbox" checked={anim.enabled} onChange={(e) => setAnim({ ...anim, enabled: e.target.checked })} aria-label="애니메이션 켜기" title="애니메이션 켜기/끄기" />
        )
      }
    >
      {anim ? (
        <>
          {!anim.enabled && <p className={styles.note}>꺼져 있어요 — 제목줄 체크박스로 켜면 미리보기·사이트에서 빛이 곡선을 따라 움직입니다. 꺼진 상태에서도 곡선은 편집할 수 있어요.</p>}
          {anim.enabled && !light.enabled && <p className={styles.note}>조명이 꺼져 있어 움직이지 않아요.</p>}
          <CurveEditor anim={anim} base={animBase} axes={ANIM_AXES[kind]} disabledAxes={animOff} onChange={setAnim} engineRef={engineRef} />
          <div className={styles.rowBtn}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setBigCurve(true)}>
              ⤢ 크게 편집
            </button>
          </div>
          <p className={styles.note}>
            곡선 값은 <b>절대값</b>입니다(켜진 곡선이 Transform 값을 대신함{orbit ? " — 반지름은 방 안쪽으로, θ 는 85° 까지 자동 제한" : ""}). 그림자도 매 프레임 다시 그립니다(「계단 간격」을 주면 그 간격마다 한 번 — 부하 감소). 툴바의 「저장」을 눌러야 사이트에 반영되고, 렌더링 프리셋에도 들어갑니다. 「동작 줄이기」를 켠 방문자에게는 멈춘 상태로 보입니다.
          </p>
        </>
      ) : (
        <div className={styles.rowBtn}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setAnim(orbit && kind !== "directional" ? defaultOrbitAnimation(kind, orbit, light.rotation, light.spotAngle) : defaultAnimation(light.rotation))}
          >
            애니메이션 만들기
          </button>
        </div>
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
        <Row2 label="Type" value={spot ? "Spot" : point ? "Point" : "Directional"} />
      </Panel>
      <PanelList
        orderKey="insp.light"
        panels={[
          ["transform", "Transform", transform],
          ...(scene === "hero" && (kind === "directional" || orbit) ? ([["animation", "Animation", animation]] as [string, string, ReactNode][]) : []),
          ["light", "Light", lightPanel],
          ["shadows", "Shadows", shadows],
        ]}
      />
      <p className={styles.foot}>#{index + 1} · {light.id}</p>
      {bigCurve && anim && (
        <div className={curveStyles.overlay} role="dialog" aria-modal="true" aria-label="애니메이션 곡선 크게 편집">
          <div className={curveStyles.overlayBox}>
            <div className={curveStyles.overlayHead}>
              <span>
                {light.name} · Animation {anim.enabled ? "" : "(꺼짐 — 켜야 미리보기에서 움직여요)"}
              </span>
              <button type="button" className="btn btn-sm" onClick={() => setBigCurve(false)}>
                닫기 (Esc)
              </button>
            </div>
            <CurveEditor anim={anim} base={animBase} axes={ANIM_AXES[kind]} disabledAxes={animOff} onChange={setAnim} engineRef={engineRef} big />
          </div>
        </div>
      )}
    </>
  );
}

function curveOn(a: LightAnimation | undefined, axis: CurveAxis): boolean {
  const c = a?.[axis];
  return !!a?.enabled && !!c?.enabled && c.keys.length > 0;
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
  // Paint Surface: 작품별 값을 가진 작품 수 · 지금 미리보기 작품이 작품 값을 쓰는 항목 (scene/paintSurface.ts)
  const heroGallery = useHeroGallery();
  const heroPreviewId = useHeroPreviewId();
  const paintOwners = heroGallery.items.filter((a) => a.paint && Object.keys(a.paint).length).length;
  const previewArt = heroGallery.items.find((a) => a.id === (heroPreviewId ?? featuredArtwork(heroGallery).id));
  const previewOwn = s.render.paintUnified ? [] : PAINT_KEYS.filter((k) => previewArt?.paint?.[k] !== undefined);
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
        <Slider label="Fresnel" value={s.reflection.fresnel} min={0} max={1} onChange={(v) => set("reflection", { fresnel: v })} hint="PBR 이 꺼져 있을 때만. PBR 은 바닥 재질로 계산" />
        <Slider label="Height Fade" value={s.reflection.fade} min={0} max={4} step={0.05} onChange={(v) => set("reflection", { fade: v })} hint="바닥에서 멀어질수록 반사가 옅어지는 정도" />
        <Slider label="Distortion" value={s.reflection.distortion} min={0} max={0.01} step={0.0005} onChange={(v) => set("reflection", { distortion: v })} />
        {s.render.pbr && <p className={styles.note}>PBR 켬: 반사 세기는 바닥 재질(Clear Coat · Specular · Roughness)의 프레넬로 정해지고, Strength 0.5 = 물리값 그대로, 1 = 2배입니다.</p>}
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
        <Toggle label="PBR" value={s.render.pbr} onChange={(v) => set("render", { pbr: v })} />
        <p className={styles.note}>
          PBR 켬: Unreal·Filament 방식 Metallic-Roughness(GGX · Height-correlated Smith · Schlick · Burley 확산) + Clear Coat + 환경 반사. 재질은 Hierarchy › Materials 에서 조절합니다. 끄면 이전 셰이딩 그대로.
        </p>
        <Toggle label="Light Gizmos" value={s.render.showGizmos} onChange={(v) => set("render", { showGizmos: v })} />
        <Toggle label="FPS 표시 (관리자에게만)" value={s.render.showFps} onChange={(v) => set("render", { showFps: v })} />
        {scene === "gallery" && (
          <Toggle label="Frustum Culling" value={s.render.culling !== false} onChange={(v) => set("render", { culling: v })} />
        )}
        <Slider label="Exposure" value={s.render.exposure} min={0.2} max={3} onChange={(v) => set("render", { exposure: v })} />
        <Slider label="Ambient" value={s.render.ambient} min={0} max={1} onChange={(v) => set("render", { ambient: v })} />
        <Slider label="Vignette" value={s.render.vignette} min={0} max={1} onChange={(v) => set("render", { vignette: v })} />
        {scene === "gallery" && (
          <Slider label="Fixture Emission" value={s.render.emissive} min={0} max={20} step={0.1} onChange={(v) => set("render", { emissive: v })} />
        )}
      </Panel>
  );
  const paint = (
        <Panel title="Paint Surface" icon="▨">
          <Slider label="Height Scale (mm)" value={s.render.heightScale} min={0} max={12} step={0.1} onChange={(v) => set("render", { heightScale: v })} hint="물감 높낮이" />
          <Slider label="AO Strength" value={s.render.aoStrength} min={0} max={1} onChange={(v) => set("render", { aoStrength: v })} />
          <Toggle label="Heightfield Self-Shadow" value={s.render.microShadow} onChange={(v) => set("render", { microShadow: v })} />
          <span data-paint-settings aria-hidden style={{ display: "block", height: 0 }} />
          <Toggle label="모든 작품에 적용" value={!!s.render.paintUnified} onChange={(v) => set("render", { paintUnified: v })} />
          <p className={styles.note}>
            작품별 값이 없는 항목의 <b>기본값</b>입니다(Artworks › 작품 › Paint Surface 에서 「이 작품 값」으로 따로 정할 수 있음 — 지금 {paintOwners}점).
            「모든 작품에 적용」을 켜면 작품별 값을 무시하고 이 값으로 통일하고, 끄면 작품별 값으로 돌아갑니다(작품별 값은 지워지지 않음).
            방문자 히어로 인스펙터에서 바꾼 값이 가장 우선입니다(저장 안 됨). 물감 광택은 Materials › 캔버스 › Roughness.
          </p>
          {previewOwn.length > 0 && (
            <p className={styles.warnNote}>
              미리보기 작품 「{previewArt?.title}」은(는) {previewOwn.map((k) => PAINT_LABELS[k]).join(" · ")} 에 작품 값을 쓰고 있어 이 항목을 바꿔도 미리보기는 그대로예요.
            </p>
          )}
        </Panel>
  );
  const panels: [string, string, ReactNode][] = [
    ["shadows", "Shadows", shadows],
    ["reflection", "Planar Reflection", reflection],
    ["ssao", "SSAO", ssao],
    ["render", "Render", render],
  ];
  if (scene === "hero") panels.push(["paint", "Paint Surface", paint]);
  if (scene === "gallery") {
    const t = s.tour;
    const off = rememberMs(t) <= 0;
    panels.push([
      "tour",
      "관람",
      <Panel key="tour" title="관람 (Tour)" icon="◎">
        <Row label="모아보기 기억" hint="9점을 모두 봐서 그리드가 공개된 것을 이 기간 동안 기억합니다. 0 = 기억하지 않음">
          <NumberBox value={t.rememberValue} step={1} onChange={(v) => set("tour", { rememberValue: Math.max(0, Math.round(v)) })} />
        </Row>
        <Select<DurationUnit> label="단위" value={t.rememberUnit} options={DURATION_UNITS} onChange={(v) => set("tour", { rememberUnit: v })} />
        <p className={styles.note}>
          {off
            ? "기억하지 않음: 새로고침하면 처음 관람 상태로 돌아갑니다."
            : "방문자가 모아보기에 성공하면 이 브라우저에 기록하고, 기간 안에는 새로고침해도 그리드가 공개된 상태로 시작합니다. 기간은 성공한 시각부터 셉니다."}
        </p>
        <Slider
          label="패널 배경 불투명도"
          value={Math.round(t.panelOpacity * 100)}
          min={0}
          max={100}
          step={1}
          onChange={(v) => set("tour", { panelOpacity: Math.min(1, Math.max(0, v / 100)) })}
          hint="모아보기 / 처음 위치 패널 배경(%). 글자·버튼은 그대로 선명. 70 = 기본"
        />
        <Toggle label="디버그 패널 표시" value={t.debugPanel} onChange={(v) => set("tour", { debugPanel: v })} />
        <p className={styles.note}>켜도 <b>강사로 로그인했을 때만</b> 전시실 오른쪽 위에 보입니다(그리드 보기 · 남은 기억 시간 · 기록 지우기). 방문자에게는 보이지 않아요.</p>
        <div className={styles.rowBtn}>
          <button className="btn btn-sm btn-ghost" onClick={forgetReveal} title="이 브라우저의 모아보기 성공 기록을 지웁니다">
            이 브라우저 기록 지우기
          </button>
        </div>
      </Panel>,
    ]);
  }
  return (
    <>
      <PanelList orderKey={`insp.quality.${scene}`} panels={panels} />
      <p className={styles.note}>카메라 Transform · 기본 시점 · FOV 는 Hierarchy 의 Cameras › Main Camera 에서 바꿉니다.</p>
      <p className={styles.note}>MSAA · Render Scale · Quality 변경 시 렌더 타깃을 다시 만듭니다. Quality 는 새로고침 후 적용돼요.</p>
    </>
  );
}

/** 재질 (Unreal / Filament Standard + Clear Coat). 슬라이더 범위는 Unreal 머티리얼 입력과 같다 */
function MaterialInspector({
  scene,
  mkey,
  m,
  pbr,
  set,
  setPbr,
}: {
  scene: SceneKey;
  mkey: MaterialKey;
  m: MaterialSettings;
  pbr: boolean;
  set: (p: Partial<MaterialSettings>) => void;
  setPbr: (v: boolean) => void;
}) {
  const coat = mkey === "floor" || mkey === "canvas";
  const bump = mkey !== "ceiling";
  const def = defaultMaterials(scene)[mkey];
  const surface = (
    <Panel title="Surface" icon="◆">
      <ColorField label="Base Color" value={m.color} onChange={(v) => set({ color: v })} />
      <Slider
        label="Roughness"
        value={m.roughness}
        min={0}
        max={1}
        onChange={(v) => set({ roughness: v })}
        hint={mkey === "canvas" ? "물감 표면 거칠기 (이전 Gloss). PBR 을 꺼도 쓰입니다" : "0 = 거울처럼 매끈, 1 = 완전 무광"}
      />
      <Slider label="Metallic" value={m.metallic} min={0} max={1} onChange={(v) => set({ metallic: v })} hint="0 = 비금속(벽·나무·물감), 1 = 금속" />
      <Slider label="Specular" value={m.specular} min={0} max={1} onChange={(v) => set({ specular: v })} hint="비금속 반사율. 0.5 = F0 4% (일반 유전체)" />
      {bump && <Slider label="Normal" value={m.normal} min={0} max={3} step={0.05} onChange={(v) => set({ normal: v })} hint={mkey === "canvas" ? "붓자국·캔버스 결 요철 배율 (임파스토 높이와 별개)" : "표면 요철 배율 (1 = 기본)"} />}
    </Panel>
  );
  const coatPanel = (
    <Panel title="Clear Coat" icon="◇">
      <Slider label="Clear Coat" value={m.clearCoat} min={0} max={1} onChange={(v) => set({ clearCoat: v })} hint={mkey === "canvas" ? "바니시 층" : "우레탄 도장 층"} />
      <Slider label="Coat Roughness" value={m.clearCoatRoughness} min={0} max={1} onChange={(v) => set({ clearCoatRoughness: v })} />
      <p className={styles.note}>{mkey === "floor" ? "바닥 평면 반사는 이 층(없으면 기본층)에 비칩니다." : "물감 위 투명한 바니시 — 붓자국을 따라 매끈한 하이라이트가 생깁니다."}</p>
    </Panel>
  );
  const panels: [string, string, ReactNode][] = [["surface", "Surface", surface]];
  if (coat) panels.push(["coat", "Clear Coat", coatPanel]);
  return (
    <>
      <Panel title={`${MATERIAL_LABEL[mkey]} Material`} icon="◆">
        <Toggle label="PBR (이 장면)" value={pbr} onChange={setPbr} />
        {!pbr && <p className={styles.note}>PBR 이 꺼져 있어 이전 셰이딩으로 그립니다. 아래 값은 PBR 을 켜야 보입니다{mkey === "canvas" ? " (캔버스 Roughness 는 예외)" : ""}.</p>}
        <div className={styles.rowBtn}>
          <button className="btn btn-sm btn-ghost" onClick={() => set({ ...def })}>
            이 재질 기본값
          </button>
        </div>
      </Panel>
      <PanelList orderKey="insp.material" panels={panels} />
      <p className={styles.note}>{MATERIAL_NOTE[mkey]}</p>
    </>
  );
}

const MATERIAL_NOTE: Record<MaterialKey, string> = {
  wall: "벽 · 끝 벽(조금 어둡게)에 함께 쓰입니다.",
  ceiling: "천장 전체에 쓰입니다.",
  floor: "원목 마루. 히어로 감상실은 짙은 원목입니다.",
  canvas: "작품 그림면 · 캔버스 옆면(조금 더 거칠게). 뒷면 리넨은 Base Color 만 따릅니다.",
};

function Preview({ scene, controllerRef, engineRef }: { scene: SceneKey; controllerRef: PreviewRef; engineRef: EngineRef }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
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
    engineRef.current = h.engine;
    return () => {
      controllerRef.current = null;
      engineRef.current = null;
    };
  }, [h.controller, h.engine, controllerRef, engineRef]);

  // 아틀리에: 「지금 이 작품 보기」로 고른 작품(없으면 대표 작품)을 건다. 크기를 바꾸면 메시가 바로 바뀐다
  const heroArt = useHeroArtwork(scene === "hero" ? h.engine : null, boxRef, "admin");
  // 기본 시점을 걸린 작품 크기·미리보기 비율에 맞춘다 (방문자 화면과 같은 규칙)
  const heroCam = useSettings().hero.camera;
  const orbit = scene === "hero" && h.controller instanceof OrbitController ? h.controller : null;
  const heroFit = useHeroHomeFit(orbit, scene === "hero" ? h.engine : null, heroCam, heroArt, boxRef);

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
    <div ref={boxRef} className={styles.preview}>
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
          {scene === "hero" && ` · 작품: ${heroArt.title}${heroCam.fitArtwork !== false ? ` · 시점 ×${heroFit.toFixed(2)}` : ""}`}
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

/** 미리보기 카메라의 지금 시점 (Transform). 아틀리에는 pivot·거리 + 실제 카메라 위치(eye) */
interface LivePose {
  position: [number, number, number];
  yaw: number;
  pitch: number;
  distance: number;
  eye: [number, number, number];
}
const v3r = (v: readonly number[]): [number, number, number] => [r2(v[0]), r2(v[1]), r2(v[2])];

/** 지금 미리보기 카메라를 초당 10회 읽는다 (드래그·키·휠·자동 이동·ScLERP 모두). 값이 바뀔 때만 다시 그린다 */
function useLivePose(preview: PreviewRef): LivePose | null {
  const [pose, setPose] = useState<LivePose | null>(null);
  useEffect(() => {
    let last = "";
    const read = () => {
      const c = preview.current;
      let p: LivePose | null = null;
      if (c instanceof TourController) {
        const g = c.getPose();
        p = { position: v3r(g.position), yaw: r1(g.yaw), pitch: r1(g.pitch), distance: 0, eye: v3r(g.position) };
      } else if (c instanceof OrbitController) {
        const g = c.getPose();
        p = { position: v3r(g.target), yaw: r1(g.yaw), pitch: r1(g.pitch), distance: r2(g.distance), eye: v3r(c.camera.position) };
      }
      const key = JSON.stringify(p);
      if (key !== last) {
        last = key;
        setPose(p);
      }
    };
    read();
    const id = window.setInterval(read, 100);
    return () => window.clearInterval(id);
  }, [preview]);
  return pose;
}

/**
 * Main Camera
 *  - Transform: 지금 미리보기 카메라 (항상 연동 · 고치면 카메라가 옮겨감 · 설정에는 기록하지 않음)
 *  - 기본 시점: 저장되는 값 (처음 화면 · '처음 위치로' / '기본 시점' 버튼의 목적지). 「기본 시점으로 저장」으로만 Transform 값을 옮긴다
 *  - Camera(FOV) · Controls(전시실 이동·회전 속도)
 */
function CameraInspector({
  scene,
  cam,
  set,
  preview,
}: {
  scene: SceneKey;
  cam: CameraSettings;
  set: (p: Partial<CameraSettings>) => void;
  preview: PreviewRef;
}) {
  const L = HERO_CAMERA_LIMITS;
  const gallery = scene === "gallery";
  const live = useLivePose(preview);

  // ── Transform: 미리보기 카메라만 옮긴다 ──
  const moveTo = (p: Partial<Pick<LivePose, "position" | "yaw" | "pitch" | "distance">>) => {
    const ctrl = preview.current;
    if (!live) return;
    if (ctrl instanceof TourController) ctrl.setPose({ position: p.position ?? live.position, yaw: p.yaw ?? live.yaw, pitch: p.pitch ?? live.pitch });
    else if (ctrl instanceof OrbitController) ctrl.setPose({ ...(p.position ? { target: p.position } : {}), yaw: p.yaw, pitch: p.pitch, distance: p.distance });
  };
  // 아틀리에: 작품 크기 맞춤 배율 (실제 거리 = 저장 Distance × fit)
  const fit = gallery ? 1 : cam.fitArtwork !== false ? currentHeroFit() : 1;
  const saveHome = () => {
    if (!live) return;
    const p: Partial<CameraSettings> = gallery
      ? { position: live.position, yaw: live.yaw, pitch: live.pitch }
      : { position: live.position, yaw: live.yaw, pitch: live.pitch, distance: r2(live.distance / fit) };
    set(p);
    // 카메라는 이미 그 자리 — 목적지만 갱신
    const c = { ...cam, ...p };
    const ctrl = preview.current;
    if (ctrl instanceof TourController) ctrl.setHome(c);
    else if (ctrl instanceof OrbitController) ctrl.setHome(heroPose(c, fit));
  };

  // ── 기본 시점: 값을 바꾸면 저장 값이 바뀌고, 미리보기도 그 시점으로 옮겨 바로 확인 ──
  const jump = (c: CameraSettings) => {
    const ctrl = preview.current;
    if (ctrl instanceof TourController) ctrl.setHome(c, true);
    else if (ctrl instanceof OrbitController) ctrl.setHome(heroPose(c, c.fitArtwork !== false ? currentHeroFit() : 1), true);
  };
  const applyHome = (p: Partial<CameraSettings>) => {
    set(p);
    jump({ ...cam, ...p });
  };
  const atHome =
    !!live &&
    live.yaw === r1(cam.yaw) &&
    live.pitch === r1(cam.pitch) &&
    live.position.every((v, i) => v === r2(cam.position[i])) &&
    (gallery || Math.abs(live.distance - r2(cam.distance * fit)) <= 0.011);

  const transform = (
    <Panel title="Transform" icon="✛">
      {live ? (
        <>
          <Vec3Field label={gallery ? "Position" : "Pivot"} value={live.position} step={0.01} onChange={(v) => moveTo({ position: v })} />
          <Slider label="Yaw" value={live.yaw} min={gallery ? -180 : L.yaw[0]} max={gallery ? 180 : L.yaw[1]} step={0.5} onChange={(v) => moveTo({ yaw: v })} hint="0 = 정면(+z)" />
          <Slider label="Pitch" value={live.pitch} min={gallery ? -35 : L.pitch[0]} max={gallery ? 35 : L.pitch[1]} step={0.5} onChange={(v) => moveTo({ pitch: v })} hint="아래를 볼수록 +" />
          {!gallery && (
            <>
              <Slider label="Distance (m)" value={live.distance} min={L.distance[0]} max={L.distance[1]} step={0.01} onChange={(v) => moveTo({ distance: v })} />
              <Row2 label="Camera Pos" value={live.eye.map((v) => v.toFixed(2)).join(", ")} />
            </>
          )}
          <div className={styles.rowBtn}>
            <button className="btn btn-sm" onClick={saveHome} disabled={atHome}>
              기본 시점으로 저장
            </button>
          </div>
          <p className={styles.note}>
            지금 미리보기 카메라입니다. 미리보기에서 움직이면(드래그·{gallery ? "WASD·QE·" : ""}휠·자동 이동) 값이 따라 바뀌고, 값을 고치면 카메라가 그 자리로 옮겨갑니다.
            설정에는 기록되지 않아요 — 「기본 시점으로 저장」을 눌러야 아래 기본 시점이 바뀝니다.
          </p>
        </>
      ) : (
        <p className={styles.note}>미리보기를 준비하는 중…</p>
      )}
    </Panel>
  );
  const home = (
    <Panel title="기본 시점" icon="⌂">
      <Vec3Field label={gallery ? "Position" : "Pivot"} value={cam.position} step={0.01} onChange={(v) => applyHome({ position: v })} />
      <Slider label="Yaw" value={cam.yaw} min={gallery ? -180 : L.yaw[0]} max={gallery ? 180 : L.yaw[1]} step={0.5} onChange={(v) => applyHome({ yaw: v })} hint="0 = 정면(+z)" />
      <Slider label="Pitch" value={cam.pitch} min={gallery ? -35 : L.pitch[0]} max={gallery ? 35 : L.pitch[1]} step={0.5} onChange={(v) => applyHome({ pitch: v })} hint="아래를 볼수록 +" />
      {!gallery && <Slider label="Distance (m)" value={cam.distance} min={L.distance[0]} max={L.distance[1]} step={0.01} onChange={(v) => applyHome({ distance: v })} />}
      {!gallery && (
        <>
          <Toggle label="작품 크기에 맞춤" value={cam.fitArtwork !== false} onChange={(v) => applyHome({ fitArtwork: v })} />
          <p className={styles.note}>
            {cam.fitArtwork !== false
              ? `켬: Distance 는 기준 작품(90 × 90cm) 거리이고, 걸린 작품이 같은 비율로 화면에 들어오도록 거리를 늘이거나 줄입니다 — 세로는 FOV, 가로는 화면 비율(소개글 칸 제외)로 따져 더 빠듯한 쪽에 맞춤. 지금 ×${fit.toFixed(2)} → 실제 ${(cam.distance * fit).toFixed(2)} m. 작품이 바뀌면 방문자가 카메라를 움직이지 않은 경우에만 새 시점으로 부드럽게 옮겨 갑니다.`
              : "끔: 작품 크기와 관계없이 Distance 그대로."}
          </p>
        </>
      )}
      <div className={styles.rowBtn}>
        <button className="btn btn-sm btn-ghost" onClick={() => glideHome(preview, cam)} disabled={atHome}>
          기본 시점으로 이동
        </button>
      </div>
      <p className={styles.note}>
        {gallery
          ? "전시실 시작 위치이자 '처음 위치로' 버튼의 목적지입니다. 위치는 복도 이동 범위 안으로 맞춰집니다."
          : "히어로 감상실 첫 화면이자 '기본 시점' 버튼의 목적지입니다. Pivot 은 회전 중심으로, 벽·캔버스 밖으로 맞춰지고 거리는 벽에 막히면 그 앞에서 멈춥니다."}{" "}
        값을 고치면 미리보기도 그 시점으로 옮겨갑니다. 툴바의 「저장」을 눌러야 사이트에 반영됩니다.
      </p>
    </Panel>
  );
  const camera = (
    <Panel title="Camera" icon="◉">
      <Slider label="Field of View" value={cam.fov} min={20} max={80} step={0.5} onChange={(v) => set({ fov: v })} />
    </Panel>
  );
  const controls = (
    <Panel title="Controls" icon="✥">
      <Slider label="Move Speed" value={cam.moveSpeed} min={0.5} max={6} step={0.1} onChange={(v) => set({ moveSpeed: v })} />
      <Slider label="Look Speed" value={cam.lookSpeed} min={0.05} max={0.5} step={0.01} onChange={(v) => set({ lookSpeed: v })} />
    </Panel>
  );
  const panels: [string, string, ReactNode][] = [
    ["transform", "Transform", transform],
    ["home", "기본 시점", home],
    ["camera", "Camera", camera],
  ];
  if (gallery) panels.push(["controls", "Controls", controls]);
  return <PanelList orderKey={`insp.mainCamera.${scene}`} panels={panels} />;
}
