"use client";
// 히어로 감상실 인스펙터 (<참고1> 형식 · Directional Light / Render 탭)
// 방문자용 체험 패널: 바꾼 값은 저장되지 않는다. 사이트에 반영되는 값은 관리자 페이지에서 저장한다.

import { useState } from "react";
import type { EngineStats } from "@/gpu/engine";
import type { QualityProfile } from "@/scene/quality";
import {
  cssColorOfLight,
  REFLECTION_SCALES,
  type LightSettings,
  type ReflectionScale,
  type QualitySetting,
  type SceneSettings,
  type ShadowResolution,
  type ShadowType,
  type WireframeMode,
} from "@/scene/settings";
import { animActive } from "@/scene/lightCurve";
import { ColorField, Section, Select, Slider, Toggle } from "./fields";
import styles from "./inspector.module.css";

type Tab = "directional" | "render";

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
  const li = settings.lights.findIndex((l) => l.kind === "directional");
  const light = settings.lights[li];
  const r = settings.render;
  const refl = settings.reflection;

  const patchLight = (p: Partial<LightSettings>) =>
    onChange({ ...settings, lights: settings.lights.map((l, i) => (i === li ? { ...l, ...p } : l)) });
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
        {(
          [
            ["directional", "Directional Light"],
            ["render", "Render"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={styles.tab} data-active={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      <div className={styles.scroll}>
        {tab === "directional" && light && (
          <>
            <label className={styles.componentHeader}>
              <input type="checkbox" className={styles.checkbox} checked={light.enabled} onChange={(e) => patchLight({ enabled: e.target.checked })} />
              <span>Directional Light</span>
            </label>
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
              {animActive(light.animation) ? (
                <p className={styles.note}>빛이 정해진 곡선을 따라 천천히 움직이고 있어요. 끄면 아래 각도로 고정됩니다.</p>
              ) : (
                <>
                  <Slider label="Rotation X" value={light.rotation.x} min={-10} max={90} step={0.5} unit="°" onChange={(x) => patchLight({ rotation: { ...light.rotation, x } })} />
                  <Slider label="Rotation Y" value={light.rotation.y} min={-180} max={180} step={0.5} unit="°" onChange={(y) => patchLight({ rotation: { ...light.rotation, y } })} />
                </>
              )}
            </Section>
            <Section title="Light">
              <div className={styles.row}>
                <span className={styles.label}>Type</span>
                <span className={styles.readonly}>Directional</span>
              </div>
              <ColorField label="Color" value={light.color} preview={cssColorOfLight(light)} onChange={(color) => patchLight({ color })} />
              <Toggle label="Use Color Temperature" checked={light.useTemperature} onChange={(useTemperature) => patchLight({ useTemperature })} />
              {light.useTemperature && (
                <Slider label="Temperature" value={light.temperature} min={1500} max={12000} step={50} unit="K" onChange={(temperature) => patchLight({ temperature })} />
              )}
              <Slider label="Intensity" value={light.intensity} min={0} max={6} step={0.05} onChange={(intensity) => patchLight({ intensity })} />
              <Select label="Shadow Type" value={light.shadowType} options={SHADOW_TYPES} onChange={(shadowType) => patchLight({ shadowType })} />
              {light.shadowType !== "none" && (
                <div className={styles.indent}>
                  <Slider label="Strength" value={light.shadowStrength} min={0} max={1} step={0.01} onChange={(shadowStrength) => patchLight({ shadowStrength })} />
                  <Select
                    label="Resolution"
                    value={settings.shadows.resolution}
                    options={RESOLUTIONS.filter((o) => o.value <= profile.maxShadowResolution)}
                    onChange={(resolution) => onChange({ ...settings, shadows: { ...settings.shadows, resolution } })}
                  />
                  <Slider label="Bias" value={light.bias} min={0} max={5} step={0.05} onChange={(bias) => patchLight({ bias })} />
                  <Slider label="Normal Bias" value={light.normalBias} min={0} max={5} step={0.05} onChange={(normalBias) => patchLight({ normalBias })} />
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
