"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { addComment, deleteComment, toggleLike } from "@/app/community/actions";
import PhotoZoom from "@/components/three/PhotoZoom";
import { authMode, useSession } from "@/data/session";
import type { StudentWork } from "@/data/types";
import CommunityLogo from "./CommunityLogo";
import styles from "./community.module.css";

/**
 * 소규모 인스타그램 형식의 수강생 작품 갤러리. 게시는 강사만(관리자 페이지), 댓글은 로그인한 수강생.
 * 작품·좋아요 수·댓글은 서버가 넘겨준다(첫 HTML 에 포함). 좋아요·댓글 쓰기는 Server Action → 캐시 갱신.
 */
/**
 * 카드 등장: 화면에 들어온 카드가 흐리고 조금 작은 상태에서 제자리로 (처음 · 새로고침 · 스크롤).
 * 한 번에 들어온 카드들은 순서대로 60ms 씩(최대 0.48초) 늦게 — 처음 화면은 줄 순서대로, 스크롤은 그 줄만.
 * 감시자 하나 · 카드마다 한 번만 (나타난 카드는 감시를 끊는다). 움직임은 opacity · scale 만.
 */
const STEP_MS = 60;
const MAX_STEPS = 8;
function useTileReveal(count: number) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tiles = [...grid.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !el.classList.contains(styles.tileIn));
    const show = (el: HTMLElement, delay: number) => {
      el.style.setProperty("--d", `${delay}ms`);
      el.classList.add(styles.tileIn);
      // 등장이 끝나면 누름 반응이 늦지 않게 지연을 없앤다
      window.setTimeout(() => el.classList.add(styles.tileDone), delay + 650);
    };
    if (reduce || typeof IntersectionObserver === "undefined") {
      tiles.forEach((el) => (el.classList.add(styles.tileIn), el.classList.add(styles.tileDone)));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const hits = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement);
        hits.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
        hits.forEach((el, k) => {
          io.unobserve(el);
          show(el, Math.min(k, MAX_STEPS) * STEP_MS);
        });
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.05 },
    );
    tiles.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [count]);
  return ref;
}

export default function CommunityGrid({ works: list }: { works: StudentWork[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const myLikes = useMyLikes();
  const current = list.find((w) => w.id === open) ?? null;
  const idx = current ? list.indexOf(current) : -1;
  const totalComments = list.reduce((n, w) => n + w.comments.length, 0);
  const gridRef = useTileReveal(list.length);

  return (
    <div className={`container ${styles.wrap}`}>
      <header className={styles.profile}>
        <CommunityLogo />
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

      <div className={styles.grid} ref={gridRef}>
        {list.map((w) => (
          <button key={w.id} className={styles.tile} onClick={() => setOpen(w.id)} aria-label={`${w.title} 열기`}>
            <Image src={w.image} alt={`${w.studentName} 수강생 작품 「${w.title}」`} fill sizes="(max-width: 640px) 33vw, 300px" />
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
          liked={myLikes.has(current.id)}
          setLiked={myLikes.set}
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

/** 내가 좋아요한 작품 (사용자마다 달라서 캐시된 페이지가 아니라 브라우저에서 한 번 읽는다) */
function useMyLikes() {
  const { user } = useSession();
  const [state, setState] = useState<{ uid: string; ids: Set<string> } | null>(null);

  useEffect(() => {
    if (authMode !== "supabase" || !user) return;
    let alive = true;
    void (async () => {
      const { createClient } = await import("@/lib/supabase/client");
      const { data, error } = await createClient().from("work_likes").select("work_id").eq("user_id", user.id);
      if (error) console.error("[community] 내 좋아요 조회 실패", error);
      if (alive) setState({ uid: user.id, ids: new Set((data ?? []).map((r) => r.work_id as string)) });
    })();
    return () => {
      alive = false;
    };
  }, [user]);

  const ids = user && state?.uid === user.id ? state.ids : new Set<string>();
  return {
    has: (id: string) => ids.has(id),
    set: (id: string, on: boolean) =>
      setState((s) => {
        if (!s) return s;
        const next = new Set(s.ids);
        if (on) next.add(id);
        else next.delete(id);
        return { ...s, ids: next };
      }),
  };
}

function PostModal({
  work,
  onClose,
  onPrev,
  onNext,
  liked,
  setLiked,
}: {
  work: StudentWork;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  liked: boolean;
  setLiked: (id: string, on: boolean) => void;
}) {
  const { user } = useSession();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const live = authMode === "supabase";

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, onOk?: () => void) =>
    start(async () => {
      setError("");
      const r = await fn();
      if (r.ok) onOk?.();
      else setError(r.error);
    });

  // 사진만 화면 가득 보기 (전시실 작품 카드와 같은 PhotoZoom). 열려 있으면 이 창의 키 처리는 쉰다
  const [zoom, setZoom] = useState<{ id: string; ratio: number } | null>(null);
  const zoomed = zoom?.id === work.id;

  useEffect(() => {
    if (zoomed) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "TEXTAREA") return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") onPrev?.();
      if (e.key === "ArrowRight") onNext?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext, zoomed]);

  const [ratio, setRatio] = useState<{ id: string; r: number } | null>(null);
  const openZoom = () => setZoom({ id: work.id, ratio: ratio?.id === work.id ? ratio.r : 1 });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!user || !body || pending) return;
    run(() => addComment(work.id, body), () => setText(""));
  };

  const like = () => {
    if (!user || pending) return;
    const on = !liked;
    setLiked(work.id, on); // 먼저 표시 (실패하면 되돌림)
    run(
      async () => {
        const r = await toggleLike(work.id, on);
        if (!r.ok) setLiked(work.id, !on);
        return r;
      },
    );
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
          {/* 휴대폰: 버튼을 검은 영역이 아닌 사진 모서리에 붙이려고 사진을 감싼다 (PC 는 display: contents 로 기존 배치 그대로) */}
          <span className={styles.photo}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={work.image}
            alt={`${work.studentName} 수강생 작품 「${work.title}」`}
            onLoad={(e) => {
              const im = e.currentTarget;
              if (im.naturalWidth && im.naturalHeight) setRatio({ id: work.id, r: im.naturalWidth / im.naturalHeight });
            }}
            onDoubleClick={openZoom}
            title="더블클릭하면 크게 보기"
          />
          <button className={styles.zoomBtn} onClick={openZoom} aria-label="사진 크게 보기" title="사진 크게 보기">
            ⤢
          </button>
          <button className={styles.photoClose} onClick={onClose} aria-label="갤러리로 돌아가기" title="갤러리로 돌아가기">
            ✕
          </button>
          </span>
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
                    {live && (user?.id === c.userId || user?.role === "instructor") && (
                      <button onClick={() => run(() => deleteComment(c.id))} disabled={pending} className={styles.del}>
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
              onClick={like}
              disabled={!user || !live || pending}
              aria-pressed={liked}
              aria-label="좋아요"
              className={liked ? styles.liked : undefined}
            >
              {liked ? "♥" : "♡"}
            </button>
            <span>좋아요 {work.likes}개</span>
            <small>{work.createdAt}</small>
          </div>
          {error && (
            <p className={styles.loginNote} role="alert">
              {error}
            </p>
          )}
          {!live ? (
            <p className={styles.loginNote}>목업 모드에서는 좋아요·댓글이 저장되지 않아요 (Supabase 연결 필요).</p>
          ) : user ? (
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
              <button type="submit" disabled={!text.trim() || pending}>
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
      {zoomed && (
        <div onClick={(e) => e.stopPropagation()}>
          <PhotoZoom src={work.image} alt={`${work.studentName} 수강생 작품 「${work.title}」`} ratio={zoom.ratio} onClose={() => setZoom(null)} />
        </div>
      )}
    </div>
  );
}
