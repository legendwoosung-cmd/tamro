// 학생 AI 도우미: AI 자유·AI 보조 단계에서만 동작 (직접 탐구 단계는 DB 함수가 거부)
import { chatHandler } from '../_shared/handlers.ts';
import { realDeps } from '../_shared/deps.ts';

Deno.serve(chatHandler(realDeps()));
