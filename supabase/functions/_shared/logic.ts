// 탐로 AI 함수 공통 로직 (외부 연결 없는 순수 함수 → 테스트 가능)

export type Step = { id: string; title: string; aiLevel: string; task?: string; recordPrompt?: string };
export type LogEntry = { role: 'user' | 'ai'; text: string; at?: number; error?: boolean };
export type Content = { role: 'user' | 'model'; parts: { text: string }[] };

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ---------------- 대화 프롬프트 ---------------- */

export function systemPrompt(level: string, assignment: { title: string; subject?: string }, step: Step, draft: string): string {
  const head =
    `수행평가: "${assignment.title}"${assignment.subject ? ` (${assignment.subject})` : ''}\n` +
    `지금 단계: "${step.title}"${step.task ? ` — ${step.task}` : ''}\n`;
  if (level === 'assist') {
    return (
      '너는 고등학생이 직접 쓴 글에 피드백만 주는 코치다.\n' + head +
      `학생이 작업 칸에 직접 쓴 초안:\n"""\n${draft.slice(0, 4000)}\n"""\n` +
      '규칙:\n' +
      '- 학생 대신 문장이나 문단을 써 주지 않는다. 고쳐 쓴 예시 문장도 주지 않는다.\n' +
      '- 초안의 부족한 점을 질문 2~3개와 짧은 조언으로만 알려 준다.\n' +
      '- 학생이 대신 써 달라고 하면 정중히 거절하고, 먼저 무엇을 써 보면 좋을지 알려 준다.\n' +
      '- 한국어로 300자 이내. 마지막 줄에 "고친 내용은 직접 반영해 주세요."를 붙인다.'
    );
  }
  return (
    '너는 고등학생의 수행평가 탐구를 돕는 조력자다.\n' + head +
    '규칙:\n' +
    '- 학생이 주제를 넓히고 자료를 찾도록 돕는다. 개념 설명, 자료를 찾을 곳, 탐구 질문 후보를 제시한다.\n' +
    '- 없는 논문, 통계, 링크를 지어내지 않는다. 확실하지 않은 내용은 "확인 필요"라고 표시한다.\n' +
    '- 보고서 문장이나 완성된 답안을 대신 써 주지 않는다.\n' +
    '- 한국어로 300자 안팎, 목록은 3개 이내. 마지막 줄에 "참고한 자료는 출처 칸에 남겨 주세요."를 붙인다.'
  );
}

// 저장된 대화 기록 → Gemini contents (user/model 번갈아, user로 시작·끝)
export function buildContents(history: LogEntry[], message: string): Content[] {
  const items = (history || [])
    .filter((m) => m && !m.error && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({ role: m.role === 'ai' ? 'model' : 'user', text: m.text.trim() }) as { role: 'user' | 'model'; text: string });
  items.push({ role: 'user', text: message.trim() });
  while (items.length && items[0].role !== 'user') items.shift();
  const out: Content[] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (last && last.role === it.role) last.parts[0].text += '\n\n' + it.text;
    else out.push({ role: it.role, parts: [{ text: it.text }] });
  }
  return out;
}

// AI 보조 단계에서 초안이 너무 짧으면 AI를 부르지 않고 안내만
export function assistNeedsDraft(draft: string): boolean {
  return (draft || '').trim().length < 10;
}
export const ASSIST_NEED_DRAFT =
  'AI 보조 단계에서는 직접 쓴 초안이 있어야 피드백을 줄 수 있어요. 작업 칸에 먼저 내 생각을 적고 다시 요청해 주세요.';

/* ---------------- 기본 도우미 (AI 키가 없을 때 규칙으로 답하기) ---------------- */

export const BASIC_NOTE = '[기본 도우미] 지금은 AI 대신 정해진 규칙으로 안내해요.\n\n';

function keyword(text: string): string {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > 18 ? t.slice(0, 18) + '…' : t;
}

export function ruleReply(level: string, step: Step, message: string, draft: string): string {
  const msg = String(message || '').trim();
  if (level === 'assist') {
    if (/(써\s*줘|작성해|만들어\s*줘|대신)/.test(msg)) {
      return BASIC_NOTE + '이 단계는 AI 보조 단계라서 대신 써 드릴 수 없어요. 먼저 직접 쓴 내용을 작업 칸에 적어 주시면, 부족한 점을 질문과 조언으로 알려 드릴게요.';
    }
    const d = String(draft || '').trim();
    if (assistNeedsDraft(d)) return ASSIST_NEED_DRAFT;
    const tips: string[] = [];
    const sentences = d.split(/[.!?。\n]+/).filter((s) => s.trim().length > 3).length;
    if (!/(때문|왜냐하면|따라서|그래서|그러므로|므로)/.test(d)) {
      tips.push('이유를 설명하는 연결어가 보이지 않아요. "왜 그렇게 정했는지"를 한 문장 더하면 설득력이 커져요.');
    }
    if (!/\d/.test(d) && /(방법|설계|결과|자료|그래프)/.test(step.title)) {
      tips.push('숫자(횟수, 양, 기간 등)가 없어요. 구체적인 수치를 넣으면 다른 사람이 따라 할 수 있어요.');
    }
    if (/(방법|설계)/.test(step.title) && !/변인/.test(d)) {
      tips.push('바꿀 변인과 고정할 변인을 나눠서 적어 보세요.');
    }
    if (sentences < 3) {
      tips.push(`문장이 ${sentences}개뿐이에요. 과정이 드러나도록 단계별로 나눠 써 보세요.`);
    }
    if (!tips.length) {
      tips.push('구성이 잘 잡혀 있어요. 읽는 사람이 가장 궁금해할 부분이 어디인지 생각해 보고, 그 부분을 앞쪽으로 옮겨 보세요.');
    }
    return BASIC_NOTE + '직접 쓴 초안을 읽고 드리는 피드백이에요.\n' +
      tips.map((t, i) => `${i + 1}. ${t}`).join('\n') + '\n\n고친 내용은 직접 반영해 주세요.';
  }
  const k = keyword(msg) || step.title;
  return BASIC_NOTE +
    `"${k}"에 대해 이렇게 넓혀 볼 수 있어요.\n` +
    '1. 개념: 핵심 용어의 정의를 먼저 정리하고 교과서 어느 단원과 이어지는지 찾아보세요.\n' +
    '2. 자료: 학술 검색(RISS, KCI)이나 공공데이터포털에서 관련 키워드로 검색해 보세요.\n' +
    '3. 질문 후보: 어떤 조건에서 결과가 달라질지 생각해 보세요.\n\n' +
    '참고한 자료는 출처 칸에 남겨 주세요.';
}

// Gemini 응답에서 글자만 꺼내기 (생각 과정 부분은 제외)
export function extractText(data: any): string {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.filter((p: any) => !p?.thought && typeof p?.text === 'string').map((p: any) => p.text).join('').trim();
}

/* ---------------- 면접 리포트 ---------------- */

export type Submission = { student?: string; steps?: Record<string, any>; submittedAt?: number | null };
export type Assignment = { title: string; subject?: string; steps: Step[] };
export type Report = {
  decisions: { step: string; summary: string; why: string }[];
  questions: string[];
  script: string;
  missing: string[];
  stats: { total: number; done: number; directTotal: number; directDone: number; aiMessages: number };
  source: 'ai' | 'rule' | 'basic'; // rule: AI 실패로 대체, basic: AI 없이 기록만으로 만든 기본 리포트
};

const FIXED_QUESTIONS = [
  '이 탐구에서 AI는 어디에 썼고, 어디는 직접 했나요?',
  '다시 탐구한다면 무엇을 바꾸고 싶나요?',
  '이 탐구가 앞으로의 진로나 다음 공부와 어떻게 이어지나요?',
  '탐구하면서 가장 예상과 달랐던 점은 무엇이었나요?',
  '이 탐구의 한계는 무엇이고, 그 한계를 어떻게 보완할 수 있을까요?',
];

function firstSentence(text: string, max: number): string {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const m = t.match(/^(.+?[.!?。])(\s|$)/);
  let s = m ? m[1] : t;
  if (s.length > max) s = s.slice(0, max - 1) + '…';
  return s;
}

function pp(word: string, withBatchim: string, without: string): string {
  const c = word.charCodeAt(word.length - 1);
  if (c >= 0xac00 && c <= 0xd7a3) return word + (((c - 0xac00) % 28) ? withBatchim : without);
  return word + withBatchim;
}

export function computeStats(a: Assignment, s: Submission) {
  const rec = s.steps || {};
  const direct = a.steps.filter((x) => x.aiLevel === 'direct');
  const missing = direct.filter((x) => !(rec[x.id] && rec[x.id].done)).map((x) => x.title);
  let aiMessages = 0;
  Object.values(rec).forEach((r: any) => {
    aiMessages += (r?.aiLog || []).filter((m: any) => m.role === 'user').length;
  });
  return {
    missing,
    stats: {
      total: a.steps.length,
      done: a.steps.filter((x) => rec[x.id] && rec[x.id].done).length,
      directTotal: direct.length,
      directDone: direct.length - missing.length,
      aiMessages,
    },
  };
}

// AI 없이 만드는 규칙 기반 리포트 (AI 키가 없거나 AI가 실패했을 때)
export function ruleReport(a: Assignment, s: Submission, source: 'rule' | 'basic' = 'rule'): Report {
  const rec = s.steps || {};
  const direct = a.steps.filter((x) => x.aiLevel === 'direct');
  const free = a.steps.filter((x) => x.aiLevel === 'free');
  const decisions = direct
    .filter((x) => rec[x.id]?.content?.trim())
    .map((x) => ({ step: x.title, summary: firstSentence(rec[x.id].content, 90), why: firstSentence(rec[x.id].reflection, 90) }));
  const questions: string[] = [];
  decisions.slice(0, 3).forEach((d) => {
    questions.push(`"${d.step}" 단계에서 "${d.summary.replace(/[.!?。…\s]+$/, '')}"라고 정했는데, 다른 선택지 대신 이렇게 정한 이유는 무엇인가요?`);
  });
  for (let i = 0; questions.length < 5 && i < FIXED_QUESTIONS.length; i++) questions.push(FIXED_QUESTIONS[i]);
  let script = `저는 ${a.subject ? a.subject + ' ' : ''}수행평가에서 ${pp(a.title, '을', '를')} 진행했습니다. `;
  decisions.forEach((d, i) => {
    const part = `${d.step} 단계에서는 ${d.summary} ${i === 0 && d.why ? d.why + ' ' : ''}`;
    if (i === 0 || script.length + part.length < 300) script += part;
  });
  if (free.length && direct.length) {
    script += `이 과정에서 AI는 ${free.map((x) => x.title).join(', ')}에 활용했고, ${pp(direct.map((x) => x.title).join(', '), '은', '는')} 직접 판단했습니다.`;
  }
  const { missing, stats } = computeStats(a, s);
  return { decisions, questions, script: script.replace(/\s+/g, ' ').trim(), missing, stats, source };
}

export function reportPrompt(a: Assignment, s: Submission): { system: string; user: string } | null {
  const rec = s.steps || {};
  const direct = a.steps.filter((x) => x.aiLevel === 'direct' && rec[x.id]?.content?.trim());
  if (!direct.length) return null;
  const ai = a.steps.filter((x) => x.aiLevel !== 'direct').map((x) => x.title);
  const system =
    '너는 대학 입시 면접관이자 학생의 면접 준비를 돕는 코치다.\n' +
    '아래는 고등학생이 수행평가에서 AI 없이 직접 한 단계의 기록이다.\n' +
    '규칙:\n' +
    '- 학생 기록에 있는 내용만 근거로 쓴다. 기록에 없는 활동, 수치, 결과를 지어내지 않는다.\n' +
    '- decisions: 직접 한 단계마다 {step: 단계 이름 그대로, summary: 학생이 정한 것 한 문장, why: 학생이 적은 이유 한 문장}.\n' +
    '- questions: 예상 면접 질문 정확히 5개. 3개 이상은 학생의 구체적인 결정의 이유를 묻는다.\n' +
    '- script: 학생 1인칭 "저는 ~했습니다" 말투, 280~320자, 1분 안에 말할 수 있게.\n' +
    '- 모두 한국어.';
  const user =
    `수행평가: "${a.title}"${a.subject ? ` (${a.subject})` : ''}\n` +
    `AI와 함께한 단계: ${ai.join(', ') || '없음'}\n\n` +
    direct.map((x, i) =>
      `[직접 탐구 ${i + 1}] ${x.title}\n- 기록: ${String(rec[x.id].content).slice(0, 2000)}\n- 판단 이유: ${String(rec[x.id].reflection || '').slice(0, 1000)}`
    ).join('\n\n');
  return { system, user };
}

export const REPORT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    decisions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { step: { type: 'STRING' }, summary: { type: 'STRING' }, why: { type: 'STRING' } },
        required: ['step', 'summary', 'why'],
      },
    },
    questions: { type: 'ARRAY', items: { type: 'STRING' } },
    script: { type: 'STRING' },
  },
  required: ['decisions', 'questions', 'script'],
};

// AI가 만든 JSON을 검사해 리포트로. 형식이 맞지 않으면 null
export function parseAiReport(text: string, a: Assignment, s: Submission): Report | null {
  let data: any;
  try {
    data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return null;
  }
  if (!data || !Array.isArray(data.decisions) || !Array.isArray(data.questions) || typeof data.script !== 'string') return null;
  const decisions = data.decisions
    .filter((d: any) => d && typeof d.step === 'string' && typeof d.summary === 'string')
    .slice(0, 10)
    .map((d: any) => ({ step: d.step.slice(0, 60), summary: d.summary.slice(0, 300), why: String(d.why || '').slice(0, 300) }));
  const questions = data.questions.filter((q: any) => typeof q === 'string' && q.trim()).map((q: string) => q.trim().slice(0, 300)).slice(0, 5);
  for (let i = 0; questions.length < 5 && i < FIXED_QUESTIONS.length; i++) {
    if (!questions.includes(FIXED_QUESTIONS[i])) questions.push(FIXED_QUESTIONS[i]);
  }
  const script = data.script.trim().slice(0, 700);
  if (!decisions.length || !script) return null;
  const { missing, stats } = computeStats(a, s);
  return { decisions, questions, script, missing, stats, source: 'ai' };
}
