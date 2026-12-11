"use client";
// 관리자 › 렌더링 › 아틀리에 › Artworks
//  - 재생 목록(PlaylistInspector): 재생 목록 순서 · 넣기/빼기 · 재생 설정(자동 전환 · Play 버튼 · 주기 · 순서) · 새 작품 올리기(Color + Height)
//  - 작품(HeroArtworkInspector): 제목·연도·재료 · Scale(긴 변 cm) · 이미지 교체 · 「지금 이 작품 보기」 · 삭제
// 바꾼 값은 입력이 멈추고 0.7초 뒤 자동 저장된다 (툴바의 「저장」과 별개 — 전시실 작품 크기와 같은 방식)

import { useState, useSyncExternalStore } from "react";
import {
  HERO_LONG_CM,
  HERO_MAX_ITEMS,
  HERO_INFO_MAX,
  HERO_MIN_INTERVAL,
  ARTWORK_NOTICE,
  isSourceUrl,
  resetSiteNotice,
  featuredArtwork,
  heroArtworkStore,
  heroSizeCm,
  type HeroArtwork,
  type HeroGallery,
  type HeroOrder,
} from "@/scene/heroArtworks";
import { PAINT_HEIGHT_RANGE, PAINT_KEYS, type PaintKey, type PaintOverride } from "@/scene/paintSurface";
import { useSiteSettings } from "@/scene/useSiteSettings";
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
    <Panel title="재생 설정" icon="⟳">
      <Toggle label="자동 전환" value={g.autoplay} onChange={(autoplay) => heroArtworkStore.setPlayback({ autoplay })} />
      <Toggle label="Play 버튼" value={!!g.player} onChange={(player) => heroArtworkStore.setPlayback({ player })} />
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
      <p className={styles.note}>
        Play 버튼: 켜면 재생 컨트롤(⏮ 이전 · ▶ 재생 / ■ 정지 · ⏸ 일시정지 / 재개 · ⏭ 다음)이 PC 는 히어로 오른쪽 아래에, 모바일은 「3D 조작」을 켰을 때 위쪽에 나타나고, 차례대로 자동 전환하면서 방문자가 직접 넘길 수도 있어요. 정지 = 대표 작품으로 돌아감. 켜면 순서는 「차례대로」로 바뀌고, 「무작위」를 고르면 꺼집니다.{" "}
        {!g.autoplay && g.player ? "자동 전환이 꺼져 있으면 Play 버튼도 보이지 않아요." : ""}
      </p>
    </Panel>
  );

  return (
    <>
      {playlist}
      {auto}
      <Panel title="작품 설명 · 사이트 안내" icon="ℹ">
        <Toggle label="히어로에 「작품 설명」 버튼" value={g.showInfo !== false} onChange={(showInfo) => heroArtworkStore.setPlayback({ showInfo })} />
        <Toggle label="홈 위쪽 사이트 안내 배너" value={g.showNotice !== false} onChange={(showNotice) => heroArtworkStore.setPlayback({ showNotice })} />
        <NoticeResetRow />
        <p className={styles.note}>
          「작품 설명」: 3D 조작 · 기본 시점 옆 버튼 — 누르면 지금 작품의 설명 · 원작 표기 · 출처와 비상업 · 철거 안내 카드가 열립니다(열려 있는 동안 자동 전환 멈춤). 안내 배너: 홈에 처음 오면 위쪽에 반투명 띠로 가상 업체 · 비상업 · 철거 안내를 8초 보여 주고 사라집니다(✕로 닫기, 본 뒤 7일 동안 다시 안 나옴). 바꾸면 0.7초 뒤 자동 저장.
        </p>
      </Panel>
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
export function HeroArtworkInspector({ id, onDeleted, onOpenSettings }: { id: string; onDeleted: () => void; onOpenSettings?: () => void }) {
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
        <ArtworkInfoFields a={a} set={set} />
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
          캔버스 메시(옆면·베벨·뒷면)와 물감 면 격자를 이 크기·비율로 다시 만들고, 하이트맵 노멀·AO 도 실제 크기로 다시 계산합니다. 작품 중심은 눈높이(1.45m) 그대로, 카메라 충돌 상자도 따라갑니다. 물감 두께는 아래 Paint Surface(작품 값이 없으면 Settings › Paint Surface)의 Height Scale(mm)을 따릅니다.
        </p>
      </Panel>
      <ArtworkPaintPanel a={a} onOpenSettings={onOpenSettings} />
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

// ── 작품별 Paint Surface (scene/paintSurface.ts) ──
const PAINT_LABEL: Record<PaintKey, string> = {
  heightScale: "Height Scale (mm)",
  aoStrength: "AO Strength",
  microShadow: "Heightfield Self-Shadow",
};

/**
 * 항목마다 「기본값 따름」(Settings › Paint Surface 값) 또는 「이 작품 값」.
 * Settings 「모든 작품에 적용」이 켜져 있으면 작품 값이 쓰이지 않으므로 잠근다(값은 흐리게 보여 주고, 끄면 그 값으로 돌아감).
 */
function ArtworkPaintPanel({ a, onOpenSettings }: { a: HeroArtwork; onOpenSettings?: () => void }) {
  const base = useSiteSettings().hero.render;
  const locked = !!base.paintUnified;
  const own: PaintOverride = a.paint ?? {};
  const setPaint = (next: PaintOverride) => {
    if (locked) return;
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as PaintOverride;
    heroArtworkStore.updateItem(a.id, { paint: Object.keys(clean).length ? clean : undefined });
  };
  const setKey = <K extends PaintKey>(k: K, v: PaintOverride[K]) => setPaint({ ...own, [k]: v });
  const fmt = (k: PaintKey, v: number | boolean) => (typeof v === "boolean" ? (v ? "켬" : "끔") : k === "heightScale" ? `${v.toFixed(1)} mm` : v.toFixed(2));

  return (
    <Panel title="Paint Surface" icon="▨">
      {locked && (
        <div className={h.lockBar}>
          <span>Settings 에서 「모든 작품에 적용」이 켜져 있어 잠겨 있어요 — 지금은 모든 작품이 Settings 값을 씁니다.</span>
          {onOpenSettings && (
            <button type="button" className={h.mini} onClick={onOpenSettings}>
              Settings 열기
            </button>
          )}
        </div>
      )}
      <div className={locked ? h.locked : undefined} aria-disabled={locked || undefined}>
        {PAINT_KEYS.map((k) => {
          const mine = own[k] !== undefined;
          if (!mine) {
            return (
              <Row key={k} label={PAINT_LABEL[k]}>
                <span className={styles.static}>기본값 따름 · {fmt(k, base[k])}</span>
                <button type="button" className={h.mini} disabled={locked} onClick={() => setKey(k, base[k])} title="지금 기본값에서 시작해 이 작품만 따로 정해요">
                  이 작품 값
                </button>
              </Row>
            );
          }
          const back = (
            <button type="button" className={h.mini} disabled={locked} onClick={() => setKey(k, undefined)} title="이 작품 값을 지우고 Settings 값을 따라요">
              기본값 따름
            </button>
          );
          if (k === "microShadow") {
            return (
              <Row key={k} label={PAINT_LABEL[k]}>
                <input type="checkbox" className={styles.check} checked={!!own.microShadow} disabled={locked} onChange={(e) => setKey("microShadow", e.target.checked)} />
                {back}
              </Row>
            );
          }
          return (
            <div key={k} className={h.paintRow}>
              {k === "heightScale" ? (
                <Slider label={PAINT_LABEL[k]} value={own.heightScale!} min={PAINT_HEIGHT_RANGE[0]} max={PAINT_HEIGHT_RANGE[1]} step={0.1} disabled={locked} onChange={(v) => setKey("heightScale", v)} />
              ) : (
                <Slider label={PAINT_LABEL[k]} value={own.aoStrength!} min={0} max={1} disabled={locked} onChange={(v) => setKey("aoStrength", v)} />
              )}
              {back}
            </div>
          );
        })}
      </div>
      {!locked && <p className={styles.note}>「이 작품 값」으로 바꾼 항목만 이 작품에 따로 쓰고, 나머지는 Settings › Paint Surface 값을 따라요. 바꾸면 0.7초 뒤 자동 저장됩니다.</p>}
    </Panel>
  );
}

// ── 작품 설명 · 원작 표기 · 출처 링크 (히어로 「작품 설명」 카드) ──
function ArtworkInfoFields({ a, set }: { a: HeroArtwork; set: (patch: Partial<Omit<HeroArtwork, "id" | "builtIn">>) => void }) {
  // 출처 링크: 입력 중에는 칸에만 두고, 비었거나 올바른 주소일 때 저장
  const [url, setUrl] = useState(a.sourceUrl ?? "");
  const [urlFor, setUrlFor] = useState(a.id);
  if (urlFor !== a.id) {
    setUrlFor(a.id);
    setUrl(a.sourceUrl ?? "");
  }
  const urlBad = url.trim() !== "" && !isSourceUrl(url.trim());
  const desc = a.description ?? "";
  return (
    <>
      <Row label="원작 표기" hint="원작이 있으면 작가 · 작품명 · 연도. 히어로 「작품 설명」 카드 제목 아래에 나옵니다">
        <input
          className={h.text}
          value={a.credit ?? ""}
          placeholder="예: 빈센트 반 고흐, 「별이 빛나는 밤」, 1889"
          maxLength={HERO_INFO_MAX.credit}
          onChange={(e) => set({ credit: e.target.value || undefined })}
        />
      </Row>
      <div className={h.infoBlock}>
        <span className={h.infoLabel}>
          설명 <span className={h.infoCount}>{desc.length} / {HERO_INFO_MAX.description}</span>
        </span>
        <textarea
          className={`${h.text} ${h.textarea}`}
          value={desc}
          rows={6}
          maxLength={HERO_INFO_MAX.description}
          placeholder="방문자가 「작품 설명」을 누르면 보이는 글"
          onChange={(e) => set({ description: e.target.value || undefined })}
        />
      </div>
      <Row label="출처 링크" hint="원작·원본 이미지의 주소 (http · https). 비워 둘 수 있어요">
        <input
          className={h.text}
          value={url}
          placeholder="https://"
          maxLength={HERO_INFO_MAX.sourceUrl}
          aria-invalid={urlBad || undefined}
          onChange={(e) => {
            const v = e.target.value;
            setUrl(v);
            const t = v.trim();
            if (t === "") set({ sourceUrl: undefined });
            else if (isSourceUrl(t)) set({ sourceUrl: t });
          }}
        />
      </Row>
      {urlBad && <p className={styles.warnNote}>http:// 또는 https:// 로 시작하는 주소만 저장됩니다 (지금 값은 저장 안 됨).</p>}
      <p className={styles.note}>모든 작품 설명 아래에 자동으로 붙는 안내: 「{ARTWORK_NOTICE}」</p>
    </>
  );
}

/** 이 브라우저에서 사이트 안내 배너를 다시 보이게 (본 뒤 7일 동안 숨는 기록을 지움) */
function NoticeResetRow() {
  const [done, setDone] = useState(false);
  return (
    <Row label="배너 확인" hint="한 번 본 배너는 이 브라우저에서 7일 동안 다시 안 나와요. 누르면 그 기록을 지워, 홈을 열면 다시 보입니다(다른 방문자에게는 영향 없음)">
      <button
        type="button"
        className={h.mini}
        onClick={() => {
          resetSiteNotice();
          setDone(true);
        }}
      >
        이 브라우저에서 배너 다시 보기
      </button>
      {done && <span className={styles.note}>✓ 홈을 열면 보여요</span>}
    </Row>
  );
}
