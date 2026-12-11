-- ===========================================================================
-- 회원관리 · 수강 기간 · 직접 환불 (2026-12-11, 6장 39번)
--   1. 회원 최근 접속(profiles.last_seen_at) — 본인만 기록, 관리자(서버 service role)만 읽음
--   2. 온라인 클래스 수강 기간(courses.access_days) · 수강 만료(enrollments.expires_at) · 관리자 수강권 부여
--   3. 주문 보관: 회원을 지워도 주문은 남긴다(user_id → null, 주문자 이름 스냅샷 buyer_name)
--   4. 결제 완료 함수: 지난 회차 거절 + 온라인 만료일 기록 + 만료된 수강은 다시 결제 가능
--   5. 환불 함수: 환불 방식 기록(toss | manual)
--   6. 오프라인 신청 인원(숫자만 공개)
-- 모두 기존 코드와 호환(추가만) — 배포 전 코드가 돌아가는 중에 실행해도 된다.
-- ===========================================================================

-- 1. 최근 접속 ---------------------------------------------------------------
alter table public.profiles add column if not exists last_seen_at timestamptz;

-- 공개 조회(댓글 이름 등)는 필요한 열만 — 최근 접속 시각은 공개하지 않는다
revoke select on public.profiles from anon, authenticated;
grant select (id, name, avatar_url, role, provider, created_at) on public.profiles to anon, authenticated;

-- 로그인한 본인이 호출. 10분 안에 다시 부르면 쓰지 않는다(쓰기 부하 줄이기 — 화면 쪽도 쿠키로 하루 몇 번만 부름)
create or replace function public.touch_last_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles
  set last_seen_at = now()
  where id = (select auth.uid())
    and (last_seen_at is null or last_seen_at < now() - interval '10 minutes');
$$;
revoke all on function public.touch_last_seen() from public, anon;
grant execute on function public.touch_last_seen() to authenticated, service_role;

-- 2. 수강 기간 ---------------------------------------------------------------
alter table public.courses
  add column if not exists access_days integer check (access_days is null or access_days between 1 and 3650);
comment on column public.courses.access_days is '온라인 수강 기간(일). null = 제한 없음. 결제·수강권 부여 시점부터 계산';
-- 상세 페이지에 「결제일부터 1년」으로 안내해 왔으므로 기존 온라인 클래스는 365일 (기존 수강생은 아래처럼 제한 없음)
update public.courses set access_days = 365 where type = 'online' and access_days is null;

alter table public.enrollments
  add column if not exists expires_at timestamptz,
  add column if not exists source text not null default 'order' check (source in ('order', 'admin')),
  add column if not exists note text check (note is null or char_length(note) <= 200);
comment on column public.enrollments.expires_at is '수강 만료 시각. null = 제한 없음 (이 마이그레이션 전 수강 등록 포함)';
comment on column public.enrollments.source is 'order = 결제, admin = 관리자가 부여';

-- 만료된 수강은 수강 중이 아니다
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
      and (expires_at is null or expires_at > now())
  );
$$;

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
      and (e.expires_at is null or e.expires_at > now())
  );
$$;

-- 3. 주문 보관 ---------------------------------------------------------------
alter table public.orders
  add column if not exists buyer_name text not null default '',
  add column if not exists refund_method text check (refund_method is null or refund_method in ('toss', 'manual'));
comment on column public.orders.buyer_name is '주문 시점 주문자 이름 (회원을 지워도 남음)';
comment on column public.orders.refund_method is '환불 방식: toss = 토스 결제 취소, manual = 관리자 직접 환불(토스 결제는 그대로)';

update public.orders o set buyer_name = p.name
from public.profiles p
where p.id = o.user_id and o.buyer_name = '';
-- 지금까지의 환불은 모두 토스 취소 (cancel_order_payment 만 cancel_reason 을 채움)
update public.orders set refund_method = 'toss'
where status = 'canceled' and cancel_reason is not null and refund_method is null;

create or replace function private.order_buyer_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.buyer_name, '') = '' and new.user_id is not null then
    select p.name into new.buyer_name from public.profiles p where p.id = new.user_id;
    new.buyer_name := coalesce(new.buyer_name, '');
  end if;
  return new;
end;
$$;
revoke execute on function private.order_buyer_name() from public, anon, authenticated;
drop trigger if exists orders_buyer_name on public.orders;
create trigger orders_buyer_name before insert on public.orders
  for each row execute function private.order_buyer_name();

-- 회원을 지우면 주문은 남고 회원 연결만 끊긴다 (전자상거래 거래 기록 보관)
alter table public.orders alter column user_id drop not null;
alter table public.orders drop constraint if exists orders_user_id_fkey;
alter table public.orders
  add constraint orders_user_id_fkey foreign key (user_id) references public.profiles (id) on delete set null;

-- 4. 결제 완료 ---------------------------------------------------------------
create or replace function public.complete_order_payment(
  p_order_no text,
  p_payment_key text,
  p_method text,
  p_paid_at timestamptz
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item jsonb;
  v_course public.courses%rowtype;
  v_lesson text;
  v_taken integer;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_paid timestamptz := coalesce(p_paid_at, now());
  v_expires timestamptz;
begin
  select * into v_order from public.orders where order_no = p_order_no for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_order.status = 'paid' then
    if v_order.payment_key = p_payment_key then
      return;
    end if;
    raise exception 'ALREADY_PAID' using errcode = '23505';
  end if;
  if v_order.status <> 'ready' then
    raise exception 'ORDER_NOT_READY' using errcode = '22023';
  end if;
  if v_order.user_id is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;

  for v_item in select value from jsonb_array_elements(v_order.items) loop
    if v_item ->> 'kind' = 'course' then
      select * into v_course from public.courses where id = v_item ->> 'id' for update;
      if not found then
        raise exception 'COURSE_NOT_FOUND' using errcode = 'P0002';
      end if;
      v_lesson := nullif(v_item ->> 'scheduleId', '');

      if v_course.type = 'offline' then
        -- 지난 회차(고른 회차가 지났거나, 회차 없이 신청했는데 모든 회차가 지남)는 받지 않는다
        if v_lesson is not null then
          if exists (select 1 from public.lessons l where l.id = v_lesson and l.schedule_date < v_today) then
            raise exception 'SESSION_ENDED' using errcode = 'P0001';
          end if;
        elsif exists (select 1 from public.lessons l where l.course_id = v_course.id and l.schedule_date is not null)
          and not exists (select 1 from public.lessons l where l.course_id = v_course.id and l.schedule_date >= v_today) then
          raise exception 'SESSION_ENDED' using errcode = 'P0001';
        end if;

        -- 정원 (회차를 고른 경우 회차별, 아니면 클래스 전체)
        if v_course.capacity is not null then
          select count(*) into v_taken from public.enrollments e
          where e.course_id = v_course.id
            and (v_lesson is null or e.lesson_id = v_lesson);
          if v_taken >= v_course.capacity then
            raise exception 'SOLD_OUT' using errcode = 'P0001';
          end if;
        end if;
        v_expires := null;
      else
        v_expires := case when v_course.access_days is null then null else v_paid + make_interval(days => v_course.access_days) end;
      end if;

      -- 만료된 수강이 있으면 새 결제로 다시 연다
      insert into public.enrollments (user_id, course_id, lesson_id, order_id, expires_at, source)
      values (v_order.user_id, v_course.id, v_lesson, v_order.id, v_expires, 'order')
      on conflict (user_id, course_id) do update
        set lesson_id = excluded.lesson_id, order_id = excluded.order_id, expires_at = excluded.expires_at,
            source = 'order', note = null, created_at = now()
        where public.enrollments.expires_at is not null and public.enrollments.expires_at <= now();
    elsif v_item ->> 'kind' = 'kit' then
      update public.kits
      set stock = stock - (v_item ->> 'qty')::integer
      where id = v_item ->> 'id' and stock >= (v_item ->> 'qty')::integer;
      if not found then
        raise exception 'OUT_OF_STOCK' using errcode = 'P0001';
      end if;
    end if;
  end loop;

  update public.orders
  set status = 'paid',
      payment_key = p_payment_key,
      method = p_method,
      approved_at = v_paid,
      failure_code = null,
      failure_message = null
  where id = v_order.id;
end;
$$;

-- 5. 환불 (toss: 토스 취소가 끝난 뒤 / manual: 관리자가 직접 돌려준 뒤) --------
drop function if exists public.cancel_order_payment(text, text);
create or replace function public.cancel_order_payment(p_order_no text, p_reason text, p_method text default 'toss')
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item jsonb;
begin
  if p_method not in ('toss', 'manual') then
    raise exception 'BAD_REFUND_METHOD' using errcode = '22023';
  end if;
  select * into v_order from public.orders where order_no = p_order_no for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_order.status = 'canceled' then
    return;
  end if;
  if v_order.status <> 'paid' then
    raise exception 'ORDER_NOT_PAID' using errcode = '22023';
  end if;

  delete from public.enrollments where order_id = v_order.id;
  for v_item in select value from jsonb_array_elements(v_order.items) loop
    if v_item ->> 'kind' = 'kit' then
      update public.kits set stock = stock + (v_item ->> 'qty')::integer where id = v_item ->> 'id';
    end if;
  end loop;

  update public.orders
  set status = 'canceled', canceled_at = now(), cancel_reason = left(coalesce(p_reason, ''), 200), refund_method = p_method
  where id = v_order.id;
end;
$$;

revoke all on function public.complete_order_payment(text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.cancel_order_payment(text, text, text) from public, anon, authenticated;
grant execute on function public.complete_order_payment(text, text, text, timestamptz) to service_role;
grant execute on function public.cancel_order_payment(text, text, text) to service_role;

-- 6. 오프라인 신청 인원 (공개 클래스, 숫자만 — 누가 신청했는지는 알 수 없음) -----
create or replace function public.offline_seat_counts()
returns table (course_id text, lesson_id text, taken integer)
language sql
stable
security definer
set search_path = ''
as $$
  select e.course_id, e.lesson_id, count(*)::integer
  from public.enrollments e
  join public.courses c on c.id = e.course_id
  where c.type = 'offline' and c.published
  group by e.course_id, e.lesson_id;
$$;
revoke all on function public.offline_seat_counts() from public;
grant execute on function public.offline_seat_counts() to anon, authenticated, service_role;

create index if not exists enrollments_user_idx on public.enrollments (user_id, created_at desc);
