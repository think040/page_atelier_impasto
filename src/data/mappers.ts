// DB 행 → 화면 타입 변환 (서버 공개 페이지 · 브라우저 관리자 화면 공용)
import type { Course, Kit, Lesson, StudentWork } from "./types";
import type { Artwork } from "@/scene/artworks";

// ── 행 → 화면 타입 ──
export type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const hhmm = (v: unknown) => (typeof v === "string" ? v.slice(0, 5) : "");
const bySort = (a: Row, b: Row) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);

function toLesson(l: Row): Lesson {
  return {
    id: str(l.id),
    title: str(l.title),
    durationMin: Number(l.duration_min ?? 0),
    preview: Boolean(l.preview),
    videoStatus: (["none", "waiting", "processing", "ready", "errored"].includes(str(l.video_status)) ? l.video_status : "none") as Lesson["videoStatus"],
    schedule: l.schedule_date
      ? { date: str(l.schedule_date), start: hhmm(l.start_time), end: hhmm(l.end_time), place: str(l.place) }
      : undefined,
    note: (l.note as string | null) ?? undefined,
  };
}

export function toCourse(c: Row): Course {
  const sections = ((c.sections as Row[] | null) ?? []).slice().sort(bySort);
  const kits = ((c.course_kits as Row[] | null) ?? []).slice().sort(bySort);
  return {
    id: str(c.id),
    slug: str(c.slug),
    type: c.type === "online" ? "online" : "offline",
    title: str(c.title),
    subtitle: str(c.subtitle),
    summary: str(c.summary),
    price: Number(c.price ?? 0),
    thumbnail: str(c.thumbnail),
    detailImages: (c.detail_images as string[] | null) ?? [],
    level: (["입문", "초급", "중급"].includes(str(c.level)) ? c.level : "입문") as Course["level"],
    capacity: (c.capacity as number | null) ?? undefined,
    place: (c.place as string | null) ?? undefined,
    accessDays: (c.access_days as number | null) ?? undefined,
    kitIds: kits.map((k) => str(k.kit_id)),
    sections: sections.map((s) => ({
      id: str(s.id),
      title: str(s.title),
      lessons: ((s.lessons as Row[] | null) ?? []).slice().sort(bySort).map(toLesson),
    })),
    published: Boolean(c.published),
    createdAt: str(c.created_at),
    updatedAt: str(c.updated_at) || undefined,
  };
}

export function toKit(k: Row): Kit {
  return {
    id: str(k.id),
    slug: str(k.slug),
    name: str(k.name),
    price: Number(k.price ?? 0),
    stock: Number(k.stock ?? 0),
    thumbnail: str(k.thumbnail),
    detailImages: (k.detail_images as string[] | null) ?? [],
    description: str(k.description),
    contents: (k.contents as string[] | null) ?? [],
    published: Boolean(k.published),
    updatedAt: str(k.updated_at) || undefined,
  };
}

export const COURSE_SELECT =
  "id, slug, type, title, subtitle, summary, price, thumbnail, detail_images, level, capacity, place, access_days, published, sort_order, created_at, updated_at," +
  " sections(id, title, sort_order, lessons(id, title, duration_min, preview, video_status, schedule_date, start_time, end_time, place, note, sort_order))," +
  " course_kits(kit_id, sort_order)";

export const KIT_SELECT =
  "id, slug, name, price, stock, thumbnail, detail_images, description, contents, published, sort_order, updated_at";

export const WORK_SELECT =
  "id, image, title, student_name, course_title, caption, published, created_at," +
  " work_likes(count)," +
  " work_comments(id, user_id, body, created_at, profiles(name))";

/** 수강생 작품 (좋아요 수 + 댓글). likedBy 는 사용자마다 달라 비워 둔다 */
export function toWork(w: Row): StudentWork {
  const likes = (w.work_likes as { count: number }[] | null)?.[0]?.count ?? 0;
  const comments = ((w.work_comments as Row[] | null) ?? [])
    .map((c) => ({
      id: str(c.id),
      userId: str(c.user_id),
      userName: str((c.profiles as Row | null)?.name) || "수강생",
      body: str(c.body),
      createdAt: str(c.created_at),
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return {
    id: str(w.id),
    image: str(w.image),
    title: str(w.title),
    studentName: str(w.student_name),
    courseTitle: str(w.course_title),
    caption: str(w.caption),
    likes,
    likedBy: [],
    comments,
    published: Boolean(w.published),
    createdAt: str(w.created_at).slice(0, 10),
  };
}

export const ARTWORK_SELECT = "id, position, title, year, medium, width_cm, height_cm, image, note";

export function toArtwork(a: Row): Artwork {
  return {
    id: str(a.id),
    title: str(a.title),
    year: Number(a.year),
    medium: str(a.medium),
    widthCm: Number(a.width_cm),
    heightCm: Number(a.height_cm),
    image: str(a.image),
    note: str(a.note),
  };
}
