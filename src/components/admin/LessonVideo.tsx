"use client";
// 관리자 클래스 편집 · 온라인 레슨 영상 (Mux)
//  1) 서버에서 Direct Upload 주소 발급(강사 확인) → 2) 브라우저가 Mux 로 바로 업로드
//  3) Mux 처리 → 웹훅이 상태를 ready 로 (로컬처럼 웹훅이 못 오면 여기서 상태를 몇 번 확인해 반영)

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { createLessonUpload, removeLessonVideo, syncLessonVideo } from "@/app/admin/video-actions";
import VideoPlayer from "@/components/learn/VideoPlayer";
import { authMode } from "@/data/session";
import type { Lesson } from "@/data/types";
import styles from "./admin.module.css";

const MuxUploader = dynamic(() => import("@mux/mux-uploader-react"), { ssr: false, loading: () => <small>업로더 준비 중…</small> });

type Status = NonNullable<Lesson["videoStatus"]>;
const LABEL: Record<Status, string> = {
  none: "영상 없음",
  waiting: "업로드 대기",
  processing: "처리 중…",
  ready: "재생 가능",
  errored: "실패 — 다시 올려 주세요",
};
/** 처리 상태 확인 간격 (점점 길게, 최대 8번 ≈ 6분) */
const BACKOFF_MS = [5_000, 10_000, 20_000, 30_000, 45_000, 60_000, 90_000, 120_000];

export default function LessonVideo({
  lesson,
  courseSlug,
  saved,
  onStatus,
}: {
  lesson: Lesson;
  courseSlug: string;
  saved: boolean;
  onStatus: (s: Status) => void;
}) {
  const status: Status = lesson.videoStatus ?? "none";
  const [open, setOpen] = useState(false);
  /** 미리보기 플레이어 — 「재생 가능」일 때 누를 때만 불러옴. 값은 열 때마다 새로 (영상 교체 후 새 토큰) */
  const [preview, setPreview] = useState<number | null>(null);
  const showPreview = preview !== null && status === "ready" && !open;
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const polling = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => clearTimeout(polling.current ?? undefined), []);

  if (authMode !== "supabase") return <small className={styles.muted}>영상 업로드는 Supabase 연결 후</small>;
  if (!saved) return <small className={styles.muted}>저장한 뒤 영상을 올릴 수 있어요</small>;

  const check = async (attempt = 0) => {
    const r = await syncLessonVideo(lesson.id);
    if (!r.ok) return setMsg(r.error);
    onStatus(r.data.status);
    setMsg("");
    if ((r.data.status === "processing" || r.data.status === "waiting") && attempt < BACKOFF_MS.length) {
      polling.current = setTimeout(() => void check(attempt + 1), BACKOFF_MS[attempt]);
    }
  };

  return (
    <>
    <div className={styles.videoCell}>
      <span className={`${styles.videoTag} ${styles[`video_${status}`] ?? ""}`}>{LABEL[status]}</span>
      {status === "ready" && !open && (
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          aria-expanded={showPreview}
          onClick={() => setPreview(showPreview ? null : Date.now())}
        >
          {showPreview ? "영상 닫기" : "▶ 영상 보기"}
        </button>
      )}
      {!open && (
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => (setMsg(""), setPreview(null), setOpen(true))}>
          {status === "none" ? "영상 올리기" : "영상 교체"}
        </button>
      )}
      {(status === "processing" || status === "waiting") && (
        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={async () => (setBusy(true), await check(BACKOFF_MS.length), setBusy(false))}>
          상태 확인
        </button>
      )}
      {status !== "none" && !open && (
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={busy}
          onClick={async () => {
            if (!confirm("이 레슨에서 영상을 빼고 Mux 에서도 지울까요?")) return;
            setBusy(true);
            const r = await removeLessonVideo(lesson.id);
            setBusy(false);
            if (r.ok) {
              setPreview(null);
              onStatus("none");
            }
            else setMsg(r.error);
          }}
        >
          빼기
        </button>
      )}
      {open && (
        <div className={styles.uploader}>
          <MuxUploader
            endpoint={async () => {
              const r = await createLessonUpload(lesson.id);
              if (!r.ok) {
                setMsg(r.error);
                throw new Error(r.error);
              }
              onStatus("waiting");
              return r.data.url;
            }}
            maxFileSize={5 * 1024 * 1024 * 1024}
            dynamicChunkSize
            onUploadError={() => setMsg("영상을 올리지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.")}
            onSuccess={() => {
              setOpen(false);
              setMsg("업로드 완료 · Mux 가 처리하는 데 몇 분 걸릴 수 있어요");
              onStatus("processing");
              polling.current = setTimeout(() => void check(0), 3_000);
            }}
          />
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(false)}>
            닫기
          </button>
          <small className={styles.muted}>MP4·MOV 등, 최대 5GB. 업로드가 끝날 때까지 이 화면을 닫지 마세요.</small>
        </div>
      )}
      {msg && <small className={msg.startsWith("업로드 완료") ? styles.muted : styles.errText}>{msg}</small>}
    </div>
    {/* 레슨 줄(grid) 아래에 전체 폭으로 — CSS order 로 같은 줄의 체크박스·버튼 뒤에 놓인다 */}
    {showPreview && (
      <div className={styles.videoPreview}>
        <div className={styles.videoPreviewBox}>
          <VideoPlayer key={preview} lessonId={lesson.id} title={lesson.title} courseSlug={courseSlug} />
        </div>
      </div>
    )}
    </>
  );
}
