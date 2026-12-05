"use client";

import Image from "next/image";
import { useState, useSyncExternalStore } from "react";
import { featuredArtwork, heroArtworkStore } from "@/scene/heroArtworks";
import styles from "./lightShift.module.css";

const TIMES = [
  { id: "am", label: "오전 10시", note: "창가의 비스듬한 빛 — 결마다 짧은 그림자가 섭니다" },
  { id: "pm", label: "오후 3시", note: "고르게 퍼진 빛 — 색이 가장 또렷합니다" },
  { id: "eve", label: "저녁 7시", note: "낮은 조명 — 색이 깊게 가라앉습니다" },
] as const;
type Time = (typeof TIMES)[number]["id"];

/**
 * 「같은 그림, 다른 오후」 — 히어로 작품 사진 한 장에 빛 세 가지(필터 + 그라데이션)를 바꿔 씌운다.
 * 3D 를 하나 더 띄우지 않는 가벼운 연출.
 */
export default function LightShift() {
  const [t, setT] = useState<Time>("am");
  const now = TIMES.find((x) => x.id === t)!;
  // 대표 작품 (관리자 › 렌더링 › 아틀리에 › Artworks 재생 목록 첫 작품)
  const g = useSyncExternalStore(
    (l) => heroArtworkStore.subscribe(l),
    () => heroArtworkStore.get(),
    () => heroArtworkStore.serverSnapshot(),
  );
  const art = featuredArtwork(g);
  return (
    <figure className={styles.figure}>
      <div className={styles.frame} data-t={t}>
        <Image src={art.color} alt={`「${art.title}」 — ${now.label}의 빛`} fill sizes="(max-width: 820px) 100vw, 560px" />
        <span className={`${styles.glow} ${styles.am}`} aria-hidden />
        <span className={`${styles.glow} ${styles.pm}`} aria-hidden />
        <span className={`${styles.glow} ${styles.eve}`} aria-hidden />
      </div>
      <figcaption className={styles.caption}>
        <div className={styles.seg} role="group" aria-label="빛 바꾸기">
          {TIMES.map((x) => (
            <button key={x.id} type="button" aria-pressed={t === x.id} onClick={() => setT(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
        <p aria-live="polite">{now.note}</p>
      </figcaption>
    </figure>
  );
}
