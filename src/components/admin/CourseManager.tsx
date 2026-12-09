"use client";

import { useState } from "react";
import { adminApi, useAdminCourses, useAdminKits, type Result } from "@/data/adminRepo";
import { uid } from "@/data/db";
import type { Course, Kit, Lesson, Section } from "@/data/types";
import { won } from "@/lib/format";
import { ImageInput, ImageList } from "./ImageInput";
import LessonVideo from "./LessonVideo";
import styles from "./admin.module.css";
import { NumInput } from "@/components/ui/NumInput";

function blankCourse(type: Course["type"]): Course {
  return {
    id: uid("c"),
    slug: `class-${Date.now().toString(36)}`,
    type,
    title: "새 클래스",
    subtitle: "",
    summary: "",
    price: 0,
    thumbnail: "/art/courses/course-oneday.webp",
    detailImages: [],
    level: "입문",
    capacity: type === "offline" ? 6 : undefined,
    place: type === "offline" ? "로그아웃 아틀리에 2층 화실" : undefined,
    kitIds: [],
    sections: [{ id: uid("s"), title: type === "offline" ? "회차" : "섹션 1", lessons: [] }],
    published: false,
    createdAt: new Date().toISOString().slice(0, 10),
  };
}

export default function CourseManager() {
  const { list, loading, error, reload } = useAdminCourses();
  const kits = useAdminKits().list;
  const [editing, setEditing] = useState<Course | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const run = async (fn: () => Promise<Result>, ok: string) => {
    setBusy(true);
    setMsg("");
    const r = await fn();
    setBusy(false);
    setMsg(r.ok ? ok : r.error);
    if (r.ok) await reload();
    return r.ok;
  };

  if (editing)
    return (
      <CourseEditor
        initial={editing}
        kits={kits}
        isNew={!list.some((c) => c.id === editing.id)}
        onClose={() => setEditing(null)}
        onSave={async (c) => {
          if (await run(() => adminApi.saveCourse(c), `「${c.title}」 저장했어요`)) setEditing(null);
        }}
        busy={busy}
        msg={msg}
      />
    );

  return (
    <div className={styles.manager}>
      <div className={styles.managerHead}>
        <h2>클래스</h2>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn btn-sm btn-ghost" onClick={() => setEditing(blankCourse("offline"))}>
            + 오프라인
          </button>
          <button className="btn btn-sm" onClick={() => setEditing(blankCourse("online"))}>
            + 온라인
          </button>
        </div>
      </div>
      <div className={styles.statusBar} role="status">
        {loading && <span>불러오는 중…</span>}
        {error && <span className={styles.errText}>{error}</span>}
        {msg && <span>{msg}</span>}
      </div>
      <table className={styles.table}>
        <thead>
          <tr>
            <th />
            <th>제목</th>
            <th>유형</th>
            <th>가격</th>
            <th>섹션/레슨</th>
            <th>공개</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {list.map((c) => (
            <tr key={c.id}>
              <td>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.thumbnail} alt="" className={styles.thumb} />
              </td>
              <td>
                <strong>{c.title}</strong>
                <br />
                <small>{c.subtitle}</small>
              </td>
              <td>{c.type === "online" ? "온라인" : "오프라인"}</td>
              <td>{won(c.price)}</td>
              <td>
                {c.sections.length} / {c.sections.reduce((n, s) => n + s.lessons.length, 0)}
              </td>
              <td>
                <input type="checkbox" checked={c.published} disabled={busy} onChange={(e) => run(() => adminApi.setCoursePublished(c, e.target.checked), e.target.checked ? "공개했어요" : "비공개로 바꿨어요")} />
              </td>
              <td className={styles.actionsCell}>
                <button className="btn btn-sm btn-ghost" onClick={() => setEditing(c)}>
                  편집
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`'${c.title}' 클래스를 삭제할까요? 되돌릴 수 없어요.`)) run(() => adminApi.deleteCourse(c), "삭제했어요");
                  }}
                >
                  삭제
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CourseEditor({
  initial,
  kits,
  isNew,
  onClose,
  onSave,
  busy,
  msg,
}: {
  initial: Course;
  kits: Kit[];
  isNew: boolean;
  onClose: () => void;
  onSave: (c: Course) => void;
  busy: boolean;
  msg: string;
}) {
  const [c, setC] = useState<Course>(initial);
  // 영상 상태는 업로드·확인이 끝난 뒤(나중에) 도착하므로 그 사이 편집을 덮어쓰지 않게 최신 상태 기준으로 바꾼다
  const setVideoStatus = (lessonId: string, v: Lesson["videoStatus"]) =>
    setC((cur) => ({ ...cur, sections: cur.sections.map((sec) => ({ ...sec, lessons: sec.lessons.map((x) => (x.id === lessonId ? { ...x, videoStatus: v } : x)) })) }));
  // DB 에 이미 있는 레슨 (영상은 저장된 레슨에만 올릴 수 있다)
  const [savedLessons] = useState(() => new Set(isNew ? [] : initial.sections.flatMap((s) => s.lessons.map((l) => l.id))));
  const set = (patch: Partial<Course>) => setC((v) => ({ ...v, ...patch }));
  const offline = c.type === "offline";

  const setSection = (i: number, patch: Partial<Section>) => set({ sections: c.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const setLesson = (si: number, li: number, patch: Partial<Lesson>) =>
    setSection(si, { lessons: c.sections[si].lessons.map((l, k) => (k === li ? { ...l, ...patch } : l)) });
  const moveIn = <T,>(arr: T[], i: number, d: number) => {
    const n = arr.slice();
    const [x] = n.splice(i, 1);
    n.splice(i + d, 0, x);
    return n;
  };
  const newLesson = (): Lesson =>
    offline
      ? { id: uid("l"), title: "새 회차", durationMin: 150, preview: false, schedule: { date: new Date().toISOString().slice(0, 10), start: "14:00", end: "16:30", place: c.place ?? "" } }
      : { id: uid("l"), title: "새 영상", durationMin: 10, preview: false };

  const save = () => onSave(c);

  return (
    <div className={styles.manager}>
      <div className={styles.managerHead}>
        <h2>{isNew ? "클래스 추가" : "클래스 편집"}</h2>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn btn-sm btn-ghost" onClick={onClose}>
            취소
          </button>
          <button className="btn btn-sm" onClick={save} disabled={busy}>
            {busy ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>
      {msg && (
        <p className={styles.errText} role="alert">
          {msg}
        </p>
      )}

      <div className={styles.form}>
        <div className={styles.cols}>
          <label className="field">
            <span>제목</span>
            <input className="input" value={c.title} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <label className="field">
            <span>주소(slug)</span>
            <input className="input" value={c.slug} onChange={(e) => set({ slug: e.target.value.replace(/[^a-z0-9-]/gi, "-").toLowerCase() })} />
          </label>
        </div>
        <label className="field">
          <span>부제</span>
          <input className="input" value={c.subtitle} onChange={(e) => set({ subtitle: e.target.value })} />
        </label>
        <label className="field">
          <span>소개</span>
          <textarea className="textarea" value={c.summary} onChange={(e) => set({ summary: e.target.value })} />
        </label>
        <div className={styles.cols3}>
          <label className="field">
            <span>유형</span>
            <select className="select" value={c.type} onChange={(e) => set({ type: e.target.value as Course["type"] })}>
              <option value="offline">오프라인 (화실)</option>
              <option value="online">온라인 (VOD)</option>
            </select>
          </label>
          <label className="field">
            <span>가격 (원)</span>
            <NumInput className="input" min={0} step={1000} value={c.price} onChange={(v) => set({ price: Math.max(0, Math.round(v)) })} />
          </label>
          <label className="field">
            <span>난이도</span>
            <select className="select" value={c.level} onChange={(e) => set({ level: e.target.value as Course["level"] })}>
              <option>입문</option>
              <option>초급</option>
              <option>중급</option>
            </select>
          </label>
        </div>
        {offline && (
          <div className={styles.cols}>
            <label className="field">
              <span>기본 장소</span>
              <input className="input" value={c.place ?? ""} onChange={(e) => set({ place: e.target.value })} />
            </label>
            <label className="field">
              <span>정원 (회차당)</span>
              <NumInput className="input" min={1} value={c.capacity ?? 6} onChange={(v) => set({ capacity: Math.max(1, Math.round(v)) })} />
            </label>
          </div>
        )}
        <ImageInput label="대표 이미지" folder="courses" value={c.thumbnail} onChange={(v) => set({ thumbnail: v })} />
        <ImageList label="이미지형 상세페이지" folder="courses" value={c.detailImages} onChange={(v) => set({ detailImages: v })} />

        <div className="field">
          <span>함께 판매할 DIY 키트</span>
          <div className={styles.checks}>
            {kits.map((k) => (
              <label key={k.id}>
                <input
                  type="checkbox"
                  checked={c.kitIds.includes(k.id)}
                  onChange={(e) => set({ kitIds: e.target.checked ? [...c.kitIds, k.id] : c.kitIds.filter((x) => x !== k.id) })}
                />
                {k.name}
              </label>
            ))}
          </div>
        </div>

        <div className="field">
          <span>{offline ? "회차 · 일정 (섹션 / 레슨)" : "커리큘럼 (섹션 / 레슨)"}</span>
          <div className={styles.sections}>
            {c.sections.map((sec, si) => (
              <div key={sec.id} className={styles.sectionBox}>
                <div className={styles.sectionHead}>
                  <input className="input" value={sec.title} onChange={(e) => setSection(si, { title: e.target.value })} />
                  <button type="button" onClick={() => set({ sections: moveIn(c.sections, si, -1) })} disabled={si === 0}>
                    ↑
                  </button>
                  <button type="button" onClick={() => set({ sections: moveIn(c.sections, si, 1) })} disabled={si === c.sections.length - 1}>
                    ↓
                  </button>
                  <button type="button" onClick={() => set({ sections: c.sections.filter((_, k) => k !== si) })}>
                    ✕
                  </button>
                </div>
                {sec.lessons.map((l, li) => (
                  <div key={l.id} className={styles.lessonRow}>
                    <input className="input" value={l.title} onChange={(e) => setLesson(si, li, { title: e.target.value })} placeholder="제목" />
                    <NumInput className="input" min={1} value={l.durationMin} onChange={(v) => setLesson(si, li, { durationMin: Math.max(1, Math.round(v)) })} title="분" />
                    {offline ? (
                      <>
                        <input className="input" type="date" value={l.schedule?.date ?? ""} onChange={(e) => setLesson(si, li, { schedule: { ...l.schedule!, date: e.target.value } })} />
                        <input className="input" type="time" value={l.schedule?.start ?? ""} onChange={(e) => setLesson(si, li, { schedule: { ...l.schedule!, start: e.target.value } })} />
                        <input className="input" type="time" value={l.schedule?.end ?? ""} onChange={(e) => setLesson(si, li, { schedule: { ...l.schedule!, end: e.target.value } })} />
                        <input className="input" value={l.schedule?.place ?? ""} onChange={(e) => setLesson(si, li, { schedule: { ...l.schedule!, place: e.target.value } })} placeholder="장소" />
                      </>
                    ) : (
                      <>
                        <LessonVideo lesson={l} courseSlug={c.slug} saved={savedLessons.has(l.id)} onStatus={(v) => setVideoStatus(l.id, v)} />
                        <label className={styles.inline}>
                          <input type="checkbox" checked={l.preview} onChange={(e) => setLesson(si, li, { preview: e.target.checked })} />
                          미리보기
                        </label>
                      </>
                    )}
                    <div className={styles.rowBtns}>
                      <button type="button" onClick={() => setSection(si, { lessons: moveIn(sec.lessons, li, -1) })} disabled={li === 0}>
                        ↑
                      </button>
                      <button type="button" onClick={() => setSection(si, { lessons: moveIn(sec.lessons, li, 1) })} disabled={li === sec.lessons.length - 1}>
                        ↓
                      </button>
                      <button type="button" onClick={() => setSection(si, { lessons: sec.lessons.filter((_, k) => k !== li) })}>
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSection(si, { lessons: [...sec.lessons, newLesson()] })}>
                  + {offline ? "회차" : "레슨"}
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => set({ sections: [...c.sections, { id: uid("s"), title: `섹션 ${c.sections.length + 1}`, lessons: [] }] })}>
              + 섹션
            </button>
          </div>
        </div>
        <label className={styles.inline}>
          <input type="checkbox" checked={c.published} onChange={(e) => set({ published: e.target.checked })} />
          공개
        </label>
      </div>
    </div>
  );
}
