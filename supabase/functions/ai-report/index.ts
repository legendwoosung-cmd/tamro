// 면접 대비 리포트: 직접 탐구 기록만 근거로 생성 (AI 실패 시 규칙 기반 리포트)
import { reportHandler } from '../_shared/handlers.ts';
import { realDeps } from '../_shared/deps.ts';

Deno.serve(reportHandler(realDeps()));
