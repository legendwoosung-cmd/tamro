-- =========================================================
-- 탐로 0002: 첫 화면에 보여 줄 실제 이용자 수 (여러 번 실행해도 안전)
--  * 오프라인으로 먼저 판매한 16명은 DB에 없으므로 화면에서 16을 더한다.
--  * 2026-12-13 20:30(한국 시간) 이후 가입한 교사 수 + 처음 입장한 학생 수(수행마다 1명)를 센다.
--  * 숫자만 돌려주고 이름·이메일 같은 개인정보는 돌려주지 않는다.
-- =========================================================
create or replace function public.public_stats()
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  select jsonb_build_object(
    'offline', 16,
    'since', '2026-12-13T20:30:00+09:00',
    'teachers', (select count(*) from auth.users where created_at >= timestamptz '2026-12-13 20:30:00+09'),
    'students', (select count(*) from public.submissions where started_at >= timestamptz '2026-12-13 20:30:00+09')
  );
$$;
revoke all on function public.public_stats() from public;
grant execute on function public.public_stats() to anon, authenticated;
