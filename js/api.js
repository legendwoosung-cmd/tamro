/*
 * 탐로 데이터 계층 (api.js)
 * ------------------------------------------------------------
 * 화면 코드는 데이터를 오직 이 파일의 TamroAPI 함수로만 읽고 쓴다.
 *
 * 지금은 "데모 모드": 브라우저 저장소(localStorage)에 저장하고,
 * AI 응답은 data.js의 TamroMockAI가 만든 예시 응답을 쓴다.
 * → 같은 브라우저 안에서만 교사·학생 데이터가 공유된다.
 *
 * 백엔드가 생기면 CONFIG.baseUrl에 서버 주소를 넣고,
 * 각 함수 안의 "데모 구현" 부분을 fetch 호출로 바꾸면 된다.
 * 함수 이름·입력·출력 모양은 BACKEND_HANDOFF.md에 정리돼 있다.
 * 모든 함수는 Promise를 돌려준다(백엔드로 바꿔도 화면 코드는 그대로).
 */
window.TamroAPI = (function () {
  const CONFIG = {
    baseUrl: '' // 예: 'https://tamro-api.example.com' — 비어 있으면 데모 모드
  };

  const KEY = 'tamro.v1';
  let memory = null; // localStorage를 못 쓰는 환경용 대체 저장소

  function emptyDB() {
    return { assignments: {}, submissions: {} };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : emptyDB();
    } catch (e) {
      if (!memory) memory = emptyDB();
      return memory;
    }
  }

  function save(db) {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch (e) {
      memory = db;
    }
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function newCode(db) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0,O,1,I 제외
    let code;
    do {
      code = '';
      for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
    } while (Object.values(db.assignments).some(a => a.code === code));
    return code;
  }

  function subKey(assignmentId, student) {
    return assignmentId + '::' + student;
  }

  const clone = o => JSON.parse(JSON.stringify(o));
  const ok = v => Promise.resolve(clone(v));

  return {
    CONFIG,
    isDemo: () => !CONFIG.baseUrl,

    /* ---------- 수행(과제) ---------- */

    // 교사의 수행 목록 (최근 것 먼저)
    listAssignments() {
      const db = load();
      const list = Object.values(db.assignments).sort((a, b) => b.createdAt - a.createdAt);
      return ok(list);
    },

    getAssignment(id) {
      const a = load().assignments[id];
      return a ? ok(a) : Promise.reject(new Error('수행을 찾을 수 없어요.'));
    },

    // 학생이 입장 코드로 수행 찾기
    getAssignmentByCode(code) {
      const c = String(code || '').trim().toUpperCase();
      const a = Object.values(load().assignments).find(x => x.code === c);
      return a ? ok(a) : Promise.reject(new Error('입장 코드를 다시 확인해 주세요.'));
    },

    // data: { title, subject, description, dueDate, steps: [{ id, title, aiLevel, task, recordPrompt }] }
    createAssignment(data) {
      const db = load();
      const a = Object.assign({}, data, { id: uid(), code: newCode(db), createdAt: Date.now() });
      a.steps = (a.steps || []).map(s => Object.assign({}, s, { id: s.id || uid() }));
      db.assignments[a.id] = a;
      save(db);
      return ok(a);
    },

    updateAssignment(id, data) {
      const db = load();
      if (!db.assignments[id]) return Promise.reject(new Error('수행을 찾을 수 없어요.'));
      const a = Object.assign({}, db.assignments[id], data, { id });
      a.steps = (a.steps || []).map(s => Object.assign({}, s, { id: s.id || uid() }));
      db.assignments[id] = a;
      save(db);
      return ok(a);
    },

    deleteAssignment(id) {
      const db = load();
      delete db.assignments[id];
      Object.keys(db.submissions).forEach(k => {
        if (db.submissions[k].assignmentId === id) delete db.submissions[k];
      });
      save(db);
      return ok(true);
    },

    /* ---------- 학생 진행 기록 ---------- */

    // 없으면 빈 기록을 만들어 돌려준다
    // 기록 모양: { assignmentId, student, steps: { [stepId]: { content, source, reflection, aiLog: [{role,text,at}], done } }, submittedAt }
    getSubmission(assignmentId, student) {
      const db = load();
      const k = subKey(assignmentId, student);
      if (!db.submissions[k]) {
        db.submissions[k] = { assignmentId, student, steps: {}, startedAt: Date.now(), submittedAt: null };
        save(db);
      }
      return ok(db.submissions[k]);
    },

    saveSubmission(sub) {
      const db = load();
      sub.updatedAt = Date.now();
      db.submissions[subKey(sub.assignmentId, sub.student)] = sub;
      save(db);
      return ok(sub);
    },

    listSubmissions(assignmentId) {
      const db = load();
      return ok(Object.values(db.submissions).filter(s => s.assignmentId === assignmentId));
    },

    submit(assignmentId, student) {
      const db = load();
      const k = subKey(assignmentId, student);
      if (!db.submissions[k]) return Promise.reject(new Error('기록이 없어요.'));
      db.submissions[k].submittedAt = Date.now();
      save(db);
      return ok(db.submissions[k]);
    },

    /* ---------- AI ---------- */

    // mode: 'free'(AI 자유) | 'assist'(AI 보조: 피드백만)
    // 돌려주는 값: { text }
    aiChat({ assignment, step, mode, message, draft }) {
      // 데모 구현: 예시 응답. 백엔드 연결 후 POST /api/ai/chat 로 교체
      return new Promise(resolve => {
        setTimeout(() => resolve({ text: window.TamroMockAI.reply({ assignment, step, mode, message, draft }) }), 450);
      });
    },

    // 돌려주는 값: { decisions:[{step, summary, why}], questions:[...], script, stats:{...} }
    generateReport({ assignment, submission }) {
      // 데모 구현: 학생 기록으로 규칙 기반 리포트 생성. 백엔드 연결 후 POST /api/ai/report 로 교체
      return new Promise(resolve => {
        setTimeout(() => resolve(window.TamroMockAI.report({ assignment, submission })), 300);
      });
    },

    /* ---------- 데모용 ---------- */
    seedDemo() {
      const db = load();
      const existing = Object.values(db.assignments).find(a => a.isDemo);
      if (existing) return ok(existing);
      const t = window.TamroData.TEMPLATES.find(x => x.id === 'inquiry');
      return this.createAssignment({
        title: '물질과 에너지 탐구보고서',
        subject: '물질과 에너지',
        description: '생활 속 현상에서 질문을 찾아 실험이나 자료로 탐구하고 보고서를 작성합니다.',
        dueDate: '',
        isDemo: true,
        steps: clone(t.steps)
      });
    }
  };
})();
