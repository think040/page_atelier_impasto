"use client";
// 전시 작품 9점 관리: 정보 · 작가의 한마디 · 사진 교체(PNG/JPG → WebP)
// 실제 크기(긴 변 cm)는 렌더링 > 전시실 > Artworks 에서 3D 미리보기를 보며 조정한다.
// 변경은 바로(Supabase 모드는 입력이 멈춘 뒤 0.7초) 저장되고 전시실(관리자 미리보기 포함)에 반영된다.

import { useState, useSyncExternalStore } from "react";
import { authMode } from "@/data/session";
import { artworkStore, MAX_IMAGE_PX } from "@/scene/artworkStore";
import { useArtworks } from "@/scene/useArtworks";
import styles from "./admin.module.css";
import { NumInput } from "@/components/ui/NumInput";

export default function ArtworkManager() {
  const arts = useArtworks();
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<Record<number, string>>({});
  // 저장 상태 표시 (상태가 바뀔 때만 다시 그림)
  const statusKey = useSyncExternalStore(
    (l) => artworkStore.subscribeStatus(l),
    () => arts.map((_, i) => JSON.stringify(artworkStore.statusOf(i) ?? null)).join("|"),
    () => "",
  );
  const status = statusKey ? statusKey.split("|").map((x) => JSON.parse(x) as ReturnType<typeof artworkStore.statusOf> | null) : [];
  const live = authMode === "supabase";

  const upload = async (i: number, file: File) => {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      setMsg((m) => ({ ...m, [i]: "PNG · JPG 이미지만 올릴 수 있어요." }));
      return;
    }
    setBusy(i);
    try {
      const r = await artworkStore.setImage(i, file);
      const kb = Math.round(r.blob.size / 1024);
      setMsg((m) => ({
        ...m,
        [i]:
          r.format === "webp"
            ? `WebP 로 변환${live ? "해 올렸어요" : "했어요"} · ${r.width}×${r.height}px · ${kb}KB`
            : `이 브라우저는 WebP 변환을 지원하지 않아 JPG 로 저장했어요 · ${r.width}×${r.height}px · ${kb}KB`,
      }));
    } catch (e) {
      setMsg((m) => ({ ...m, [i]: e instanceof Error ? e.message : "사진을 저장하지 못했어요." }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={styles.manager}>
      <div className={styles.managerHead}>
        <h2>전시 작품</h2>
      </div>
      <p className={styles.lead}>
        전시실 9점의 정보와 사진을 바꿉니다. 사진은 PNG·JPG 를 올리면 WebP(긴 변 최대 {MAX_IMAGE_PX}px)로 바꿔 저장하고,
        3D 캔버스는 사진 비율에 맞춰 다시 만들어집니다. 실제 크기는 <strong>렌더링 › 전시실 › Artworks</strong>에서 3D 미리보기를 보며 스케일(긴 변 cm)로 조정해요.
        <br />
        {live
          ? "입력이 멈추면 자동으로 저장되고 전시실에 반영됩니다 (사진은 Supabase Storage)."
          : "변경은 바로 저장되며, 목업 모드에서는 이 브라우저(IndexedDB)에만 저장됩니다."}
      </p>
      <div className={styles.artGrid}>
        {arts.map((a, i) => {
          const aspect = a.widthCm / a.heightCm;
          const custom = !a.image.startsWith("/");
          return (
            <div key={a.id} className={`card ${styles.artCard}`}>
              <div className={styles.artThumb}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.image} alt="" />
                <span className={styles.artNo}>{String(i + 1).padStart(2, "0")}</span>
              </div>
              <div className={styles.artBody}>
                <div className={styles.artBtns}>
                  <label className={`btn btn-sm ${busy === i ? "" : "btn-ghost"}`} aria-disabled={busy !== null}>
                    {busy === i ? "변환 중…" : "사진 교체 (PNG·JPG)"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      hidden
                      disabled={busy !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) upload(i, f);
                      }}
                    />
                  </label>
                  <button
                    className="btn btn-sm btn-ghost"
                    disabled={busy !== null}
                    onClick={() => confirm(`${i + 1}번 작품을 기본 사진·정보로 되돌릴까요?`) && artworkStore.reset(i)}
                  >
                    기본으로
                  </button>
                </div>
                {msg[i] && <p className={styles.artMsg}>{msg[i]}</p>}
                <p className={styles.artSrc}>
                  {custom ? "업로드한 사진" : "기본(임시) 사진"}
                  {live && status[i] && (
                    <span className={status[i]!.state === "error" ? styles.errText : undefined}>
                      {" · "}
                      {status[i]!.state === "saving" ? "저장 중…" : status[i]!.state === "saved" ? "저장됨" : (status[i] as { message: string }).message}
                    </span>
                  )}
                </p>
                <label className="field">
                  <span>제목</span>
                  <input className="input" value={a.title} onChange={(e) => artworkStore.update(i, { title: e.target.value })} />
                </label>
                <label className="field">
                  <span>연도</span>
                  <NumInput className="input" value={a.year} onChange={(v) => artworkStore.update(i, { year: Math.round(v) || a.year })} />
                </label>
                <p className={styles.artSize}>
                  크기 {a.widthCm} × {a.heightCm} cm · 비율 {aspect >= 1 ? `${aspect.toFixed(2)} : 1` : `1 : ${(1 / aspect).toFixed(2)}`}
                </p>
                <label className="field">
                  <span>재료</span>
                  <input className="input" value={a.medium} onChange={(e) => artworkStore.update(i, { medium: e.target.value })} />
                </label>
                <label className="field">
                  <span>작가의 한마디</span>
                  <textarea
                    className="textarea"
                    rows={4}
                    value={a.note}
                    placeholder="작품과 사진에 대한 이야기를 적어 주세요. 빈 줄로 문단을 나눌 수 있어요."
                    onChange={(e) => artworkStore.update(i, { note: e.target.value })}
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
