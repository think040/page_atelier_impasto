"use client";
// 관리자 › 렌더링 › 아틀리에 › Artworks
//  - 재생 목록(PlaylistInspector): 재생 목록 순서 · 넣기/빼기 · 자동 전환(주기·순서) · 새 작품 올리기(Color + Height)
//  - 작품(HeroArtworkInspector): 제목·연도·재료 · Scale(긴 변 cm) · 이미지 교체 · 「지금 이 작품 보기」 · 삭제
// 바꾼 값은 입력이 멈추고 0.7초 뒤 자동 저장된다 (툴바의 「저장」과 별개 — 전시실 작품 크기와 같은 방식)

import { useState, useSyncExternalStore } from "react";
import {
  HERO_LONG_CM,
  HERO_MAX_ITEMS,
  HERO_MIN_INTERVAL,
  featuredArtwork,
  heroArtworkStore,
  heroSizeCm,
  type HeroArtwork,
  type HeroGallery,
  type HeroOrder,
} from "@/scene/heroArtworks";
import { moveItem } from "./useOrder";
import { NumberBox, Panel, Row, Select, Slider, Toggle } from "./fields";
import { Sortable } from "./Sortable";
import styles from "./inspector.module.css";
import h from "./heroArt.module.css";

export function useHeroGallery(): HeroGallery {
  return useSyncExternalStore(
    (l) => heroArtworkStore.subscribe(l),
    () => heroArtworkStore.get(),
    () => heroArtworkStore.serverSnapshot(),
  );
}

export function useHeroPreviewId(): string | null {
  return useSyncExternalStore(
    (l) => heroArtworkStore.subscribe(l),
    () => heroArtworkStore.previewId(),
    () => null,
  );
}

/** 자동 저장 상태 */
function SaveState() {
  const st = useSyncExternalStore(
    (l) => heroArtworkStore.subscribe(l),
    () => heroArtworkStore.statusOf(),
    () => null,
  );
  if (!st) return null;
  if (st.state === "error") return <p className={h.err}>저장 실패: {st.message}</p>;
  return <p className={h.saveState}>{st.state === "saving" ? "저장 중…" : "자동 저장됨 · 사이트에 반영"}</p>;
}

const fmtBytes = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`);

/** Hierarchy 항목 오른쪽 표시: 대표 · 재생 목록 순번 */
export function playlistBadge(g: HeroGallery, id: string): string {
  const i = g.playlist.indexOf(id);
  if (i === 0) return "대표";
  return i > 0 ? `▶${i + 1}` : "목록 밖";
}

// ── 재생 목록 ────────────────────────────────────────────────
export function HeroPlaylistInspector({ onSelect }: { onSelect: (id: string) => void }) {
  const g = useHeroGallery();
  const byId = new Map(g.items.map((a) => [a.id, a]));
  const outside = g.items.filter((a) => !g.playlist.includes(a.id));
  const sec = g.intervalSec;
  const unit: "s" | "m" = sec >= 60 && sec % 60 === 0 ? "m" : "s";

  const playlist = (
    <Panel title="재생 목록" icon="▶">
      {g.playlist.length ? (
        <Sortable
          ids={g.playlist}
          reserve={44}
          controlsClassName={styles.rowCtl}
          onMove={(from, to) => heroArtworkStore.setPlaylist(moveItem(g.playlist, from, to))}
          itemLabel={(id) => byId.get(id)?.title ?? id}
          render={(id, i) => {
            const a = byId.get(id)!;
            return (
              <div className={h.plItem}>
                <span className={h.plNo}>{i === 0 ? "대표" : i + 1}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.color} alt="" className={h.thumb} />
                <button type="button" className={h.plTitle} onClick={() => onSelect(id)} title="이 작품 설정 열기">
                  {a.title || "(제목 없음)"}
                </button>
                <button type="button" className={h.iconBtn} onClick={() => heroArtworkStore.togglePlaylist(id, false)} title="재생 목록에서 빼기 (작품 목록에는 남음)">
                  빼기
                </button>
              </div>
            );
          }}
        />
      ) : (
        <p className={styles.note}>재생 목록이 비어 있어요. 이때는 작품 목록의 첫 작품을 보여 줍니다.</p>
      )}
      {outside.length > 0 && (
        <>
          <p className={h.subHead}>목록에만 있는 작품</p>
          {outside.map((a) => (
            <div key={a.id} className={h.plItem}>
              <span className={h.plNo}>–</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.color} alt="" className={h.thumb} />
              <button type="button" className={h.plTitle} onClick={() => onSelect(a.id)}>
                {a.title || "(제목 없음)"}
              </button>
              <button type="button" className={h.iconBtn} onClick={() => heroArtworkStore.togglePlaylist(a.id, true)} title="재생 목록 끝에 넣기">
                넣기
              </button>
            </div>
          ))}
        </>
      )}
      <p className={styles.note}>끌어서(또는 ▲▼ · Alt+↑/↓) 순서를 바꿉니다. 첫 작품이 <b>대표 작품</b> — 방문자가 처음 보는 작품이자 홈 「빛」 섹션 사진입니다.</p>
    </Panel>
  );

  const auto = (
    <Panel title="자동 전환" icon="⟳">
      <Toggle label="자동 전환" value={g.autoplay} onChange={(autoplay) => heroArtworkStore.setPlayback({ autoplay })} />
      <Row label="주기" hint={`최소 ${HERO_MIN_INTERVAL}초`}>
        <NumberBox
          value={unit === "m" ? sec / 60 : sec}
          step={1}
          onChange={(v) => heroArtworkStore.setPlayback({ intervalSec: Math.max(HERO_MIN_INTERVAL, Math.round(v * (unit === "m" ? 60 : 1))) })}
        />
        <select
          className={styles.select}
          value={unit}
          onChange={(e) => heroArtworkStore.setPlayback({ intervalSec: e.target.value === "m" ? Math.max(1, Math.round(sec / 60)) * 60 : sec })}
          style={{ width: 70 }}
        >
          <option value="s">초</option>
          <option value="m">분</option>
        </select>
      </Row>
      <Select<HeroOrder>
        label="순서"
        value={g.order}
        options={[
          ["sequence", "차례대로"],
          ["shuffle", "무작위 (같은 작품 연속 없음)"],
        ]}
        onChange={(order) => heroArtworkStore.setPlayback({ order })}
      />
      <p className={styles.note}>
        {g.playlist.length < 2
          ? "재생 목록에 작품이 2점 이상이어야 전환됩니다."
          : `방문자 화면에서 히어로가 보이는 동안만 시간을 셉니다(스크롤해 내려가거나 탭을 숨기면 멈춤). 전환할 때 0.6초 어두워졌다 밝아지고, 다음 작품 사진을 받는 동안에는 지금 작품이 그대로 보입니다.`}{" "}
        전환마다 방문자가 작품 사진(Color + Height)을 내려받으므로 주기는 {HERO_MIN_INTERVAL}초 이상입니다.
      </p>
    </Panel>
  );

  return (
    <>
      {playlist}
      {auto}
      <UploadPanel count={g.items.length} onAdded={onSelect} />
      <SaveState />
    </>
  );
}

// ── 새 작품 올리기 ───────────────────────────────────────────
function UploadPanel({ count, onAdded }: { count: number; onAdded: (id: string) => void }) {
  const [color, setColor] = useState<File | null>(null);
  const [height, setHeight] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [medium, setMedium] = useState("Oil, palette knife on canvas");
  const [longCm, setLongCm] = useState(90);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; warn?: string } | null>(null);
  const full = count >= HERO_MAX_ITEMS;

  const submit = async () => {
    if (!color || !height) return;
    setBusy(true);
    setMsg(null);
    try {
      const { uploadHeroArtwork } = await import("@/lib/upload");
      const up = await uploadHeroArtwork(color, height);
      const id = `hero-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      heroArtworkStore.addItem({
        id,
        title: title.trim() || "제목 없음",
        year,
        medium: medium.trim(),
        color: up.color,
        height: up.height,
        aspect: up.aspect,
        longCm,
      });
      setMsg({
        ok: true,
        text: `올렸어요 · ${up.width}×${up.heightPx}px · Color ${up.colorFormat === "webp" ? "WebP" : "JPG"} ${fmtBytes(up.colorBytes)} · Height ${up.heightFormat === "webp-lossless" ? "무손실 WebP" : "무손실 PNG"} ${fmtBytes(up.heightBytes)}`,
        warn: up.warning,
      });
      setColor(null);
      setHeight(null);
      setTitle("");
      onAdded(id);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="새 작품 올리기" icon="＋">
      <FileRow label="Color" file={color} onFile={setColor} hint="작품 사진. PNG·JPG·WebP → WebP(품질 90, 긴 변 2048px)" />
      <FileRow label="Height" file={height} onFile={setHeight} hint="하이트맵(밝을수록 두꺼운 물감). → 회색조 무손실 WebP, Color 와 같은 크기" />
      <Row label="제목">
        <input className={h.text} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="작품 제목" maxLength={100} />
      </Row>
      <Row label="연도">
        <NumberBox value={year} step={1} onChange={(v) => setYear(Math.round(v))} />
      </Row>
      <Row label="재료">
        <input className={h.text} value={medium} onChange={(e) => setMedium(e.target.value)} maxLength={120} />
      </Row>
      <Slider label="Scale (긴 변 cm)" value={longCm} min={HERO_LONG_CM[0]} max={HERO_LONG_CM[1]} step={1} onChange={(v) => setLongCm(Math.round(v))} />
      <div className={styles.rowBtn}>
        <button type="button" className="btn btn-sm" onClick={submit} disabled={!color || !height || busy || full}>
          {busy ? "변환·올리는 중…" : "변환해서 올리기"}
        </button>
      </div>
      {full && <p className={h.err}>작품은 {HERO_MAX_ITEMS}점까지 둘 수 있어요. 안 쓰는 작품을 지워 주세요.</p>}
      {msg && <p className={msg.ok ? h.ok : h.err}>{msg.text}</p>}
      {msg?.warn && <p className={h.warn}>{msg.warn}</p>}
      <p className={styles.note}>
        두 이미지는 같은 비율이어야 결이 맞습니다. 비율은 Color 사진을 따르고, 3D 캔버스 메시(옆면·베벨)와 물감 면 격자도 그 비율로 만들어집니다. 올린 작품은 재생 목록 끝에 들어갑니다.
      </p>
    </Panel>
  );
}

function FileRow({ label, file, onFile, hint }: { label: string; file: File | null; onFile: (f: File | null) => void; hint: string }) {
  return (
    <Row label={label} hint={hint}>
      <label className={h.file}>
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
        <span>{file ? `${file.name} · ${fmtBytes(file.size)}` : "파일 선택…"}</span>
      </label>
    </Row>
  );
}

// ── 작품 하나 ────────────────────────────────────────────────
export function HeroArtworkInspector({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const g = useHeroGallery();
  const previewId = useHeroPreviewId();
  const a = g.items.find((x) => x.id === id);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; warn?: string } | null>(null);
  const [color, setColor] = useState<File | null>(null);
  const [height, setHeight] = useState<File | null>(null);
  if (!a) return <p className={styles.note}>작품을 찾을 수 없어요.</p>;
  const size = heroSizeCm(a);
  const inList = g.playlist.includes(a.id);
  const showing = (previewId ?? featuredArtwork(g).id) === a.id;
  const set = (patch: Partial<Omit<HeroArtwork, "id" | "builtIn">>) => heroArtworkStore.updateItem(a.id, patch);

  const replace = async () => {
    if (!color || !height) return;
    setBusy(true);
    setMsg(null);
    try {
      const { uploadHeroArtwork, deleteUploaded } = await import("@/lib/upload");
      const up = await uploadHeroArtwork(color, height);
      const old = [a.color, a.height];
      set({ color: up.color, height: up.height, aspect: up.aspect });
      if (!a.builtIn) await deleteUploaded(old);
      setMsg({ ok: true, text: `바꿨어요 · ${up.width}×${up.heightPx}px`, warn: up.warning });
      setColor(null);
      setHeight(null);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`「${a.title}」을(를) 작품 목록에서 지울까요? 올린 이미지 파일도 함께 지워지고 되돌릴 수 없어요.`)) return;
    try {
      await heroArtworkStore.removeItem(a.id);
      onDeleted();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <>
      <Panel title={a.title || "(제목 없음)"} icon="▭">
        <div className={h.pair}>
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.color} alt="Color" />
            <figcaption>Color</figcaption>
          </figure>
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.height} alt="Height" />
            <figcaption>Height</figcaption>
          </figure>
        </div>
        <div className={styles.rowBtn}>
          <button type="button" className="btn btn-sm" onClick={() => heroArtworkStore.setPreview(a.id)} disabled={showing}>
            {showing ? "미리보기에 걸려 있음" : "지금 이 작품 보기"}
          </button>
        </div>
        <Toggle label="재생 목록에 넣기" value={inList} onChange={(on) => heroArtworkStore.togglePlaylist(a.id, on)} />
        {inList && <p className={styles.note}>재생 목록 {g.playlist.indexOf(a.id) + 1}번째{g.playlist[0] === a.id ? " · 대표 작품" : ""}</p>}
      </Panel>
      <Panel title="정보" icon="ℹ">
        <Row label="제목">
          <input className={h.text} value={a.title} onChange={(e) => set({ title: e.target.value.slice(0, 100) })} />
        </Row>
        <Row label="연도">
          <NumberBox value={a.year} step={1} onChange={(v) => set({ year: Math.min(2100, Math.max(1900, Math.round(v))) })} />
        </Row>
        <Row label="재료">
          <input className={h.text} value={a.medium} onChange={(e) => set({ medium: e.target.value.slice(0, 120) })} />
        </Row>
      </Panel>
      <Panel title="크기 · 메시" icon="⬚">
        <Slider
          label="Scale (긴 변 cm)"
          value={a.longCm}
          min={HERO_LONG_CM[0]}
          max={HERO_LONG_CM[1]}
          step={1}
          onChange={(v) => set({ longCm: Math.round(Math.min(HERO_LONG_CM[1], Math.max(HERO_LONG_CM[0], v))) })}
        />
        <Row label="Size">
          <span className={styles.static}>
            {size.w} × {size.h} cm
          </span>
        </Row>
        <Row label="Ratio">
          <span className={styles.static}>{a.aspect >= 1 ? `${a.aspect.toFixed(3)} : 1` : `1 : ${(1 / a.aspect).toFixed(3)}`}</span>
        </Row>
        <p className={styles.note}>
          캔버스 메시(옆면·베벨·뒷면)와 물감 면 격자를 이 크기·비율로 다시 만들고, 하이트맵 노멀·AO 도 실제 크기로 다시 계산합니다. 작품 중심은 눈높이(1.45m) 그대로, 카메라 충돌 상자도 따라갑니다. 물감 두께는 Settings › Paint Surface 의 Height Scale(mm)을 따릅니다.
        </p>
      </Panel>
      <Panel title="이미지 교체" icon="⇄">
        <FileRow label="Color" file={color} onFile={setColor} hint="PNG·JPG·WebP → WebP" />
        <FileRow label="Height" file={height} onFile={setHeight} hint="→ 회색조 무손실 WebP" />
        <div className={styles.rowBtn}>
          <button type="button" className="btn btn-sm" onClick={replace} disabled={!color || !height || busy}>
            {busy ? "변환·올리는 중…" : "두 이미지 교체"}
          </button>
        </div>
        {msg && <p className={msg.ok ? h.ok : h.err}>{msg.text}</p>}
        {msg?.warn && <p className={h.warn}>{msg.warn}</p>}
        {!a.builtIn && (
          <div className={styles.rowBtn}>
            <button type="button" className={`btn btn-sm btn-ghost ${h.danger}`} onClick={remove}>
              작품 삭제
            </button>
          </div>
        )}
        {a.builtIn && <p className={styles.note}>기본 작품은 지울 수 없어요 (재생 목록에서 빼는 것은 가능).</p>}
      </Panel>
      <SaveState />
    </>
  );
}
