"use client";

import { useEffect, useState } from "react";
import { ARTIST, ARTWORKS } from "@/scene/artworks";
import styles from "./viewer.module.css";

/** 3D 작품 앞에 떠오르는 2D 이미지 카드 (인스타그램 게시물 형식) */
export default function ImageViewer({
  index,
  onClose,
  onIndex,
}: {
  index: number;
  onClose: () => void;
  onIndex: (i: number) => void;
}) {
  const a = ARTWORKS[index];
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && index < ARTWORKS.length - 1) onIndex(index + 1);
      if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, onClose, onIndex]);

  useEffect(() => setLiked(false), [index]);

  return (
    <div className={styles.backdrop} onClick={onClose} role="dialog" aria-modal="true" aria-label={`${a.title} 이미지`}>
      {index > 0 && (
        <button className={`${styles.nav} ${styles.navPrev}`} onClick={(e) => (e.stopPropagation(), onIndex(index - 1))} aria-label="이전 작품">
          ‹
        </button>
      )}
      <article className={styles.post} onClick={(e) => e.stopPropagation()}>
        <header className={styles.head}>
          <span className={styles.avatar} aria-hidden />
          <div className={styles.who}>
            <strong>logout.atelier</strong>
            <span>{ARTIST.location}</span>
          </div>
          <button className={styles.close} onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>
        <div className={styles.media} style={{ aspectRatio: `${a.widthCm} / ${a.heightCm}` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.image} alt={a.title} onDoubleClick={() => setLiked(true)} />
        </div>
        <div className={styles.actions}>
          <button onClick={() => setLiked((v) => !v)} aria-label="좋아요" aria-pressed={liked}>
            <svg viewBox="0 0 24 24" className={liked ? styles.liked : undefined}>
              <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2Z" />
            </svg>
          </button>
          <button aria-label="댓글">
            <svg viewBox="0 0 24 24">
              <path d="M20 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.2A8 8 0 1 1 20 11.5Z" />
            </svg>
          </button>
          <button aria-label="공유">
            <svg viewBox="0 0 24 24">
              <path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3Z" />
            </svg>
          </button>
          <button className={styles.save} onClick={() => setSaved((v) => !v)} aria-label="저장" aria-pressed={saved}>
            <svg viewBox="0 0 24 24" className={saved ? styles.saved : undefined}>
              <path d="M6 3h12v18l-6-4.5L6 21V3Z" />
            </svg>
          </button>
        </div>
        <div className={styles.body}>
          <p className={styles.likes}>좋아요 {(97 + index * 13 + (liked ? 1 : 0)).toLocaleString()}개</p>
          <p>
            <strong>logout.atelier</strong> {a.title} — {a.note}
          </p>
          <p className={styles.meta}>
            {a.year} · {a.medium} · {a.widthCm}×{a.heightCm}cm
          </p>
          <p className={styles.tags}>#임파스토 #나이프페인팅 #로그아웃아틀리에</p>
          <p className={styles.counter}>
            {index + 1} / {ARTWORKS.length}
          </p>
        </div>
      </article>
      {index < ARTWORKS.length - 1 && (
        <button className={`${styles.nav} ${styles.navNext}`} onClick={(e) => (e.stopPropagation(), onIndex(index + 1))} aria-label="다음 작품">
          ›
        </button>
      )}
    </div>
  );
}
