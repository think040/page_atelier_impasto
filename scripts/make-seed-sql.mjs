// 1단계 샘플 데이터(src/data/seed.ts, src/scene/artworks.ts) → supabase/seed.sql
// 실행: npm run db:seed-sql   (Node 22.18+ 의 TypeScript 타입 제거 기능으로 .ts 를 바로 읽는다)
// 결과 SQL 은 Supabase SQL Editor 에 붙여 넣거나 `npx supabase db query --remote -f supabase/seed.sql` 로 실행.
// 다시 실행해도 안전하다(같은 id 는 덮어씀). 회원 활동(좋아요·댓글·주문)은 실제 회원이 필요해서 넣지 않는다.

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const { SEED_COURSES, SEED_KITS, SEED_WORKS } = await import(new URL("src/data/seed.ts", root).href);
const { DEFAULT_ARTWORKS } = await import(new URL("src/scene/artworks.ts", root).href);

const q = (v) => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  return `'${String(v).replaceAll("'", "''")}'`;
};
const arr = (a) => (a?.length ? `array[${a.map(q).join(", ")}]::text[]` : "'{}'::text[]");
const values = (rows) => rows.map((r) => `  (${r.join(", ")})`).join(",\n");

const out = [];
out.push("-- 자동 생성 파일: scripts/make-seed-sql.mjs (직접 고치지 말 것)");
out.push("begin;");

// courses
out.push(`insert into public.courses (id, slug, type, title, subtitle, summary, price, thumbnail, detail_images, level, capacity, place, access_days, published, sort_order, created_at) values
${values(
  SEED_COURSES.map((c, i) => [
    q(c.id), q(c.slug), q(c.type), q(c.title), q(c.subtitle), q(c.summary), q(c.price), q(c.thumbnail),
    arr(c.detailImages), q(c.level), q(c.capacity), q(c.place), q(c.accessDays), q(c.published), q(i), q(c.createdAt),
  ]),
)}
on conflict (id) do update set slug = excluded.slug, type = excluded.type, title = excluded.title,
  subtitle = excluded.subtitle, summary = excluded.summary, price = excluded.price, thumbnail = excluded.thumbnail,
  detail_images = excluded.detail_images, level = excluded.level, capacity = excluded.capacity,
  place = excluded.place, access_days = excluded.access_days, published = excluded.published, sort_order = excluded.sort_order;`);

// sections · lessons
const sections = [];
const lessons = [];
for (const c of SEED_COURSES) {
  c.sections.forEach((s, si) => {
    sections.push([q(s.id), q(c.id), q(s.title), q(si)]);
    s.lessons.forEach((l, li) => {
      const sc = l.schedule;
      lessons.push([
        q(l.id), q(s.id), q(c.id), q(l.title), q(l.durationMin), q(l.preview), q(l.muxPlaybackId),
        sc ? `${q(sc.date)}::date` : "null", sc ? `${q(sc.start)}::time` : "null", sc ? `${q(sc.end)}::time` : "null",
        q(sc?.place), q(l.note), q(li),
      ]);
    });
  });
}
out.push(`insert into public.sections (id, course_id, title, sort_order) values
${values(sections)}
on conflict (id) do update set course_id = excluded.course_id, title = excluded.title, sort_order = excluded.sort_order;`);
out.push(`insert into public.lessons (id, section_id, course_id, title, duration_min, preview, mux_playback_id, schedule_date, start_time, end_time, place, note, sort_order) values
${values(lessons)}
on conflict (id) do update set section_id = excluded.section_id, title = excluded.title,
  duration_min = excluded.duration_min, preview = excluded.preview, schedule_date = excluded.schedule_date,
  start_time = excluded.start_time, end_time = excluded.end_time, place = excluded.place, note = excluded.note,
  sort_order = excluded.sort_order;`);

// kits
out.push(`insert into public.kits (id, slug, name, price, stock, thumbnail, detail_images, description, contents, published, sort_order) values
${values(
  SEED_KITS.map((k, i) => [
    q(k.id), q(k.slug), q(k.name), q(k.price), q(k.stock), q(k.thumbnail), arr(k.detailImages),
    q(k.description), arr(k.contents), q(k.published), q(i),
  ]),
)}
on conflict (id) do update set slug = excluded.slug, name = excluded.name, price = excluded.price,
  stock = excluded.stock, thumbnail = excluded.thumbnail, detail_images = excluded.detail_images,
  description = excluded.description, contents = excluded.contents, published = excluded.published,
  sort_order = excluded.sort_order;`);

// course_kits
const links = SEED_COURSES.flatMap((c) => c.kitIds.map((k, i) => [q(c.id), q(k), q(i)]));
if (links.length) {
  out.push(`insert into public.course_kits (course_id, kit_id, sort_order) values
${values(links)}
on conflict (course_id, kit_id) do update set sort_order = excluded.sort_order;`);
}

// student_works
out.push(`insert into public.student_works (id, image, title, student_name, course_title, caption, published, created_at) values
${values(
  SEED_WORKS.map((w) => [
    q(w.id), q(w.image), q(w.title), q(w.studentName), q(w.courseTitle), q(w.caption), q(w.published), q(w.createdAt),
  ]),
)}
on conflict (id) do update set image = excluded.image, title = excluded.title, student_name = excluded.student_name,
  course_title = excluded.course_title, caption = excluded.caption, published = excluded.published;`);

// exhibition_artworks
out.push(`insert into public.exhibition_artworks (id, position, title, year, medium, width_cm, height_cm, image, note) values
${values(
  DEFAULT_ARTWORKS.map((a, i) => [
    q(a.id), q(i + 1), q(a.title), q(a.year), q(a.medium), q(a.widthCm), q(a.heightCm), q(a.image), q(a.note),
  ]),
)}
on conflict (id) do update set position = excluded.position, title = excluded.title, year = excluded.year,
  medium = excluded.medium, width_cm = excluded.width_cm, height_cm = excluded.height_cm,
  image = excluded.image, note = excluded.note;`);

out.push("commit;");

const target = fileURLToPath(new URL("supabase/seed.sql", root));
writeFileSync(target, out.join("\n\n") + "\n");
console.log(`seed.sql: 강의 ${SEED_COURSES.length} · 섹션 ${sections.length} · 레슨 ${lessons.length} · 키트 ${SEED_KITS.length} · 수강생 작품 ${SEED_WORKS.length} · 전시 작품 ${DEFAULT_ARTWORKS.length}`);
