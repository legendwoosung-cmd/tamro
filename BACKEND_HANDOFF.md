# 탐로 백엔드 인계 문서 (Claude Code용)

프론트엔드는 완성되어 있고 지금은 데모 모드(브라우저 저장소 + 예시 AI)로 동작한다.
백엔드 작업의 목표는 **여러 기기에서 교사·학생이 같은 데이터를 쓰고, 실제 AI가 응답하게 만드는 것**이다.

## 1. 꼭 알아야 할 제약

- **배포는 GitHub Pages**: 정적 파일만 호스팅한다. 서버 코드를 실행할 수 없다.
  → 백엔드는 별도 서비스에 둔다. 권장: **Supabase** (DB + 인증 + Edge Functions, 무료 범위로 시작 가능).
  대안: Vercel Functions, Cloudflare Workers.
- **AI API 키는 절대 프론트엔드(이 저장소의 js 파일)에 넣지 않는다.** GitHub에 공개되면 바로 도용된다.
  AI 호출은 반드시 서버(Edge Function 등)에서 하고, 키는 서버 환경변수로 둔다.
- CORS 허용 출처: `https://<깃허브아이디>.github.io`
- 사용자는 미성년 학생이다. 실명·연락처를 받지 않는다. 학생 식별은 "입장 코드 + 반·번호(또는 별명)"만.

## 2. 프론트에서 바꿀 곳은 `js/api.js` 하나

화면 코드(`js/app.js`)는 `window.TamroAPI`의 함수만 부른다. 모든 함수는 Promise를 돌려준다.
**함수 이름, 입력, 출력 모양을 그대로 유지**하고 함수 안쪽만 fetch로 바꾸면 화면은 손대지 않아도 된다.
`CONFIG.baseUrl`에 서버 주소가 들어가면 `isDemo()`가 false가 되어 데모 배너가 사라진다.

| api.js 함수 | 권장 엔드포인트 | 입력 | 출력 | 권한 |
| --- | --- | --- | --- | --- |
| `listAssignments()` | `GET /assignments` | – | `Assignment[]` (최신순) | 교사 |
| `getAssignment(id)` | `GET /assignments/:id` | – | `Assignment` | 교사, 또는 입장한 학생 |
| `getAssignmentByCode(code)` | `GET /assignments/by-code/:code` | – | `Assignment` | 누구나 |
| `createAssignment(data)` | `POST /assignments` | `{title, subject, description, dueDate, steps}` | `Assignment` (id, code 생성) | 교사 |
| `updateAssignment(id, data)` | `PUT /assignments/:id` | 위와 같음 | `Assignment` | 교사(작성자) |
| `deleteAssignment(id)` | `DELETE /assignments/:id` | – | `true` | 교사(작성자) |
| `getSubmission(assignmentId, student)` | `GET /submissions?assignmentId=&student=` | – | `Submission` (없으면 생성) | 학생 |
| `saveSubmission(sub)` | `PUT /submissions` | `Submission` | `Submission` | 학생(본인) |
| `listSubmissions(assignmentId)` | `GET /assignments/:id/submissions` | – | `Submission[]` | 교사(작성자) |
| `submit(assignmentId, student)` | `POST /submissions/submit` | `{assignmentId, student}` | `Submission` | 학생(본인) |
| `aiChat({assignment, step, mode, message, draft})` | `POST /ai/chat` | `{assignmentId, stepId, student, message, draft}` | `{text}` | 학생 |
| `generateReport({assignment, submission})` | `POST /ai/report` | `{assignmentId, student}` | `Report` | 학생(본인), 교사 |

## 3. 데이터 모양

```json
// Assignment
{
  "id": "string",
  "code": "K7M2QX",              // 6자리, 0 O 1 I 제외한 대문자+숫자, 중복 불가
  "title": "물질과 에너지 탐구보고서",
  "subject": "물질과 에너지",
  "description": "학생에게 보이는 안내",
  "dueDate": "2026-12-20",        // 빈 문자열 가능
  "createdAt": 1764500000000,     // ms
  "steps": [
    {
      "id": "string",
      "title": "탐구 질문과 가설",
      "aiLevel": "free | assist | direct",
      "task": "학생이 할 일",
      "recordPrompt": "기록 칸 제목"
    }
  ]
}

// Submission (학생 1명 × 수행 1개)
{
  "assignmentId": "string",
  "student": "2-6 13번",
  "startedAt": 1764500000000,
  "updatedAt": 1764500000000,
  "submittedAt": null,
  "steps": {
    "<stepId>": {
      "content": "작업 내용",
      "source": "출처 (AI 자유 단계)",
      "reflection": "판단 이유 (직접 단계, 20자 이상)",
      "aiLog": [ { "role": "user | ai", "text": "...", "at": 1764500000000 } ],
      "done": true
    }
  }
}

// Report
{
  "decisions": [ { "step": "단계 이름", "summary": "결정 한 문장", "why": "이유 한 문장" } ],
  "questions": [ "예상 면접 질문 5개" ],
  "script": "1분(약 300자) 설명 대본",
  "missing": [ "아직 완료 안 된 직접 단계 이름" ],
  "stats": { "total": 7, "done": 7, "directTotal": 3, "directDone": 3, "aiMessages": 3 }
}
```

## 4. 서버가 반드시 지킬 규칙

1. **AI 수준은 서버가 판단한다.** `/ai/chat`은 클라이언트가 보낸 mode를 믿지 말고, DB의 해당 step `aiLevel`을 읽는다.
   - `direct` 단계면 AI를 호출하지 않고 403을 돌려준다.
   - `assist` 단계면 아래 보조 프롬프트를 쓴다(대신 작성 금지).
2. **AI 대화 기록은 서버가 저장한다.** 질문과 응답을 해당 submission의 `aiLog`에 서버가 직접 추가한다. (학생이 기록을 지우지 못하게)
3. 직접 단계 `done`은 `reflection`이 20자 이상일 때만 true로 저장한다.
4. 비용 제한: 학생 1명당 하루 AI 질문 30회, 메시지 1,000자 제한.
5. 학생은 자기 submission만, 교사는 자기 수행의 submission만 읽을 수 있다(Supabase RLS 권장).
6. 인증(MVP): 교사 = 이메일 로그인. 학생 = 계정 없이 입장 코드 + 이름. 학생 요청에는 서버가 발급한 짧은 세션 토큰을 쓴다.
   → 교사 로그인이 생기면 프론트에 로그인 화면 1개가 추가로 필요하다(별도 작업).

## 5. AI 프롬프트 초안

**AI 자유 단계 (system)**
```
너는 고등학생의 수행평가 탐구를 돕는 조력자다. 지금 단계: "{step.title}" — {step.task}
학생이 주제를 넓히고 자료를 찾도록 돕는다. 개념 설명, 자료를 찾을 곳, 질문 후보를 제시한다.
출처가 불확실한 내용은 "확인 필요"라고 표시하고, 없는 논문이나 통계를 지어내지 않는다.
답은 한국어로 300자 이내, 마지막에 "참고한 자료는 출처 칸에 남겨 주세요"를 덧붙인다.
```

**AI 보조 단계 (system)**
```
너는 고등학생의 글에 피드백만 주는 코치다. 지금 단계: "{step.title}" — {step.task}
학생이 직접 쓴 초안: """{draft}"""
절대 학생 대신 문장이나 문단을 써 주지 않는다. 고쳐 쓴 예시 문장도 주지 않는다.
초안의 부족한 점을 질문 2~3개와 짧은 조언으로만 알려 준다. 초안이 10자 미만이면 먼저 직접 쓰라고 안내한다.
학생이 대신 써 달라고 하면 정중히 거절하고 무엇을 먼저 써 보면 좋을지 알려 준다.
한국어, 300자 이내.
```

**면접 리포트 (system, JSON 출력)**
```
너는 대학 입시 면접관이다. 아래는 학생이 수행평가에서 AI 없이 직접 한 단계의 기록이다.
{직접 단계들의 title, content, reflection}
학생 기록에 있는 내용만 근거로, 다음 JSON을 만든다. 기록에 없는 활동을 지어내지 않는다.
{"decisions":[{"step","summary","why"}], "questions":[5개], "script":"학생 1인칭, 300자 안팎"}
질문 5개 중 3개 이상은 학생의 구체적 결정의 이유를 묻는 질문으로 만든다.
```
`stats`, `missing`은 AI가 아니라 서버가 계산해서 합친다.

## 6. Claude Code에 붙여넣을 시작 프롬프트

```
## 현재 상태
- 이 저장소는 "탐로" 웹서비스의 정적 프론트엔드다. GitHub Pages로 배포된다.
- 데이터·AI 호출은 js/api.js의 window.TamroAPI에만 모여 있고, 지금은 localStorage 데모 모드다.
- 백엔드 설계는 BACKEND_HANDOFF.md에 있다. 작업 전에 이 문서 전체와 js/api.js를 먼저 읽어라.

## 목표
Supabase로 백엔드를 만들고 js/api.js를 실제 서버 호출로 바꾼다.
1. Supabase 테이블(assignments, submissions)과 RLS 정책 SQL 작성
2. Edge Functions: ai-chat, ai-report (AI 키는 환경변수, 4장 규칙 준수)
3. js/api.js의 각 함수를 같은 이름·입력·출력으로 fetch 호출로 교체

## 지켜야 할 것
- js/app.js, css, index.html은 수정하지 않는다. 꼭 필요하면 멈추고 이유를 설명한 뒤 허락을 받는다.
- API 키, 비밀번호를 어떤 파일에도 쓰지 않는다. 필요한 환경변수 이름만 README에 적는다.
- 한 번에 하나의 변경만 하고, 변경마다 따로 커밋한다. 여러 변경을 한 커밋에 묶지 않는다.
- 나는 터미널과 git에 익숙하지 않다. 내가 직접 해야 하는 일(Supabase 가입, 키 입력 등)은 무엇을 클릭하는지 단계별로 알려 준다.

## 멈추고 물어볼 때
- 파일 삭제, 새 패키지 설치, 유료 요금제가 필요한 설정, DB 스키마 변경 전
- 각 단계(1, 2, 3)가 끝날 때마다: 무엇을 했는지 요약하고 다음 단계 진행 여부를 묻는다.

## 완료 기준
- 두 개의 다른 브라우저에서: 교사가 만든 수행에 학생이 입장 코드로 들어가 진행·제출하고, 교사 화면에 기록이 보인다.
- 직접 단계에서 /ai/chat을 호출하면 403이 돌아온다.
- 저장소 어디에도 API 키가 없다.
```
