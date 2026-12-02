-- ===========================================================================
-- 로그아웃 아틀리에 · 3단계 기본 스키마
--   회원(profiles) · 클래스(courses/sections/lessons) · DIY 키트(kits)
--   수강생 갤러리(student_works/work_likes/work_comments)
--   주문·수강(orders/enrollments/lesson_progress) · 사이트 설정(site_settings)
--   전시실 작품(exhibition_artworks)
--
-- 권한 원칙
--   * 공개 데이터는 published 인 것만 anon 도 읽는다.
--   * 강사(profiles.role = 'instructor')만 콘텐츠를 쓴다.
--   * 주문·수강 등록은 클라이언트가 쓰지 못한다 → 결제 승인 서버 코드(service role)만.
--   * RLS 헬퍼는 API 에 노출되지 않는 private 스키마에 둔다.
--   * 새 프로젝트에는 기본 테이블 권한이 없을 수 있으므로 GRANT 를 모두 명시한다.
-- ===========================================================================


create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- 공통: updated_at 자동 갱신
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ── 회원 ───────────────────────────────────────────────────────────────────
create type public.user_role as enum ('student', 'instructor');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '수강생' check (char_length(name) between 1 and 30),
  avatar_url text,
  role public.user_role not null default 'student',
  provider text not null default 'kakao',
  created_at timestamptz not null default now()
);
comment on table public.profiles is '회원 프로필. auth.users 1:1, 가입 시 트리거로 생성. role 은 SQL(service role)로만 변경';

-- RLS 헬퍼 (security definer: profiles RLS 를 다시 타지 않게)
create or replace function private.is_instructor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'instructor'
  );
$$;

-- 가입 시 프로필 생성 (카카오 메타데이터: name / full_name / preferred_username / avatar_url / picture)
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  app jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, name, avatar_url, provider)
  values (
    new.id,
    left(coalesce(
      nullif(trim(meta ->> 'name'), ''),
      nullif(trim(meta ->> 'full_name'), ''),
      nullif(trim(meta ->> 'preferred_username'), ''),
      nullif(trim(meta ->> 'user_name'), ''),
      '수강생'
    ), 30),
    coalesce(nullif(meta ->> 'avatar_url', ''), nullif(meta ->> 'picture', '')),
    coalesce(nullif(app ->> 'provider', ''), 'kakao')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ── 클래스 ──────────────────────────────────────────────────────────────────
create type public.course_type as enum ('online', 'offline');

create table public.courses (
  id text primary key default gen_random_uuid()::text,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  type public.course_type not null,
  title text not null check (char_length(title) between 1 and 100),
  subtitle text not null default '',
  summary text not null default '',
  price integer not null check (price >= 0),
  thumbnail text not null default '',
  detail_images text[] not null default '{}',
  level text not null default '입문' check (level in ('입문', '초급', '중급')),
  capacity integer check (capacity is null or capacity > 0),
  place text,
  published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.sections (
  id text primary key default gen_random_uuid()::text,
  course_id text not null references public.courses (id) on delete cascade,
  title text not null,
  sort_order integer not null default 0
);
create index sections_course_idx on public.sections (course_id, sort_order);

create table public.lessons (
  id text primary key default gen_random_uuid()::text,
  section_id text not null references public.sections (id) on delete cascade,
  -- RLS·조회 편의를 위한 비정규화 (section 의 course 와 항상 같음, 트리거로 보장)
  course_id text not null references public.courses (id) on delete cascade,
  title text not null,
  duration_min integer not null default 0 check (duration_min >= 0),
  preview boolean not null default false,
  -- 온라인: Mux (3-4 단계에서 업로드로 채움)
  mux_playback_id text,
  -- 오프라인 회차
  schedule_date date,
  start_time time,
  end_time time,
  place text,
  note text,
  sort_order integer not null default 0
);
create index lessons_section_idx on public.lessons (section_id, sort_order);
create index lessons_course_idx on public.lessons (course_id);

create or replace function private.lesson_course_from_section()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select s.course_id into new.course_id from public.sections s where s.id = new.section_id;
  return new;
end;
$$;
create trigger lessons_course_sync
  before insert or update of section_id on public.lessons
  for each row execute function private.lesson_course_from_section();

create trigger courses_touch before update on public.courses
  for each row execute function private.touch_updated_at();

-- ── DIY 키트 ────────────────────────────────────────────────────────────────
create table public.kits (
  id text primary key default gen_random_uuid()::text,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 100),
  price integer not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  thumbnail text not null default '',
  detail_images text[] not null default '{}',
  description text not null default '',
  contents text[] not null default '{}',
  published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger kits_touch before update on public.kits
  for each row execute function private.touch_updated_at();

-- 강의에 쓰는 키트 (강의 상세에서 함께 보여줌)
create table public.course_kits (
  course_id text not null references public.courses (id) on delete cascade,
  kit_id text not null references public.kits (id) on delete cascade,
  sort_order integer not null default 0,
  primary key (course_id, kit_id)
);

-- ── 수강생 갤러리 ───────────────────────────────────────────────────────────
create table public.student_works (
  id text primary key default gen_random_uuid()::text,
  image text not null,
  title text not null check (char_length(title) between 1 and 100),
  student_name text not null default '',
  course_title text not null default '',
  caption text not null default '',
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index student_works_created_idx on public.student_works (created_at desc);

create table public.work_likes (
  work_id text not null references public.student_works (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (work_id, user_id)
);
create index work_likes_user_idx on public.work_likes (user_id);

create table public.work_comments (
  id uuid primary key default gen_random_uuid(),
  work_id text not null references public.student_works (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index work_comments_work_idx on public.work_comments (work_id, created_at);
create index work_comments_user_idx on public.work_comments (user_id);

create or replace function private.is_published_work(p_work_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.student_works where id = p_work_id and published);
$$;

-- ── 주문 · 수강 ─────────────────────────────────────────────────────────────
create type public.order_status as enum ('ready', 'paid', 'canceled', 'failed');

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  -- 토스페이먼츠 orderId (6~64자, 영문·숫자·-·_)
  order_no text not null unique check (order_no ~ '^[A-Za-z0-9_-]{6,64}$'),
  user_id uuid not null references public.profiles (id) on delete restrict,
  -- 주문 시점 스냅샷: [{kind, id, title, unitPrice, qty, scheduleId?}]
  items jsonb not null,
  amount integer not null check (amount >= 0),
  status public.order_status not null default 'ready',
  payment_key text unique,
  method text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_user_idx on public.orders (user_id, created_at desc);
create trigger orders_touch before update on public.orders
  for each row execute function private.touch_updated_at();

create table public.enrollments (
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_id text not null references public.courses (id) on delete restrict,
  -- 오프라인: 선택한 회차(레슨). 없으면 전체 과정
  lesson_id text references public.lessons (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, course_id)
);
create index enrollments_course_idx on public.enrollments (course_id);

create or replace function private.is_enrolled(p_course_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.enrollments
    where user_id = (select auth.uid()) and course_id = p_course_id
  );
$$;

create table public.lesson_progress (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  lesson_id text not null references public.lessons (id) on delete cascade,
  done boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create trigger lesson_progress_touch before update on public.lesson_progress
  for each row execute function private.touch_updated_at();

create or replace function private.can_track_lesson(p_lesson_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.lessons l
    join public.enrollments e on e.course_id = l.course_id
    where l.id = p_lesson_id and e.user_id = (select auth.uid())
  );
$$;

-- ── 사이트 설정 · 전시 작품 ─────────────────────────────────────────────────
-- key: 'scene.hero' · 'scene.gallery' · 'presets.hero' · 'presets.gallery' 등
create table public.site_settings (
  key text primary key check (key ~ '^[a-z0-9_.-]{1,64}$'),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
create trigger site_settings_touch before update on public.site_settings
  for each row execute function private.touch_updated_at();

create table public.exhibition_artworks (
  id text primary key,
  position smallint not null unique check (position between 1 and 9),
  title text not null,
  year integer not null,
  medium text not null default '',
  width_cm numeric(6, 1) not null check (width_cm > 0),
  height_cm numeric(6, 1) not null check (height_cm > 0),
  image text not null,
  note text not null default '',
  updated_at timestamptz not null default now()
);
create trigger exhibition_artworks_touch before update on public.exhibition_artworks
  for each row execute function private.touch_updated_at();

-- ===========================================================================
-- RLS
-- ===========================================================================
alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.sections enable row level security;
alter table public.lessons enable row level security;
alter table public.kits enable row level security;
alter table public.course_kits enable row level security;
alter table public.student_works enable row level security;
alter table public.work_likes enable row level security;
alter table public.work_comments enable row level security;
alter table public.orders enable row level security;
alter table public.enrollments enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.site_settings enable row level security;
alter table public.exhibition_artworks enable row level security;

-- profiles: 이름·아바타는 댓글 등에 공개. 본인은 이름·아바타만 수정
create policy "profiles: 누구나 조회" on public.profiles
  for select to anon, authenticated using (true);
create policy "profiles: 본인 수정" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- courses / sections / lessons / kits / course_kits: 공개분은 누구나, 강사는 전부
create policy "courses: 공개 조회" on public.courses
  for select to anon, authenticated using (published or (select private.is_instructor()));
create policy "courses: 강사 쓰기" on public.courses
  for all to authenticated
  using ((select private.is_instructor())) with check ((select private.is_instructor()));

create policy "sections: 공개 조회" on public.sections
  for select to anon, authenticated using (
    exists (select 1 from public.courses c where c.id = course_id and c.published)
    or (select private.is_instructor())
  );
create policy "sections: 강사 쓰기" on public.sections
  for all to authenticated
  using ((select private.is_instructor())) with check ((select private.is_instructor()));

create policy "lessons: 공개 조회" on public.lessons
  for select to anon, authenticated using (
    exists (select 1 from public.courses c where c.id = course_id and c.published)
    or (select private.is_instructor())
  );
create policy "lessons: 강사 쓰기" on public.lessons
  for all to authenticated
  using ((select private.is_instructor())) with check ((select private.is_instructor()));

create policy "kits: 공개 조회" on public.kits
  for select to anon, authenticated using (published or (select private.is_instructor()));
create policy "kits: 강사 쓰기" on public.kits
  for all to authenticated
  using ((select private.is_instructor())) with check ((select private.is_instructor()));

create policy "course_kits: 누구나 조회" on public.course_kits
  for select to anon, authenticated using (true);
create policy "course_kits: 강사 쓰기" on public.course_kits
  for all to authenticated
  using ((select private.is_instructor())) with check ((select private.is_instructor()));

-- 수강생 갤러리
create policy "student_works: 공개 조회" on public.student_works
  for select to anon, authenticated using (published or (select private.is_instructor()));
create policy "student_works: 강사 쓰기" on public.student_works
  for all to authenticated
  using ((select private.is_instructor())) with check ((select private.is_instructor()));

create policy "work_likes: 누구나 조회" on public.work_likes
  for select to anon, authenticated using (true);
create policy "work_likes: 본인 좋아요" on public.work_likes
  for insert to authenticated
  with check ((select auth.uid()) = user_id and private.is_published_work(work_id));
create policy "work_likes: 본인 취소" on public.work_likes
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "work_comments: 공개 작품 조회" on public.work_comments
  for select to anon, authenticated
  using (private.is_published_work(work_id) or (select private.is_instructor()));
create policy "work_comments: 로그인 사용자 작성" on public.work_comments
  for insert to authenticated
  with check ((select auth.uid()) = user_id and private.is_published_work(work_id));
create policy "work_comments: 본인·강사 삭제" on public.work_comments
  for delete to authenticated
  using ((select auth.uid()) = user_id or (select private.is_instructor()));

-- 주문·수강: 조회만 (쓰기는 결제 승인 서버 코드가 service role 로)
create policy "orders: 본인·강사 조회" on public.orders
  for select to authenticated
  using ((select auth.uid()) = user_id or (select private.is_instructor()));

create policy "enrollments: 본인·강사 조회" on public.enrollments
  for select to authenticated
  using ((select auth.uid()) = user_id or (select private.is_instructor()));

create policy "lesson_progress: 본인 조회" on public.lesson_progress
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "lesson_progress: 수강생 기록" on public.lesson_progress
  for insert to authenticated
  with check ((select auth.uid()) = user_id and private.can_track_lesson(lesson_id));
create policy "lesson_progress: 수강생 수정" on public.lesson_progress
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and private.can_track_lesson(lesson_id));
create policy "lesson_progress: 본인 삭제" on public.lesson_progress
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 사이트 설정 · 전시 작품: 누구나 조회, 강사만 쓰기
create policy "site_settings: 누구나 조회" on public.site_settings
  for select to anon, authenticated using (true);
create policy "site_settings: 강사 쓰기" on public.site_settings
  for all to authenticated
  using ((select private.is_instructor())) with check ((select private.is_instructor()));

create policy "exhibition_artworks: 누구나 조회" on public.exhibition_artworks
  for select to anon, authenticated using (true);
create policy "exhibition_artworks: 강사 쓰기" on public.exhibition_artworks
  for all to authenticated
  using ((select private.is_instructor())) with check ((select private.is_instructor()));

-- ===========================================================================
-- 테이블 권한 (행 범위는 위 RLS 가 정한다)
-- ===========================================================================
revoke all on all tables in schema public from anon, authenticated;

grant select on
  public.profiles, public.courses, public.sections, public.lessons, public.kits,
  public.course_kits, public.student_works, public.work_likes, public.work_comments,
  public.site_settings, public.exhibition_artworks
to anon, authenticated;

-- profiles: 이름·아바타만 수정 가능 (role 은 막음)
grant update (name, avatar_url) on public.profiles to authenticated;

-- 강사 콘텐츠 쓰기 (RLS 가 강사만 통과시킴)
grant insert, update, delete on
  public.courses, public.sections, public.lessons, public.kits, public.course_kits,
  public.student_works, public.site_settings, public.exhibition_artworks
to authenticated;

-- 회원 활동
grant insert, delete on public.work_likes to authenticated;
grant insert, delete on public.work_comments to authenticated;
grant select, insert, update, delete on public.lesson_progress to authenticated;
grant select on public.orders, public.enrollments to authenticated;

-- service role (결제 승인·웹훅 서버 코드)
grant select, insert, update, delete on all tables in schema public to service_role;

-- RLS 헬퍼 실행 권한
grant execute on function
  private.is_instructor(), private.is_enrolled(text), private.is_published_work(text),
  private.can_track_lesson(text)
to anon, authenticated, service_role;
