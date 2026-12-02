-- ===========================================================================
-- 3-5 · 토스페이먼츠 결제
--   * 주문(orders)은 서버가 DB 가격으로 금액을 계산해 만든다 (status = 'ready')
--   * 결제 완료: 토스 승인 결과를 서버가 검증한 뒤 complete_order_payment 하나로
--       주문 paid + 수강 등록 + 키트 재고 차감 + 정원 확인 을 한 트랜잭션에 처리 (하나라도 안 되면 전부 취소)
--   * 환불(강사): 토스 취소 성공 후 cancel_order_payment 로 주문 canceled + 수강 등록 삭제 + 재고 복구
--   * 두 함수 모두 service role(서버)만 실행 — 브라우저는 결제 완료를 만들 수 없다
--   * 멱등: 같은 주문·같은 paymentKey 로 다시 호출하면 아무것도 바꾸지 않고 성공
-- ===========================================================================

alter table public.orders
  add column if not exists order_name text not null default '',
  add column if not exists shipping jsonb,
  add column if not exists failure_code text,
  add column if not exists failure_message text,
  add column if not exists canceled_at timestamptz,
  add column if not exists cancel_reason text;

comment on column public.orders.items is '주문 시점 스냅샷: [{kind, id, title, unitPrice, qty, scheduleId?}]';
comment on column public.orders.shipping is '키트 배송지: {name, phone, postcode, address, detail, memo}';

-- 결제 완료 ---------------------------------------------------------------------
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
begin
  -- 같은 주문이 동시에 처리되지 않게 잠근다
  select * into v_order from public.orders where order_no = p_order_no for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_order.status = 'paid' then
    if v_order.payment_key = p_payment_key then
      return; -- 이미 반영된 같은 결제
    end if;
    raise exception 'ALREADY_PAID' using errcode = '23505';
  end if;
  if v_order.status <> 'ready' then
    raise exception 'ORDER_NOT_READY' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(v_order.items) loop
    if v_item ->> 'kind' = 'course' then
      select * into v_course from public.courses where id = v_item ->> 'id' for update;
      if not found then
        raise exception 'COURSE_NOT_FOUND' using errcode = 'P0002';
      end if;
      v_lesson := nullif(v_item ->> 'scheduleId', '');

      -- 오프라인 정원 (회차를 고른 경우 회차별, 아니면 클래스 전체)
      if v_course.type = 'offline' and v_course.capacity is not null then
        select count(*) into v_taken from public.enrollments e
        where e.course_id = v_course.id
          and (v_lesson is null or e.lesson_id = v_lesson);
        if v_taken >= v_course.capacity then
          raise exception 'SOLD_OUT' using errcode = 'P0001';
        end if;
      end if;

      insert into public.enrollments (user_id, course_id, lesson_id, order_id)
      values (v_order.user_id, v_course.id, v_lesson, v_order.id)
      on conflict (user_id, course_id) do nothing;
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
      approved_at = coalesce(p_paid_at, now()),
      failure_code = null,
      failure_message = null
  where id = v_order.id;
end;
$$;

-- 환불 (토스 취소가 끝난 뒤 호출) ---------------------------------------------
create or replace function public.cancel_order_payment(p_order_no text, p_reason text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item jsonb;
begin
  select * into v_order from public.orders where order_no = p_order_no for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_order.status = 'canceled' then
    return; -- 이미 환불됨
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
  set status = 'canceled', canceled_at = now(), cancel_reason = left(coalesce(p_reason, ''), 200)
  where id = v_order.id;
end;
$$;

revoke all on function public.complete_order_payment(text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.cancel_order_payment(text, text) from public, anon, authenticated;
grant execute on function public.complete_order_payment(text, text, text, timestamptz) to service_role;
grant execute on function public.cancel_order_payment(text, text) to service_role;

create index if not exists orders_status_created_idx on public.orders (status, created_at desc);
create index if not exists enrollments_order_idx on public.enrollments (order_id);
create index if not exists enrollments_lesson_idx on public.enrollments (lesson_id);
