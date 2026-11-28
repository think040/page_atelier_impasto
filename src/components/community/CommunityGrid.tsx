"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { uid, useDb, works } from "@/data/db";
import { useSession } from "@/data/session";
import type { StudentWork } from "@/data/types";
import styles from "./community.module.css";

/** 소규모 인스타그램 형식의 수강생 작품 갤러리. 게시는 강사만(관리자 페이지), 댓글은 로그인한 수강생 */
export default function CommunityGrid() {
  const list = useDb((s) => s.works.filter((w) => w.published));
  const [open, setOpen] = useState<string | null>(null);
  const current = list.find((w) => w.id === open) ?? null;
  const idx = current ? list.indexOf(current) : -1;
  const totalComments = list.reduce((n, w) => n + w.comments.length, 0);

  return (
    <div className={`container ${styles.wrap}`}>
      <header className={styles.profile}>
        <span className={styles.avatar} aria-hidden />
        <div className={styles.profileText}>
          <h1>수강생 갤러리</h1>
          <p className={styles.stats}>
            <span>
              게시물 <strong>{list.length}</strong>
            </span>
            <span>
              댓글 <strong>{totalComments}</strong>
            </span>
          </p>
          <p className={styles.bio}>화실과 집 식탁에서 완성된 작품들. 강사가 수강생 동의를 받아 골라 올립니다.</p>
        </div>
      </header>

      <div className={styles.grid}>
        {list.map((w) => (
          <button key={w.id} className={styles.tile} onClick={() => setOpen(w.id)} aria-label={`${w.title} 열기`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={w.image} alt="" loading="lazy" />
            <span className={styles.hover}>
              <span>♥ {w.likes}</span>
              <span>💬 {w.comments.length}</span>
            </span>
          </button>
        ))}
      </div>

      {current && (
        <PostModal
          work={current}
          onClose={() => setOpen(null)}
          onPrev={idx > 0 ? () => setOpen(list[idx - 1].id) : undefined}
          onNext={idx < list.length - 1 ? () => setOpen(list[idx + 1].id) : undefined}
        />
      )}
    </div>
  );
}

function timeAgo(iso: string) {
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return "방금";
  if (d < 3600) return `${Math.floor(d / 60)}분`;
  if (d < 86400) return `${Math.floor(d / 3600)}시간`;
  return `${Math.floor(d / 86400)}일`;
}

function PostModal({ work, onClose, onPrev, onNext }: { work: StudentWork; onClose: () => void; onPrev?: () => void; onNext?: () => void }) {
  const { user } = useSession();
  const [text, setText] = useState("");
  const liked = !!user && work.likedBy.includes(user.id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "TEXTAREA") return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") onPrev?.();
      if (e.key === "ArrowRight") onNext?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!user || !body) return;
    works.addComment(work.id, { id: uid("cm"), userId: user.id, userName: user.name, body: body.slice(0, 500), createdAt: new Date().toISOString() });
    setText("");
  };

  return (
    <div className={styles.backdrop} onClick={onClose} role="dialog" aria-modal="true" aria-label={work.title}>
      {onPrev && (
        <button className={`${styles.nav} ${styles.navPrev}`} onClick={(e) => (e.stopPropagation(), onPrev())} aria-label="이전">
          ‹
        </button>
      )}
      <article className={styles.post} onClick={(e) => e.stopPropagation()}>
        <div className={styles.media}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={work.image} alt={work.title} />
        </div>
        <div className={styles.panel}>
          <header className={styles.postHead}>
            <span className={styles.avatarSm} aria-hidden />
            <div>
              <strong>{work.studentName}</strong>
              <small>{work.courseTitle}</small>
            </div>
            <button className={styles.close} onClick={onClose} aria-label="닫기">
              ✕
            </button>
          </header>
          <div className={styles.comments}>
            <div className={styles.comment}>
              <span className={styles.avatarSm} aria-hidden />
              <p>
                <strong>{work.studentName}</strong> <em>{work.title}</em>
                {work.caption && <> — {work.caption}</>}
              </p>
            </div>
            {work.comments.map((c) => (
              <div key={c.id} className={styles.comment}>
                <span className={`${styles.avatarSm} ${styles.avatarGray}`} aria-hidden />
                <p>
                  <strong>{c.userName}</strong> {c.body}
                  <small>
                    {timeAgo(c.createdAt)}
                    {(user?.id === c.userId || user?.role === "instructor") && (
                      <button onClick={() => works.removeComment(work.id, c.id)} className={styles.del}>
                        삭제
                      </button>
                    )}
                  </small>
                </p>
              </div>
            ))}
          </div>
          <div className={styles.actions}>
            <button
              onClick={() => user && works.toggleLike(work.id, user.id)}
              disabled={!user}
              aria-pressed={liked}
              aria-label="좋아요"
              className={liked ? styles.liked : undefined}
            >
              {liked ? "♥" : "♡"}
            </button>
            <span>좋아요 {work.likes}개</span>
            <small>{work.createdAt}</small>
          </div>
          {user ? (
            <form className={styles.form} onSubmit={submit}>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="댓글 달기…"
                rows={1}
                maxLength={500}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
                }}
              />
              <button type="submit" disabled={!text.trim()}>
                게시
              </button>
            </form>
          ) : (
            <p className={styles.loginNote}>
              <Link href="/login?next=/community">로그인</Link>하면 댓글을 남길 수 있어요.
            </p>
          )}
        </div>
      </article>
      {onNext && (
        <button className={`${styles.nav} ${styles.navNext}`} onClick={(e) => (e.stopPropagation(), onNext())} aria-label="다음">
          ›
        </button>
      )}
    </div>
  );
}
