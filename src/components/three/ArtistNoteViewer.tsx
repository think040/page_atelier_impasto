"use client";

import { useEffect, useState } from "react";
import type { Artwork } from "@/scene/artworks";
import ArtworkInquiry from "./ArtworkInquiry";
import PhotoZoom from "./PhotoZoom";
import styles from "./artistNote.module.css";

/**
 * 3D 작품 앞에 떠오르는 2D 작품 카드 — 사진 + 작품 정보 + '작가의 한마디'
 * 문구는 관리자 페이지 "전시 작품" 탭에서 편집한다.
 */
export default function ArtistNoteViewer({
  artist,
  artworks,
  index,
  onClose,
  onIndex,
}: {
  /** 서명 (관리자 「사이트 설정」 작가 이름) */
  artist: string;
  artworks: Artwork[];
  index: number;
  onClose: () => void;
  onIndex: (i: number) => void;
}) {
  const a = artworks[index];
  const n = artworks.length;
  // 사진만 화면 가득 보기 (열려 있으면 이 카드의 키 처리는 쉰다)
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    if (zoom) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && index < n - 1) onIndex(index + 1);
      if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, n, onClose, onIndex, zoom]);

  if (!a) return null;
  const paragraphs = a.note.split(/\n+/).filter((p) => p.trim());

  return (
    <div
      className={styles.backdrop}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${a.title} — 작가의 한마디`}
    >
      <article className={styles.card} onClick={(e) => e.stopPropagation()}>
        <div className={styles.media}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={a.image}
            alt={a.title}
            style={{ aspectRatio: `${a.widthCm} / ${a.heightCm}` }}
            onDoubleClick={() => setZoom(true)}
            title="더블클릭하면 크게 보기"
          />
          <button
            className={styles.zoomBtn}
            onClick={() => setZoom(true)}
            aria-label="사진 크게 보기"
            title="사진 크게 보기"
          >
            ⤢
          </button>
        </div>
        <div className={styles.text}>
          <header className={styles.head}>
            <span className={styles.no}>
              {String(index + 1).padStart(2, "0")}
            </span>
            <button
              className={styles.close}
              onClick={onClose}
              aria-label="닫기"
            >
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
            {paragraphs.length ? (
              paragraphs.map((p, i) => <p key={i}>{p}</p>)
            ) : (
              <p className={styles.empty}>아직 작성된 글이 없어요.</p>
            )}
            <p className={styles.sign}>— {artist}</p>
          </div>
          {/* 문의 버튼 + 이전/다음은 카드 아래쪽에 붙인다 (글이 짧아도 작가의 한마디와 떨어져 보이게) */}
          <div className={styles.bottom}>
            <ArtworkInquiry artwork={a} no={index + 1} />
            <footer className={styles.foot}>
              <button
                onClick={() => onIndex(index - 1)}
                disabled={index === 0}
                aria-label="이전 작품"
              >
                ‹ 이전
              </button>
              <span>
                {index + 1} / {n}
              </span>
              <button
                onClick={() => onIndex(index + 1)}
                disabled={index === n - 1}
                aria-label="다음 작품"
              >
                다음 ›
              </button>
            </footer>
          </div>
        </div>
      </article>
      {zoom && (
        <div onClick={(e) => e.stopPropagation()}>
          <PhotoZoom
            src={a.image}
            alt={a.title}
            ratio={a.widthCm / a.heightCm}
            onClose={() => setZoom(false)}
          />
        </div>
      )}
    </div>
  );
}
