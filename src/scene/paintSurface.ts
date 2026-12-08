// 아틀리에(히어로) Paint Surface — 작품별 값.
//
// 3항목(Height Scale · AO Strength · Heightfield Self-Shadow)을 정하는 곳은 세 군데이고 우선순위는 이 순서다.
//   ① 히어로 인스펙터(방문자 체험, 저장 안 함) — 방문자가 건드린 항목만, 작품이 바뀌어도 그 값 유지
//   ② Settings › Paint Surface 「모든 작품에 적용」이 켜져 있으면 Settings 값(render.*)으로 통일
//   ③ Artworks › 작품 › Paint Surface 의 「이 작품 값」(HeroArtwork.paint)
//   ④ 없으면 Settings 값 (= 기본값)
// 작품별 값은 「기본값 따름」인 항목은 아예 저장하지 않는다(→ 기본값을 바꾸면 같이 바뀐다).
// 엔진은 Settings(SceneSettings)에 작품별 값을 덮어쓴 값으로 그린다(engine.setPaint / setHeroArtwork paint).

import type { RenderSettings, SceneSettings } from "./settings";

export type PaintKey = "heightScale" | "aoStrength" | "microShadow";
export const PAINT_KEYS: readonly PaintKey[] = ["heightScale", "aoStrength", "microShadow"];
/** 화면에 보이는 이름 (관리자 · 인스펙터와 같은 표기) */
export const PAINT_LABELS: Record<PaintKey, string> = {
  heightScale: "Height Scale",
  aoStrength: "AO Strength",
  microShadow: "Heightfield Self-Shadow",
};
export type PaintValues = Pick<RenderSettings, PaintKey>;
/** 작품별 값 — 들어 있는 항목만 Settings 값을 덮는다 */
export type PaintOverride = Partial<PaintValues>;

export const PAINT_HEIGHT_RANGE: [number, number] = [0, 12];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 저장된 값 읽기 (잘못된 항목은 버림). 항목이 하나도 없으면 undefined */
export function parsePaintOverride(raw: unknown): PaintOverride | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const o: PaintOverride = {};
  if (typeof r.heightScale === "number" && Number.isFinite(r.heightScale)) o.heightScale = clamp(r.heightScale, ...PAINT_HEIGHT_RANGE);
  if (typeof r.aoStrength === "number" && Number.isFinite(r.aoStrength)) o.aoStrength = clamp(r.aoStrength, 0, 1);
  if (typeof r.microShadow === "boolean") o.microShadow = r.microShadow;
  return Object.keys(o).length ? o : undefined;
}

/** 이 작품에 실제로 덮어쓸 값 — 「모든 작품에 적용」이 켜져 있거나 작품 값이 없으면 null */
export function artworkPaint(paint: PaintOverride | undefined, unified: boolean | undefined): PaintOverride | null {
  if (unified || !paint) return null;
  return Object.keys(paint).length ? paint : null;
}

/** 일부 항목을 뺀 값 (히어로 인스펙터에서 방문자가 건드린 항목은 작품 값보다 우선) */
export function omitPaint(o: PaintOverride | null, keys: Iterable<PaintKey>): PaintOverride | null {
  if (!o) return null;
  const next: PaintOverride = { ...o };
  for (const k of keys) delete next[k];
  return Object.keys(next).length ? next : null;
}

/** Settings 에 작품 값을 덮어쓴 설정 (덮을 것이 없으면 같은 객체) */
export function withPaint(s: SceneSettings, o: PaintOverride | null): SceneSettings {
  if (!o || PAINT_KEYS.every((k) => o[k] === undefined || o[k] === s.render[k])) return s;
  return { ...s, render: { ...s.render, ...o } };
}

/** 비교용 문자열 (항목 순서 고정) */
export function paintSig(o: PaintOverride | null): string {
  if (!o) return "";
  return PAINT_KEYS.map((k) => (o[k] === undefined ? "-" : String(o[k]))).join("|");
}

/** a → b 에서 바뀐 Paint 항목 */
export function changedPaintKeys(a: RenderSettings, b: RenderSettings): PaintKey[] {
  return PAINT_KEYS.filter((k) => a[k] !== b[k]);
}
