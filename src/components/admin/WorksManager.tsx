"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { adminApi, useAdminCourses, useAdminWorks, type Result } from "@/data/adminRepo";
import { uid } from "@/data/db";
import type { StudentWork } from "@/data/types";
import { ImageInput } from "./ImageInput";
import { Chips, ListTools, matchAll } from "./ListTools";
import styles from "./admin.module.css";

type PubF = "all" | "on" | "off";
type Sort = "new" | "old" | "likes" | "comments" | "title";
const SORTS: [Sort, string][] = [
  ["new", "최신순"],
  ["old", "오래된순"],
  ["likes", "좋아요 많은순"],
  ["comments", "댓글 많은순"],
  ["title", "제목순"],
];

/** 수강생 작품: 강사가 선정해 올린다. 공개 여부 · 댓글 관리 */
export default function WorksManager() {
  const { list, loading, error, reload } = useAdminWorks();
  const courses = useAdminCourses().list;
  const [draft, setDraft] = useState<StudentWork | null>(null);
  const [openComments, setOpenComments] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [pub, setPub] = useState<PubF>("all");
  const [course, setCourse] = useState("");
  const [sort, setSort] = useState<Sort>("new");
  const dq = useDeferredValue(q);
  const courseTitles = useMemo(() => [...new Set(list.map((w) => w.courseTitle).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko")), [list]);

  const shown = useMemo(() => {
    const out = list.filter((w) => {
      if (pub !== "all" && w.published !== (pub === "on")) return false;
      if (course && w.courseTitle !== course) return false;
      return matchAll(dq, w.title, w.studentName, w.courseTitle, w.caption, ...w.comments.map((c) => `${c.userName} ${c.body}`));
    });
    const by: Record<Sort, (a: StudentWork, b: StudentWork) => number> = {
      new: (a, b) => b.createdAt.localeCompare(a.createdAt),
      old: (a, b) => a.createdAt.localeCompare(b.createdAt),
      likes: (a, b) => b.likes - a.likes || b.createdAt.localeCompare(a.createdAt),
      comments: (a, b) => b.comments.length - a.comments.length || b.createdAt.localeCompare(a.createdAt),
      title: (a, b) => a.title.localeCompare(b.title, "ko"),
    };
    return out.slice().sort(by[sort]);
  }, [list, dq, pub, course, sort]);
  const filtered = q || pub !== "all" || course;

  const run = async (fn: () => Promise<Result>, ok: string) => {
    setBusy(true);
    setMsg("");
    const r = await fn();
    setBusy(false);
    setMsg(r.ok ? ok : r.error);
    if (r.ok) await reload();
    return r.ok;
  };

  const newDraft = (): StudentWork => ({
    id: uid("sw"),
    image: "",
    title: "",
    studentName: "",
    courseTitle: courses[0]?.title ?? "",
    caption: "",
    likes: 0,
    likedBy: [],
    comments: [],
    published: true,
    createdAt: new Date().toISOString().slice(0, 10),
  });

  return (
    <div className={styles.manager}>
      <div className={styles.managerHead}>
        <h2>수강생 작품</h2>
        <button className="btn btn-sm" onClick={() => setDraft(newDraft())}>
          + 작품 올리기
        </button>
      </div>
      <ListTools
        q={q}
        onQ={setQ}
        placeholder="검색: 제목 · 수강생 · 클래스 · 캡션 · 댓글"
        sort={sort}
        sorts={SORTS}
        onSort={(v) => setSort(v as Sort)}
        shown={shown.length}
        total={list.length}
        onReset={filtered ? () => (setQ(""), setPub("all"), setCourse("")) : undefined}
      >
        <Chips g={{ label: "공개", value: pub, onChange: setPub, options: [["all", "공개 전체"], ["on", "공개"], ["off", "비공개"]] }} />
        <label className={styles.filterField}>
          <span>클래스</span>
          <select className="select" value={course} onChange={(e) => setCourse(e.target.value)}>
            <option value="">전체</option>
            {courseTitles.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      </ListTools>
      <div className={styles.statusBar} role="status">
        {loading && <span>불러오는 중…</span>}
        {error && <span className={styles.errText}>{error}</span>}
        {msg && <span>{msg}</span>}
      </div>

      {draft && (
        <div className={`card ${styles.form}`} style={{ padding: 18, marginBottom: 20 }}>
          <ImageInput label="작품 사진" folder="works" maxPx={1600} value={draft.image} onChange={(v) => setDraft({ ...draft, image: v })} />
          <div className={styles.cols3}>
            <label className="field">
              <span>제목</span>
              <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </label>
            <label className="field">
              <span>수강생 표시 이름</span>
              <input className="input" placeholder="김*연" value={draft.studentName} onChange={(e) => setDraft({ ...draft, studentName: e.target.value })} />
            </label>
            <label className="field">
              <span>클래스</span>
              <select className="select" value={draft.courseTitle} onChange={(e) => setDraft({ ...draft, courseTitle: e.target.value })}>
                {courses.map((c) => (
                  <option key={c.id}>{c.title}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span>캡션</span>
            <textarea className="textarea" value={draft.caption} onChange={(e) => setDraft({ ...draft, caption: e.target.value })} />
          </label>
          <p className="sample-note">수강생의 게시 동의를 받은 작품만 올려 주세요. 이름은 가운데 글자를 가려 표시하는 것을 권장해요.</p>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn btn-sm btn-ghost" onClick={() => setDraft(null)}>
              취소
            </button>
            <button
              className="btn btn-sm"
              disabled={busy || !draft.image || !draft.title || !draft.studentName}
              onClick={async () => {
                if (await run(() => adminApi.saveWork(draft), `「${draft.title}」 게시했어요`)) setDraft(null);
              }}
            >
              {busy ? "저장 중…" : "게시"}
            </button>
          </div>
        </div>
      )}

      <div className={styles.worksGrid}>
        {shown.map((w) => (
          <div key={w.id} className={`card ${styles.workCard} ${!w.published ? styles.unpub : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={w.image} alt="" />
            <div className={styles.workBody}>
              <strong>{w.title}</strong>
              <small>
                {w.studentName} · {w.courseTitle}
              </small>
              <small>
                ♥ {w.likes} · 댓글 {w.comments.length}
              </small>
              <div className={styles.workBtns}>
                <label className={styles.inline}>
                  <input type="checkbox" checked={w.published} disabled={busy} onChange={(e) => run(() => adminApi.setWorkPublished(w, e.target.checked), e.target.checked ? "공개했어요" : "비공개로 바꿨어요")} />
                  공개
                </label>
                <button className="btn btn-sm btn-ghost" onClick={() => setOpenComments(openComments === w.id ? null : w.id)}>
                  댓글
                </button>
                <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => confirm("이 작품을 삭제할까요? 좋아요·댓글도 함께 지워지고 되돌릴 수 없어요.") && run(() => adminApi.deleteWork(w), "삭제했어요")}>
                  삭제
                </button>
              </div>
              {openComments === w.id && (
                <ul className={styles.commentList}>
                  {w.comments.length === 0 && <li>댓글 없음</li>}
                  {w.comments.map((c) => (
                    <li key={c.id}>
                      <span>
                        <strong>{c.userName}</strong> {c.body}
                      </span>
                      <button disabled={busy} onClick={() => run(() => adminApi.deleteComment(w.id, c.id), "댓글을 지웠어요")}>삭제</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
      </div>
      {!loading && list.length > 0 && shown.length === 0 && <p className={styles.muted}>조건에 맞는 작품이 없어요.</p>}
    </div>
  );
}
