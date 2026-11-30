-- =========================================================
-- 탐로 TAMRO 데이터베이스 (Supabase / Postgres)
-- 여러 번 실행해도 안전하도록 작성했다. (GitHub Actions가 배포 때마다 실행)
--
-- 보안 원칙
--  * 테이블은 직접 읽고 쓸 수 없다. 모든 접근은 아래 함수(RPC)로만 한다.
--  * 교사 함수(teacher_*)는 로그인한 교사만, 자기 수행만 다룬다.
--  * 학생 함수(student_*)는 입장 코드 + 이름 + 4자리 PIN으로 받은 토큰으로만 동작한다.
--  * AI 함수(ai_*, report_*)는 서버(Edge Function, service_role)만 부를 수 있다.
--  * 직접 탐구 단계에서는 서버가 AI 호출을 거부한다.
-- =========================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;

-- ---------- 테이블 ----------
create table if not exists public.assignments (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null references auth.users(id) on delete cascade,
  code        text not null unique,
  title       text not null,
  subject     text not null default '',
  description text not null default '',
  due_date    date,
  steps       jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists assignments_owner_idx on public.assignments(owner);

create table if not exists public.submissions (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student       text not null,
  pin_hash      text,                       -- null이면 다음 입장 때 새 PIN을 정한다 (교사가 초기화)
  token         uuid not null default gen_random_uuid() unique,
  steps         jsonb not null default '{}'::jsonb,
  started_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  submitted_at  timestamptz,
  pin_fails     int not null default 0,
  locked_until  timestamptz,
  ai_day        date,
  ai_count      int not null default 0,
  report_day    date,
  report_count  int not null default 0,
  unique (assignment_id, student)
);
create index if not exists submissions_assignment_idx on public.submissions(assignment_id);

alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
-- 정책을 만들지 않으므로 직접 접근은 모두 막힌다. 권한도 회수한다.
revoke all on public.assignments from anon, authenticated;
revoke all on public.submissions from anon, authenticated;

-- ---------- 내부 도우미 (private 스키마: API로 노출되지 않음) ----------
create or replace function private.ms(t timestamptz)
returns bigint language sql immutable as $$
  select case when t is null then null else (extract(epoch from t) * 1000)::bigint end
$$;

create or replace function private.today()
returns date language sql stable as $$
  select (now() at time zone 'Asia/Seoul')::date
$$;

create or replace function private.assignment_json(a public.assignments)
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', a.id, 'code', a.code, 'title', a.title, 'subject', a.subject,
    'description', a.description,
    'dueDate', coalesce(to_char(a.due_date, 'YYYY-MM-DD'), ''),
    'steps', a.steps, 'createdAt', private.ms(a.created_at))
$$;

create or replace function private.submission_json(s public.submissions)
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'assignmentId', s.assignment_id, 'student', s.student, 'steps', s.steps,
    'startedAt', private.ms(s.started_at), 'updatedAt', private.ms(s.updated_at),
    'submittedAt', private.ms(s.submitted_at))
$$;

create or replace function private.new_code()
returns text language plpgsql volatile as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- 헷갈리는 0 O 1 I 제외
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.assignments where code = c);
  end loop;
  return c;
end $$;

-- 교사가 보낸 단계 목록 검사·정리
create or replace function private.clean_steps(p jsonb)
returns jsonb language plpgsql volatile as $$
declare
  out jsonb := '[]'::jsonb;
  st jsonb;
  sid text;
  ids text[] := '{}';
  lvl text;
  ttl text;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 then
    raise exception '단계를 하나 이상 만들어 주세요.';
  end if;
  if jsonb_array_length(p) > 20 then
    raise exception '단계는 20개까지 만들 수 있어요.';
  end if;
  for st in select value from jsonb_array_elements(p) loop
    ttl := btrim(coalesce(st->>'title', ''));
    if ttl = '' then raise exception '단계 이름을 모두 적어 주세요.'; end if;
    lvl := st->>'aiLevel';
    if lvl is null or lvl not in ('free', 'assist', 'direct') then
      raise exception '단계 "%"의 AI 수준이 올바르지 않아요.', ttl;
    end if;
    sid := btrim(coalesce(st->>'id', ''));
    if sid = '' or length(sid) > 64 or sid = any(ids) then
      sid := replace(gen_random_uuid()::text, '-', '');
    end if;
    ids := ids || sid;
    out := out || jsonb_build_array(jsonb_build_object(
      'id', sid,
      'title', left(ttl, 40),
      'aiLevel', lvl,
      'task', left(btrim(coalesce(st->>'task', '')), 1000),
      'recordPrompt', left(btrim(coalesce(st->>'recordPrompt', '')), 40)));
  end loop;
  return out;
end $$;

-- 학생이 보낸 기록을 수행 정의에 맞춰 합친다 (AI 대화 기록은 서버 것을 유지)
create or replace function private.merge_steps(def jsonb, cur jsonb, inc jsonb)
returns jsonb language plpgsql immutable as $$
declare
  out jsonb := '{}'::jsonb;
  st jsonb;
  sid text;
  c jsonb;
  n jsonb;
  v_content text;
  v_source text;
  v_reflection text;
  v_done boolean;
begin
  cur := coalesce(cur, '{}'::jsonb);
  for st in select value from jsonb_array_elements(coalesce(def, '[]'::jsonb)) loop
    sid := st->>'id';
    c := cur->sid;
    n := case when jsonb_typeof(inc) = 'object' then inc->sid else null end;
    if n is null or jsonb_typeof(n) <> 'object' then
      if c is not null then out := out || jsonb_build_object(sid, c); end if;
      continue;
    end if;
    v_content := left(coalesce(n->>'content', ''), 20000);
    v_source := left(coalesce(n->>'source', ''), 2000);
    v_reflection := left(coalesce(n->>'reflection', ''), 3000);
    v_done := coalesce(n->'done' = 'true'::jsonb, false);
    -- 완료 조건은 서버에서도 확인 (화면과 같은 규칙)
    if v_done and btrim(v_content) = '' then v_done := false; end if;
    if v_done and st->>'aiLevel' = 'direct' and char_length(btrim(v_reflection)) < 20 then v_done := false; end if;
    out := out || jsonb_build_object(sid, jsonb_build_object(
      'content', v_content, 'source', v_source, 'reflection', v_reflection,
      'done', v_done, 'aiLog', coalesce(c->'aiLog', '[]'::jsonb)));
  end loop;
  return out;
end $$;

-- 기록에 AI 대화 한 줄 추가
create or replace function private.append_ai_log(steps jsonb, sid text, entry jsonb)
returns jsonb language sql immutable as $$
  select coalesce(steps, '{}'::jsonb) || jsonb_build_object(sid,
    coalesce(steps->sid, jsonb_build_object('content', '', 'source', '', 'reflection', '', 'done', false))
    || jsonb_build_object('aiLog', coalesce(steps->sid->'aiLog', '[]'::jsonb) || jsonb_build_array(entry)))
$$;

-- =========================================================
-- 교사 함수 (로그인 필요)
-- =========================================================
create or replace function public.teacher_list_assignments()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception '로그인이 필요해요.'; end if;
  return coalesce((
    select jsonb_agg(private.assignment_json(a) order by a.created_at desc)
    from public.assignments a where a.owner = uid), '[]'::jsonb);
end $$;

create or replace function public.teacher_get_assignment(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); a public.assignments;
begin
  if uid is null then raise exception '로그인이 필요해요.'; end if;
  select * into a from public.assignments where id = p_id and owner = uid;
  if not found then raise exception '수행을 찾을 수 없어요.'; end if;
  return private.assignment_json(a);
end $$;

create or replace function public.teacher_save_assignment(p_id uuid, p_data jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  a public.assignments;
  v_title text := btrim(coalesce(p_data->>'title', ''));
  v_subject text := left(btrim(coalesce(p_data->>'subject', '')), 30);
  v_desc text := left(btrim(coalesce(p_data->>'description', '')), 1000);
  v_due date;
  v_steps jsonb;
begin
  if uid is null then raise exception '로그인이 필요해요.'; end if;
  if v_title = '' then raise exception '수행 제목을 적어 주세요.'; end if;
  v_title := left(v_title, 60);
  begin
    v_due := nullif(btrim(coalesce(p_data->>'dueDate', '')), '')::date;
  exception when others then
    raise exception '마감일 형식이 올바르지 않아요.';
  end;
  v_steps := private.clean_steps(p_data->'steps');

  if p_id is null then
    insert into public.assignments (owner, code, title, subject, description, due_date, steps)
    values (uid, private.new_code(), v_title, v_subject, v_desc, v_due, v_steps)
    returning * into a;
  else
    update public.assignments
       set title = v_title, subject = v_subject, description = v_desc,
           due_date = v_due, steps = v_steps, updated_at = now()
     where id = p_id and owner = uid
    returning * into a;
    if not found then raise exception '수행을 찾을 수 없어요.'; end if;
  end if;
  return private.assignment_json(a);
end $$;

create or replace function public.teacher_delete_assignment(p_id uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception '로그인이 필요해요.'; end if;
  delete from public.assignments where id = p_id and owner = uid;
  if not found then raise exception '수행을 찾을 수 없어요.'; end if;
  return true;
end $$;

create or replace function public.teacher_list_submissions(p_assignment uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception '로그인이 필요해요.'; end if;
  if not exists (select 1 from public.assignments where id = p_assignment and owner = uid) then
    raise exception '수행을 찾을 수 없어요.';
  end if;
  return coalesce((
    select jsonb_agg(private.submission_json(s) order by s.updated_at desc)
    from public.submissions s where s.assignment_id = p_assignment), '[]'::jsonb);
end $$;

-- 학생이 PIN을 잊었을 때: 다음 입장 때 새 PIN을 정하게 한다
create or replace function public.teacher_reset_pin(p_assignment uuid, p_student text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception '로그인이 필요해요.'; end if;
  if not exists (select 1 from public.assignments where id = p_assignment and owner = uid) then
    raise exception '수행을 찾을 수 없어요.';
  end if;
  update public.submissions
     set pin_hash = null, pin_fails = 0, locked_until = null, token = gen_random_uuid()
   where assignment_id = p_assignment and student = p_student;
  if not found then raise exception '학생을 찾을 수 없어요.'; end if;
  return true;
end $$;

-- =========================================================
-- 학생 함수 (계정 없음: 입장 코드 + 이름 + PIN → 토큰)
-- 실패를 기록해야 하는 경우가 있어 예외 대신 {"error": "..."}를 돌려준다.
-- =========================================================
create or replace function public.student_join(p_code text, p_student text, p_pin text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  a public.assignments;
  s public.submissions;
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_name text := btrim(coalesce(p_student, ''));
begin
  select * into a from public.assignments where code = v_code;
  if not found then
    return jsonb_build_object('error', '입장 코드를 다시 확인해 주세요.');
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 20 then
    return jsonb_build_object('error', '이름 또는 반·번호를 1~20자로 적어 주세요.');
  end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then
    return jsonb_build_object('error', '비밀번호는 숫자 4자리예요.');
  end if;

  select * into s from public.submissions
   where assignment_id = a.id and student = v_name for update;

  if not found then
    insert into public.submissions (assignment_id, student, pin_hash)
    values (a.id, v_name, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
    on conflict (assignment_id, student) do nothing
    returning * into s;
    if s.id is null then
      return jsonb_build_object('error', '잠시 뒤 다시 시도해 주세요.');
    end if;
  elsif s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object('error', '비밀번호를 여러 번 틀려서 10분 동안 잠겼어요. 잠시 뒤 다시 하거나 선생님께 말해 주세요.');
  elsif s.pin_hash is null then
    update public.submissions
       set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), pin_fails = 0, locked_until = null
     where id = s.id returning * into s;
  elsif s.pin_hash <> extensions.crypt(p_pin, s.pin_hash) then
    update public.submissions
       set pin_fails = pin_fails + 1,
           locked_until = case when pin_fails + 1 >= 5 then now() + interval '10 minutes' else null end
     where id = s.id;
    return jsonb_build_object('error', '비밀번호가 맞지 않아요. 이 이름으로 처음 들어올 때 정한 4자리를 입력해 주세요.');
  else
    update public.submissions set pin_fails = 0, locked_until = null
     where id = s.id returning * into s;
  end if;

  return jsonb_build_object(
    'token', s.token,
    'assignment', private.assignment_json(a),
    'submission', private.submission_json(s));
end $$;

create or replace function public.student_get(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.submissions; a public.assignments;
begin
  select * into s from public.submissions where token = p_token;
  if not found then
    return jsonb_build_object('error', '입장 정보가 만료됐어요. 다시 입장해 주세요.', 'expired', true);
  end if;
  select * into a from public.assignments where id = s.assignment_id;
  return jsonb_build_object('assignment', private.assignment_json(a), 'submission', private.submission_json(s));
end $$;

create or replace function public.student_save(p_token uuid, p_steps jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.submissions; a public.assignments;
begin
  select * into s from public.submissions where token = p_token for update;
  if not found then
    return jsonb_build_object('error', '입장 정보가 만료됐어요. 다시 입장해 주세요.', 'expired', true);
  end if;
  select * into a from public.assignments where id = s.assignment_id;
  update public.submissions
     set steps = private.merge_steps(a.steps, s.steps, p_steps), updated_at = now()
   where id = s.id returning * into s;
  return jsonb_build_object('submission', private.submission_json(s));
end $$;

create or replace function public.student_submit(p_token uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.submissions; a public.assignments; st jsonb;
begin
  select * into s from public.submissions where token = p_token for update;
  if not found then
    return jsonb_build_object('error', '입장 정보가 만료됐어요. 다시 입장해 주세요.', 'expired', true);
  end if;
  select * into a from public.assignments where id = s.assignment_id;
  for st in select value from jsonb_array_elements(a.steps) loop
    if coalesce(s.steps->(st->>'id')->'done' = 'true'::jsonb, false) is not true then
      return jsonb_build_object('error', '아직 완료하지 않은 단계가 있어요: ' || (st->>'title'));
    end if;
  end loop;
  update public.submissions
     set submitted_at = coalesce(submitted_at, now()), updated_at = now()
   where id = s.id returning * into s;
  return jsonb_build_object('submission', private.submission_json(s));
end $$;

-- =========================================================
-- AI 함수 (Edge Function이 service_role로만 호출)
-- =========================================================
create or replace function public.ai_begin(p_token uuid, p_step_id text, p_message text, p_limit int default 30)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.submissions; a public.assignments; st jsonb;
  v_msg text := btrim(coalesce(p_message, ''));
  v_count int;
  v_hist jsonb;
begin
  select * into s from public.submissions where token = p_token for update;
  if not found then
    return jsonb_build_object('error', '입장 정보가 만료됐어요. 다시 입장해 주세요.', 'status', 401);
  end if;
  select * into a from public.assignments where id = s.assignment_id;
  select value into st from jsonb_array_elements(a.steps) where value->>'id' = p_step_id;
  if st is null then
    return jsonb_build_object('error', '단계를 찾을 수 없어요.', 'status', 404);
  end if;
  if coalesce(st->>'aiLevel', '') not in ('free', 'assist') then
    return jsonb_build_object('error', '이 단계는 AI 없이 직접 탐구하는 단계예요.', 'status', 403);
  end if;
  if v_msg = '' then
    return jsonb_build_object('error', '질문을 적어 주세요.', 'status', 400);
  end if;
  if char_length(v_msg) > 1000 then
    return jsonb_build_object('error', '질문은 1000자 이내로 적어 주세요.', 'status', 400);
  end if;
  v_count := case when s.ai_day = private.today() then s.ai_count else 0 end;
  if v_count >= p_limit then
    return jsonb_build_object('error', '오늘 AI 질문 횟수(' || p_limit || '회)를 다 썼어요. 내일 다시 쓸 수 있어요.', 'status', 429);
  end if;

  -- 직전 대화 (최근 8개)
  select coalesce(jsonb_agg(e order by ord), '[]'::jsonb) into v_hist from (
    select e, ord from jsonb_array_elements(coalesce(s.steps->p_step_id->'aiLog', '[]'::jsonb)) with ordinality as t(e, ord)
    order by ord desc limit 8) x;

  update public.submissions
     set steps = private.append_ai_log(steps, p_step_id,
                   jsonb_build_object('role', 'user', 'text', v_msg, 'at', private.ms(now()))),
         ai_day = private.today(), ai_count = v_count + 1, updated_at = now()
   where id = s.id;

  return jsonb_build_object(
    'assignment', jsonb_build_object('title', a.title, 'subject', a.subject),
    'step', st,
    'history', v_hist,
    'savedDraft', coalesce(s.steps->p_step_id->>'content', ''));
end $$;

create or replace function public.ai_finish(p_token uuid, p_step_id text, p_text text, p_error boolean default false)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.submissions
     set steps = private.append_ai_log(steps, p_step_id,
                   jsonb_build_object('role', 'ai', 'text', left(coalesce(p_text, ''), 4000), 'at', private.ms(now()))
                   || case when p_error then jsonb_build_object('error', true) else '{}'::jsonb end),
         updated_at = now()
   where token = p_token;
  return found;
end $$;

create or replace function public.report_begin(p_token uuid, p_limit int default 20)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.submissions; a public.assignments; v_count int;
begin
  select * into s from public.submissions where token = p_token for update;
  if not found then
    return jsonb_build_object('error', '입장 정보가 만료됐어요. 다시 입장해 주세요.', 'status', 401);
  end if;
  select * into a from public.assignments where id = s.assignment_id;
  v_count := case when s.report_day = private.today() then s.report_count else 0 end;
  if v_count >= p_limit then
    return jsonb_build_object('error', '오늘 리포트 생성 횟수(' || p_limit || '회)를 다 썼어요. 내일 다시 만들 수 있어요.', 'status', 429);
  end if;
  update public.submissions set report_day = private.today(), report_count = v_count + 1 where id = s.id;
  return jsonb_build_object('assignment', private.assignment_json(a), 'submission', private.submission_json(s));
end $$;

-- =========================================================
-- 실행 권한
-- =========================================================
revoke all on all functions in schema private from public;

revoke all on function public.teacher_list_assignments() from public, anon;
revoke all on function public.teacher_get_assignment(uuid) from public, anon;
revoke all on function public.teacher_save_assignment(uuid, jsonb) from public, anon;
revoke all on function public.teacher_delete_assignment(uuid) from public, anon;
revoke all on function public.teacher_list_submissions(uuid) from public, anon;
revoke all on function public.teacher_reset_pin(uuid, text) from public, anon;
grant execute on function public.teacher_list_assignments() to authenticated;
grant execute on function public.teacher_get_assignment(uuid) to authenticated;
grant execute on function public.teacher_save_assignment(uuid, jsonb) to authenticated;
grant execute on function public.teacher_delete_assignment(uuid) to authenticated;
grant execute on function public.teacher_list_submissions(uuid) to authenticated;
grant execute on function public.teacher_reset_pin(uuid, text) to authenticated;

revoke all on function public.student_join(text, text, text) from public;
revoke all on function public.student_get(uuid) from public;
revoke all on function public.student_save(uuid, jsonb) from public;
revoke all on function public.student_submit(uuid) from public;
grant execute on function public.student_join(text, text, text) to anon, authenticated;
grant execute on function public.student_get(uuid) to anon, authenticated;
grant execute on function public.student_save(uuid, jsonb) to anon, authenticated;
grant execute on function public.student_submit(uuid) to anon, authenticated;

revoke all on function public.ai_begin(uuid, text, text, int) from public, anon, authenticated;
revoke all on function public.ai_finish(uuid, text, text, boolean) from public, anon, authenticated;
revoke all on function public.report_begin(uuid, int) from public, anon, authenticated;
grant execute on function public.ai_begin(uuid, text, text, int) to service_role;
grant execute on function public.ai_finish(uuid, text, text, boolean) to service_role;
grant execute on function public.report_begin(uuid, int) to service_role;
