<p align="center"><img src="assets/logo-original.png" alt="탐로 TAMRO" width="320"></p>

# 탐로 TAMRO — 수행평가 AI 활용 내비게이션

> AI는 어디까지, 나는 어디부터.

교사가 수행평가를 단계로 나누고 단계마다 AI 허용 수준(AI 자유 / AI 보조 / 직접 탐구)을 정하면,
학생은 그 길을 따라 탐구하고 직접 한 부분을 기록합니다. 기록은 그대로 **면접 대비 리포트**가 됩니다.

WILLIT · 2026 JA Company of the Year 출품작 · 사이트: https://legendwoosung-cmd.github.io/tamro/

---

## 두 가지 모드

| | 데모 모드 | 서버 모드 |
| --- | --- | --- |
| 언제 | `js/config.js`가 비어 있을 때 (지금) | 아래 "서버 연결하기"를 마친 뒤 자동 |
| 저장 위치 | 접속한 브라우저 안 | Supabase 서버 (여러 기기에서 같이 사용) |
| 교사 | 로그인 없음 | 이메일 가입·로그인, 자기 수행만 보임 |
| 학생 | 입장 코드 + 이름 + 4자리 비밀번호 | 같음 (다른 기기에서 이어서 가능) |
| AI | 규칙으로 만든 예시 응답 | Gemini (직접 탐구 단계는 서버가 차단) |

소개 화면의 **"예시 수행으로 바로 체험해 보기"**는 두 모드 모두에서 로그인 없이 이 기기에만 저장되는 체험용이에요.

## 서버 연결하기 (처음 한 번, 약 15분)

> ⚠️ 키와 토큰은 비밀번호와 같아요. 채팅이나 파일에 붙여 넣지 말고, 아래 GitHub 비밀값 칸에만 넣어 주세요.

### A. Supabase (DB·로그인·AI 함수)
1. https://supabase.com/dashboard 에서 **Continue with GitHub**로 가입·로그인해요.
2. **New project**를 눌러요.
   - Organization: 처음이면 이름을 적고 **Free** 요금제
   - Project name: `tamro`
   - Database Password: **Generate a password**를 누르고, 나온 비밀번호를 안전한 곳에 적어 둬요
   - Region: **Northeast Asia (Seoul)**
   - **Create new project** → 2분쯤 기다려요
3. 브라우저 주소창의 `.../project/` 뒤 **20자리 영문·숫자**가 프로젝트 번호(PROJECT_REF)예요.
4. https://supabase.com/dashboard/account/tokens → **Generate new token** → 이름 `tamro-github` → 만들어진 `sbp_...` 토큰을 복사해요. (한 번만 보여요)

### B. Gemini (AI)
1. https://aistudio.google.com/apikey 에서 구글 계정으로 로그인해요.
2. **Create API key** → 만들어진 키를 복사해요.

### C. GitHub에 비밀값 3개 넣기
https://github.com/legendwoosung-cmd/tamro/settings/secrets/actions → **New repository secret**을 세 번 눌러요.

| Name (그대로 입력) | Secret (붙여 넣을 값) |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | A-4에서 복사한 `sbp_...` 토큰 |
| `SUPABASE_PROJECT_REF` | A-3의 20자리 |
| `GEMINI_API_KEY` | B에서 복사한 Gemini 키 |

### D. 배포 실행
1. https://github.com/legendwoosung-cmd/tamro/actions → 왼쪽 **백엔드 배포 (Supabase + Gemini)** → 오른쪽 **Run workflow** → 초록 **Run workflow**.
2. 2~3분 뒤 초록 체크가 뜨면 끝이에요. 1~2분 더 지나면 사이트 맨 위 "데모 모드" 띠가 사라지고 서버 모드가 돼요.
3. 확인: 교사로 가입 → 수행 만들기 → 휴대폰에서 입장 코드로 들어가 보기.

배포가 하는 일: DB 구조 적용 → 교사 가입 시 이메일 확인 생략 → Gemini 키 저장 → AI 함수 2개 배포 → `js/config.js`에 서버 주소 자동 입력.
`supabase/` 폴더를 고쳐서 올리면 자동으로 다시 배포돼요.

## 폴더 구조

```
tamro/
├─ index.html                 화면의 뼈대
├─ css/style.css              디자인 (색·간격·모션 토큰, 모바일, 인쇄)
├─ js/config.js               서버 주소 (배포가 자동으로 채움, 비어 있으면 데모 모드)
├─ js/data.js                 AI 수준 정의, 수행 템플릿, 데모용 예시 AI
├─ js/api.js                  데이터·AI 호출 (서버 모드 / 데모 모드 같은 함수)
├─ js/app.js                  화면 (소개, 교사, 로그인, 학생, 리포트)
├─ supabase/migrations/       DB 구조·보안 규칙·서버 함수 (SQL)
├─ supabase/functions/        AI 함수 (ai-chat, ai-report, Gemini)
├─ .github/workflows/         자동 배포
├─ assets/                    로고, 파비콘
└─ BACKEND_HANDOFF.md         서버 구조 설명 (Claude Code 등이 이어서 작업할 때)
```

## 화면 주소

| 주소 | 화면 |
| --- | --- |
| `#/` | 소개 (체험 버튼 포함) |
| `#/login` | 교사 로그인·가입 (서버 모드) |
| `#/teacher` | 교사: 내 수행 목록 |
| `#/teacher/new` | 교사: 수행 양식 만들기 (템플릿 4종, 마감일) |
| `#/teacher/a/ID` | 교사: 입장 코드, 학생별 기록, 엑셀 내려받기, 비밀번호 초기화 |
| `#/join` | 학생: 입장 코드 + 이름 + 4자리 비밀번호 |
| `#/s/ID` | 학생: 탐구 내비게이션 |
| `#/s/ID/report` | 학생: 면접 대비 리포트 (인쇄·PDF 저장) |
| `#/try/ID` | 체험 모드 (이 기기에만 저장) |

## 시연 순서 (예선 영상용)

1. 소개 화면 → **교사: 수행 양식 만들기** → (서버 모드면 가입) → "탐구 보고서" 템플릿 → 마감일 → 저장 → 입장 코드
2. 휴대폰으로 **학생** 입장 → 입장 코드 + 반·번호 + 4자리 비밀번호 → 단계별 진행
   - AI 자유 단계: AI 도우미에게 질문
   - AI 보조 단계: 초안 없이 "피드백 주세요" → 먼저 쓰라는 안내, 초안 쓰고 피드백 받기
   - 직접 탐구 단계: AI 꺼짐, "왜 이렇게 판단했나요?"를 20자 이상 써야 완료
3. 제출 → **면접 대비 리포트** (내가 직접 한 결정, 예상 질문 5개, 1분 대본)
4. 다시 **교사** 화면 → 기록 새로고침 → 학생 기록 보기 → 엑셀로 내려받기

## 알아 둘 점

- 교사 가입은 이메일만 있으면 바로 돼요 (이메일 확인 생략). 학교 단위로 막으려면 Supabase 대시보드에서 바꿀 수 있어요.
- 학생 비밀번호를 5번 틀리면 10분 동안 잠겨요. 잊었으면 교사 화면에서 **비밀번호 초기화** → 같은 이름으로 새 비밀번호를 정해요.
- AI 사용 제한: 학생 1명당 하루 질문 30회, 리포트 20회.
- Gemini 무료 등급은 입력 내용이 구글 서비스 개선에 쓰일 수 있어요. 실제 학교에 도입할 때는 유료 등급으로 바꾸는 것을 권해요.
- 무료 요금제 서버는 오래 쓰지 않으면 일시 중지될 수 있어요. 그때는 Supabase 대시보드에서 다시 켜면 돼요.
