"use client";
// 레슨 영상: 서버에서 시청 권한을 확인하고 서명 토큰을 받아 Mux Player 로 재생한다.

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getLessonPlayback, type PlaybackResult } from "@/app/class/playback-actions";
import styles from "./learn.module.css";

// 웹 컴포넌트 기반이라 브라우저에서만
const MuxPlayer = dynamic(() => import("@mux/mux-player-react"), { ssr: false, loading: () => <div className={styles.placeholder} /> });

export default function VideoPlayer({ lessonId, title, courseSlug }: { lessonId: string; title: string; courseSlug: string }) {
  const [state, setState] = useState<{ id: string; r: PlaybackResult } | null>(null);

  useEffect(() => {
    let alive = true;
    getLessonPlayback(lessonId).then(
      (r) => alive && setState({ id: lessonId, r }),
      () => alive && setState({ id: lessonId, r: { ok: false, reason: "error", message: "영상을 불러오지 못했어요." } }),
    );
    return () => {
      alive = false;
    };
  }, [lessonId]);

  const r = state?.id === lessonId ? state.r : null;
  if (!r) {
    return (
      <div className={styles.placeholder}>
        <p>영상을 준비하고 있어요…</p>
      </div>
    );
  }
  if (!r.ok) {
    return (
      <div className={styles.placeholder}>
        <p>{r.message}</p>
        {r.reason === "login" && (
          <Link href={`/login?next=${encodeURIComponent(`/class/${courseSlug}/learn/${lessonId}`)}`} className="btn btn-sm" style={{ marginTop: 12 }}>
            로그인
          </Link>
        )}
        {(r.reason === "locked" || r.reason === "expired") && (
          <Link href={`/class/${courseSlug}`} className="btn btn-sm" style={{ marginTop: 12 }}>
            수강 신청하러 가기
          </Link>
        )}
      </div>
    );
  }
  return (
    <MuxPlayer
      className={styles.mux}
      playbackId={r.playbackId}
      tokens={r.tokens}
      metadata={{ video_title: title }}
      streamType="on-demand"
      accentColor="#b7cf8f"
      playsInline
    />
  );
}
