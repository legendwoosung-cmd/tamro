# 탐로 서버 구조 (이어서 작업하는 사람·AI용)

서버 연결은 구현되어 있다. 이 문서는 구조와 규칙, 고칠 때의 주의점을 정리한다.
처음 연결하는 방법은 `README.md`의 "서버 연결하기"를 본다.

## 1. 전체 구조

```
브라우저 (GitHub Pages, 정적 파일)
  ├─ js/api.js ── supabase-js ──> Supabase PostgREST  ── public.* SQL 함수 (RPC)
  │                                (publishable key)       └─ 테이블 직접 접근 불가
  └─ js/api.js ── fetch ────────> Supabase Edge Functions (ai-chat, ai-report)
                                     └─ service_role로 ai_* SQL 함수 호출 + Gemini API
```

- 배포: `.github/workflows/deploy-backend.yml` (비밀값 3개: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `GEMINI_API_KEY`)
- 화면 설정 `js/config.js`는 배포가 자동으로 채운다. 비어 있으면 데모 모드(localStorage).
- API 키는 저장소 어디에도 없다. Gemini 키는 Supabase 함수 비밀값으로만 존재한다.

## 2. 보안 규칙 (바꿀 때 반드시 유지)

1. 테이블(`assignments`, `submissions`)은 RLS on + anon/authenticated 권한 회수. 모든 접근은 SQL 함수로만.
2. 교사 함수 `teacher_*`: `authenticated`만 실행, `auth.uid()`가 수행의 `owner`일 때만 동작.
3. 학생 함수 `student_*`: 입장 코드 + 이름 + 4자리 PIN(bcrypt) → `token` 발급. 이후 모든 학생 요청은 토큰으로.
   - PIN 5회 오류 시 10분 잠금. 교사가 `teacher_reset_pin`으로 초기화하면 토큰도 새로 바뀐다.
   - 응답에 `pin_hash`, `token`(입장 응답 제외)을 절대 넣지 않는다.
4. AI 함수 `ai_begin`, `ai_finish`, `report_begin`: `service_role`만 실행 (Edge Function 전용).
   - `ai_begin`이 단계의 `aiLevel`을 DB에서 읽어 `direct`면 거부(403). 클라이언트 값을 믿지 않는다.
   - AI 대화 기록(`aiLog`)은 서버만 추가한다. `student_save`는 학생이 보낸 `aiLog`를 무시한다.
   - 하루 제한: 질문 30회, 리포트 20회 (Asia/Seoul 날짜 기준).
5. 완료 조건은 서버도 검사한다: 내용이 비면 완료 불가, 직접 탐구는 판단 이유 20자 이상.
6. 학생 함수는 실패 이력(PIN 오류 횟수)을 남겨야 해서 예외 대신 `{"error": "..."}`를 돌려준다. 교사 함수는 예외를 던진다.

## 3. 화면이 쓰는 함수 (js/api.js)

데모·서버 두 구현이 같은 이름·입력·출력을 가진다.

| 함수 | 서버 모드 |
| --- | --- |
| `auth.current/signIn/signUp/signOut/onChange` | Supabase Auth (이메일+비밀번호) |
| `listAssignments`, `getAssignment`, `createAssignment`, `updateAssignment`, `deleteAssignment` | `teacher_list_assignments`, `teacher_get_assignment`, `teacher_save_assignment`, `teacher_delete_assignment` |
| `listSubmissions`, `resetPin` | `teacher_list_submissions`, `teacher_reset_pin` |
| `joinAssignment(code, student, pin)` | `student_join` → 토큰을 localStorage `tamro.session.server.<수행id>`에 저장 |
| `getStudentSession`, `saveSubmission`, `submit` | `student_get`, `student_save`, `student_submit` |
| `aiChat`, `generateReport` | Edge Function `ai-chat`, `ai-report` |

데이터 모양: 수행 `{id, code, title, subject, description, dueDate('YYYY-MM-DD'|''), steps[{id,title,aiLevel,task,recordPrompt}], createdAt(ms)}`,
학생 기록 `{assignmentId, student, steps{[stepId]:{content,source,reflection,done,aiLog[]}}, startedAt, updatedAt, submittedAt}`.

## 4. AI 함수 (supabase/functions)

- `_shared/logic.ts`: 프롬프트, 대화 변환, 리포트 검사·규칙 기반 대체 (순수 함수)
- `_shared/handlers.ts`: 요청 처리 (DB·Gemini는 주입받음 → 테스트 가능)
- `_shared/deps.ts`: 실제 연결. 모델은 `GEMINI_MODEL` 비밀값으로 바꿀 수 있고 기본값은 `gemini-flash-latest`.
- 최신 Gemini 모델은 temperature 등 샘플링 값을 받지 않으므로 넣지 않는다.
- 리포트는 JSON 스키마로 받고, 형식이 틀리거나 실패하면 규칙 기반 리포트(`source: 'rule'`)로 대체한다.
- `verify_jwt = false` (학생은 계정이 없고 토큰으로 인증). 함수 안에서 토큰 형식·권한을 확인한다.

## 5. 테스트 (작업 공간에서 실행한 것)

- SQL 동작·권한 44개: 다른 교사 접근 차단, 테이블 직접 접근 차단, PIN 잠금·초기화, 가짜 AI 기록 무시, 직접 탐구 AI 차단, 하루 제한 등
- AI 함수 단위 테스트 13개 + Deno 타입 검사
- 서버 모드 화면 통합 36개: 로컬 Postgres에 실제 SQL을 올리고 Supabase를 흉내 낸 서버로 교사 가입 → 수행 → 다른 기기 학생 → AI → 제출 → 리포트 → 엑셀 → PIN 초기화 → 다른 교사 차단
- 실제 Supabase·Gemini 연결은 비밀값을 넣고 배포한 뒤 확인해야 한다.

## 6. 이어서 할 만한 것

- 교사 비밀번호 찾기(재설정 메일), 학교 이메일 도메인 제한
- 교사 대시보드 통계 (단계별 완료율, AI 사용 분포)
- Gemini 유료 등급 전환 (학생 글 학습 사용 방지)
