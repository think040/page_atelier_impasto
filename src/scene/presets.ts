// 렌더링 프리셋: 장면(아틀리에·전시실)마다 슬롯 5개 + 「배포 기본」 1개.
//  - 파일: src/scene/presets/{hero,gallery}.json — 빌드에 포함되므로 커밋·배포하면 그대로 적용된다.
//  - 저장(슬롯 저장·이름 변경·배포 기본 지정·비우기)은 개발 서버의 /api/dev-presets 로만 가능. 배포 사이트는 읽기 전용.
//  - 슬롯에는 코드 기본값과 다른 항목만 저장한다 → 나중에 설정 항목이 늘어도 새 항목은 코드 기본값으로 채워진다.
//  - 개인·디버그 항목(FPS 표시 · 디버그 패널)은 저장하지 않는다.
// 3단계: Supabase 가 연결돼 있으면 site_settings('presets.hero' · 'presets.gallery')에 저장하고, 배포 사이트에서도 강사가 저장할 수 있다.
//        DB 에 아직 없으면 위 JSON 파일이 처음 값이 된다. 서버가 페이지에 DB 값을 넘겨주면 hydratePresets 로 바꿔 끼운다.
// settings.ts 가 이 모듈을 import 하므로 여기서는 settings.ts 의 '타입'만 쓴다(순환 방지).

import { supabaseConfigured } from "@/lib/env/public";
import type { SceneSettings } from "./settings";
import { migrateLightAnimation } from "./lightCurve";
import { reportRemote } from "@/data/remoteSync";
import heroJson from "./presets/hero.json";
import galleryJson from "./presets/gallery.json";

export type PresetScene = "hero" | "gallery";
export const PRESET_COUNT = 5;

export interface PresetSlot {
  name: string;
  /** ISO 시각 */
  savedAt: string;
  /** 코드 기본값과 다른 항목만 (SceneSettings 의 부분 트리) */
  data: Record<string, unknown>;
}

export interface PresetFile {
  version: number;
  /** 「배포 기본」 슬롯 번호(0..4). null = 코드 기본값 */
  active: number | null;
  slots: (PresetSlot | null)[];
}

/** 프리셋에 넣지 않는 개인·디버그 항목 */
const PERSONAL: [keyof SceneSettings, string][] = [
  ["render", "showFps"],
  ["tour", "debugPanel"],
];

/** 저장 가능: Supabase 연결(강사) 또는 개발 서버(JSON 파일) */
export const PRESETS_WRITABLE = supabaseConfigured || process.env.NODE_ENV === "development";
/** 저장 위치 안내용 */
export const PRESETS_IN_DB = supabaseConfigured;

function normalize(raw: unknown): PresetFile {
  const f = (raw ?? {}) as Partial<PresetFile>;
  const slots = Array.from({ length: PRESET_COUNT }, (_, i) => {
    const s = f.slots?.[i];
    return s && typeof s === "object" && s.data && typeof s.data === "object" ? s : null;
  });
  const active = typeof f.active === "number" && slots[f.active] ? f.active : null;
  return { version: typeof f.version === "number" ? f.version : 0, active, slots };
}

// ── 깊은 비교·병합 ───────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
/** 키 순서와 무관한 문자열화 (저장된 값과 병합된 값은 키 순서가 다를 수 있다) */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}
const same = (a: unknown, b: unknown) => stable(a) === stable(b);

/** cur 에서 def 와 다른 부분만. 배열은 다르면 통째로 */
export function diffDeep(def: unknown, cur: unknown): unknown {
  if (isObj(def) && isObj(cur)) {
    const out: Obj = {};
    for (const k of Object.keys(cur)) {
      if (!(k in def)) {
        out[k] = cur[k];
        continue;
      }
      const d = diffDeep(def[k], cur[k]);
      if (d !== undefined) out[k] = d;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return same(def, cur) ? undefined : cur;
}

/** def 위에 patch 를 덮는다. 배열 항목은 id(없으면 같은 자리)가 맞는 기본 항목 위에 덮어 새 필드를 채운다 */
export function mergeDeep<T>(def: T, patch: unknown): T {
  if (patch === undefined) return def;
  if (isObj(def) && isObj(patch)) {
    const out: Obj = { ...def };
    for (const k of Object.keys(patch)) out[k] = mergeDeep(def[k], patch[k]);
    return out as T;
  }
  if (Array.isArray(def) && Array.isArray(patch)) {
    return patch.map((item, i) => {
      if (!isObj(item)) return item;
      const base = "id" in item ? def.find((d) => isObj(d) && d.id === item.id) : def[i];
      return isObj(base) ? mergeDeep(base, item) : item;
    }) as T;
  }
  return patch as T;
}

// ── 프리셋 ───────────────────────────────────────────────────
/** 현재 장면 설정 → 슬롯 (개인·디버그 항목 제외) */
export function makePreset(name: string, cur: SceneSettings, def: SceneSettings): PresetSlot {
  const data = (diffDeep(def, cur) ?? {}) as Obj;
  for (const [group, key] of PERSONAL) {
    const g = data[group];
    if (isObj(g)) {
      delete g[key];
      if (!Object.keys(g).length) delete data[group];
    }
  }
  return { name, savedAt: new Date().toISOString(), data };
}

/** 슬롯 → 장면 설정. 개인·디버그 항목은 keep(지금 화면 값, 없으면 코드 기본값)을 따른다 */
export function applyPreset(slot: PresetSlot, def: SceneSettings, keep: SceneSettings = def): SceneSettings {
  const s = mergeDeep(def, slot.data);
  return {
    ...s,
    // 설정 v10 이전에 저장한 프리셋: Auto Rotate → 회전 애니메이션 (기본 곡선은 코드 기본값에서 채워진다)
    // 설정 v11 이전에 저장한 프리셋: 그 뒤에 생긴 조명(히어로 Point · Spot)은 코드 기본값으로 채운다
    lights: [...s.lights, ...def.lights.filter((d) => !s.lights.some((l) => l.id === d.id))].map((l) => migrateLightAnimation(l)),
    render: { ...s.render, showFps: keep.render.showFps },
    tour: { ...s.tour, debugPanel: keep.tour.debugPanel },
  };
}

/** 지금 설정이 이 슬롯과 같은가 (개인·디버그 항목 제외) */
export function matchesPreset(slot: PresetSlot, cur: SceneSettings, def: SceneSettings): boolean {
  // 슬롯도 한 번 적용한 모양으로 비교 (예전 슬롯에 없는 새 조명이 채워진 상태와 같으면 같은 프리셋)
  return same(makePreset("", cur, def).data, makePreset("", applyPreset(slot, def, cur), def).data);
}

// ── 런타임 상태 (관리자 화면에서 저장하면 바로 갱신) ──────────────
// 개발 중 JSON 저장 → 이 모듈이 다시 실행돼도(HMR) 구독자는 그대로 두고 파일 내용만 새로 읽는다
const g = globalThis as { __atelierPresets?: { files: Record<PresetScene, PresetFile>; listeners: Set<() => void> } };
const rt = (g.__atelierPresets ??= { files: { hero: normalize(heroJson), gallery: normalize(galleryJson) }, listeners: new Set() });
rt.files = { hero: normalize(heroJson), gallery: normalize(galleryJson) };
const listeners = rt.listeners;

/** 서버가 넘겨준 DB 값으로 바꿔 끼운다 (없는 장면은 JSON 파일 그대로) */
export function hydratePresets(remote: Partial<Record<PresetScene, unknown | null>>) {
  for (const scene of ["hero", "gallery"] as PresetScene[]) {
    const v = remote[scene];
    if (v) rt.files = { ...rt.files, [scene]: normalize(v) };
  }
}

export function presetFile(scene: PresetScene): PresetFile {
  return rt.files[scene];
}

export function subscribePresets(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** 「배포 기본」이 적용된 장면 설정 (없으면 코드 기본값). 처음 접속한 방문자가 보는 값 */
export function publishedScene(scene: PresetScene, def: SceneSettings): SceneSettings {
  const f = rt.files[scene];
  const slot = f.active !== null ? f.slots[f.active] : null;
  return slot ? applyPreset(slot, def) : def;
}

/** 프리셋 저장 — Supabase(강사) 또는 개발 서버 JSON 파일 */
export async function writePresets(scene: PresetScene, next: PresetFile, version: number): Promise<void> {
  if (!PRESETS_WRITABLE) throw new Error("프리셋 저장은 개발 서버에서만 할 수 있어요");
  const body: PresetFile = { ...next, version };
  if (PRESETS_IN_DB) {
    const { savePresetFile } = await import("@/app/admin/actions");
    const r = await savePresetFile(scene, body);
    if (!r.ok) throw new Error(r.error);
    reportRemote(r.remote);
    rt.files = { ...rt.files, [scene]: normalize(body) };
    listeners.forEach((l) => l());
    return;
  }
  const res = await fetch(`/api/dev-presets?scene=${scene}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`저장 실패 (${res.status}) ${await res.text()}`);
  rt.files = { ...rt.files, [scene]: normalize(body) };
  listeners.forEach((l) => l());
}
