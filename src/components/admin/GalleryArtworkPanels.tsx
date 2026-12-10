"use client";
// 렌더링 › 전시실 › Artworks › 작품 Inspector: 사진 · 정보(제목 · 연도 · 재료 · 작가의 한마디) · 크기.
// (예전 관리자 「전시 작품」 탭을 여기로 옮김 — 3D 미리보기를 보며 한곳에서 고친다)
// 변경은 바로(Supabase 모드는 입력이 멈춘 뒤 0.7초) 저장되고, 위쪽 렌더링 「저장」 버튼과는 별개다.

import { useState, useSyncExternalStore, type RefObject } from "react";
import { TourController } from "@/gpu/controllers/tour";
import type { Controller } from "@/gpu/engine";
import { authMode } from "@/data/session";
import { artworkStore, MAX_IMAGE_PX, sizeForAspect } from "@/scene/artworkStore";
import { useArtworks } from "@/scene/useArtworks";
import { NumberBox, Panel, Row, Slider } from "./fields";
import styles from "./inspector.module.css";
import h from "./heroArt.module.css";

const NOTE_MAX = 1200;

function useSaveStatus(index: number) {
  const key = useSyncExternalStore(
    (l) => artworkStore.subscribeStatus(l),
    () => JSON.stringify(artworkStore.statusOf(index) ?? null),
    () => "null",
  );
  return JSON.parse(key) as ReturnType<typeof artworkStore.statusOf> | null;
}

export function GalleryArtworkInspector({ index, preview }: { index: number; preview: RefObject<Controller | null> }) {
  const a = useArtworks()[index];
  const status = useSaveStatus(index);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [msgFor, setMsgFor] = useState(index);
  if (msgFor !== index) {
    setMsgFor(index);
    setMsg(null);
  }
  const live = authMode === "supabase";
  const aspect = a.widthCm / a.heightCm;
  const long = Math.max(a.widthCm, a.heightCm);
  const no = String(index + 1).padStart(2, "0");
  const set = (patch: Parameters<typeof artworkStore.update>[1]) => artworkStore.update(index, patch);
  const setLong = (v: number) => {
    if (v >= 10 && v <= 300) set(sizeForAspect(v, aspect));
  };

  const upload = async (file: File) => {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      setMsg({ ok: false, text: "PNG · JPG · WebP 이미지만 올릴 수 있어요." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const r = await artworkStore.setImage(index, file);
      const kb = Math.round(r.blob.size / 1024);
      setMsg({
        ok: true,
        text:
          r.format === "webp"
            ? `WebP 로 변환${live ? "해 올렸어요" : "했어요"} · ${r.width}×${r.height}px · ${kb}KB`
            : `이 브라우저는 WebP 변환을 지원하지 않아 JPG 로 저장했어요 · ${r.width}×${r.height}px · ${kb}KB`,
      });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "사진을 저장하지 못했어요." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Panel title={`${no} ${a.title || "(제목 없음)"}`} icon="▭">
        <div className={styles.artPreview}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.image} alt="" />
        </div>
        <div className={styles.rowBtn}>
          <button type="button" className="btn btn-sm" onClick={() => preview.current instanceof TourController && preview.current.goTo(index)}>
            이 작품 앞으로
          </button>
        </div>
      </Panel>
      <Panel title="정보" icon="ℹ">
        <Row label="제목">
          <input className={h.text} value={a.title} maxLength={100} onChange={(e) => set({ title: e.target.value })} />
        </Row>
        <Row label="연도">
          <NumberBox value={a.year} step={1} onChange={(v) => set({ year: Math.min(2100, Math.max(1900, Math.round(v))) })} />
        </Row>
        <Row label="재료">
          <input className={h.text} value={a.medium} maxLength={120} onChange={(e) => set({ medium: e.target.value })} />
        </Row>
        <div className={h.infoBlock}>
          <span className={h.infoLabel}>
            작가의 한마디{" "}
            <span className={h.infoCount}>
              {a.note.length} / {NOTE_MAX}
            </span>
          </span>
          <textarea
            className={`${h.text} ${h.textarea}`}
            rows={6}
            value={a.note}
            maxLength={NOTE_MAX}
            placeholder="작품 카드 「작가의 한마디」에 보이는 글. 빈 줄로 문단을 나눌 수 있어요."
            onChange={(e) => set({ note: e.target.value })}
          />
        </div>
      </Panel>
      <Panel title="크기" icon="⬚">
        <Slider label="Scale (긴 변 cm)" value={long} min={10} max={300} step={1} onChange={setLong} />
        <Row label="Size">
          <span className={styles.static}>
            {a.widthCm} × {a.heightCm} cm
          </span>
        </Row>
        <Row label="Ratio">
          <span className={styles.static}>{aspect >= 1 ? `${aspect.toFixed(2)} : 1` : `1 : ${(1 / aspect).toFixed(2)}`}</span>
        </Row>
        <p className={styles.note}>짧은 변은 사진 비율대로 자동으로 정해집니다.</p>
      </Panel>
      <Panel title="사진 교체" icon="⇄">
        <Row label="사진" hint={`PNG · JPG → WebP (긴 변 최대 ${MAX_IMAGE_PX}px). 3D 캔버스는 새 사진 비율로 다시 만들어지고 긴 변 크기는 그대로예요`}>
          <label className={h.mini} aria-disabled={busy}>
            {busy ? "변환 중…" : "파일 선택"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) upload(f);
              }}
            />
          </label>
        </Row>
        {msg && <p className={msg.ok ? h.ok : h.err}>{msg.text}</p>}
        <div className={styles.rowBtn}>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={busy}
            onClick={() => window.confirm(`${index + 1}번 작품을 기본 사진 · 정보로 되돌릴까요?`) && artworkStore.reset(index)}
          >
            기본 사진 · 정보로
          </button>
        </div>
        <p className={styles.note}>
          {a.image.startsWith("/") ? "기본 사진" : "업로드한 사진"}
          {" · "}
          {live
            ? status
              ? status.state === "saving"
                ? "저장 중…"
                : status.state === "saved"
                  ? "저장됨"
                  : (status as { message: string }).message
              : "입력이 멈추면 자동 저장 (사진은 Supabase Storage)"
            : "목업 모드: 이 브라우저(IndexedDB)에만 저장"}
        </p>
      </Panel>
    </>
  );
}
