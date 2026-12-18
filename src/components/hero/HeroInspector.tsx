"use client";
// 히어로 감상실 인스펙터 (<참고1> 형식 · Directional / Point / Spot Light · Render 탭)
// 방문자용 체험 패널: 바꾼 값은 저장되지 않는다. 사이트에 반영되는 값은 관리자 페이지에서 저장한다.

import { useEffect, useState, useSyncExternalStore } from "react";
import { lightDebug } from "@/scene/lightDebug";
import type { EngineStats } from "@/gpu/engine";
import type { QualityProfile } from "@/scene/quality";
import {
  aimRotation,
  clampAxis,
  clampOrbit,
  cssColorOfLight,
  isFrontAxis,
  ORBIT_FREE_LIMITS,
  orbitAxisVector,
  SPOT_ANGLE_LIMITS,
  orbitMaxRadius,
  orbitPosition,
  ORBIT_LIMITS,
  ORBIT_ORIGIN,
  REFLECTION_SCALES,
  type LightOrbit,
  type LightSettings,
  type ReflectionScale,
  type QualitySetting,
  type SceneSettings,
  type ShadowResolution,
  type ShadowType,
  type WireframeMode,
} from "@/scene/settings";
import { animActive } from "@/scene/lightCurve";
import { ColorField, Section, Select, Slider, Toggle, Vec3Field } from "./fields";
import styles from "./inspector.module.css";

type LightKind = "directional" | "point" | "spot";
type Tab = LightKind | "render";
const KIND_LABEL: Record<LightKind, string> = { directional: "Directional", point: "Point", spot: "Spot" };

const SHADOW_TYPES: { value: ShadowType; label: string }[] = [
  { value: "none", label: "No Shadows" },
  { value: "hard", label: "Hard Shadows" },
  { value: "soft", label: "Soft Shadows" },
];

const RESOLUTIONS: { value: ShadowResolution; label: string }[] = [
  { value: 512, label: "Low (512)" },
  { value: 1024, label: "Medium (1024)" },
  { value: 2048, label: "High (2048)" },
  { value: 4096, label: "Very High (4096)" },
];

export function HeroInspector({
  settings,
  onChange,
  stats,
  profile,
  dirty,
  onReset,
  onClose,
  onAnimationToggle,
}: {
  settings: SceneSettings;
  onChange: (next: SceneSettings) => void;
  stats: EngineStats | null;
  profile: QualityProfile;
  dirty: boolean;
  onReset: () => void;
  onClose: () => void;
  /** 방문자가 조명 애니메이션을 직접 켜고 끔 (「동작 줄이기」 설정보다 우선) */
  onAnimationToggle?: (on: boolean) => void;
}) {
  const [tab, setTab] = useState<Tab>("directional");
  const lightKind: LightKind | null = tab === "render" ? null : tab;
  const li = lightKind ? settings.lights.findIndex((l) => l.kind === lightKind) : -1;
  const light = li >= 0 ? settings.lights[li] : undefined;
  const r = settings.render;
  const refl = settings.reflection;
  const tabs: [Tab, string][] = [
    ...(["directional", "point", "spot"] as LightKind[]).filter((k) => settings.lights.some((l) => l.kind === k)).map((k) => [k, KIND_LABEL[k]] as [Tab, string]),
    ["render", "Render"],
  ];

  const patchLight = (p: Partial<LightSettings>) =>
    onChange({ ...settings, lights: settings.lights.map((l, i) => (i === li ? { ...l, ...p } : l)) });
  const orbit = light?.orbit;
  const spot = light?.kind === "spot";
  const aimed = spot && !!light?.aim;
  // 디버그: 벽 통과 (저장하지 않음) · 기즈모는 지금 탭의 조명을 진하게
  const lightId = light?.id ?? null;
  const free = useSyncExternalStore(
    lightDebug.subscribe,
    () => (lightId ? lightDebug.wallPass(lightId) : false),
    () => false,
  );
  useEffect(() => {
    lightDebug.setSelected(lightId);
    return () => lightDebug.setSelected(null);
  }, [lightId]);
  const thetaMax = free ? ORBIT_FREE_LIMITS.thetaMax : ORBIT_LIMITS.thetaMax;
  const setOrbit = (patch: Partial<LightOrbit>) => {
    if (!orbit) return;
    const o = clampOrbit({ ...orbit, ...patch }, free);
    const pos = orbitPosition(o, free);
    patchLight(aimed ? { orbit: o, position: pos, rotation: aimRotation(pos, ORBIT_ORIGIN) } : { orbit: o, position: pos });
  };
  const maxR = orbit ? orbitMaxRadius(orbit.theta, orbit.phi, orbit.axis, free) : 0;
  const axisNow = orbit?.axis ? clampAxis(orbit.axis) : { theta: 0, phi: 0 };
  const animOn = !!light && animActive(light.animation, lightKind ?? "directional");
  const patchRender = (p: Partial<SceneSettings["render"]>) => onChange({ ...settings, render: { ...r, ...p } });
  const patchRefl = (p: Partial<SceneSettings["reflection"]>) => onChange({ ...settings, reflection: { ...refl, ...p } });
  const patchCanvas = (p: Partial<SceneSettings["materials"]["canvas"]>) =>
    onChange({ ...settings, materials: { ...settings.materials, canvas: { ...settings.materials.canvas, ...p } } });

  return (
    <aside className={styles.panel} aria-label="조명 및 렌더 설정">
      <div className={styles.titleBar}>
        <span className={styles.title}>Inspector</span>
        <button type="button" className={styles.close} onClick={onClose} aria-label="패널 닫기">
          ×
        </button>
      </div>
      <nav className={styles.tabs} role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={styles.tab} data-active={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      <div className={styles.scroll}>
        {lightKind && light && (
          <>
            <label className={styles.componentHeader}>
              <input type="checkbox" className={styles.checkbox} checked={light.enabled} onChange={(e) => patchLight({ enabled: e.target.checked })} />
              <span>{KIND_LABEL[lightKind]} Light</span>
            </label>
            {!light.enabled && lightKind !== "directional" && <p className={styles.note} style={{ padding: "0 12px" }}>꺼져 있어요 — 위 체크박스로 켜 보세요.</p>}
            <Section title="Transform">
              {light.animation && (
                <Toggle
                  label="조명 애니메이션"
                  checked={light.animation.enabled}
                  onChange={(enabled) => {
                    onAnimationToggle?.(enabled);
                    patchLight({ animation: { ...light.animation!, enabled } });
                  }}
                />
              )}
              {spot && orbit && (
                <>
                  <Slider label="Axis θ" value={axisNow.theta} min={0} max={ORBIT_LIMITS.thetaMax} step={0.5} unit="°" onChange={(theta) => setOrbit({ axis: { ...axisNow, theta } })} />
                  <Slider label="Axis φ" value={axisNow.phi} min={-180} max={180} step={0.5} unit="°" onChange={(phi) => setOrbit({ axis: { ...axisNow, phi } })} />
                  <Vec3Field label="Axis XYZ" value={orbitAxisVector(orbit.axis)} step={0.001} readOnly />
                  <p className={styles.note}>
                    임의 축 — 기준축(작품 평면에 수직)에서 Axis θ 만큼 기울이고(원뿔면) Axis φ 방향으로(0 위 · 90 오른쪽). (0°, 0°) = 기준축
                    {isFrontAxis(orbit.axis) ? " (지금)" : ""}. XYZ 는 표시만 (길이 1 · +Z 작품 정면).
                  </p>
                </>
              )}
              {animOn ? (
                <p className={styles.note}>빛이 정해진 곡선을 따라 천천히 움직이고 있어요. 끄면 아래 값으로 고정됩니다.</p>
              ) : orbit ? (
                <>
                  <Slider label="Radius" value={Math.min(orbit.radius, maxR)} min={ORBIT_LIMITS.radiusMin} max={Math.round(maxR * 100) / 100} step={0.01} unit="m" onChange={(radius) => setOrbit({ radius })} />
                  <Slider label="Theta θ" value={Math.min(orbit.theta, thetaMax)} min={0} max={thetaMax} step={0.5} unit="°" onChange={(theta) => setOrbit({ theta })} />
                  <Slider label="Phi φ" value={orbit.phi} min={-180} max={180} step={0.5} unit="°" onChange={(phi) => setOrbit({ phi })} />
                  <p className={styles.note}>작품 중심 기준 구좌표 — θ 는 {spot ? "기준 축" : "정면 축"}에서 벌어진 각(원뿔), φ 는 그 축을 도는 각(0 위 · 90 오른쪽). {free ? `벽 통과 중 — 제한 없이 ${maxR}m · θ ${thetaMax}° 까지 (미리보기 전용, 저장 안 됨).` : `벽·바닥·천장과 작품 뒤는 넘지 않아요 (이 방향 최대 ${maxR.toFixed(2)}m).`}</p>
                </>
              ) : null}
              {orbit && light && <Toggle label="벽 통과 (디버그)" checked={free} onChange={(v) => lightDebug.setWallPass(light.id, v)} />}
              {spot && orbit && (
                <Toggle
                  label="작품 향하기"
                  checked={aimed}
                  onChange={(aim) => patchLight({ aim, rotation: aimRotation(orbitPosition(orbit, free), ORBIT_ORIGIN) })}
                />
              )}
              {!animOn && (lightKind === "directional" || (spot && !aimed)) && (
                <>
                  <Slider label="Rotation X" value={light.rotation.x} min={-10} max={90} step={0.5} unit="°" onChange={(x) => patchLight({ rotation: { ...light.rotation, x } })} />
                  <Slider label="Rotation Y" value={light.rotation.y} min={-180} max={180} step={0.5} unit="°" onChange={(y) => patchLight({ rotation: { ...light.rotation, y } })} />
                </>
              )}
            </Section>
            <Section title="Light">
              <div className={styles.row}>
                <span className={styles.label}>Type</span>
                <span className={styles.readonly}>{KIND_LABEL[lightKind]}</span>
              </div>
              <ColorField label="Color" value={light.color} preview={cssColorOfLight(light)} onChange={(color) => patchLight({ color })} />
              <Toggle label="Use Color Temperature" checked={light.useTemperature} onChange={(useTemperature) => patchLight({ useTemperature })} />
              {light.useTemperature && (
                <Slider label="Temperature" value={light.temperature} min={1500} max={12000} step={50} unit="K" onChange={(temperature) => patchLight({ temperature })} />
              )}
              <Slider label="Intensity" value={light.intensity} min={0} max={lightKind === "directional" ? 6 : 8} step={0.05} onChange={(intensity) => patchLight({ intensity })} />
              {lightKind !== "directional" && <Slider label="Range" value={light.range} min={0.3} max={12} step={0.05} unit="m" onChange={(range) => patchLight({ range })} />}
              {spot && (
                <>
                  <Slider label="Spot Angle" value={light.spotAngle} min={orbit ? SPOT_ANGLE_LIMITS.min : 1} max={orbit ? SPOT_ANGLE_LIMITS.max : 150} step={0.5} unit="°" onChange={(spotAngle) => patchLight({ spotAngle, innerSpotAngle: Math.min(light.innerSpotAngle, spotAngle - 0.5) })} />
                  <Slider label="Inner Spot Angle" value={light.innerSpotAngle} min={0} max={light.spotAngle} step={0.5} unit="°" onChange={(innerSpotAngle) => patchLight({ innerSpotAngle })} />
                </>
              )}
              <Select label="Shadow Type" value={light.shadowType} options={SHADOW_TYPES} onChange={(shadowType) => patchLight({ shadowType })} />
              {light.shadowType !== "none" && (
                <div className={styles.indent}>
                  <Slider label="Strength" value={light.shadowStrength} min={0} max={1} step={0.01} onChange={(shadowStrength) => patchLight({ shadowStrength })} />
                  <Select
                    label="Resolution"
                    value={Math.min(light.shadowResolution ?? settings.shadows.resolution, profile.maxShadowResolution) as ShadowResolution}
                    options={RESOLUTIONS.filter((o) => o.value <= profile.maxShadowResolution)}
                    onChange={(shadowResolution) => patchLight({ shadowResolution })}
                  />
                  {lightKind === "point" && <p className={styles.note}>Point 그림자는 6방향(큐브)이라 해상도를 올리면 메모리가 6배로 늘어요.</p>}
                  <Slider label="Bias" value={light.bias} min={0} max={5} step={0.05} onChange={(bias) => patchLight({ bias })} />
                  <Slider label="Normal Bias" value={light.normalBias} min={0} max={5} step={0.05} onChange={(normalBias) => patchLight({ normalBias })} />
                  {lightKind !== "directional" && <Slider label="Near Plane" value={light.nearPlane} min={0.02} max={1} step={0.01} unit="m" onChange={(nearPlane) => patchLight({ nearPlane })} />}
                  <Slider label="Softness (각도)" value={light.softness} min={0} max={1} step={0.01} onChange={(softness) => patchLight({ softness })} />
                </div>
              )}
            </Section>
          </>
        )}

        {tab === "render" && (
          <>
            <Section title="Quality">
              <Select<QualitySetting>
                label="Preset"
                value={r.quality}
                options={[
                  { value: "auto", label: "Auto" },
                  { value: "low", label: "Low (모바일)" },
                  { value: "medium", label: "Medium" },
                  { value: "high", label: "High (데스크톱)" },
                ]}
                onChange={(quality) => patchRender({ quality })}
              />
              <p className={styles.note}>
                현재 {profile.level}: MSAA 최대 {profile.msaa}x · 텍스처 {profile.heroTextureSize}² · 메시 {profile.heroGridSegments}² · PCSS {profile.pcfSamples} 샘플.
                프리셋을 바꾸면 렌더러가 다시 시작됩니다.
              </p>
            </Section>
            <Section title="Renderer">
              <Select<1 | 4>
                label="MSAA"
                value={r.msaa}
                options={[
                  { value: 1, label: "Off" },
                  { value: 4, label: "4x" },
                ]}
                onChange={(msaa) => patchRender({ msaa })}
              />
              <Slider label="Render Scale" value={r.renderScale} min={0.5} max={1.5} step={0.05} unit="x" onChange={(renderScale) => patchRender({ renderScale })} />
              <Select<WireframeMode>
                label="Wireframe"
                value={r.wireframe}
                options={[
                  { value: "off", label: "Off" },
                  { value: "overlay", label: "Shaded + Wire" },
                  { value: "only", label: "Wireframe" },
                ]}
                onChange={(wireframe) => patchRender({ wireframe })}
              />
              <p className={styles.note}>실시간: 섀도우맵(PCSS) + 하이트필드 레이마칭 자기그림자 + Horizon AO + 바닥 평면 반사</p>
            </Section>
            <Section title="Paint Surface">
              <Slider label="Height Scale" value={r.heightScale} min={0} max={12} step={0.1} unit="mm" onChange={(heightScale) => patchRender({ heightScale })} />
              <Slider label="Roughness" value={settings.materials.canvas.roughness} min={0} max={1} step={0.01} onChange={(roughness) => patchCanvas({ roughness })} />
              <Slider label="AO Strength" value={r.aoStrength} min={0} max={1} step={0.01} onChange={(aoStrength) => patchRender({ aoStrength })} />
              <Toggle label="Heightfield Self-Shadow" checked={r.microShadow} onChange={(microShadow) => patchRender({ microShadow })} />
            </Section>
            <Section
              title="Floor Reflection"
              aside={<input type="checkbox" className={styles.checkbox} checked={refl.enabled} aria-label="반사 사용" onChange={(e) => patchRefl({ enabled: e.target.checked })} />}
            >
              <Slider label="Strength" value={refl.strength} min={0} max={1} step={0.01} onChange={(strength) => patchRefl({ strength })} />
              <Select<ReflectionScale>
                label="Resolution"
                value={refl.resolutionScale}
                options={REFLECTION_SCALES.filter(([v]) => v <= profile.maxReflectionScale).map(([value, label]) => ({ value, label }))}
                onChange={(resolutionScale) => patchRefl({ resolutionScale })}
              />
              <Slider label="Blur" value={refl.blurRadius} min={0} max={12} step={0.5} unit="px" onChange={(blurRadius) => patchRefl({ blurRadius })} />
              <Slider label="Height Fade" value={refl.fade} min={0} max={4} step={0.05} onChange={(fade) => patchRefl({ fade })} />
            </Section>
            <Section title="Environment">
              <Slider label="Ambient" value={r.ambient} min={0} max={0.6} step={0.01} onChange={(ambient) => patchRender({ ambient })} />
              <Slider label="Exposure" value={r.exposure} min={0.2} max={3} step={0.01} onChange={(exposure) => patchRender({ exposure })} />
              <Slider label="Vignette" value={r.vignette} min={0} max={1} step={0.01} onChange={(vignette) => patchRender({ vignette })} />
              <Toggle label="Light Gizmos" checked={r.showGizmos} onChange={(showGizmos) => patchRender({ showGizmos })} />
            </Section>
            {stats && (
              <p className={styles.note} style={{ padding: "0 12px 12px" }}>
                {stats.fps.toFixed(0)} fps · {stats.rtWidth}×{stats.rtHeight} · MSAA {stats.msaa}x
              </p>
            )}
          </>
        )}
        <div className={styles.buttonRow} style={{ padding: "4px 12px 14px" }}>
          <button type="button" className={styles.button} onClick={onReset} disabled={!dirty}>
            원래 값으로
          </button>
        </div>
        <p className={styles.note} style={{ padding: "0 12px 14px" }}>
          체험용 패널이에요. 바꾼 값은 저장되지 않고 새로고침하면 돌아갑니다.
        </p>
      </div>
    </aside>
  );
}
