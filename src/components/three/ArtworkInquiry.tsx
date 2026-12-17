"use client";

import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics/gtag";
import { kakaoChannelChatUrl } from "@/lib/env/public";
import type { Artwork } from "@/scene/artworks";
import styles from "./artworkInquiry.module.css";

/**
 * 작품 상세 카드의 「작품 문의하기」 — 카카오톡 채널 1:1 채팅으로 연결.
 *  - 카카오 채팅 링크는 첫 메시지를 미리 채울 수 없어서, 누르는 순간 작품 번호·제목·크기를 클립보드에 복사하고
 *    「붙여 넣어 주세요」 안내를 2초 띄운다 (복사 실패해도 채팅은 열림)
 *  - 채널 ID(NEXT_PUBLIC_KAKAO_CHANNEL_ID)가 없거나 형식이 틀리면 버튼을 숨긴다
 *  - 카드가 열릴 때 버튼에 빛이 한 번 스친다 (동작 줄이기면 생략)
 */
export default function ArtworkInquiry({ artwork, no }: { artwork: Artwork; no: number }) {
  const [copied, setCopied] = useState<null | "ok" | "fail">(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const url = kakaoChannelChatUrl();
  if (!url) return null;

  const text =
    `[작품 문의] ${String(no).padStart(2, "0")} · ${artwork.title}\n` +
    `${artwork.year} · ${artwork.medium} · ${artwork.widthCm}×${artwork.heightCm}cm\n` +
    `이 작품의 구매(소장)를 문의드립니다.`;

  const onClick = () => {
    // GA 주요 행동: 작품 문의
    track("inquiry_click", { artwork_no: no, artwork_title: artwork.title });
    // 링크 이동(새 창)은 그대로 두고, 같은 사용자 동작 안에서 복사만 시도
    const done = (r: "ok" | "fail") => {
      setCopied(r);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), 2400);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => done("ok"), () => done("fail"));
    else done("fail");
  };

  return (
    <div className={styles.wrap}>
      <p className={styles.lead}>이 작품이 마음에 드셨나요? 구매·소장 문의는 카카오톡으로 받아요.</p>
      <a
        className={`btn btn-key ${styles.btn}`}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onClick}
        aria-describedby="inquiry-hint"
      >
        <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden>
          <path d="M12 3.5c-5 0-9 3.1-9 7 0 2.5 1.7 4.7 4.2 5.9l-.9 3.5c-.1.3.3.6.6.4l4.1-2.7h1c5 0 9-3.1 9-7s-4-7.1-9-7.1z" />
        </svg>
        작품 문의하기
        <span className="btn-arrow" aria-hidden>
          →
        </span>
      </a>
      <p id="inquiry-hint" className={styles.hint} role="status" aria-live="polite">
        {copied === "ok"
          ? "작품 정보가 복사됐어요. 채팅창에 붙여 넣어 주세요."
          : copied === "fail"
            ? `채팅창에 작품 번호 ${String(no).padStart(2, "0")} · ${artwork.title} 를 적어 주세요.`
            : "누르면 작품 정보가 복사되고 카카오톡 채팅이 열려요."}
      </p>
    </div>
  );
}
