-- ===========================================================================
-- 관리자: 클래스 저장 (클래스 + 섹션 + 레슨 + 함께 파는 키트를 한 번에, 전부 성공하거나 전부 취소)
--   * security invoker → 호출한 사람의 권한(RLS)으로 실행. 강사가 아니면 RLS 에서도 막히지만
--     오류 문구를 분명히 하려고 처음에 한 번 더 확인한다.
--   * p 는 화면의 Course 모양 그대로 (camelCase JSON)
-- ===========================================================================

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
        id, section_id, course_id, title, duration_min, preview, mux_playback_id,
        schedule_date, start_time, end_time, place, note, sort_order
      )
      values (
        v_les ->> 'id',
        v_sec ->> 'id',
        v_id,
        coalesce(v_les ->> 'title', ''),
        coalesce((v_les ->> 'durationMin')::integer, 0),
        coalesce((v_les ->> 'preview')::boolean, false),
        nullif(v_les ->> 'muxPlaybackId', ''),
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
        mux_playback_id = excluded.mux_playback_id,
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

  -- 화면에서 지운 레슨·섹션 정리 (레슨 진도는 함께 지워지고, 수강 등록의 회차 표시는 비워진다)
  delete from public.lessons where course_id = v_id and not (id = any (v_keep_lessons));
  delete from public.sections where course_id = v_id and not (id = any (v_keep_sections));

  -- 함께 파는 키트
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
