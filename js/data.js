/*
 * 탐로 기본 데이터 (data.js)
 * - AI 허용 수준 정의, 수행 양식 템플릿
 * - TamroMockAI: 백엔드 연결 전에 쓰는 예시 AI 응답·리포트 생성기
 *   (백엔드가 연결되면 api.js가 더 이상 이걸 부르지 않는다)
 */
window.TamroData = (function () {
  // role: 화면 표시용 역할 묶음. 'ai' = AI와 함께하는 단계(빈 원), 'direct' = 학생이 직접 탐구하는 단계(찬 원)
  // AI 허용 정책 자체(free/assist/direct)는 바뀌지 않는다.
  const LEVELS = {
    free: {
      role: 'ai',
      label: 'AI 자유',
      tag: '자유',
      title: '아이디어와 자료 찾기에 AI를 써도 돼요',
      desc: 'AI와 나눈 대화는 기록돼요. 찾은 자료는 출처를 꼭 남겨 주세요.'
    },
    assist: {
      role: 'ai',
      label: 'AI 보조',
      tag: '보조',
      title: '먼저 직접 쓰고, AI에게는 피드백만 받아요',
      desc: 'AI는 질문과 조언만 하고 대신 써 주지 않아요.'
    },
    direct: {
      role: 'direct',
      label: '직접 탐구',
      tag: '직접 탐구',
      title: '이 단계는 AI 없이 내 생각으로 해요',
      desc: '면접에서 "왜 그렇게 했나요?"라고 물을 부분이에요. 판단한 이유를 함께 기록해요.'
    }
  };

  const TEMPLATES = [
    {
      id: 'inquiry',
      name: '탐구 보고서',
      desc: '과학·사회 탐구, 실험 보고서',
      steps: [
        { title: '주제 정하기', aiLevel: 'free', task: '관심 있는 현상이나 질문 후보를 3개 이상 모으고 그중 하나를 고릅니다.', recordPrompt: '고른 주제와 후보들' },
        { title: '배경 자료 조사', aiLevel: 'free', task: '주제와 관련된 개념과 선행 연구를 찾아 핵심만 정리합니다.', recordPrompt: '핵심 자료 요약' },
        { title: '탐구 질문과 가설', aiLevel: 'direct', task: '확인하고 싶은 질문을 한 문장으로 쓰고, 예상 결과(가설)를 세웁니다.', recordPrompt: '탐구 질문과 가설' },
        { title: '탐구 방법 설계', aiLevel: 'assist', task: '실험·조사 방법을 정하고, 바꿀 변인과 고정할 변인을 구분합니다.', recordPrompt: '탐구 방법과 변인' },
        { title: '결과 분석과 해석', aiLevel: 'direct', task: '얻은 결과를 표나 그래프로 정리하고 무엇을 뜻하는지 해석합니다.', recordPrompt: '결과와 해석' },
        { title: '결론과 성찰', aiLevel: 'direct', task: '가설이 맞았는지, 탐구의 한계와 다음에 해 볼 탐구를 정리합니다.', recordPrompt: '결론, 한계, 다음 탐구' },
        { title: '보고서 다듬기', aiLevel: 'assist', task: '전체 보고서의 구성과 문장을 다듬습니다.', recordPrompt: '최종 보고서 (붙여넣기)' }
      ]
    },
    {
      id: 'column',
      name: '칼럼·논술',
      desc: '인물 칼럼, 주장하는 글',
      steps: [
        { title: '인물·주제 조사', aiLevel: 'free', task: '다룰 인물이나 주제의 생애, 배경, 쟁점을 조사합니다.', recordPrompt: '조사한 내용 요약' },
        { title: '나의 관점 정하기', aiLevel: 'direct', task: '이 글에서 내가 말하고 싶은 핵심 주장을 한 문장으로 정합니다.', recordPrompt: '핵심 주장' },
        { title: '근거 고르기', aiLevel: 'assist', task: '주장을 뒷받침할 근거 2~3개를 고르고 순서를 정합니다.', recordPrompt: '근거와 글의 순서' },
        { title: '초안 쓰기', aiLevel: 'direct', task: 'AI 없이 처음부터 끝까지 초안을 씁니다.', recordPrompt: '초안' },
        { title: '퇴고', aiLevel: 'assist', task: '초안을 다시 읽고 표현과 논리를 다듬습니다.', recordPrompt: '최종 글 (붙여넣기)' }
      ]
    },
    {
      id: 'stats',
      name: '통계 포스터',
      desc: '자료 수집·분석, 그래프 해석',
      steps: [
        { title: '주제와 자료 찾기', aiLevel: 'free', task: '관심 주제를 정하고 공공데이터 등 쓸 수 있는 자료를 찾습니다.', recordPrompt: '주제와 자료' },
        { title: '통계적 질문 세우기', aiLevel: 'direct', task: '자료로 답할 수 있는 질문을 한 문장으로 세웁니다.', recordPrompt: '통계적 질문' },
        { title: '자료 정리와 그래프', aiLevel: 'assist', task: '자료를 정리하고 질문에 맞는 그래프를 고릅니다.', recordPrompt: '정리한 자료와 그래프 설명' },
        { title: '해석과 결론', aiLevel: 'direct', task: '그래프가 보여 주는 것을 해석하고 질문에 대한 답을 씁니다.', recordPrompt: '해석과 결론' },
        { title: '포스터 다듬기', aiLevel: 'assist', task: '포스터의 제목, 배치, 문장을 다듬습니다.', recordPrompt: '포스터 문구' }
      ]
    },
    {
      id: 'blank',
      name: '빈 양식',
      desc: '단계를 직접 설계',
      steps: [
        { title: '1단계', aiLevel: 'free', task: '', recordPrompt: '' }
      ]
    }
  ];

  return { LEVELS, TEMPLATES };
})();

window.TamroMockAI = (function () {
  const NOTE = '[데모 응답] 실제 AI는 백엔드 연결 후 동작해요.\n\n';

  function firstSentence(text, max) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    const m = t.match(/^(.+?[.!?。])(\s|$)/);
    let s = m ? m[1] : t;
    if (s.length > max) s = s.slice(0, max - 1) + '…';
    return s;
  }

  // 받침 여부에 따라 조사 고르기: pp('보고서', '을', '를') → '보고서를'
  function pp(word, withBatchim, without) {
    const w = String(word || '');
    const c = w.charCodeAt(w.length - 1);
    if (c >= 0xac00 && c <= 0xd7a3) {
      return w + (((c - 0xac00) % 28) ? withBatchim : without);
    }
    return w + withBatchim;
  }

  function keyword(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > 18 ? t.slice(0, 18) + '…' : t;
  }

  function reply({ step, mode, message, draft }) {
    const msg = String(message || '').trim();

    if (mode === 'assist') {
      if (/(써\s*줘|써줘|작성해|만들어\s*줘|대신)/.test(msg)) {
        return NOTE + '이 단계는 AI 보조 단계라서 대신 써 드릴 수 없어요. 먼저 직접 쓴 내용을 작업 칸에 적어 주시면, 부족한 점을 질문과 조언으로 알려 드릴게요.';
      }
      const d = String(draft || '').trim();
      if (d.length < 10) {
        return NOTE + 'AI 보조 단계에서는 직접 쓴 초안이 있어야 피드백을 줄 수 있어요. 작업 칸에 먼저 내 생각을 적고 다시 요청해 주세요.';
      }
      const tips = [];
      const sentences = d.split(/[.!?。\n]+/).filter(s => s.trim().length > 3).length;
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
        tips.push('문장이 ' + sentences + '개뿐이에요. 과정이 드러나도록 단계별로 나눠 써 보세요.');
      }
      if (tips.length === 0) {
        tips.push('구성이 잘 잡혀 있어요. 읽는 사람이 가장 궁금해할 부분이 어디인지 생각해 보고, 그 부분을 앞쪽으로 옮겨 보세요.');
      }
      return NOTE + '직접 쓴 초안을 읽고 드리는 피드백이에요.\n' + tips.map((t, i) => (i + 1) + '. ' + t).join('\n') + '\n\n고친 내용은 직접 반영해 주세요.';
    }

    // free
    const k = keyword(msg) || step.title;
    return NOTE +
      '"' + k + '"에 대해 이렇게 넓혀 볼 수 있어요.\n' +
      '1. 개념: 핵심 용어의 정의를 먼저 정리하고 교과서 어느 단원과 이어지는지 찾아보세요.\n' +
      '2. 자료: 학술 검색(RISS, KCI)이나 공공데이터포털에서 관련 키워드로 검색해 보세요.\n' +
      '3. 질문 후보: 어떤 조건에서 결과가 달라질지 생각해 보세요.\n\n' +
      '참고한 자료는 출처 칸에 꼭 남겨 주세요.';
  }

  function report({ assignment, submission }) {
    const steps = assignment.steps || [];
    const rec = submission.steps || {};
    const direct = steps.filter(s => s.aiLevel === 'direct');
    const free = steps.filter(s => s.aiLevel === 'free');

    const decisions = direct
      .filter(s => rec[s.id] && rec[s.id].content && rec[s.id].content.trim())
      .map(s => ({
        step: s.title,
        summary: firstSentence(rec[s.id].content, 90),
        why: firstSentence(rec[s.id].reflection, 90)
      }));

    const questions = [];
    decisions.slice(0, 3).forEach(d => {
      const quote = d.summary.replace(/[.!?。…\s]+$/, '');
      questions.push('"' + d.step + '" 단계에서 "' + quote + '"라고 정했는데, 다른 선택지 대신 이렇게 정한 이유는 무엇인가요?');
    });
    const fixed = [
      '이 탐구에서 AI는 어디에 썼고, 어디는 직접 했나요?',
      '다시 탐구한다면 무엇을 바꾸고 싶나요?',
      '이 탐구가 앞으로의 진로나 다음 공부와 어떻게 이어지나요?',
      '탐구하면서 가장 예상과 달랐던 점은 무엇이었나요?',
      '이 탐구의 한계는 무엇이고, 그 한계를 어떻게 보완할 수 있을까요?'
    ];
    for (let i = 0; questions.length < 5 && i < fixed.length; i++) questions.push(fixed[i]);

    let script = '저는 ' + (assignment.subject ? assignment.subject + ' ' : '') + '수행평가에서 ' + pp(assignment.title, '을', '를') + ' 진행했습니다. ';
    // 1분(약 300자) 안팎이 되도록: 판단 이유는 첫 결정에만 붙이고, 길면 뒤 결정은 생략
    decisions.forEach((d, i) => {
      const part = d.step + ' 단계에서는 ' + d.summary + ' ' + (i === 0 && d.why ? d.why + ' ' : '');
      if (i === 0 || script.length + part.length < 300) script += part;
    });
    if (free.length && direct.length) {
      script += '이 과정에서 AI는 ' + free.map(s => s.title).join(', ') + '에 활용했고, ';
      script += pp(direct.map(s => s.title).join(', '), '은', '는') + ' 직접 판단했습니다.';
    }
    script = script.replace(/\s+/g, ' ').trim();

    let aiMessages = 0;
    Object.values(rec).forEach(r => {
      aiMessages += (r.aiLog || []).filter(m => m.role === 'user').length;
    });

    const missing = direct.filter(s => !(rec[s.id] && rec[s.id].done)).map(s => s.title);

    return {
      decisions,
      questions,
      script,
      missing,
      stats: {
        total: steps.length,
        done: steps.filter(s => rec[s.id] && rec[s.id].done).length,
        directTotal: direct.length,
        directDone: direct.length - missing.length,
        aiMessages
      }
    };
  }

  return { reply, report };
})();
