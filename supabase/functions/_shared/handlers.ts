// 탐로 AI 함수의 요청 처리 (DB·Gemini 연결은 deps로 받아서 테스트할 수 있게 함)
import {
  ASSIST_NEED_DRAFT, REPORT_SCHEMA, UUID_RE, assistNeedsDraft, buildContents, extractText,
  parseAiReport, reportPrompt, ruleReply, ruleReport, systemPrompt,
} from './logic.ts';

export type Deps = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: any; error: any }>;
  // Gemini generateContent 응답 JSON (실패 시 throw). AI 키가 없으면 null → 기본 도우미(규칙 기반)로 답함
  gemini: ((body: Record<string, unknown>) => Promise<any>) | null;
  chatLimit?: number;
  reportLimit?: number;
};

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}

async function readBody(req: Request): Promise<any> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

function geminiErrorMessage(e: unknown): string {
  const msg = String((e as Error)?.message || e);
  if (msg.includes('429')) return 'AI 사용량이 잠시 많아요. 1분 뒤 다시 시도해 주세요.';
  if (msg.includes('blocked')) return 'AI가 이 질문에는 답하지 않았어요. 질문을 바꿔 보세요.';
  return 'AI 응답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.';
}

/* -------- ai-chat: { token, stepId, message, draft } → { text } -------- */
export function chatHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return json(405, { error: 'POST만 받아요.' });
    const body = await readBody(req);
    const token = String(body?.token || '');
    const stepId = String(body?.stepId || '');
    const message = String(body?.message || '');
    if (!UUID_RE.test(token) || !stepId) return json(400, { error: '요청 형식이 올바르지 않아요.' });

    const { data: ctx, error } = await deps.rpc('ai_begin', {
      p_token: token, p_step_id: stepId, p_message: message, p_limit: deps.chatLimit ?? 30,
    });
    if (error) return json(500, { error: '서버 오류가 생겼어요. 잠시 뒤 다시 시도해 주세요.' });
    if (ctx?.error) return json(ctx.status || 400, { error: ctx.error });

    const level = ctx.step.aiLevel as string;
    const draft = typeof body?.draft === 'string' ? body.draft : (ctx.savedDraft || '');

    let text: string;
    let failed = false;
    if (level === 'assist' && assistNeedsDraft(draft)) {
      text = ASSIST_NEED_DRAFT; // AI를 부르지 않고 안내
    } else if (!deps.gemini) {
      text = ruleReply(level, ctx.step, message, draft); // AI 키 없음 → 기본 도우미
    } else {
      try {
        const res = await deps.gemini({
          systemInstruction: { parts: [{ text: systemPrompt(level, ctx.assignment, ctx.step, draft) }] },
          contents: buildContents(ctx.history || [], message),
        });
        if (res?.promptFeedback?.blockReason) throw new Error('blocked');
        text = extractText(res);
        if (!text) throw new Error('empty');
        text = text.slice(0, 3000);
      } catch (e) {
        failed = true;
        text = geminiErrorMessage(e);
      }
    }
    await deps.rpc('ai_finish', { p_token: token, p_step_id: stepId, p_text: text, p_error: failed });
    return json(failed ? 502 : 200, failed ? { error: text } : { text });
  };
}

/* -------- ai-report: { token } → Report -------- */
export function reportHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return json(405, { error: 'POST만 받아요.' });
    const body = await readBody(req);
    const token = String(body?.token || '');
    if (!UUID_RE.test(token)) return json(400, { error: '요청 형식이 올바르지 않아요.' });

    const { data: ctx, error } = await deps.rpc('report_begin', { p_token: token, p_limit: deps.reportLimit ?? 20 });
    if (error) return json(500, { error: '서버 오류가 생겼어요. 잠시 뒤 다시 시도해 주세요.' });
    if (ctx?.error) return json(ctx.status || 400, { error: ctx.error });

    const a = ctx.assignment, s = ctx.submission;
    const prompt = reportPrompt(a, s);
    if (!deps.gemini || !prompt) return json(200, ruleReport(a, s, 'basic')); // AI 키가 없거나 직접 단계 기록이 없으면 AI 없이

    try {
      const res = await deps.gemini({
        systemInstruction: { parts: [{ text: prompt.system }] },
        contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: REPORT_SCHEMA },
      });
      const parsed = parseAiReport(extractText(res), a, s);
      if (parsed) return json(200, parsed);
    } catch (_e) {
      // 아래 규칙 기반 리포트로 대체
    }
    return json(200, ruleReport(a, s));
  };
}
