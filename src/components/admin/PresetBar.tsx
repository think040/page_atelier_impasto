"use client";
// 렌더링 프리셋 바: 장면별 슬롯 5개 + 「배포 기본」(★).
// 불러오기는 어디서나(관리자 화면·미리보기에 바로 적용 + 미리보기 카메라를 프리셋 기본 시점으로 이동, 「저장」을 눌러야 사이트에 반영).
// 슬롯 저장·이름 변경·★·비우기: Supabase 연결 시 DB 에(강사), 아니면 개발 서버에서 JSON 파일로.

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  PRESETS_IN_DB,
  PRESETS_WRITABLE,
  applyPreset,
  makePreset,
  matchesPreset,
  presetFile,
  subscribePresets,
  writePresets,
  type PresetFile,
  type PresetScene,
} from "@/scene/presets";
import { SETTINGS_VERSION, defaultSettings, settingsStore, type SceneSettings } from "@/scene/settings";
import styles from "./inspector.module.css";

const SCENE_LABEL: Record<PresetScene, string> = { hero: "아틀리에", gallery: "전시실" };

export function PresetBar({
  scene,
  current,
  onMessage,
  onLoaded,
}: {
  scene: PresetScene;
  current: SceneSettings;
  onMessage: (m: string) => void;
  /** 불러온 뒤 (미리보기 카메라를 프리셋의 기본 시점으로 옮기는 데 쓴다) */
  onLoaded?: (next: SceneSettings) => void;
}) {
  const file = useSyncExternalStore(
    subscribePresets,
    () => presetFile(scene),
    () => presetFile(scene),
  );
  const [sel, setSel] = useState(0);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const slot = file.slots[sel];
  const def = defaultSettings()[scene];

  useEffect(() => setName(slot?.name ?? `프리셋 ${sel + 1}`), [slot, sel]);

  const write = async (next: PresetFile, msg: string) => {
    setBusy(true);
    try {
      await writePresets(scene, next, SETTINGS_VERSION);
      onMessage(msg);
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "프리셋 저장 실패");
    } finally {
      setBusy(false);
    }
  };
  const withSlot = (i: number, v: PresetFile["slots"][number]): PresetFile => ({
    ...file,
    slots: file.slots.map((s, k) => (k === i ? v : s)),
    active: v === null && file.active === i ? null : file.active,
  });
  const label = name.trim().slice(0, 40) || `프리셋 ${sel + 1}`;

  const load = () => {
    if (!slot) return;
    settingsStore.update(scene, (cur) => applyPreset(slot, def, cur));
    onLoaded?.(settingsStore.get()[scene]);
    onMessage(`「${slot.name}」 불러옴 (저장 전)`);
  };
  const saveHere = () => {
    if (slot && !confirm(`${sel + 1}번 「${slot.name}」을(를) 지금 ${SCENE_LABEL[scene]} 설정으로 덮어쓸까요?`)) return;
    write(withSlot(sel, makePreset(label, current, def)), `${sel + 1}번 프리셋에 저장했어요`);
  };
  const rename = () => slot && write(withSlot(sel, { ...slot, name: label }), "이름을 바꿨어요");
  const star = () =>
    slot &&
    write(
      { ...file, active: file.active === sel ? null : sel },
      file.active === sel ? "배포 기본 해제 (코드 초기값 사용)" : `「${slot.name}」을(를) 배포 기본으로 지정했어요`,
    );
  const clear = () => {
    if (!slot || !confirm(`${sel + 1}번 「${slot.name}」을(를) 비울까요?`)) return;
    write(withSlot(sel, null), `${sel + 1}번 프리셋을 비웠어요`);
  };

  return (
    <div className={styles.presetBar}>
      <span className={styles.presetTitle}>프리셋</span>
      <div className={styles.presetSlots}>
        {file.slots.map((s, i) => (
          <button
            key={i}
            className={`${styles.presetSlot} ${i === sel ? styles.presetOn : ""} ${s ? "" : styles.presetEmpty}`}
            onClick={() => setSel(i)}
            title={s ? `${s.name} · ${new Date(s.savedAt).toLocaleString()}${file.active === i ? " · 배포 기본" : ""}` : "비어 있음"}
          >
            <b>{i + 1}</b>
            <span>{s ? s.name : "—"}</span>
            {file.active === i && <span className={styles.presetStar}>★</span>}
            {s && matchesPreset(s, current, def) && <span className={styles.presetMatch} title="지금 설정과 같음">=</span>}
          </button>
        ))}
      </div>
      <div className={styles.presetActions}>
        <button className="btn btn-sm btn-ghost" disabled={!slot || busy} onClick={load}>
          불러오기
        </button>
        {PRESETS_WRITABLE ? (
          <>
            <input className={styles.presetName} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label="프리셋 이름" />
            <button className="btn btn-sm btn-ghost" disabled={busy} onClick={saveHere} title="지금 화면의 설정을 이 슬롯에 저장 (FPS·디버그 표시 제외)">
              현재 상태 저장
            </button>
            <button className="btn btn-sm btn-ghost" disabled={!slot || busy} onClick={rename}>
              이름 변경
            </button>
            <button className="btn btn-sm btn-ghost" disabled={!slot || busy} onClick={star} title={PRESETS_IN_DB ? "렌더링 설정을 한 번도 저장하지 않았을 때 방문자가 보는 설정" : "처음 접속한 방문자가 보는 설정 (커밋·배포하면 적용)"}>
              {file.active === sel && slot ? "★ 배포 기본 해제" : "★ 배포 기본으로"}
            </button>
            <button className="btn btn-sm btn-ghost" disabled={!slot || busy} onClick={clear}>
              비우기
            </button>
          </>
        ) : (
          <span className={styles.presetHint}>프리셋 저장·지정은 개발 서버에서만 (배포 사이트는 불러오기만)</span>
        )}
      </div>
    </div>
  );
}
