"use client";

import { useEffect } from "react";
import { ARTIST, type Artwork } from "@/scene/artworks";
import styles from "./artistNote.module.css";

/**
 * 3D 작품 앞에 떠오르는 2D 작품 카드 — 사진 + 작품 정보 + '작가의 한마디'
 * 문구는 관리자 페이지 "전시 작품" 탭에서 편집한다.
 */
export default function ArtistNoteViewer({
  artworks,
  index,
  onClose,
  onIndex,
}: {
  artworks: Artwork[];
  index: number;
  onClose: () => void;
  onIndex: (i: number) => void;
}) {
  const a = artworks[index];
  const n = artworks.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && index < n - 1) onIndex(index + 1);
      if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, n, onClose, onIndex]);

  if (!a) return null;
  const paragraphs = a.note.split(/\n+/).filter((p) => p.trim());

  return (
    <div className={styles.backdrop} onClick={onClose} role="dialog" aria-modal="true" aria-label={`${a.title} — 작가의 한마디`}>
      <article className={styles.card} onClick={(e) => e.stopPropagation()}>
        <div className={styles.media}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.image} alt={a.title} style={{ aspectRatio: `${a.widthCm} / ${a.heightCm}` }} />
        </div>
        <div className={styles.text}>
          <header className={styles.head}>
            <span className={styles.no}>{String(index + 1).padStart(2, "0")}</span>
            <button className={styles.close} onClick={onClose} aria-label="닫기">
              ✕
            </button>
          </header>
          <h2 className={styles.title}>{a.title}</h2>
          <p className={styles.meta}>
            {a.year} · {a.medium}
            <br />
            {a.widthCm} × {a.heightCm} cm
          </p>
          <div className={styles.note}>
            <p className={styles.noteLabel}>작가의 한마디</p>
            {paragraphs.length ? paragraphs.map((p, i) => <p key={i}>{p}</p>) : <p className={styles.empty}>아직 작성된 글이 없어요.</p>}
            <p className={styles.sign}>— {ARTIST.name}</p>
          </div>
          <footer className={styles.foot}>
            <button onClick={() => onIndex(index - 1)} disabled={index === 0} aria-label="이전 작품">
              ‹ 이전
            </button>
            <span>
              {index + 1} / {n}
            </span>
            <button onClick={() => onIndex(index + 1)} disabled={index === n - 1} aria-label="다음 작품">
              다음 ›
            </button>
          </footer>
        </div>
      </article>
    </div>
  );
}
