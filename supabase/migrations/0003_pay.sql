-- =========================================================
-- 탐로 0003: 이용권 결제 (토스페이먼츠) 주문 기록 (여러 번 실행해도 안전)
--  * 가격은 서버가 정한다: 학생 9,900원 / 선생님 19,900원 (화면에서 금액을 바꿔도 소용없다)
--  * 주문은 pay_create 함수로만 만들고, '결제 완료'는 서버 함수(pay-confirm, service_role)만 바꾼다
--  * 카드 번호 같은 결제 정보는 저장하지 않는다 (토스페이먼츠가 처리)
-- =========================================================
create table if not exists public.orders (
  id          uuid primary key default gen_random_uuid(),
  order_id    text not null unique,
  plan        text not null check (plan in ('student', 'teacher')),
  amount      int  not null,
  order_name  text not null,
  buyer       text not null,
  status      text not null default 'ready' check (status in ('ready', 'paid', 'failed')),
  payment_key text,
  method      text,
  receipt_url text,
  fail_reason text,
  test_mode   boolean not null default true,
  created_at  timestamptz not null default now(),
  approved_at timestamptz
);
create index if not exists orders_created_idx on public.orders(created_at);

alter table public.orders enable row level security;
-- 정책을 만들지 않으므로 화면(anon·로그인 사용자)에서는 직접 읽고 쓸 수 없다
revoke all on public.orders from anon, authenticated;

-- 주문 만들기: 이용권 종류와 구매자 이름만 받는다
create or replace function public.pay_create(p_plan text, p_buyer text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount int;
  v_name   text;
  v_oid    text;
  v_buyer  text := btrim(coalesce(p_buyer, ''));
begin
  if p_plan = 'student' then
    v_amount := 9900;  v_name := '탐로 학생 이용권';
  elsif p_plan = 'teacher' then
    v_amount := 19900; v_name := '탐로 선생님 이용권';
  else
    return jsonb_build_object('error', '이용권 종류를 다시 골라 주세요.');
  end if;
  if char_length(v_buyer) < 1 or char_length(v_buyer) > 30 then
    return jsonb_build_object('error', '구매자 이름을 1~30자로 적어 주세요.');
  end if;
  -- 장난으로 주문을 마구 만들지 못하게: 전체 1분에 60건까지
  if (select count(*) from public.orders where created_at > now() - interval '1 minute') >= 60 then
    return jsonb_build_object('error', '주문이 몰리고 있어요. 잠시 뒤 다시 시도해 주세요.');
  end if;
  v_oid := 'tamro-' || to_char(now() at time zone 'Asia/Seoul', 'YYYYMMDDHH24MISS') || '-'
           || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into public.orders(order_id, plan, amount, order_name, buyer)
  values (v_oid, p_plan, v_amount, v_name, v_buyer);
  return jsonb_build_object('orderId', v_oid, 'amount', v_amount, 'orderName', v_name, 'plan', p_plan);
end;
$$;
revoke all on function public.pay_create(text, text) from public;
grant execute on function public.pay_create(text, text) to anon, authenticated;
