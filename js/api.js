/*
 * 탐로 데이터 계층 (api.js)
 * ------------------------------------------------------------
 * 화면 코드(app.js)는 데이터를 오직 여기의 함수로만 읽고 쓴다.
 *
 *   window.TamroAPI      : 실제로 쓰는 쪽. js/config.js에 서버 주소가 있으면 서버 모드,
 *                          없으면 데모 모드(브라우저 저장소)
 *   window.TamroDemoAPI  : 언제나 데모 모드. 소개 화면의 "예시 수행으로 체험"에 쓴다.
 *
 * 두 모드는 같은 함수 이름·입력·출력을 가진다. 모든 함수는 Promise를 돌려준다.
 */
(function () {
  const clone = o => JSON.parse(JSON.stringify(o));
  const ok = v => Promise.resolve(clone(v));
  const fail = (msg, extra) => Promise.reject(Object.assign(new Error(msg), extra || {}));

  function lsGet(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function lsSet(key, v) {
    try {
      if (v === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(v));
    } catch (e) { /* 저장 불가 환경 */ }
  }

  // 입력 검사 (서버와 같은 규칙, 같은 문구)
  function checkJoin(code, student, pin) {
    const c = String(code || '').trim().toUpperCase();
    const n = String(student || '').trim();
    if (c.length !== 6) return { error: '입장 코드 6자리를 입력해 주세요.' };
    if (n.length < 1 || n.length > 20) return { error: '이름 또는 반·번호를 1~20자로 적어 주세요.' };
    if (!/^[0-9]{4}$/.test(String(pin || ''))) return { error: '비밀번호는 숫자 4자리예요.' };
    return { code: c, student: n, pin: String(pin) };
  }

  /* =========================================================
     데모 모드: 이 브라우저 localStorage에만 저장
     ========================================================= */
  function makeDemo() {
    const KEY = 'tamro.v1';
    let memory = null;

    function load() {
      try {
        const raw = localStorage.getItem(KEY);
        return raw ? JSON.parse(raw) : { assignments: {}, submissions: {} };
      } catch (e) {
        if (!memory) memory = { assignments: {}, submissions: {} };
        return memory;
      }
    }
    function save(db) {
      try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { memory = db; }
    }
    function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
    function newCode(db) {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let code;
      do {
        code = '';
        for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
      } while (Object.values(db.assignments).some(a => a.code === code));
      return code;
    }
    const subKey = (aid, student) => aid + '::' + student;
    const sessKey = aid => 'tamro.session.demo.' + aid;
    function publicSub(s) {
      const c = clone(s);
      delete c.pin;
      return c;
    }

    return {
      mode: 'demo',
      isDemo: () => true,
      stats: () => Promise.resolve({ total: 16, offline: 16 }),
      payReady: () => false,
      tossClientKey: () => '',
      payCreate: () => Promise.reject(new Error('결제는 서버에 연결된 사이트에서만 할 수 있어요.')),
      payConfirm: () => Promise.reject(new Error('결제는 서버에 연결된 사이트에서만 할 수 있어요.')),

      auth: {
        required: false,
        current: () => Promise.resolve(null),
        signIn: () => fail('데모 모드에서는 로그인이 필요 없어요.'),
        signUp: () => fail('데모 모드에서는 로그인이 필요 없어요.'),
        signOut: () => Promise.resolve(),
        onChange: () => {}
      },

      /* ----- 교사 ----- */
      listAssignments() {
        return ok(Object.values(load().assignments).sort((a, b) => b.createdAt - a.createdAt));
      },
      getAssignment(id) {
        const a = load().assignments[id];
        return a ? ok(a) : fail('수행을 찾을 수 없어요.');
      },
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
        if (!db.assignments[id]) return fail('수행을 찾을 수 없어요.');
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
      listSubmissions(aid) {
        return ok(Object.values(load().submissions).filter(s => s.assignmentId === aid).map(publicSub));
      },
      resetPin(aid, student) {
        const db = load();
        const s = db.submissions[subKey(aid, student)];
        if (!s) return fail('학생을 찾을 수 없어요.');
        delete s.pin;
        save(db);
        return ok(true);
      },

      /* ----- 학생 ----- */
      joinAssignment(code, student, pin) {
        const v = checkJoin(code, student, pin);
        if (v.error) return fail(v.error);
        const db = load();
        const a = Object.values(db.assignments).find(x => x.code === v.code);
        if (!a) return fail('입장 코드를 다시 확인해 주세요.');
        const k = subKey(a.id, v.student);
        let s = db.submissions[k];
        if (!s) {
          s = db.submissions[k] = { assignmentId: a.id, student: v.student, steps: {}, startedAt: Date.now(), submittedAt: null, pin: v.pin };
        } else if (!s.pin) {
          s.pin = v.pin;
        } else if (s.pin !== v.pin) {
          return fail('비밀번호가 맞지 않아요. 이 이름으로 처음 들어올 때 정한 4자리를 입력해 주세요.');
        }
        save(db);
        lsSet(sessKey(a.id), { student: v.student });
        return ok({ assignment: a, submission: publicSub(s) });
      },
      getStudentSession(aid) {
        const db = load();
        const a = db.assignments[aid];
        let sess = lsGet(sessKey(aid));
        if (!sess) {
          // 이전 버전 데모 기록 호환
          try {
            const old = localStorage.getItem('tamro.student.' + aid);
            if (old) sess = { student: old };
          } catch (e) { /* 무시 */ }
        }
        if (!a) return fail('수행을 찾을 수 없어요.', { needJoin: true });
        if (!sess) return fail('먼저 입장해 주세요.', { needJoin: true, code: a.code });
        const k = subKey(aid, sess.student);
        if (!db.submissions[k]) {
          db.submissions[k] = { assignmentId: aid, student: sess.student, steps: {}, startedAt: Date.now(), submittedAt: null };
          save(db);
        }
        return ok({ assignment: a, submission: publicSub(db.submissions[k]) });
      },
      forgetSession(aid) { lsSet(sessKey(aid), null); },
      saveSubmission(sub) {
        const db = load();
        const k = subKey(sub.assignmentId, sub.student);
        const prev = db.submissions[k] || {};
        const next = Object.assign({}, prev, clone(sub), { updatedAt: Date.now() });
        if (prev.pin) next.pin = prev.pin;
        db.submissions[k] = next;
        save(db);
        return ok(publicSub(next));
      },
      submit(aid) {
        const db = load();
        const sess = lsGet(sessKey(aid)) || {};
        const s = db.submissions[subKey(aid, sess.student)];
        const a = db.assignments[aid];
        if (!s || !a) return fail('기록이 없어요.');
        const open = a.steps.find(st => !(s.steps[st.id] && s.steps[st.id].done));
        if (open) return fail('아직 완료하지 않은 단계가 있어요: ' + open.title);
        s.submittedAt = s.submittedAt || Date.now();
        s.updatedAt = Date.now();
        save(db);
        return ok(publicSub(s));
      },

      /* ----- AI (예시 응답) ----- */
      aiChat({ assignment, step, mode, message, draft }) {
        return new Promise(resolve => {
          setTimeout(() => resolve({ text: window.TamroMockAI.reply({ assignment, step, mode, message, draft }) }), 450);
        });
      },
      generateReport({ assignment, submission }) {
        return new Promise(resolve => {
          setTimeout(() => resolve(Object.assign({ source: 'demo' }, window.TamroMockAI.report({ assignment, submission }))), 300);
        });
      },

      /* ----- 체험용 예시 수행 ----- */
      seedDemo() {
        const db = load();
        const existing = Object.values(db.assignments).find(a => a.isDemo);
        if (existing) return ok(existing);
        const t = window.TamroData.TEMPLATES.find(x => x.id === 'inquiry');
        return this.createAssignment({
          title: '물질과 에너지 탐구보고서',
          subject: '물질과 에너지',
          description: '생활 속 현상에서 질문을 찾아 실험이나 자료로 탐구하고 보고서를 작성해요.',
          dueDate: '',
          isDemo: true,
          steps: clone(t.steps)
        });
      }
    };
  }

  /* =========================================================
     서버 모드: Supabase (DB 함수 + Edge Functions)
     ========================================================= */
  function makeServer(cfg) {
    const base = cfg.supabaseUrl.replace(/\/+$/, '');
    const libMissing = !window.supabase || !window.supabase.createClient;
    const sb = libMissing ? null : window.supabase.createClient(base, cfg.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'tamro-auth' }
    });
    const sessKey = aid => 'tamro.session.server.' + aid;

    function friendly(msg) {
      const m = String(msg || '');
      if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return '인터넷 연결을 확인해 주세요.';
      if (/JWT|permission denied|not authorized/i.test(m)) return '로그인이 필요해요. 다시 로그인해 주세요.';
      return m || '서버 오류가 생겼어요. 잠시 뒤 다시 시도해 주세요.';
    }
    function need() {
      if (libMissing) throw new Error('서버 연결 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.');
    }
    async function rpc(fn, args) {
      need();
      let res;
      try {
        res = await sb.rpc(fn, args || {});
      } catch (e) {
        throw new Error(friendly(e.message));
      }
      if (res.error) throw new Error(friendly(res.error.message));
      const d = res.data;
      if (d && typeof d === 'object' && !Array.isArray(d) && d.error) {
        throw Object.assign(new Error(d.error), d.expired ? { expired: true } : {});
      }
      return d;
    }
    function session(aid) {
      return lsGet(sessKey(aid));
    }
    async function withToken(aid, fn) {
      const s = session(aid);
      if (!s || !s.token) throw Object.assign(new Error('먼저 입장해 주세요.'), { needJoin: true });
      try {
        return await fn(s.token);
      } catch (e) {
        if (e.expired) {
          lsSet(sessKey(aid), null);
          e.needJoin = true;
          e.code = s.code; // 다시 입장할 때 입장 코드를 미리 채워 준다
        }
        throw e;
      }
    }
    async function callFunction(name, body) {
      need();
      let res, data;
      try {
        res = await fetch(base + '/functions/v1/' + name, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseKey },
          body: JSON.stringify(body)
        });
        data = await res.json().catch(() => ({}));
      } catch (e) {
        throw new Error(friendly(e.message));
      }
      if (!res.ok) throw new Error(data.error || 'AI 응답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      return data;
    }
    const userOf = s => (s && s.user ? { email: s.user.email } : null);
    function authError(e) {
      const m = String((e && e.message) || e);
      if (/Invalid login credentials/i.test(m)) return '이메일 또는 비밀번호가 맞지 않아요.';
      if (/Email not confirmed/i.test(m)) return '이메일 인증이 필요해요. 받은 메일함을 확인해 주세요.';
      if (/already registered|already exists/i.test(m)) return '이미 가입된 이메일이에요. 로그인해 주세요.';
      if (/Password should be at least|password.*(short|length)/i.test(m)) return '비밀번호는 6자 이상이어야 해요.';
      if (/valid email|invalid email|Unable to validate email/i.test(m)) return '이메일 주소를 다시 확인해 주세요.';
      if (/rate limit/i.test(m)) return '요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.';
      return friendly(m);
    }
    const stripLogs = steps => {
      const out = {};
      Object.keys(steps || {}).forEach(k => {
        const r = steps[k] || {};
        out[k] = { content: r.content || '', source: r.source || '', reflection: r.reflection || '', done: !!r.done };
      });
      return out;
    };

    return {
      mode: 'server',
      isDemo: () => false,
      // 첫 화면 이용자 수: 오프라인 판매 16명 + 오늘부터 가입한 교사·입장한 학생 (숫자만)
      stats: async () => {
        const d = await rpc('public_stats');
        return { total: (d.offline || 0) + (d.teachers || 0) + (d.students || 0), offline: d.offline || 0 };
      },
      // 이용권 결제(토스페이먼츠): 가격은 서버(pay_create)가 정하고, 승인은 서버 함수(pay-confirm)가 한다
      payReady: () => /^(test|live)_ck_/.test(cfg.tossClientKey || ''),
      tossClientKey: () => cfg.tossClientKey || '',
      payCreate: (plan, buyer) => rpc('pay_create', { p_plan: plan, p_buyer: buyer }),
      payConfirm: q => callFunction('pay-confirm', q),

      auth: {
        required: true,
        async current() {
          if (libMissing) return null;
          const { data } = await sb.auth.getSession();
          return userOf(data && data.session);
        },
        async signIn(email, password) {
          need();
          const { data, error } = await sb.auth.signInWithPassword({ email: String(email).trim(), password });
          if (error) throw new Error(authError(error));
          return userOf(data.session);
        },
        async signUp(email, password) {
          need();
          const { data, error } = await sb.auth.signUp({ email: String(email).trim(), password });
          if (error) throw new Error(authError(error));
          if (!data.session) return { needConfirm: true };
          return userOf(data.session);
        },
        async signOut() {
          if (!libMissing) await sb.auth.signOut();
        },
        onChange(cb) {
          if (!libMissing) sb.auth.onAuthStateChange((_ev, s) => cb(userOf(s)));
        }
      },

      /* ----- 교사 ----- */
      listAssignments: () => rpc('teacher_list_assignments'),
      getAssignment: id => rpc('teacher_get_assignment', { p_id: id }),
      createAssignment: data => rpc('teacher_save_assignment', { p_id: null, p_data: data }),
      updateAssignment: (id, data) => rpc('teacher_save_assignment', { p_id: id, p_data: data }),
      deleteAssignment: id => rpc('teacher_delete_assignment', { p_id: id }),
      listSubmissions: aid => rpc('teacher_list_submissions', { p_assignment: aid }),
      resetPin: (aid, student) => rpc('teacher_reset_pin', { p_assignment: aid, p_student: student }),

      /* ----- 학생 ----- */
      async joinAssignment(code, student, pin) {
        const v = checkJoin(code, student, pin);
        if (v.error) throw new Error(v.error);
        const d = await rpc('student_join', { p_code: v.code, p_student: v.student, p_pin: v.pin });
        lsSet(sessKey(d.assignment.id), { token: d.token, student: d.submission.student, code: d.assignment.code });
        return { assignment: d.assignment, submission: d.submission };
      },
      getStudentSession(aid) {
        return withToken(aid, async token => {
          const d = await rpc('student_get', { p_token: token });
          if (d.assignment.id !== aid) throw Object.assign(new Error('입장 정보가 맞지 않아요. 다시 입장해 주세요.'), { needJoin: true });
          return { assignment: d.assignment, submission: d.submission };
        });
      },
      forgetSession(aid) { lsSet(sessKey(aid), null); },
      saveSubmission(sub) {
        return withToken(sub.assignmentId, async token => {
          const d = await rpc('student_save', { p_token: token, p_steps: stripLogs(sub.steps) });
          return d.submission;
        });
      },
      submit(aid) {
        return withToken(aid, async token => (await rpc('student_submit', { p_token: token })).submission);
      },

      /* ----- AI (Gemini, 서버 함수) ----- */
      aiChat({ assignment, step, message, draft }) {
        return withToken(assignment.id, token =>
          callFunction('ai-chat', { token, stepId: step.id, message, draft: draft || '' }));
      },
      generateReport({ assignment }) {
        return withToken(assignment.id, token => callFunction('ai-report', { token }));
      }
    };
  }

  const cfg = window.TAMRO_CONFIG || {};
  const demo = makeDemo();
  window.TamroDemoAPI = demo;
  window.TamroAPI = (cfg.supabaseUrl && cfg.supabaseKey) ? makeServer(cfg) : demo;
})();
