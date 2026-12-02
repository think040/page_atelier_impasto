-- ===========================================================================
-- 3-4 · Mux 동영상
--   * 레슨에 Mux 업로드·asset 식별자와 영상 상태를 둔다.
--   * Mux 식별자(mux_upload_id · mux_asset_id · mux_playback_id)는 서버(service role)만 읽고 쓴다.
--     → 브라우저(anon/authenticated)에는 열 단위로 SELECT·INSERT·UPDATE 권한을 주지 않는다.
--     재생은 서버가 시청 권한을 확인한 뒤 서명 토큰과 함께 playback id 를 넘겨준다.
--   * 영상 상태(video_status)는 공개 (강의 상세의 "준비 중" 표시용)
-- ===========================================================================

alter table public.lessons
  add column if not exists mux_upload_id text unique,
  add column if not exists mux_asset_id text unique,
  add column if not exists video_status text not null default 'none'
    check (video_status in ('none', 'waiting', 'processing', 'ready', 'errored')),
  add column if not exists video_updated_at timestamptz;

comment on column public.lessons.video_status is
  'none: 영상 없음 · waiting: 업로드 주소 발급(업로드 대기) · processing: Mux 처리 중 · ready: 재생 가능 · errored: 실패';

-- ── 열 단위 권한 ──
revoke select, insert, update on public.lessons from anon, authenticated;

grant select (
  id, section_id, course_id, title, duration_min, preview,
  schedule_date, start_time, end_time, place, note, sort_order, video_status
) on public.lessons to anon, authenticated;

-- 강사 편집(RLS 가 강사만 통과) — Mux 열·영상 상태는 제외
grant insert (
  id, section_id, course_id, title, duration_min, preview,
  schedule_date, start_time, end_time, place, note, sort_order
) on public.lessons to authenticated;
grant update (
  id, section_id, course_id, title, duration_min, preview,
  schedule_date, start_time, end_time, place, note, sort_order
) on public.lessons to authenticated;

-- ── 클래스 저장 함수: Mux 열을 건드리지 않게 다시 정의 ──
-- (예전 정의는 화면이 보낸 muxPlaybackId 로 덮어써서, 영상이 연결된 레슨을 저장하면 연결이 지워질 수 있었다)
create or replace function public.admin_save_course(p jsonb)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id text := nullif(p ->> 'id', '');
  v_sec jsonb;
  v_les jsonb;
  v_si integer := 0;
  v_li integer;
  v_keep_sections text[] := '{}';
  v_keep_lessons text[] := '{}';
  v_kits text[];
begin
  if not private.is_instructor() then
    raise exception '강사만 저장할 수 있어요' using errcode = '42501';
  end if;
  if v_id is null then
    raise exception 'id 가 없습니다' using errcode = '22023';
  end if;

  insert into public.courses as c (
    id, slug, type, title, subtitle, summary, price, thumbnail, detail_images,
    level, capacity, place, published, sort_order
  )
  values (
    v_id,
    p ->> 'slug',
    (p ->> 'type')::public.course_type,
    p ->> 'title',
    coalesce(p ->> 'subtitle', ''),
    coalesce(p ->> 'summary', ''),
    (p ->> 'price')::integer,
    coalesce(p ->> 'thumbnail', ''),
    coalesce(array(select jsonb_array_elements_text(p -> 'detailImages')), '{}'),
    coalesce(nullif(p ->> 'level', ''), '입문'),
    nullif(p ->> 'capacity', '')::integer,
    nullif(p ->> 'place', ''),
    coalesce((p ->> 'published')::boolean, false),
    coalesce((select max(sort_order) + 1 from public.courses), 0)
  )
  on conflict (id) do update set
    slug = excluded.slug,
    type = excluded.type,
    title = excluded.title,
    subtitle = excluded.subtitle,
    summary = excluded.summary,
    price = excluded.price,
    thumbnail = excluded.thumbnail,
    detail_images = excluded.detail_images,
    level = excluded.level,
    capacity = excluded.capacity,
    place = excluded.place,
    published = excluded.published;

  for v_sec in select value from jsonb_array_elements(coalesce(p -> 'sections', '[]'::jsonb)) loop
    insert into public.sections (id, course_id, title, sort_order)
    values (v_sec ->> 'id', v_id, coalesce(v_sec ->> 'title', ''), v_si)
    on conflict (id) do update set course_id = excluded.course_id, title = excluded.title, sort_order = excluded.sort_order;
    v_keep_sections := v_keep_sections || (v_sec ->> 'id');

    v_li := 0;
    for v_les in select value from jsonb_array_elements(coalesce(v_sec -> 'lessons', '[]'::jsonb)) loop
      insert into public.lessons (
        id, section_id, course_id, title, duration_min, preview,
        schedule_date, start_time, end_time, place, note, sort_order
      )
      values (
        v_les ->> 'id',
        v_sec ->> 'id',
        v_id,
        coalesce(v_les ->> 'title', ''),
        coalesce((v_les ->> 'durationMin')::integer, 0),
        coalesce((v_les ->> 'preview')::boolean, false),
        nullif(v_les -> 'schedule' ->> 'date', '')::date,
        nullif(v_les -> 'schedule' ->> 'start', '')::time,
        nullif(v_les -> 'schedule' ->> 'end', '')::time,
        nullif(v_les -> 'schedule' ->> 'place', ''),
        nullif(v_les ->> 'note', ''),
        v_li
      )
      on conflict (id) do update set
        section_id = excluded.section_id,
        title = excluded.title,
        duration_min = excluded.duration_min,
        preview = excluded.preview,
        schedule_date = excluded.schedule_date,
        start_time = excluded.start_time,
        end_time = excluded.end_time,
        place = excluded.place,
        note = excluded.note,
        sort_order = excluded.sort_order;
      v_keep_lessons := v_keep_lessons || (v_les ->> 'id');
      v_li := v_li + 1;
    end loop;
    v_si := v_si + 1;
  end loop;

  delete from public.lessons where course_id = v_id and not (id = any (v_keep_lessons));
  delete from public.sections where course_id = v_id and not (id = any (v_keep_sections));

  v_kits := coalesce(array(select jsonb_array_elements_text(p -> 'kitIds')), '{}');
  delete from public.course_kits where course_id = v_id and not (kit_id = any (v_kits));
  insert into public.course_kits (course_id, kit_id, sort_order)
  select v_id, k.kit_id, k.ord - 1
  from unnest(v_kits) with ordinality as k (kit_id, ord)
  on conflict (course_id, kit_id) do update set sort_order = excluded.sort_order;

  return v_id;
end;
$$;

revoke execute on function public.admin_save_course(jsonb) from public, anon;
grant execute on function public.admin_save_course(jsonb) to authenticated;
