/*
 * 탐로 화면 (app.js)
 * 해시 주소(#/...)로 화면을 바꾸는 단일 페이지 앱.
 *   #/                 소개
 *   #/teacher          교사: 내 수행 목록
 *   #/teacher/new      교사: 새 수행 양식 만들기
 *   #/teacher/edit/ID  교사: 양식 수정
 *   #/teacher/a/ID     교사: 수행 상세(입장 코드, 학생 기록)
 *   #/login?next=...   교사: 로그인·가입 (서버 모드)
 *   #/join?code=XXXX   학생: 입장 (입장 코드 + 이름 + 4자리 비밀번호)
 *   #/s/ID             학생: 탐구 내비게이션
 *   #/s/ID/report      학생: 면접 대비 리포트
 *   #/try/ID(/report)  체험 모드: 소개 화면의 예시 수행 (언제나 이 기기에만 저장)
 * 데이터는 전부 TamroAPI / TamroDemoAPI(api.js)를 통해서만 읽고 쓴다.
 */
(function () {
  const API = window.TamroAPI;
  const DEMO = window.TamroDemoAPI;
  const { LEVELS, TEMPLATES } = window.TamroData;
  const app = document.getElementById('app');

  /* ---------------- 공통 도구 ---------------- */

  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  const nl2br = s => esc(s).replace(/\n/g, '<br>');

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function toast(msg) {
    let t = $('#toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.setAttribute('role', 'status');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(() => toast('복사했어요'));
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('복사했어요'); } catch (e) { toast('복사하지 못했어요. 직접 선택해 주세요.'); }
    ta.remove();
    return Promise.resolve();
  }

  /* 역할 표시: 빈 원 = AI와 함께하는 단계, 찬 원 = 직접 탐구 단계.
     데이터에 없는 수준은 역할을 추측하지 않고 점선 원(미지정)으로 둔다. */
  function roleOf(level) {
    return LEVELS[level] ? LEVELS[level].role : 'none';
  }

  function glyph(level, size) {
    const s = size || 12, c = s / 2;
    const role = roleOf(level);
    const shape = role === 'direct'
      ? `<circle cx="${c}" cy="${c}" r="${c - 1}" class="g-fill"/>`
      : `<circle cx="${c}" cy="${c}" r="${c - 1.5}" class="${role === 'ai' ? 'g-hollow' : 'g-none'}"/>`;
    return `<svg class="glyph" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true" focusable="false">${shape}</svg>`;
  }

  const CHECK = '<svg class="ico-check" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 6.4l2.3 2.3 4.7-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function levelBadge(level, small) {
    const L = LEVELS[level];
    if (!L) return '<span class="role role-none' + (small ? ' sm' : '') + '">' + glyph(level, small ? 10 : 12) + 'AI 수준 미지정</span>';
    return '<span class="role role-' + L.role + (small ? ' sm' : '') + '">' + glyph(level, small ? 10 : 12) + esc(L.label) + '</span>';
  }

  function levelCounts(steps) {
    const c = countLevels(steps);
    return '<span class="lv-counts">' + ['free', 'assist', 'direct'].map(k =>
      '<span class="lv-count">' + glyph(k, 11) + esc(LEVELS[k].label) + ' ' + c[k] + '</span>').join('') + '</span>';
  }

  function fmtDate(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }

  function fmtDateTime(ms) {
    if (!ms) return '';
    const d = new Date(ms), p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  // 마감일 안내: 글자로 상태를 보여 준다 (색만으로 구분하지 않음)
  function dueInfo(due) {
    if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return null;
    const [y, m, d] = due.split('-').map(Number);
    const end = new Date(y, m - 1, d);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((end - today) / 86400000);
    const label = m + '월 ' + d + '일';
    if (diff < 0) return { text: '마감 ' + label + ' · 마감 지남', state: 'over' };
    if (diff === 0) return { text: '마감 ' + label + ' · 오늘 마감', state: 'soon' };
    return { text: '마감 ' + label + ' · D-' + diff, state: diff <= 3 ? 'soon' : 'normal' };
  }
  function dueBadge(due) {
    const i = dueInfo(due);
    return i ? '<span class="due due-' + i.state + '">' + esc(i.text) + '</span>' : '';
  }

  // 교사 화면 입구: 서버 모드에서는 로그인해야 들어간다
  function teacherGate(show) {
    if (!API.auth.required) { show(); return; }
    API.auth.current().then(u => {
      if (u) show();
      else go('#/login?next=' + encodeURIComponent(location.hash || '#/teacher'));
    }).catch(() => go('#/login'));
  }

  function joinLink(code) {
    return location.href.split('#')[0] + '#/join?code=' + encodeURIComponent(code);
  }

  function setNav(active) {
    $$('.nav a').forEach(a => {
      const on = a.dataset.nav === active;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  // 화면을 바꿀 때 정리할 일(관찰자 해제 등)
  let cleanups = [];

  function render(html) {
    cleanups.forEach(fn => { try { fn(); } catch (e) { /* 무시 */ } });
    cleanups = [];
    const hadFocusInside = app.contains(document.activeElement) || document.activeElement === document.body;
    app.innerHTML = html;
    window.scrollTo(0, 0);
    // 눌렀던 링크·버튼이 사라져 포커스가 길을 잃지 않도록 본문 시작으로 옮긴다
    if (hadFocusInside) app.focus({ preventScroll: true });
  }

  function errorView(msg, backHash, backLabel) {
    render('<section class="page narrow"><div class="card empty"><h2>앗, 문제가 생겼어요</h2><p>' + esc(msg) + '</p>' +
      '<a class="btn" href="' + (backHash || '#/') + '">' + esc(backLabel || '처음으로') + '</a></div></section>');
  }

  /* ---------------- 소개 ---------------- */

  function viewHome() {
    setNav('home');
    render(hxHomeHTML(API.isDemo()));
    hxInit(fn => cleanups.push(fn), startDemo);
  }

  /* 첫 화면 (아임웹 테마 느낌): 어두운 바탕 + 빛나는 원 + 떠 있는 태그 + 숫자 띠 + 사진 슬라이드 + 배너 + 엇갈린 카드
     사진은 사이트 안(assets/img)에 저장해 다른 서버 없이 바로 뜬다 */
  const PH = { room: 'assets/img/classroom.jpg', team: 'assets/img/students.jpg' };
  const PIN = '<svg viewBox="0 0 48 60" aria-hidden="true"><path d="M24 58C10 40 2 31 2 22a22 22 0 0 1 44 0c0 9-8 18-22 36z" fill="currentColor"/><circle cx="24" cy="22" r="8" fill="#0B0D12"/></svg>';

  function hxHomeHTML(isDemo) {
    return `
    <div class="hx">
      <section class="hx-hero" aria-labelledby="hxTitle">
        <div class="hx-orb" aria-hidden="true"></div>
        <ul class="hx-chips" aria-hidden="true">
          <li class="c1">AI 자유</li>
          <li class="c2">AI 보조</li>
          <li class="c3">직접 탐구</li>
          <li class="c4">출처 기록</li>
          <li class="c5">면접 리포트</li>
        </ul>
        <div class="hx-hero-in">
          <p class="hx-kicker">수행평가 AI 활용 내비게이션, 탐로</p>
          <h1 id="hxTitle">AI는 어디까지,<br><b>나는 어디부터.</b></h1>
          <p class="hx-sub">선생님이 단계마다 AI 사용 범위를 정하면, 학생은 그 길을 따라 탐구하고 직접 판단한 부분을 기록해요. 기록은 그대로 면접 대비 리포트가 돼요.</p>
          <div class="hx-cta">
            <a class="hx-pill acc" href="#/teacher/new">교사: 수행 양식 만들기</a>
            <a class="hx-pill" href="#/join">학생: 입장 코드로 시작</a>
          </div>
          <button type="button" class="hx-link" id="demoBtn">예시 수행으로 바로 체험해 보기</button>
          ${isDemo ? '' : '<p class="hx-note">체험은 로그인 없이 바로 시작하고, 기록은 이 기기에만 저장돼요.</p>'}
        </div>
        <ul class="hx-stats" aria-label="탐로 한눈에 보기">
          <li><b><span data-users>16</span>명</b><span>탐로 이용자</span></li>
          <li><b>3가지</b><span>단계별 AI 사용 수준</span></li>
          <li><b>20자+</b><span>직접 판단한 이유 기록</span></li>
          <li><b>5개</b><span>예상 면접 질문</span></li>
        </ul>
      </section>

      <section class="hx-statement">
        <p>탐로는 수행평가의 단계마다 AI 사용 범위를 정하고, 학생이 직접 판단한 기록을 면접 대비 리포트로 바꿔요.</p>
      </section>

      <section class="hx-bento" aria-label="탐로가 필요한 이유">
        <div class="hx-bento-in">
          <div class="hx-slider" aria-roledescription="슬라이드" aria-label="탐로가 필요한 이유">
            <figure class="hx-slide on">
              <img src="${PH.room}" alt="햇살이 드는 고등학교 교실의 빈 책상과 의자" decoding="async">
              <figcaption><small>WHY TAMRO 01</small><b>수행평가가 쌓이는 교실, AI에 맡기면 결과물만 남아요</b></figcaption>
            </figure>
            <figure class="hx-slide" aria-hidden="true">
              <img src="${PH.team}" alt="계단에 앉아 노트북으로 함께 탐구하는 학생들" loading="lazy" decoding="async">
              <figcaption><small>WHY TAMRO 02</small><b>함께 탐구해도, 내가 판단한 이유는 내 기록으로 남아요</b></figcaption>
            </figure>
            <div class="hx-sl-nav">
              <span class="hx-count" aria-live="polite">1 / 2</span>
              <button type="button" class="hx-round" data-sl="prev" aria-label="이전 사진">‹</button>
              <button type="button" class="hx-round" data-sl="play" aria-label="자동 넘김 멈추기">❚❚</button>
              <button type="button" class="hx-round" data-sl="next" aria-label="다음 사진">›</button>
            </div>
          </div>
          <div class="hx-num">
            <p class="hx-num-k">Users</p>
            <p class="hx-num-v"><b data-users>16</b><span>명</span></p>
            <p class="hx-num-t">첫 판매로 함께한 16명에, 오늘부터 가입한 선생님과 입장한 학생 수를 더해 실시간으로 보여 줘요.</p>
          </div>
        </div>
      </section>

      <section class="hx-video" aria-labelledby="hxVideoT">
        <div class="hx-video-in">
          <div class="hx-video-head">
            <p class="hx-eyebrow dark">Brand Film</p>
            <h2 id="hxVideoT">70초로 보는 탐로</h2>
            <p>수행평가를 AI에 맡긴 학생이 면접에서 “왜 그렇게 했나요?”라는 질문을 받기까지, 그리고 탐로가 그 길을 어떻게 바꾸는지 담았어요.</p>
          </div>
          <div class="hx-video-frame">
            <video controls playsinline preload="metadata" poster="assets/video/tamro-poster.jpg" aria-label="탐로 소개 영상 (70초)">
              <source src="assets/video/tamro.mp4" type="video/mp4">
              영상을 재생할 수 없는 브라우저예요. <a href="assets/video/tamro.mp4">영상 파일로 보기</a>
            </video>
          </div>
        </div>
      </section>

      <section class="hx-banner-wrap">
        <div class="hx-banner">
          <div class="hx-banner-text">
            <h2>다음 수행평가, 탐로로 시작해 보세요.</h2>
            <p>템플릿을 고르고 단계마다 AI 수준만 정하면 학생에게 알려 줄 입장 코드가 바로 나와요.</p>
            <div class="hx-cta left">
              <a class="hx-pill light sm" href="#/teacher/new">수행 양식 만들기</a>
              <button type="button" class="hx-pill sm" data-demo>예시로 체험하기</button>
            </div>
          </div>
          <img class="hx-banner-img" src="${PH.room}" alt="" loading="lazy" decoding="async">
        </div>
      </section>

      <section class="hx-light" aria-labelledby="hxLevels">
        <div class="hx-wrap">
          <p class="hx-eyebrow">탐로의 단계별 AI 사용 수준</p>
          <h2 id="hxLevels">단계마다 AI가 할 수 있는 일이 달라요</h2>
          <div class="hx-levels">
            <article class="lv">
              <h3>AI 자유</h3>
              <p>주제 정하기, 자료 찾기<br>도우미와 나눈 대화는 선생님께 기록돼요</p>
              <div class="lv-art" aria-hidden="true"><i class="r hollow"></i><i class="r hollow"></i></div>
              <button type="button" class="lv-more" data-demo>체험해 보기 ›</button>
            </article>
            <article class="lv">
              <h3>AI 보조</h3>
              <p>방법 설계, 퇴고<br>내 초안이 먼저, 피드백은 그다음이에요</p>
              <div class="lv-art" aria-hidden="true"><i class="r hollow"></i><i class="r fill"></i></div>
              <button type="button" class="lv-more" data-demo>체험해 보기 ›</button>
            </article>
            <article class="lv hot">
              <span class="lv-tag">핵심</span>
              <h3>직접 탐구</h3>
              <p>탐구 질문, 결과 해석<br>AI가 꺼지고 판단 이유를 20자 이상 적어요</p>
              <div class="lv-art" aria-hidden="true"><i class="r fill"></i><i class="r fill"></i></div>
              <button type="button" class="lv-more" data-demo>체험해 보기 ›</button>
            </article>
            <article class="lv">
              <h3>면접 리포트</h3>
              <p>내가 한 결정과 이유, 예상 질문 5개<br>1분 답변 대본까지 정리돼요</p>
              <div class="lv-art pin" aria-hidden="true">${PIN}</div>
              <button type="button" class="lv-more" data-demo>체험해 보기 ›</button>
            </article>
          </div>
        </div>
      </section>

      <section class="hx-story" aria-labelledby="hxStory">
        <div class="hx-wrap">
          <p class="hx-eyebrow">Our Story</p>
          <h2 id="hxStory">실패에서 찾은 길, 탐로가 오기까지</h2>
          <p class="hx-story-sub">빈 원은 접은 아이디어, 찬 원은 탐로가 걸어온 길이에요.</p>
          <ol class="hx-timeline">
            <li class="tl-past">
              <span class="tl-mark" aria-hidden="true"></span>
              <p class="tl-date">2026 여름</p>
              <h3>루미블럭</h3>
              <p>사람 눈과 카메라가 보는 방식의 차이를 이용한 촬영 방지 시험지 소재를 구상했어요.</p>
            </li>
            <li class="tl-past">
              <span class="tl-mark" aria-hidden="true"></span>
              <p class="tl-date">2026 가을</p>
              <h3>MIRAGE(미라주)</h3>
              <p>AI가 읽지 못하는 보안 인쇄를 실제로 출력해 여러 번 시험했지만, 기술의 벽에 막혀 접었어요.</p>
            </li>
            <li class="tl-now">
              <span class="tl-mark" aria-hidden="true"></span>
              <p class="tl-date">2026. 11. 30</p>
              <h3>탐로로 전환</h3>
              <p>과목마다 수행평가가 늘며 친구들이 AI에 기대고, 면접에서 자기 탐구를 설명하지 못하는 문제를 우리 학교에서 발견했어요.</p>
            </li>
            <li class="tl-now">
              <span class="tl-mark" aria-hidden="true"></span>
              <p class="tl-date">2026. 12</p>
              <h3>첫 판매 16명</h3>
              <p>월 구독형을 계획했지만 시간이 부족해, 12,000원 평생 이용권으로 16명(대부분 학생)에게 먼저 판매했어요.</p>
            </li>
            <li class="tl-now">
              <span class="tl-mark" aria-hidden="true"></span>
              <p class="tl-date">2026. 12. 13</p>
              <h3>사이트 완성</h3>
              <p>교사용 반 전체 현황, 면접 리포트, 이용권 결제(학생 9,900원 · 교사 19,900원, 지금은 테스트 결제)를 더해 예선에 제출했어요.</p>
            </li>
            <li class="tl-next">
              <span class="tl-mark" aria-hidden="true">${PIN}</span>
              <p class="tl-date">다음</p>
              <h3>실제 결제와 구독</h3>
              <p>사업자등록 후 실제 결제로 바꾸고, 월 구독형과 실제 AI 연결을 준비해요.</p>
            </li>
          </ol>
        </div>
      </section>

      <section class="hx-policy" aria-labelledby="hxPolicy">
        <div class="hx-policy-in">
          <div class="hx-policy-head">
            <p class="hx-eyebrow dark">Policy</p>
            <h2 id="hxPolicy">교육부 방안을,<br>수업에서 그대로.</h2>
            <p>교육부는 2025년 12월, 수행평가에서 AI를 일률적으로 금지하기보다 평가 목적에 따라 허용 범위를 정하고 AI 활용 여부와 출처를 표시하도록 하는 관리 방안을 마련했어요.</p>
            <p class="hx-src">출처: 파이낸셜뉴스·뉴시스, 2026. 11. 18.</p>
          </div>
          <div class="hx-awards">
            <article><b class="g">범위</b><h3>평가 목적에 따라 허용 범위를 정한다</h3><p>단계마다 AI 자유 · AI 보조 · 직접 탐구 중 하나를 골라요</p></article>
            <article><b class="g">표시</b><h3>AI 활용 여부와 출처를 표시한다</h3><p>도우미 대화가 자동으로 기록되고, 자료 단계에는 출처 칸이 있어요</p></article>
            <article><b class="g">확인</b><h3>교사가 과정을 확인한다</h3><p>학생별 단계 기록, AI 대화 횟수, 판단 이유를 엑셀로 내려받아요</p></article>
          </div>
        </div>
      </section>

      <section class="hx-plans" aria-labelledby="hxPlans">
        <div class="hx-wrap">
          <div class="hx-plans-head">
            <p class="hx-eyebrow">Pricing</p>
            <h2 id="hxPlans">한 번 결제하고 계속 쓰는 이용권</h2>
            <p>대회 기간에는 결제하지 않아도 모든 기능을 써 볼 수 있어요. 지금 결제는 돈이 빠져나가지 않는 테스트 결제예요.</p>
          </div>
          <div class="hx-plan-list">
            ${['student', 'teacher'].map(k => `
            <article class="hx-plan${k === 'teacher' ? ' hot' : ''}">
              <p class="hx-plan-k">${PLANS[k].who}</p>
              <p class="hx-plan-p">${PLANS[k].price.toLocaleString('ko-KR')}<span>원</span></p>
              <p class="hx-plan-s">평생 이용권 · 한 번 결제</p>
              <ul>${PLANS[k].items.map(t => '<li>' + t + '</li>').join('')}</ul>
              <a class="hx-buy" href="#/pricing/${k}">${PLANS[k].who} 이용권 구매하기<span class="plus" aria-hidden="true">+</span></a>
            </article>`).join('')}
          </div>
        </div>
      </section>

      <section class="hx-roles" aria-labelledby="hxRoles">
        <div class="hx-roles-in">
          <div class="hx-roles-head">
            <h2 id="hxRoles">교사도, 학생도<br>바로 시작해요</h2>
            <p>선생님은 양식을 만들고 입장 코드를 알려 주면 끝. 학생은 코드와 이름, 4자리 비밀번호로 들어와요.</p>
          </div>
          <article class="hx-role">
            <img src="${PH.room}" alt="햇살이 드는 고등학교 교실" loading="lazy" decoding="async">
            <div class="hx-role-body">
              <h3>교사</h3>
              <ol>
                <li>템플릿을 고르고 단계마다 AI 수준을 정해요</li>
                <li>입장 코드를 학생들에게 알려 줘요</li>
                <li>학생별 기록을 보고 채점과 세특 근거로 써요</li>
              </ol>
              <a class="hx-buy" href="#/teacher/new">수행 양식 만들기<span class="plus" aria-hidden="true">+</span></a>
            </div>
          </article>
          <article class="hx-role">
            <img src="${PH.team}" alt="노트북으로 함께 탐구하는 학생들" loading="lazy" decoding="async">
            <div class="hx-role-body">
              <h3>학생</h3>
              <ol>
                <li>입장 코드와 이름, 4자리 비밀번호로 들어와요</li>
                <li>내비게이션을 따라 단계별로 탐구하고 기록해요</li>
                <li>제출하고 면접 대비 리포트를 받아요</li>
              </ol>
              <a class="hx-buy" href="#/join">입장 코드로 시작<span class="plus" aria-hidden="true">+</span></a>
            </div>
          </article>
        </div>
      </section>
    </div>`;
  }

  // 사진 슬라이드: 5초마다 넘김(멈춤 버튼 있음, 움직임 줄이기 설정이면 자동 넘김 없음) + 체험 버튼들
  /* ---------------- 이용권 결제 (토스페이먼츠, 지금은 테스트 결제) ---------------- */
  const PLANS = {
    student: { who: '학생', name: '탐로 학생 이용권', price: 9900,
      items: ['단계별 내비게이션과 AI 도우미 기록', '직접 탐구 단계의 판단 이유 기록', '면접 대비 리포트 · PDF 저장'] },
    teacher: { who: '선생님', name: '탐로 선생님 이용권', price: 19900,
      items: ['수행 양식 만들기 · 입장 코드', '단계마다 AI 사용 수준 설정', '반 전체 현황 · 엑셀 내려받기'] }
  };
  const won = n => Number(n).toLocaleString('ko-KR') + '원';

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector('script[src="' + src + '"]')) return resolve();
      const el = document.createElement('script');
      el.src = src; el.onload = resolve;
      el.onerror = () => reject(new Error('결제창을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
      document.head.appendChild(el);
    });
  }

  function viewPricing(preset) {
    setNav('pricing');
    const ready = API.payReady ? API.payReady() : false;
    let plan = preset === 'teacher' ? 'teacher' : 'student';
    const opt = k => `
        <label class="plan-opt">
          <input type="radio" name="plan" value="${k}"${k === plan ? ' checked' : ''}>
          <span class="po-body">
            <span class="po-who">${PLANS[k].who}</span>
            <span class="po-price">${won(PLANS[k].price)}</span>
            <span class="po-sub">평생 이용권 · 한 번 결제</span>
            <span class="po-items">${PLANS[k].items.map(t => '<span>' + t + '</span>').join('')}</span>
          </span>
        </label>`;
    render(`
      <section class="page narrow pricing">
        <header class="page-head">
          <p class="eyebrow">이용권</p>
          <h1>한 번 결제하고 계속 쓰는 탐로 이용권</h1>
          <p class="muted">대회 기간에는 결제하지 않아도 모든 기능을 써 볼 수 있어요. 이용권은 탐로를 계속 쓰고 응원하는 방법이에요.</p>
        </header>
        <fieldset class="plan-pick">
          <legend class="sr-only">이용권 종류</legend>
          ${opt('student')}${opt('teacher')}
        </fieldset>
        <div class="card pay-box">
          <label class="field"><span>구매자 이름</span>
            <input id="payName" maxlength="30" autocomplete="name" placeholder="예: 2-8 김탐로">
          </label>
          <p class="pay-test">${ready
            ? '지금은 <b>테스트 결제</b>예요. 결제창은 실제처럼 열리지만 돈은 빠져나가지 않아요.'
            : '결제 연결을 준비하고 있어요. 연결되면 바로 테스트 결제를 해 볼 수 있어요.'}</p>
          <button type="button" class="btn primary lg" id="payBtn"${ready ? '' : ' disabled'}></button>
          <p class="muted small">결제는 토스페이먼츠가 처리하고, 탐로는 카드 정보를 저장하지 않아요.</p>
        </div>
      </section>`);
    const btn = $('#payBtn');
    const label = () => { btn.textContent = ready ? won(PLANS[plan].price) + ' 결제하기' : '결제 연결 준비 중'; };
    label();
    $$('input[name="plan"]').forEach(r => r.addEventListener('change', () => { plan = r.value; label(); }));
    btn.addEventListener('click', async () => {
      const name = $('#payName').value.trim();
      if (!name) { toast('구매자 이름을 적어 주세요'); $('#payName').focus(); return; }
      btn.disabled = true; btn.textContent = '결제창을 여는 중…';
      try {
        const o = await API.payCreate(plan, name);
        await loadScript('https://js.tosspayments.com/v2/standard');
        const tp = window.TossPayments(API.tossClientKey());
        const payment = tp.payment({ customerKey: window.TossPayments.ANONYMOUS });
        const back = location.origin + location.pathname;
        await payment.requestPayment({
          method: 'CARD',
          amount: { currency: 'KRW', value: o.amount },
          orderId: o.orderId,
          orderName: o.orderName,
          customerName: name,
          successUrl: back + '?pay=success',
          failUrl: back + '?pay=fail'
        });
      } catch (e) {
        toast(e && e.code === 'USER_CANCEL' ? '결제를 취소했어요' : ((e && e.message) || '결제창을 열지 못했어요'));
        btn.disabled = false; label();
      }
    });
  }

  // 결제창에서 돌아왔을 때 (?pay=success|fail&...): 주소를 정리하고 결과를 보여 준다
  function viewPayResult(sp) {
    setNav('pricing');
    if (!sp) {
      render(`<section class="page narrow"><div class="card empty"><h2>결제 결과를 다시 볼 수 없어요</h2>
        <p>결제가 끝났다면 영수증은 결제할 때 받은 안내에서 확인할 수 있어요.</p>
        <a class="btn" href="#/pricing">이용권 화면으로</a></div></section>`);
      return;
    }
    if (sp.get('pay') !== 'success') {
      const msg = sp.get('message') || '결제가 완료되지 않았어요.';
      render(`<section class="page narrow"><div class="card empty pay-result fail">
        <h2>결제가 완료되지 않았어요</h2><p>${esc(msg)}</p>
        <div class="row"><a class="btn primary" href="#/pricing">다시 결제하기</a><a class="btn" href="#/">처음으로</a></div>
      </div></section>`);
      return;
    }
    const q = { paymentKey: sp.get('paymentKey') || '', orderId: sp.get('orderId') || '', amount: Number(sp.get('amount')) };
    const confirm = () => {
      render(`<section class="page narrow"><div class="card empty pay-result"><h2>결제를 확인하고 있어요…</h2>
        <p>창을 닫지 말고 잠시만 기다려 주세요.</p></div></section>`);
      API.payConfirm(q).then(r => {
        const when = r.approvedAt ? new Date(r.approvedAt).toLocaleString('ko-KR') : '';
        render(`<section class="page narrow"><div class="card pay-result ok">
          <p class="pay-badge">${r.testMode ? '테스트 결제 · 실제 청구 없음' : '결제 완료'}</p>
          <h2>${esc(r.buyer)}님, 결제가 완료됐어요</h2>
          <dl class="pay-dl">
            <div><dt>이용권</dt><dd>${esc(r.orderName)}</dd></div>
            <div><dt>금액</dt><dd>${won(r.amount)}</dd></div>
            ${r.method ? `<div><dt>결제 수단</dt><dd>${esc(r.method)}</dd></div>` : ''}
            ${when ? `<div><dt>승인 시각</dt><dd>${esc(when)}</dd></div>` : ''}
          </dl>
          <div class="row">
            ${r.plan === 'teacher' ? '<a class="btn primary" href="#/teacher/new">수행 양식 만들기</a>' : '<a class="btn primary" href="#/join">입장 코드로 시작</a>'}
            ${r.receiptUrl ? `<a class="btn" href="${esc(r.receiptUrl)}" target="_blank" rel="noopener">영수증 보기</a>` : ''}
            <a class="btn" href="#/">처음으로</a>
          </div>
        </div></section>`);
      }).catch(e => {
        render(`<section class="page narrow"><div class="card empty pay-result fail">
          <h2>결제를 확인하지 못했어요</h2><p>${esc(e.message || '잠시 뒤 다시 시도해 주세요.')}</p>
          <div class="row"><button type="button" class="btn primary" id="payRetry">다시 확인하기</button><a class="btn" href="#/pricing">이용권 화면으로</a></div>
        </div></section>`);
        $('#payRetry').addEventListener('click', confirm);
      });
    };
    confirm();
  }

  // 스르륵 올라오기: 화면에 들어오는 순간 아래에서 부드럽게 나타난다 (같은 줄의 형제는 조금씩 늦게)
  // 움직임 줄이기 설정이거나 관찰 기능이 없으면 처음부터 그대로 보인다
  const HX_REVEAL = ['.hx-hero-in > *', '.hx-stats', '.hx-statement p', '.hx-bento-in > *',
    '.hx-video-head > *', '.hx-video-frame', '.hx-banner', '.hx-light .hx-wrap > p', '.hx-light h2', '.lv',
    '.hx-story .hx-wrap > p', '.hx-story h2', '.hx-timeline li', '.hx-policy-head > *', '.hx-awards article',
    '.hx-roles-head', '.hx-role', '.hx-plans-head > *', '.hx-plan'];
  function hxReveal(onCleanup) {
    const root = document.querySelector('.hx');
    if (!root || !('IntersectionObserver' in window)) return;
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const items = root.querySelectorAll(HX_REVEAL.join(','));
    items.forEach(el => {
      const sibs = [...el.parentElement.children].filter(c => c.matches(HX_REVEAL.join(',')));
      el.style.setProperty('--rv-d', (Math.min(sibs.indexOf(el), 5) * 0.09) + 's');
      el.setAttribute('data-rv', '');
    });
    root.classList.add('rv-on');
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('rv-in'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -6% 0px', threshold: 0 });
    items.forEach(el => io.observe(el));
    onCleanup(() => io.disconnect());
  }

  // 실제 이용자 수 (DB): 실패하면 16 그대로 둔다
  function hxUsers() {
    if (!API.stats) return;
    API.stats().then(d => {
      if (!d || !(d.total >= 16)) return;
      document.querySelectorAll('.hx [data-users]').forEach(el => { el.textContent = d.total.toLocaleString('ko-KR'); });
    }).catch(() => {});
  }

  function hxInit(onCleanup, startDemo) {
    hxReveal(onCleanup);
    hxUsers();
    document.querySelectorAll('.hx [data-demo], .hx #demoBtn').forEach(b => b.addEventListener('click', startDemo));
    const box = document.querySelector('.hx-slider');
    if (!box) return;
    const slides = [...box.querySelectorAll('.hx-slide')];
    const count = box.querySelector('.hx-count');
    const playBtn = box.querySelector('[data-sl="play"]');
    let i = 0, timer = null;
    const show = n => {
      i = (n + slides.length) % slides.length;
      slides.forEach((s, k) => { s.classList.toggle('on', k === i); s.setAttribute('aria-hidden', k === i ? 'false' : 'true'); });
      count.textContent = (i + 1) + ' / ' + slides.length;
    };
    const stop = () => { clearInterval(timer); timer = null; playBtn.textContent = '▶'; playBtn.setAttribute('aria-label', '자동 넘김 시작'); };
    const play = () => { clearInterval(timer); timer = setInterval(() => show(i + 1), 5000); playBtn.textContent = '❚❚'; playBtn.setAttribute('aria-label', '자동 넘김 멈추기'); };
    box.querySelector('[data-sl="prev"]').addEventListener('click', () => { stop(); show(i - 1); });
    box.querySelector('[data-sl="next"]').addEventListener('click', () => { stop(); show(i + 1); });
    playBtn.addEventListener('click', () => { timer ? stop() : play(); });
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) stop(); else play();
    onCleanup(() => clearInterval(timer));
  }

  // 체험: 서버 모드여도 이 기기에만 저장되는 예시 수행으로 들어간다
  function startDemo() {
    DEMO.seedDemo()
      .then(a => DEMO.joinAssignment(a.code, '체험 학생', '0000'))
      .then(r => go('#/try/' + r.assignment.id))
      .catch(err => toast(err.message));
  }

  /* ---------------- 교사: 목록 ---------------- */

  function viewTeacherHome() {
    setNav('teacher');
    API.listAssignments().then(list => {
      render(`
        <section class="page">
          <div class="page-head">
            <div>
              <p class="eyebrow">교사</p>
              <h1>내 수행평가</h1>
            </div>
            <a class="btn primary" href="#/teacher/new">+ 새 수행 만들기</a>
          </div>
          ${list.length ? `
            <div class="list">
              ${list.map(a => {
                return `
                <a class="card row-card" href="#/teacher/a/${esc(a.id)}">
                  <div class="row-main">
                    <h3>${esc(a.title)}</h3>
                    <p class="muted">${esc(a.subject || '과목 미정')} · 단계 ${a.steps.length}개 · ${fmtDate(a.createdAt)} 만듦 ${dueBadge(a.dueDate)}</p>
                    ${levelCounts(a.steps)}
                  </div>
                  <div class="row-side">
                    <span class="muted small">입장 코드</span>
                    <span class="code">${esc(a.code)}</span>
                  </div>
                </a>`;
              }).join('')}
            </div>` : `
            <div class="card empty">
              <h2>아직 만든 수행이 없어요</h2>
              <p>템플릿을 고르면 5분 안에 첫 수행 양식을 만들 수 있어요.</p>
              <a class="btn primary" href="#/teacher/new">첫 수행 만들기</a>
            </div>`}
        </section>
      `);
    }).catch(err => errorView(err.message, '#/login', '로그인 화면으로'));
  }

  function countLevels(steps) {
    const c = { free: 0, assist: 0, direct: 0 };
    (steps || []).forEach(s => { c[s.aiLevel] = (c[s.aiLevel] || 0) + 1; });
    return c;
  }

  /* ---------------- 교사: 양식 만들기/수정 ---------------- */

  function viewBuilder(editId) {
    setNav('teacher');
    const start = editId ? API.getAssignment(editId) : Promise.resolve(null);
    start.then(existing => {
      const state = existing
        ? JSON.parse(JSON.stringify(existing))
        : { title: '', subject: '', description: '', dueDate: '', steps: [], template: null };

      render(`
        <section class="page">
          <div class="page-head">
            <div>
              <p class="eyebrow">교사</p>
              <h1>${existing ? '수행 양식 수정' : '새 수행 양식 만들기'}</h1>
            </div>
          </div>

          ${existing ? '' : `
          <div class="card">
            <h2 class="card-title">1. 템플릿 고르기</h2>
            <div class="templates">
              ${TEMPLATES.map(t => `
                <button type="button" class="tpl" data-tpl="${t.id}" aria-pressed="false">
                  <b>${esc(t.name)}</b>
                  <span>${esc(t.desc)}</span>
                  <span class="muted small">${t.steps.length}단계</span>
                  <span class="tpl-check small">${CHECK}선택됨</span>
                </button>`).join('')}
            </div>
          </div>`}

          <div class="card">
            <h2 class="card-title">${existing ? '1' : '2'}. 수행 정보</h2>
            <div class="form-grid">
              <label class="field span2">수행 제목
                <input id="f-title" type="text" maxlength="60" placeholder="예: 물질과 에너지 탐구보고서" value="${esc(state.title)}">
              </label>
              <label class="field">과목
                <input id="f-subject" type="text" maxlength="30" placeholder="예: 물질과 에너지" value="${esc(state.subject)}">
              </label>
              <label class="field">마감일 (선택)
                <input id="f-due" type="date" value="${esc(state.dueDate)}">
              </label>
              <label class="field span2">학생에게 보여 줄 안내 (선택)
                <textarea id="f-desc" rows="2" placeholder="수행의 목적과 평가 기준을 간단히 적어 주세요">${esc(state.description)}</textarea>
              </label>
            </div>
          </div>

          <div class="card">
            <div class="card-title-row">
              <h2 class="card-title">${existing ? '2' : '3'}. 단계와 AI 수준</h2>
              <div id="levelSummary"></div>
            </div>
            <p class="muted">기본 원칙: 면접에서 "왜?"라고 물을 만한 결정은 <b>직접 탐구</b> 단계로 두세요.
            빈 원은 AI와 함께하는 단계, 찬 원은 학생이 직접 탐구하는 단계예요.</p>
            <div id="steps"></div>
            <button type="button" class="btn ghost" id="addStep">+ 단계 추가</button>
          </div>

          <div class="sticky-actions">
            <a class="btn" href="${existing ? '#/teacher/a/' + esc(existing.id) : '#/teacher'}">취소</a>
            <button class="btn primary" id="saveBtn">${existing ? '수정 저장' : '저장하고 입장 코드 받기'}</button>
          </div>
        </section>
      `);

      const bindField = (sel, key) => $(sel).addEventListener('input', e => { state[key] = e.target.value; });
      bindField('#f-title', 'title');
      bindField('#f-subject', 'subject');
      bindField('#f-due', 'dueDate');
      bindField('#f-desc', 'description');

      function drawSteps() {
        const box = $('#steps');
        if (!state.steps.length) {
          box.innerHTML = '<p class="muted empty-steps">위에서 템플릿을 고르거나 단계를 추가해 주세요.</p>';
        } else {
          box.innerHTML = state.steps.map((s, i) => `
            <div class="step-edit" data-i="${i}">
              <div class="step-edit-head">
                <span class="step-no role-${roleOf(s.aiLevel)}" aria-hidden="true">${i + 1}</span>
                <input class="s-title" type="text" maxlength="40" placeholder="단계 이름" value="${esc(s.title)}" aria-label="${i + 1}단계 이름">
                <div class="step-tools">
                  <button type="button" class="icon-btn" data-act="up" ${i === 0 ? 'disabled' : ''} aria-label="${i + 1}단계를 위로">↑</button>
                  <button type="button" class="icon-btn" data-act="down" ${i === state.steps.length - 1 ? 'disabled' : ''} aria-label="${i + 1}단계를 아래로">↓</button>
                  <button type="button" class="icon-btn danger" data-act="del" aria-label="${i + 1}단계 삭제">✕</button>
                </div>
              </div>
              <div class="level-choice" role="group" aria-label="${i + 1}단계 AI 수준">
                ${['free', 'assist', 'direct'].map(k => `
                  <button type="button" class="choice" data-level="${k}" aria-pressed="${s.aiLevel === k}">${glyph(k, 14)}<span>${esc(LEVELS[k].label)}</span>${s.aiLevel === k ? CHECK : ''}</button>`).join('')}
              </div>
              <label class="field">학생이 할 일
                <textarea class="s-task" rows="2" placeholder="이 단계에서 학생이 할 일을 적어 주세요">${esc(s.task)}</textarea>
              </label>
              <label class="field">기록 칸 제목
                <input class="s-record" type="text" maxlength="40" placeholder="예: 탐구 질문과 가설" value="${esc(s.recordPrompt)}">
              </label>
            </div>`).join('');
        }
        $('#levelSummary').innerHTML = levelCounts(state.steps);
      }

      // 다시 그린 뒤에도 키보드 포커스가 같은 자리에 남도록
      function refocus(sel) {
        const el = $(sel);
        if (el && !el.disabled) el.focus();
        return !!(el && !el.disabled);
      }

      $('#steps').addEventListener('input', e => {
        const wrap = e.target.closest('.step-edit');
        if (!wrap) return;
        const s = state.steps[+wrap.dataset.i];
        if (e.target.classList.contains('s-title')) s.title = e.target.value;
        if (e.target.classList.contains('s-task')) s.task = e.target.value;
        if (e.target.classList.contains('s-record')) s.recordPrompt = e.target.value;
      });

      $('#steps').addEventListener('click', e => {
        const wrap = e.target.closest('.step-edit');
        if (!wrap) return;
        const i = +wrap.dataset.i;
        const lv = e.target.closest('[data-level]');
        if (lv) {
          state.steps[i].aiLevel = lv.dataset.level;
          drawSteps();
          refocus('.step-edit[data-i="' + i + '"] [data-level="' + lv.dataset.level + '"]');
          return;
        }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        const a = act.dataset.act;
        let to = i;
        if (a === 'up' && i > 0) { [state.steps[i - 1], state.steps[i]] = [state.steps[i], state.steps[i - 1]]; to = i - 1; }
        if (a === 'down' && i < state.steps.length - 1) { [state.steps[i + 1], state.steps[i]] = [state.steps[i], state.steps[i + 1]]; to = i + 1; }
        if (a === 'del') state.steps.splice(i, 1);
        drawSteps();
        if (a === 'del') {
          refocus('.step-edit[data-i="' + Math.min(i, state.steps.length - 1) + '"] .s-title') || refocus('#addStep');
        } else {
          refocus('.step-edit[data-i="' + to + '"] [data-act="' + a + '"]') ||
            refocus('.step-edit[data-i="' + to + '"] [data-act="' + (a === 'up' ? 'down' : 'up') + '"]') ||
            refocus('.step-edit[data-i="' + to + '"] .s-title');
        }
      });

      $('#addStep').addEventListener('click', () => {
        state.steps.push({ title: '', aiLevel: 'direct', task: '', recordPrompt: '' });
        drawSteps();
        const inputs = $$('.s-title');
        if (inputs.length) inputs[inputs.length - 1].focus();
      });

      $$('.tpl').forEach(btn => btn.addEventListener('click', () => {
        const t = TEMPLATES.find(x => x.id === btn.dataset.tpl);
        if (state.steps.length && state.template !== t.id &&
            !confirm('지금 단계를 템플릿 "' + t.name + '"으로 바꿀까요? 작성한 단계 내용은 사라져요.')) return;
        state.template = t.id;
        state.steps = JSON.parse(JSON.stringify(t.steps));
        $$('.tpl').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        drawSteps();
      }));

      $('#saveBtn').addEventListener('click', () => {
        if (!state.title.trim()) { toast('수행 제목을 적어 주세요'); $('#f-title').focus(); return; }
        if (!state.steps.length) { toast('단계를 하나 이상 만들어 주세요'); return; }
        const blank = state.steps.findIndex(s => !s.title.trim());
        if (blank >= 0) { toast((blank + 1) + '단계 이름을 적어 주세요'); $$('.s-title')[blank].focus(); return; }
        const data = {
          title: state.title.trim(),
          subject: state.subject.trim(),
          description: state.description.trim(),
          dueDate: state.dueDate,
          steps: state.steps.map(s => ({ id: s.id, title: s.title.trim(), aiLevel: s.aiLevel, task: (s.task || '').trim(), recordPrompt: (s.recordPrompt || '').trim() }))
        };
        const p = existing ? API.updateAssignment(existing.id, data) : API.createAssignment(data);
        p.then(a => { toast('저장했어요'); go('#/teacher/a/' + a.id); })
         .catch(err => toast(err.message));
      });

      drawSteps();
    }).catch(err => errorView(err.message, '#/teacher', '내 수행 목록으로'));
  }

  /* ---------------- 교사: 수행 상세 ---------------- */

  function viewAssignment(id) {
    setNav('teacher');
    Promise.all([API.getAssignment(id), API.listSubmissions(id)]).then(([a, subs]) => {
      const directIds = a.steps.filter(s => s.aiLevel === 'direct').map(s => s.id);
      const link = joinLink(a.code);
      subs.sort((x, y) => (y.updatedAt || y.startedAt) - (x.updatedAt || x.startedAt));

      render(`
        <section class="page">
          <div class="page-head">
            <div>
              <p class="eyebrow">${esc(a.subject || '수행평가')}</p>
              <h1>${esc(a.title)}</h1>
              ${a.dueDate ? `<p>${dueBadge(a.dueDate)}</p>` : ''}
            </div>
            <div class="head-actions">
              <a class="btn" href="#/teacher/edit/${esc(a.id)}">양식 수정</a>
              <button class="btn ghost danger" id="delBtn">삭제</button>
            </div>
          </div>

          <div class="grid-2-1">
            <div class="card share">
              <h2 class="card-title">학생 입장 코드</h2>
              <div class="big-code">${esc(a.code)}</div>
              <p class="muted small">학생은 탐로에서 "학생: 입장 코드로 시작"을 누르고 이 코드를 입력해요.</p>
              <div class="share-row">
                <input type="text" readonly value="${esc(link)}" aria-label="학생 입장 링크">
                <button class="btn" id="copyLink">링크 복사</button>
              </div>
              <a class="link-btn" href="#/join?code=${esc(a.code)}">학생 화면 미리보기 →</a>
            </div>
            <div class="card">
              <h2 class="card-title">단계 구성</h2>
              <ol class="step-overview">
                ${a.steps.map(s => `<li>${levelBadge(s.aiLevel, true)} ${esc(s.title)}</li>`).join('')}
              </ol>
            </div>
          </div>

          ${classStats(a, subs)}

          <div class="card">
            <div class="card-title-row">
              <h2 class="card-title">학생 기록 <span class="muted">${subs.length}명</span></h2>
              <div class="head-actions">
                <button type="button" class="btn" id="reloadBtn">기록 새로고침</button>
                ${subs.length ? '<button type="button" class="btn" id="csvBtn">엑셀로 내려받기 (CSV)</button>' : ''}
              </div>
            </div>
            ${API.isDemo() ? '<p class="muted small">데모 모드에서는 이 브라우저에서 진행한 학생만 보여요.</p>' : ''}
            ${subs.length ? `
            <div class="table-wrap">
              <table class="tbl">
                <thead><tr><th>학생</th><th>진행</th><th>직접 단계</th><th>AI 대화</th><th>상태</th><th></th></tr></thead>
                <tbody>
                  ${subs.map((s, i) => {
                    const done = a.steps.filter(st => s.steps[st.id] && s.steps[st.id].done).length;
                    const dDone = directIds.filter(x => s.steps[x] && s.steps[x].done).length;
                    let ai = 0;
                    Object.values(s.steps).forEach(r => { ai += (r.aiLog || []).filter(m => m.role === 'user').length; });
                    return `
                    <tr>
                      <td data-label="학생"><b>${esc(s.student)}</b></td>
                      <td data-label="진행"><span class="prog-dots" aria-hidden="true">${a.steps.map(st => `<i class="pd role-${roleOf(st.aiLevel)}${s.steps[st.id] && s.steps[st.id].done ? ' on' : ''}"></i>`).join('')}</span> ${done}/${a.steps.length}</td>
                      <td data-label="직접 단계">${dDone}/${directIds.length}</td>
                      <td data-label="AI 대화">${ai}회</td>
                      <td data-label="상태">${s.submittedAt ? '<span class="pill ok">' + CHECK + '제출</span>' : '<span class="pill">진행 중</span>'}</td>
                      <td class="row-btns">
                        <button type="button" class="link-btn" data-detail="${i}" aria-expanded="false" aria-controls="detail-${i}">기록 보기</button>
                        <button type="button" class="link-btn muted-link" data-reset="${i}">비밀번호 초기화</button>
                      </td>
                    </tr>
                    <tr class="detail-row" id="detail-${i}" hidden><td colspan="6">
                      ${a.steps.map((st, n) => {
                        const r = s.steps[st.id] || {};
                        const aiN = (r.aiLog || []).filter(m => m.role === 'user').length;
                        return `
                        <div class="rec">
                          <div class="rec-head">${n + 1}. ${esc(st.title)} ${levelBadge(st.aiLevel, true)} ${r.done ? '<span class="pill ok sm">' + CHECK + '완료</span>' : '<span class="pill sm">미완료</span>'} ${aiN ? '<span class="muted small">AI 대화 ' + aiN + '회</span>' : ''}</div>
                          ${r.content ? `<div class="rec-body">${nl2br(r.content)}</div>` : '<div class="muted small">기록 없음</div>'}
                          ${r.source ? `<div class="rec-meta"><b>출처</b> ${nl2br(r.source)}</div>` : ''}
                          ${r.reflection ? `<div class="rec-meta why"><b>판단 이유</b> ${nl2br(r.reflection)}</div>` : ''}
                        </div>`;
                      }).join('')}
                    </td></tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>` : '<p class="muted">아직 입장한 학생이 없어요. 입장 코드를 공유해 주세요.</p>'}
          </div>
        </section>
      `);

      $('#copyLink').addEventListener('click', () => copyText(link));
      $('#delBtn').addEventListener('click', () => {
        if (!confirm('"' + a.title + '" 수행과 학생 기록을 모두 삭제할까요? 되돌릴 수 없어요.')) return;
        API.deleteAssignment(a.id).then(() => { toast('삭제했어요'); go('#/teacher'); });
      });
      $$('[data-detail]').forEach(b => b.addEventListener('click', () => {
        const row = $('#detail-' + b.dataset.detail);
        row.hidden = !row.hidden;
        b.textContent = row.hidden ? '기록 보기' : '접기';
        b.setAttribute('aria-expanded', String(!row.hidden));
      }));
      $$('[data-reset]').forEach(b => b.addEventListener('click', () => {
        const s = subs[+b.dataset.reset];
        if (!confirm(s.student + ' 학생의 비밀번호를 초기화할까요?\n학생은 다음에 들어올 때 같은 이름으로 새 비밀번호를 정해요. 기록은 그대로 남아요.')) return;
        API.resetPin(a.id, s.student).then(() => toast('비밀번호를 초기화했어요')).catch(err => toast(err.message));
      }));
      const csvBtn = $('#csvBtn');
      if (csvBtn) csvBtn.addEventListener('click', () => downloadCsv(a, subs));
      $('#reloadBtn').addEventListener('click', () => {
        const y = window.scrollY;
        viewAssignment(id);
        setTimeout(() => window.scrollTo(0, y), 300);
      });
    }).catch(err => errorView(err.message, '#/teacher', '내 수행 목록으로'));
  }


  // 반 전체 현황: 단계별 완료 학생 수와 단계별 AI 질문 수. 학생 기록이 있을 때만.
  function classStats(a, subs) {
    if (!subs.length) return '';
    const n = subs.length;
    const asked = r => ((r && r.aiLog) || []).filter(m => m.role === 'user').length;
    const submitted = subs.filter(s => s.submittedAt).length;
    let totalAi = 0;
    const rows = a.steps.map((st, i) => {
      let done = 0, ai = 0, shortWhy = 0;
      subs.forEach(s => {
        const r = (s.steps || {})[st.id];
        if (r && r.done) done++;
        ai += asked(r);
        if (st.aiLevel === 'direct' && r && r.done && (r.reflection || '').trim().length < 40) shortWhy++;
      });
      totalAi += ai;
      return { st, i, done, ai, shortWhy };
    });
    const maxAi = Math.max(1, ...rows.map(r => r.ai));
    // 아직 제출하지 않은 학생마다 '처음으로 완료하지 않은 단계'를 세어, 가장 많이 머물러 있는 단계를 찾는다
    const at = {};
    subs.forEach(s => {
      if (s.submittedAt) return;
      const k = a.steps.findIndex(st => !((s.steps || {})[st.id] || {}).done);
      if (k >= 0) at[k] = (at[k] || 0) + 1;
    });
    const top = Object.keys(at).map(Number).sort((x, y) => at[y] - at[x] || x - y)[0];
    const stuck = top === undefined ? null : { i: top, st: a.steps[top], count: at[top] };
    return `
          <div class="card class-stats">
            <div class="card-title-row">
              <h2 class="card-title">반 전체 현황</h2>
            </div>
            <div class="stat-row">
              <p><b>${n}명</b><span>입장</span></p>
              <p><b>${submitted}명</b><span>제출</span></p>
              <p><b>${(totalAi / n).toFixed(1)}회</b><span>학생 1명당 평균 AI 질문</span></p>
            </div>
            <div class="cl-wrap">
              <p class="muted small cl-help">점 아래 숫자는 지금 그 단계에 머물러 있는 학생 수예요.</p>
              <ol class="class-line" style="--n:${a.steps.length + 1}">
                ${a.steps.map((st, i) => `
                  <li class="cl-step role-${roleOf(st.aiLevel)}${stuck && stuck.i === i ? ' is-top' : ''}">
                    <span class="cl-node" aria-hidden="true">${glyph(st.aiLevel, 22)}</span>
                    <span class="cl-title"><b>${i + 1}</b> ${esc(st.title)}</span>
                    ${at[i] ? `<span class="cl-count">${at[i]}명</span>` : ''}
                  </li>`).join('')}
                <li class="cl-step cl-goal">
                  <span class="cl-node cl-pin" aria-hidden="true"></span>
                  <span class="cl-title"><b>리포트</b></span>
                  ${submitted ? `<span class="cl-count goal">${submitted}명</span>` : ''}
                </li>
              </ol>
            </div>
            ${stuck ? `<p class="stat-note">지금 가장 많은 학생이 머물러 있는 단계는 <b>${stuck.i + 1}. ${esc(stuck.st.title)}</b>이에요 (${stuck.count}명).</p>` : '<p class="stat-note">모든 학생이 모든 단계를 완료했어요.</p>'}
            <table class="stat-table">
              <caption class="sr-only">단계별 완료 학생 수와 AI 질문 수</caption>
              <thead><tr><th scope="col">단계</th><th scope="col">완료한 학생</th><th scope="col">AI 질문</th></tr></thead>
              <tbody>
              ${rows.map(r => `
                <tr class="role-${roleOf(r.st.aiLevel)}">
                  <th scope="row"><span class="st-name">${r.i + 1}. ${esc(r.st.title)}</span> ${levelBadge(r.st.aiLevel, true)}</th>
                  <td>
                    <span class="bar"><span class="bar-fill done" style="width:${Math.round(r.done / n * 100)}%"></span></span>
                    <span class="bar-num">${r.done}/${n}명</span>
                    ${r.shortWhy ? `<span class="bar-warn">판단 이유 40자 미만 ${r.shortWhy}명</span>` : ''}
                  </td>
                  <td>
                    ${r.st.aiLevel === 'direct'
                      ? '<span class="muted small">AI 꺼짐</span>'
                      : `<span class="bar"><span class="bar-fill ai" style="width:${Math.round(r.ai / maxAi * 100)}%"></span></span><span class="bar-num">${r.ai}회</span>`}
                  </td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>`;
  }

  // 학생 기록을 엑셀에서 바로 열리는 CSV로 (한글이 깨지지 않도록 BOM 포함)
  function downloadCsv(a, subs) {
    const head = ['학생', '상태', '제출 시각', '마지막 저장', '완료 단계', '직접 탐구 완료', 'AI 질문 수'];
    a.steps.forEach((st, i) => {
      const n = (i + 1) + '. ' + st.title;
      head.push(n + ' - 기록');
      if (st.aiLevel === 'direct') head.push(n + ' - 판단 이유');
      if (st.aiLevel === 'free') head.push(n + ' - 출처');
    });
    const rows = subs.map(s => {
      const rec = s.steps || {};
      let ai = 0;
      Object.values(rec).forEach(r => { ai += ((r && r.aiLog) || []).filter(m => m.role === 'user').length; });
      const direct = a.steps.filter(st => st.aiLevel === 'direct');
      const row = [
        s.student,
        s.submittedAt ? '제출' : '진행 중',
        fmtDateTime(s.submittedAt),
        fmtDateTime(s.updatedAt || s.startedAt),
        a.steps.filter(st => rec[st.id] && rec[st.id].done).length + '/' + a.steps.length,
        direct.filter(st => rec[st.id] && rec[st.id].done).length + '/' + direct.length,
        ai
      ];
      a.steps.forEach(st => {
        const r = rec[st.id] || {};
        row.push(r.content || '');
        if (st.aiLevel === 'direct') row.push(r.reflection || '');
        if (st.aiLevel === 'free') row.push(r.source || '');
      });
      return row;
    });
    // 엑셀이 수식으로 실행하지 않도록 =, +, -, @ 로 시작하는 칸은 앞에 ' 를 붙인다
    const safe = v => { const t = String(v == null ? '' : v); return /^[=+\-@\t\r]/.test(t) ? "'" + t : t; };
    const cell = v => { const t = safe(v); return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const csv = '﻿' + [head].concat(rows).map(r => r.map(cell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const d = new Date(), p = n => String(n).padStart(2, '0');
    link.href = url;
    link.download = a.title.replace(/[\\/:*?"<>|]/g, '_') + '_학생기록_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('엑셀 파일(CSV)을 내려받았어요');
  }

  /* ---------------- 학생: 입장 ---------------- */

  function viewJoin(query) {
    setNav('student');
    render(`
      <section class="page narrow">
        <div class="card join">
          <p class="eyebrow">학생</p>
          <h1>수행 입장하기</h1>
          <p class="muted">선생님께 받은 6자리 입장 코드를 입력해 주세요.</p>
          <form id="joinForm" class="stack">
            <label class="field">입장 코드
              <input id="j-code" type="text" maxlength="6" autocomplete="off" placeholder="예: K7M2QX" value="${esc(query.code || '')}" class="code-input">
            </label>
            <label class="field">이름 또는 반·번호
              <input id="j-name" type="text" maxlength="20" placeholder="예: 2-6 13번" autocomplete="off">
              <span class="hint">실명 대신 반·번호나 별명을 써도 돼요.</span>
            </label>
            <label class="field">비밀번호 4자리
              <input id="j-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="숫자 4자리" class="pin-input">
              <span class="hint">처음 들어오면 지금 입력한 4자리가 내 비밀번호가 돼요. 다음에 이어서 할 때 같은 이름과 비밀번호를 입력해요.</span>
            </label>
            <p class="form-error" id="joinError" role="alert" hidden></p>
            <button class="btn primary lg" type="submit" id="joinBtn">시작하기</button>
          </form>
        </div>
      </section>
    `);
    $(query.code ? '#j-name' : '#j-code').focus();
    $('#j-pin').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
    $('#joinForm').addEventListener('submit', e => {
      e.preventDefault();
      const errEl = $('#joinError');
      const showErr = msg => { errEl.textContent = msg; errEl.hidden = false; };
      errEl.hidden = true;
      const code = $('#j-code').value.trim();
      const name = $('#j-name').value.trim();
      const pin = $('#j-pin').value.trim();
      if (code.length !== 6) { showErr('입장 코드 6자리를 입력해 주세요.'); $('#j-code').focus(); return; }
      if (!name) { showErr('이름 또는 반·번호를 입력해 주세요.'); $('#j-name').focus(); return; }
      if (!/^\d{4}$/.test(pin)) { showErr('비밀번호는 숫자 4자리예요.'); $('#j-pin').focus(); return; }
      const btn = $('#joinBtn');
      btn.disabled = true;
      btn.textContent = '확인하는 중…';
      API.joinAssignment(code, name, pin)
        .then(r => go('#/s/' + r.assignment.id))
        .catch(err => {
          showErr(err.message);
          btn.disabled = false;
          btn.textContent = '시작하기';
        });
    });
  }

  /* ---------------- 교사: 로그인 (서버 모드) ---------------- */

  function viewLogin(query) {
    setNav('teacher');
    const next = query.next && query.next.indexOf('#/') === 0 ? query.next : '#/teacher';
    if (!API.auth.required) { go(next); return; }
    let mode = query.mode === 'up' ? 'up' : 'in';
    render(`
      <section class="page narrow">
        <div class="card join">
          <p class="eyebrow">교사</p>
          <h1 id="loginTitle"></h1>
          <p class="muted">수행 양식을 만들고 학생 기록을 보려면 로그인해요. 학생은 로그인 없이 <a href="#/join">입장 코드</a>로 들어와요.</p>
          <div class="level-choice" role="group" aria-label="로그인 또는 가입">
            <button type="button" class="choice" data-mode="in">로그인</button>
            <button type="button" class="choice" data-mode="up">처음이에요 (가입)</button>
          </div>
          <form id="loginForm" class="stack" novalidate>
            <label class="field">이메일
              <input id="l-email" type="email" autocomplete="email" placeholder="teacher@school.kr">
            </label>
            <label class="field">비밀번호
              <input id="l-pw" type="password" minlength="6">
              <span class="hint">6자 이상</span>
            </label>
            <p class="form-error" id="loginError" role="alert" hidden></p>
            <p class="form-ok" id="loginOk" role="status" hidden></p>
            <button class="btn primary lg" type="submit" id="loginBtn"></button>
          </form>
        </div>
      </section>
    `);
    function setMode(m) {
      mode = m;
      $('#loginTitle').textContent = m === 'up' ? '교사 가입' : '교사 로그인';
      $('#loginBtn').textContent = m === 'up' ? '가입하고 시작하기' : '로그인';
      $('#l-pw').setAttribute('autocomplete', m === 'up' ? 'new-password' : 'current-password');
      $$('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
      $('#loginError').hidden = true;
    }
    $$('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
    setMode(mode);
    $('#l-email').focus();
    $('#loginForm').addEventListener('submit', e => {
      e.preventDefault();
      const errEl = $('#loginError'), okEl = $('#loginOk'), btn = $('#loginBtn');
      const showErr = msg => { errEl.textContent = msg; errEl.hidden = false; };
      errEl.hidden = true; okEl.hidden = true;
      const email = $('#l-email').value.trim();
      const pw = $('#l-pw').value;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showErr('이메일 주소를 다시 확인해 주세요.'); $('#l-email').focus(); return; }
      if (pw.length < 6) { showErr('비밀번호는 6자 이상이어야 해요.'); $('#l-pw').focus(); return; }
      const label = btn.textContent;
      btn.disabled = true;
      btn.textContent = '확인하는 중…';
      const p = mode === 'up' ? API.auth.signUp(email, pw) : API.auth.signIn(email, pw);
      p.then(r => {
        if (r && r.needConfirm) {
          okEl.textContent = '가입 확인 메일을 보냈어요. 메일의 링크를 누른 뒤 여기서 로그인해 주세요.';
          okEl.hidden = false;
          setMode('in');
          btn.disabled = false;
          return;
        }
        refreshAuthNav();
        go(next);
      }).catch(err => {
        showErr(err.message);
        btn.disabled = false;
        btn.textContent = label;
      });
    });
  }

  // 상단 메뉴의 로그아웃 버튼 (서버 모드에서 교사가 로그인했을 때만)
  function refreshAuthNav() {
    const btn = document.getElementById('logoutBtn');
    if (!btn) return;
    if (!API.auth.required) { btn.hidden = true; return; }
    API.auth.current().then(u => { btn.hidden = !u; }).catch(() => { btn.hidden = true; });
  }

  /* ---------------- 학생: 탐구 내비게이션 ---------------- */

  // ctx.B: 데이터 계층 (TamroAPI 또는 체험용 TamroDemoAPI), ctx.base: 주소 앞부분 ('#/s/' 또는 '#/try/')
  function studentFail(err, ctx) {
    if (err && err.needJoin) {
      if (ctx.base === '#/try/') { go('#/'); return; }
      go('#/join' + (err.code ? '?code=' + encodeURIComponent(err.code) : ''));
      return;
    }
    errorView(err.message, '#/join', '입장 화면으로');
  }

  function viewNavigator(id, query, ctx) {
    setNav('student');
    const B = ctx.B;
    const trying = ctx.base === '#/try/';

    B.getStudentSession(id).then(({ assignment: a, submission: sub }) => {
      const student = sub.student;
      const steps = a.steps;
      let cur = Math.min(Math.max(parseInt(query.step || '', 10) || firstOpen(), 1), steps.length) - 1;
      let saveTimer = null;

      function firstOpen() {
        const i = steps.findIndex(s => !(sub.steps[s.id] && sub.steps[s.id].done));
        return i < 0 ? steps.length : i + 1;
      }
      function rec(step) {
        if (!sub.steps[step.id]) sub.steps[step.id] = { content: '', source: '', reflection: '', aiLog: [], done: false };
        return sub.steps[step.id];
      }
      function doneCount() {
        return steps.filter(s => sub.steps[s.id] && sub.steps[s.id].done).length;
      }
      // 저장: 실패하면 화면에 알리고, 입장 정보가 만료됐으면 다시 입장하게 한다
      function persist(showMsg) {
        clearTimeout(saveTimer);
        return B.saveSubmission(sub).then(saved => {
          if (saved && saved.updatedAt) sub.updatedAt = saved.updatedAt;
          if (saved && saved.submittedAt) sub.submittedAt = saved.submittedAt;
          const el = $('#saveState');
          if (el) el.textContent = '저장됨 ' + new Date().toTimeString().slice(0, 5);
          if (showMsg) toast('저장했어요');
        }, err => {
          const el = $('#saveState');
          if (el) el.textContent = '저장 실패 · 다시 시도해 주세요';
          if (err && err.needJoin) { toast(err.message); studentFail(err, ctx); }
          throw err;
        });
      }
      function persistSoon() {
        const el = $('#saveState');
        if (el) el.textContent = '저장 중…';
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => persist(false).catch(() => {}), 700);
      }

      render(`
        <section class="nav-layout">
          <aside class="sidebar">
            <div class="side-head">
              <p class="eyebrow">${esc(a.subject || '수행평가')}</p>
              <h2>${esc(a.title)}</h2>
              <p class="muted small">${esc(student)} 님${trying && !API.isDemo() ? ' · 체험 모드 (이 기기에만 저장)' : ''}</p>
              ${a.dueDate ? `<p class="side-due">${dueBadge(a.dueDate)}</p>` : ''}
              <div class="progress"><div class="bar" id="progBar"></div></div>
              <p class="muted small" id="progText"></p>
            </div>
            <button type="button" class="route-toggle" id="routeToggle" aria-expanded="false" aria-controls="stepNav">
              <span class="rt-now" id="rtNow"></span>
              <span class="rt-more" id="rtMore">전체 단계 보기</span>
            </button>
            <nav aria-label="탐구 단계" id="stepNav">
              <ol class="route" id="stepList"></ol>
            </nav>
            <a class="btn ghost full" href="${ctx.base}${esc(a.id)}/report">면접 리포트 미리보기</a>
          </aside>
          <div class="workspace" id="workspace"></div>
          <p id="stepLive" class="sr-only" aria-live="polite"></p>
        </section>
      `);

      // 경로의 정거장: 원의 모양 = 역할(빈 원 AI와 함께 / 찬 원 직접 탐구), 바깥 링 = 현재 단계
      function nodeSvg(level, isCur) {
        const role = roleOf(level);
        const shape = role === 'direct'
          ? '<circle cx="14" cy="14" r="8" class="n-fill"/>'
          : '<circle cx="14" cy="14" r="7.4" class="' + (role === 'ai' ? 'n-hollow' : 'n-none') + '"/>';
        return '<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" focusable="false">' +
          (isCur ? '<circle cx="14" cy="14" r="12.5" class="n-ring"/>' : '') + shape + '</svg>';
      }

      // 좁은 화면: 단계 목록을 접어 두고 '지금 단계'만 보여 준다 (넓은 화면에서는 항상 펼침)
      function setListOpen(open) {
        const side = $('.sidebar'), t = $('#routeToggle');
        if (!side || !t) return;
        side.classList.toggle('list-open', open);
        t.setAttribute('aria-expanded', String(open));
        $('#rtMore').textContent = open ? '단계 목록 접기' : '전체 단계 보기';
      }

      function drawList(opts) {
        opts = opts || {};
        $('#stepList').innerHTML = steps.map((s, i) => {
          const r = sub.steps[s.id];
          const done = !!(r && r.done);
          const isCur = i === cur;
          const L = LEVELS[s.aiLevel];
          // 진행 상태는 역할과 따로, 글자로도 표시
          const status = [];
          if (isCur) status.push('<span class="st-current">현재 단계</span>');
          if (done) status.push('<span class="st-done">' + CHECK + '완료</span>');
          if (!done && !isCur) status.push('<span class="st-todo">미완료</span>');
          const cls = ['route-step', 'role-' + roleOf(s.aiLevel)];
          if (isCur) cls.push('is-current');
          if (done) cls.push('seg-done');           // 이 단계 다음 구간을 지나온 길로 표시
          if (opts.beam === i) cls.push('beam');     // 방금 저장에 성공한 구간만 한 번 강조
          return `
            <li class="${cls.join(' ')}">
              <button type="button" class="route-btn" data-go="${i}"${isCur ? ' aria-current="step"' : ''}>
                <span class="route-node" aria-hidden="true">${nodeSvg(s.aiLevel, isCur)}</span>
                <span class="route-body">
                  <span class="route-title"><span class="route-no">${i + 1}.</span> ${esc(s.title)}</span>
                  <span class="route-meta"><span class="route-role">${L ? esc(L.label) : 'AI 수준 미지정'}</span>${status.join('')}</span>
                </span>
              </button>
            </li>`;
        }).join('');
        const d = doneCount();
        $('#progBar').style.width = Math.round(d / steps.length * 100) + '%';
        $('#progText').textContent = steps.length + '단계 중 ' + d + '단계 완료';
        $('#rtNow').innerHTML = '<span class="rt-no">' + (cur + 1) + ' / ' + steps.length + '단계</span> ' + esc(steps[cur].title);
        $$('[data-go]').forEach(b => b.addEventListener('click', () => {
          const to = +b.dataset.go;
          setListOpen(false);
          if (to === cur) return;
          cur = to;
          drawAll({ from: 'list' });
        }));
      }

      function announce(msg) {
        const live = $('#stepLive');
        if (!live) return;
        live.textContent = '';
        setTimeout(() => { live.textContent = msg; }, 60);
      }

      function drawWork(animate) {
        const s = steps[cur];
        const r = rec(s);
        const L = LEVELS[s.aiLevel];
        const isLast = cur === steps.length - 1;
        const allDone = doneCount() === steps.length;
        const next = isLast ? null : steps[cur + 1];
        const enter = animate ? ' step-enter' : '';

        $('#workspace').innerHTML = `
          ${a.description && cur === 0 ? `<div class="card note${enter}"><b>선생님 안내</b><p>${nl2br(a.description)}</p></div>` : ''}
          <div class="card step-card${enter}">
            <div class="step-top">
              <span>${cur + 1} / ${steps.length}단계</span>
              <span id="saveState">${sub.updatedAt ? '저장됨' : ''}</span>
            </div>
            <div class="mini-route" aria-hidden="true">
              ${steps.map((st, i) => {
                const d = !!(sub.steps[st.id] && sub.steps[st.id].done);
                return `<span class="mr-dot role-${roleOf(st.aiLevel)}${d ? ' done' : ''}${i === cur ? ' cur' : ''}${i > cur && !d ? ' ahead' : ''}"></span>`;
              }).join('<span class="mr-seg"></span>')}<span class="mr-seg"></span><span class="mr-goal"></span>
            </div>
            <h1 class="step-title" id="stepTitle" tabindex="-1">${esc(s.title)}</h1>
            <div class="level-banner lv-${s.aiLevel} role-${roleOf(s.aiLevel)}">
              <span class="banner-glyph">${glyph(s.aiLevel, 20)}</span>
              <div>
                <span class="banner-label">${L ? esc(L.label) : 'AI 수준 미지정'}</span>
                ${L ? `<b>${esc(L.title)}</b><p>${esc(L.desc)}</p>` : ''}
              </div>
            </div>
            ${s.task ? `<div class="task"><b>할 일</b><p>${nl2br(s.task)}</p></div>` : ''}

            <label class="field">${esc(s.recordPrompt || '내 작업')}
              <textarea id="w-content" rows="7" placeholder="${s.aiLevel === 'direct' ? 'AI 없이 내 생각으로 적어 주세요' : '작업한 내용을 적어 주세요'}">${esc(r.content)}</textarea>
            </label>
            ${s.aiLevel === 'free' ? `
            <label class="field"><span>출처 <span class="muted small">(링크, 책 제목, 사용한 AI 등)</span></span>
              <textarea id="w-source" rows="2" placeholder="예: KCI 논문 ○○○(2024), 공공데이터포털 ○○ 자료">${esc(r.source)}</textarea>
            </label>` : ''}
            ${s.aiLevel === 'direct' ? `
            <label class="field why-field"><span>왜 이렇게 판단했나요? <span class="req">필수</span></span>
              <textarea id="w-reflect" rows="3" placeholder="다른 선택지도 있었을 텐데, 이렇게 정한 이유를 적어 주세요. 면접 리포트의 재료가 돼요.">${esc(r.reflection)}</textarea>
              <span class="hint" id="reflectHint"></span>
            </label>` : ''}

            <div class="step-actions">
              <button type="button" class="btn" id="prevBtn" ${cur === 0 ? 'disabled' : ''}>← 이전</button>
              <div class="spacer"></div>
              ${r.done ? '<span class="pill ok">' + CHECK + '완료한 단계</span>' : ''}
              <button type="button" class="btn primary" id="doneBtn">${r.done ? (isLast ? '수정 저장' : '다음 단계<span class="dl-long">: ' + (cur + 2) + '. ' + esc(next.title) + '</span>') : (isLast ? '이 단계 완료' : '완료하고 다음<span class="dl-long">: ' + (cur + 2) + '. ' + esc(next.title) + '</span>')}</button>
              ${next ? `<p class="next-hint">다음 단계 <b>${cur + 2}. ${esc(next.title)}</b> ${levelBadge(next.aiLevel, true)}</p>` : ''}
            </div>
            ${allDone ? `
            <div class="submit-box">
              ${sub.submittedAt
                ? `<p><b>제출 완료</b> · ${fmtDate(sub.submittedAt)}. 수정한 내용은 자동 저장돼요.</p><a class="btn primary" href="${ctx.base}${esc(a.id)}/report">면접 리포트 보기</a>`
                : `<p>모든 단계를 마쳤어요. 제출하면 면접 대비 리포트를 받을 수 있어요.</p><button class="btn primary lg" id="submitBtn">제출하고 면접 리포트 받기</button>`}
            </div>` : ''}
          </div>

          <div class="card ai-panel${s.aiLevel === 'direct' ? ' locked' : ''}${enter}">
            ${s.aiLevel === 'direct' ? `
              <h2 class="card-title">AI 도우미 <span class="pill">이 단계는 꺼져 있어요</span></h2>
              <p class="muted">이 단계는 내 생각으로 해요. 막히면 앞 단계에서 모은 자료를 다시 보거나 선생님께 질문해 보세요.</p>
            ` : `
              <h2 class="card-title">AI 도우미 ${levelBadge(s.aiLevel, true)}</h2>
              <p class="muted small">${s.aiLevel === 'assist' ? '작업 칸에 먼저 쓴 뒤 "피드백 받기"를 눌러요. AI는 대신 써 주지 않아요.' : '궁금한 점을 물어보세요. 대화는 선생님께 기록으로 공유돼요.'}</p>
              <div class="chat" id="chatLog" aria-live="polite">
                ${(r.aiLog || []).map(m => `<div class="msg ${m.role === 'user' ? 'user' : 'ai'}${m.error ? ' err' : ''}">${nl2br(m.text)}</div>`).join('') || '<p class="muted small chat-empty">아직 대화가 없어요.</p>'}
              </div>
              <form class="chat-form" id="chatForm">
                <input id="chatInput" type="text" autocomplete="off" placeholder="${s.aiLevel === 'assist' ? '예: 내 방법에서 부족한 점이 뭘까?' : '예: 페로브스카이트가 습기에 약한 이유를 알려줘'}">
                <label for="chatInput" class="sr-only">AI 도우미에게 보낼 메시지</label>
                <button class="btn primary" type="submit">${s.aiLevel === 'assist' ? '피드백 받기' : '보내기'}</button>
              </form>
            `}
          </div>
        `;

        const content = $('#w-content');
        content.addEventListener('input', () => { r.content = content.value; persistSoon(); });
        const source = $('#w-source');
        if (source) source.addEventListener('input', () => { r.source = source.value; persistSoon(); });
        const reflect = $('#w-reflect');
        if (reflect) {
          const hint = () => {
            const n = reflect.value.trim().length;
            $('#reflectHint').textContent = n < 20 ? '20자 이상 적어 주세요 (지금 ' + n + '자)' : '좋아요, ' + n + '자';
          };
          hint();
          reflect.addEventListener('input', () => { r.reflection = reflect.value; persistSoon(); hint(); });
        }

        $('#prevBtn').addEventListener('click', () => { if (cur > 0) { cur--; drawAll({ from: 'button' }); } });

        $('#doneBtn').addEventListener('click', () => {
          if (!r.content.trim()) { toast('작업 칸을 먼저 채워 주세요'); content.focus(); return; }
          if (s.aiLevel === 'direct' && (r.reflection || '').trim().length < 20) {
            toast('판단한 이유를 20자 이상 적어 주세요'); reflect.focus(); return;
          }
          const wasDone = !!r.done;
          r.done = true;
          // 저장이 성공한 뒤에만 완료 표시·경로 강조를 그린다
          persist(false).then(() => {
            if (!isLast) {
              const from = cur;
              cur++;
              drawAll({ from: 'button', beam: wasDone ? null : from, completed: wasDone ? null : from });
            } else {
              toast('저장했어요');
              drawAll({ same: true });
            }
          }).catch(() => {
            r.done = wasDone;
            toast('저장하지 못했어요. 다시 눌러 주세요.');
          });
        });

        const submitBtn = $('#submitBtn');
        if (submitBtn) submitBtn.addEventListener('click', () => {
          submitBtn.disabled = true;
          submitBtn.textContent = '제출하는 중…';
          persist(false)
            .then(() => B.submit(a.id))
            .then(() => go(ctx.base + a.id + '/report'))
            .catch(err => {
              toast(err.message);
              submitBtn.disabled = false;
              submitBtn.textContent = '제출하고 면접 리포트 받기';
            });
        });

        const chatForm = $('#chatForm');
        if (chatForm) chatForm.addEventListener('submit', e => {
          e.preventDefault();
          const input = $('#chatInput');
          const sendBtn = $('button[type="submit"]', chatForm);
          const text = input.value.trim();
          if (!text || sendBtn.disabled) return;
          r.aiLog = r.aiLog || [];
          r.aiLog.push({ role: 'user', text, at: Date.now() });
          input.value = '';
          sendBtn.disabled = true;
          const log = $('#chatLog');
          const empty = $('.chat-empty', log);
          if (empty) empty.remove();
          log.insertAdjacentHTML('beforeend', '<div class="msg user">' + nl2br(text) + '</div><div class="msg ai typing">생각하는 중…</div>');
          log.scrollTop = log.scrollHeight;
          // 서버 모드에서는 AI 대화를 서버가 기록한다. 초안은 최신 내용을 함께 보낸다.
          persist(false).catch(() => {});
          B.aiChat({ assignment: a, step: s, mode: s.aiLevel, message: text, draft: r.content }).then(res => {
            r.aiLog.push({ role: 'ai', text: res.text, at: Date.now() });
            if (B.isDemo()) persist(false).catch(() => {});
            const typing = $('.typing', log);
            if (typing) { typing.classList.remove('typing'); typing.innerHTML = nl2br(res.text); }
          }).catch(err => {
            const msg = (err && err.message) || 'AI 응답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.';
            r.aiLog.push({ role: 'ai', text: msg, at: Date.now(), error: true });
            const typing = $('.typing', log);
            if (typing) { typing.classList.remove('typing'); typing.classList.add('err'); typing.textContent = msg; }
            if (err && err.needJoin) studentFail(err, ctx);
          }).then(() => {
            sendBtn.disabled = false;
            log.scrollTop = log.scrollHeight;
          });
        });
      }

      // opts.initial: 처음 열 때 (애니메이션·스크롤·포커스 이동 없음)
      // opts.same: 같은 단계를 다시 그릴 때 (마지막 단계 저장 후)
      // opts.from: 'list' | 'button' — 단계를 옮긴 방법
      function drawAll(opts) {
        opts = opts || {};
        const moved = !opts.initial && !opts.same;
        drawList(opts);
        drawWork(moved);
        if (opts.initial) return;

        const narrow = window.innerWidth < 900;
        const ws = $('#workspace');
        // 휴대폰: 단계를 옮기면 작업 칸으로 스크롤 (기존 동작 유지)
        if (moved && narrow && ws) ws.scrollIntoView({ block: 'start' });

        // 키보드 포커스가 사라지지 않도록 옮겨 준다
        if (opts.same) {
          const b = $('#submitBtn') || $('#doneBtn');
          if (b) b.focus();
        } else if (opts.from === 'list' && !narrow) {
          const b = $('#stepList [data-go="' + cur + '"]');
          if (b) b.focus({ preventScroll: true });
        } else {
          const t = $('#stepTitle');
          if (t) t.focus({ preventScroll: narrow });
        }

        if (moved) {
          const s = steps[cur], L = LEVELS[s.aiLevel];
          announce((opts.completed != null ? (opts.completed + 1) + '단계 완료. ' : '') +
            '이동했어요: ' + (cur + 1) + '단계 ' + s.title + (L ? ', ' + L.label : ''));
        }
      }

      drawAll({ initial: true });
      $('#routeToggle').addEventListener('click', () => setListOpen(!$('.sidebar').classList.contains('list-open')));
    }).catch(err => studentFail(err, ctx));
  }

  /* ---------------- 학생: 면접 리포트 ---------------- */

  function viewReport(id, ctx) {
    setNav('student');
    const B = ctx.B;
    let assignment, submission, student;
    B.getStudentSession(id).then(({ assignment: a, submission: sub }) => {
      assignment = a; submission = sub; student = sub.student;
      render('<section class="page narrow"><div class="card empty" role="status"><p class="muted">' +
        (B.isDemo() ? '리포트를 만드는 중이에요…' : 'AI가 내 기록을 읽고 리포트를 만드는 중이에요. 10초쯤 걸려요…') +
        '</p></div></section>');
      return B.generateReport({ assignment: a, submission: sub });
    }).then(rep => {
      const a = assignment, st = rep.stats;
      const seconds = Math.round(rep.script.length / 5);
      render(`
        <section class="page narrow report">
          <div class="page-head">
            <div>
              <p class="eyebrow">면접 대비 리포트</p>
              <h1>${esc(a.title)}</h1>
              <p class="muted">${esc(student)} · ${submission.submittedAt ? fmtDate(submission.submittedAt) + ' 제출' : '아직 제출 전 (미리보기)'}</p>
            </div>
            <div class="head-actions no-print">
              <a class="btn" href="${ctx.base}${esc(a.id)}">탐구로 돌아가기</a>
              <button class="btn primary" id="printBtn">인쇄 · PDF 저장</button>
            </div>
          </div>

          <div class="stats">
            <div class="stat"><span class="stat-num">${st.directDone}/${st.directTotal}</span><span class="stat-label">직접 단계 완료</span></div>
            <div class="stat"><span class="stat-num">${st.done}/${st.total}</span><span class="stat-label">전체 단계 완료</span></div>
            <div class="stat"><span class="stat-num">${st.aiMessages}회</span><span class="stat-label">AI에게 질문</span></div>
          </div>

          <div class="card">
            <h2 class="card-title">내 탐구의 길</h2>
            <p class="muted small">단계마다 AI를 어떻게 썼는지예요. 면접에서 “AI는 어디까지 썼나요?”라고 물으면 이 길을 따라 설명하면 돼요.</p>
            <ol class="my-route">
              ${a.steps.map((stp, i) => {
                const r = submission.steps[stp.id] || {};
                const asked = (r.aiLog || []).filter(m => m.role === 'user').length;
                const role = roleOf(stp.aiLevel);
                const what = !r.done ? '아직 완료하지 않음'
                  : role === 'direct' ? 'AI 없이 직접 판단'
                  : asked ? 'AI에게 ' + asked + '번 질문' : 'AI 없이 완료';
                return `<li class="mr-step role-${role}${r.done ? ' is-done' : ''}">
                  <span class="mr-node" aria-hidden="true">${glyph(stp.aiLevel, 18)}</span>
                  <span class="mr-title">${i + 1}. ${esc(stp.title)}</span>
                  <span class="mr-what">${esc(what)}</span>
                </li>`;
              }).join('')}
            </ol>
          </div>

          ${rep.missing.length ? `
          <div class="card warn">
            <b>아직 비어 있는 직접 단계가 있어요</b>
            <p>${rep.missing.map(esc).join(', ')} 단계를 마치면 리포트가 더 탄탄해져요.</p>
          </div>` : ''}

          <div class="card">
            <h2 class="card-title">내가 직접 한 결정</h2>
            ${rep.decisions.length ? `
            <ol class="decisions">
              ${rep.decisions.map(d => `
                <li>
                  <span class="muted small">${esc(d.step)}</span>
                  <p>${esc(d.summary)}</p>
                  ${d.why ? `<p class="why-line"><b>이유</b> ${esc(d.why)}</p>` : ''}
                </li>`).join('')}
            </ol>` : '<p class="muted">직접 단계 기록이 아직 없어요.</p>'}
          </div>

          <div class="card">
            <h2 class="card-title">예상 면접 질문 5</h2>
            <ol class="questions">
              ${rep.questions.map(q => `<li>${esc(q)}</li>`).join('')}
            </ol>
            <p class="muted small">각 질문에 30초 안에 답하는 연습을 해 보세요. 답이 막히는 질문이 내가 더 공부할 부분이에요.</p>
          </div>

          <div class="card">
            <div class="card-title-row">
              <h2 class="card-title">1분 설명 대본 (초안)</h2>
              <span class="muted small">${rep.script.length}자 · 약 ${seconds}초</span>
            </div>
            <div class="script" id="script">${esc(rep.script)}</div>
            <div class="row-actions no-print">
              <button class="btn" id="copyScript">대본 복사</button>
            </div>
            <p class="muted small">내 말투로 고쳐 읽어 보세요. 300자 안팎이 1분 분량이에요.</p>
          </div>

          ${rep.source === 'ai' ? '<p class="muted small center">AI가 내 직접 탐구 기록만 근거로 만든 초안이에요. 사실과 다른 부분은 고쳐서 연습하세요.</p>' : ''}
          ${rep.source === 'rule' ? '<p class="muted small center">AI 연결이 원활하지 않아 기록을 바탕으로 기본 리포트를 만들었어요. 잠시 뒤 다시 열면 AI 리포트를 받을 수 있어요.</p>' : ''}
          ${rep.source === 'basic' ? '<p class="muted small center">기본 리포트: AI 없이 내 직접 탐구 기록에서 결정과 이유를 뽑아 만들었어요. 질문에 답하며 내 말로 다듬어 보세요.</p>' : ''}
          ${rep.source === 'demo' || (!rep.source && B.isDemo()) ? '<p class="muted small center">체험 모드: 질문과 대본은 기록을 바탕으로 한 규칙 기반 예시예요.</p>' : ''}
        </section>
      `);
      $('#printBtn').addEventListener('click', () => window.print());
      $('#copyScript').addEventListener('click', () => copyText(rep.script));
    }).catch(err => studentFail(err, ctx));
  }

  /* ---------------- 라우터 ---------------- */

  function route() {
    const hash = location.hash.replace(/^#/, '') || '/';
    const [path, qs] = hash.split('?');
    const query = {};
    (qs || '').split('&').filter(Boolean).forEach(p => {
      const [k, v] = p.split('=');
      query[decodeURIComponent(k)] = decodeURIComponent(v || '');
    });
    const parts = path.split('/').filter(Boolean);
    // 첫 화면을 뺀 앱 화면은 회색 바탕 + 흰 카드
    document.body.classList.toggle('app-canvas', parts.length > 0);

    if (parts.length === 0) return viewHome();
    if (parts[0] === 'login') return viewLogin(query);
    if (parts[0] === 'teacher') {
      if (parts.length === 1) return teacherGate(() => viewTeacherHome());
      if (parts[1] === 'new') return teacherGate(() => viewBuilder(null));
      if (parts[1] === 'edit' && parts[2]) return teacherGate(() => viewBuilder(parts[2]));
      if (parts[1] === 'a' && parts[2]) return teacherGate(() => viewAssignment(parts[2]));
    }
    if (parts[0] === 'join') return viewJoin(query);
    if (parts[0] === 'pricing') return viewPricing(parts[1]);
    if (parts[0] === 'pay') return viewPayResult(null);
    if ((parts[0] === 's' || parts[0] === 'try') && parts[1]) {
      const ctx = parts[0] === 's' ? { B: API, base: '#/s/' } : { B: DEMO, base: '#/try/' };
      if (parts[2] === 'report') return viewReport(parts[1], ctx);
      return viewNavigator(parts[1], query, ctx);
    }
    errorView('없는 페이지예요.');
  }

  window.addEventListener('hashchange', route);

  // 데모 배너는 HTML에서 처음부터 보이게 두고(레이아웃 이동 방지), 서버 연결 시에만 숨긴다
  const banner = document.getElementById('demoBanner');
  if (banner) banner.hidden = !API.isDemo();

  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) logoutBtn.addEventListener('click', () => {
    API.auth.signOut().then(() => { refreshAuthNav(); toast('로그아웃했어요'); go('#/'); });
  });
  API.auth.onChange(() => refreshAuthNav());
  refreshAuthNav();
  const payBack = new URLSearchParams(location.search);
  if (payBack.get('pay')) {
    // 결제 정보가 주소창에 남지 않게 정리한 뒤 결과 화면을 보여 준다
    history.replaceState(null, '', location.pathname + '#/pay');
    document.body.classList.add('app-canvas');
    viewPayResult(payBack);
  } else {
    route();
  }
})();
