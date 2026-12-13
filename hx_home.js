/* 탐로 첫 화면 (아임웹 테마 느낌: 어두운 바탕 + 빛나는 원 + 떠 있는 태그 + 숫자 띠 + 사진 슬라이드 + 그라데이션 배너 + 엇갈린 카드)
   hxHomeHTML(isDemo) → 첫 화면 마크업, hxInit(onCleanup, startDemo) → 슬라이드·체험 버튼 연결 */
(function (root) {
  const U = (id, w) => 'https://images.unsplash.com/photo-' + id + '?w=' + w + '&q=72&auto=format';
  const PH = {
    hall: U('1664357276506-0656304b65f6', 1600),
    robot: U('1652127691413-6cb8c0304aba', 1200),
    room: U('1722096651044-932c4fbc36e7', 1400),
    hands: U('1729284439550-3854e693dd46', 1000)
  };
  const CREDITS = '<a href="https://unsplash.com/@ukill" target="_blank" rel="noopener">Kim Ukill</a>(서울의 학교 복도)'
    + ', <a href="https://unsplash.com/@santesson89" target="_blank" rel="noopener">Andrea De Santis</a>(서울)'
    + ', <a href="https://unsplash.com/@byquincy" target="_blank" rel="noopener">byquincy</a>(아산 충남삼성고 교실)'
    + ', <a href="https://unsplash.com/@rubinaajdary" target="_blank" rel="noopener">Rubina Ajdary</a>(서울) — Unsplash';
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
          <li><b>16명</b><span>이용권 구매자</span></li>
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
              <img src="${PH.hall}" alt="서울의 한 고등학교 복도" decoding="async">
              <figcaption><small>WHY TAMRO · 01</small><b>학교 복도처럼, 수행평가에도 정해진 길이 필요해요</b></figcaption>
            </figure>
            <figure class="hx-slide" aria-hidden="true">
              <img src="${PH.robot}" alt="벤치에 앉아 책을 읽는 로봇" loading="lazy" decoding="async">
              <figcaption><small>WHY TAMRO · 02</small><b>읽기도 쓰기도 AI가 대신할 수 있게 됐어요</b></figcaption>
            </figure>
            <figure class="hx-slide" aria-hidden="true">
              <img src="${PH.room}" alt="태극기가 걸린 고등학교 교실" loading="lazy" decoding="async">
              <figcaption><small>WHY TAMRO · 03</small><b>그래서 교실에는 ‘AI는 어디까지’의 기준이 필요해요</b></figcaption>
            </figure>
            <div class="hx-sl-nav">
              <span class="hx-count" aria-live="polite">1 / 3</span>
              <button type="button" class="hx-round" data-sl="prev" aria-label="이전 사진">‹</button>
              <button type="button" class="hx-round" data-sl="play" aria-label="자동 넘김 멈추기">❚❚</button>
              <button type="button" class="hx-round" data-sl="next" aria-label="다음 사진">›</button>
            </div>
          </div>
          <div class="hx-num">
            <p class="hx-num-k">First Sales</p>
            <p class="hx-num-v">16<span>명</span></p>
            <p class="hx-num-t">12,000원 이용권으로 학생 16명이 탐로와 함께 수행평가를 준비했어요.</p>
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

      <section class="hx-roles" aria-labelledby="hxRoles">
        <div class="hx-roles-in">
          <div class="hx-roles-head">
            <h2 id="hxRoles">교사도, 학생도<br>바로 시작해요</h2>
            <p>선생님은 양식을 만들고 입장 코드를 알려 주면 끝. 학생은 코드와 이름, 4자리 비밀번호로 들어와요.</p>
          </div>
          <article class="hx-role">
            <img src="${PH.room}" alt="태극기가 걸린 고등학교 교실" loading="lazy" decoding="async">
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
            <img class="hands" src="${PH.hands}" alt="종이에 직접 손으로 쓰는 학생" loading="lazy" decoding="async">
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
        <p class="hx-credit">사진: ${CREDITS}</p>
      </section>
    </div>`;
  }

  // 사진 슬라이드: 5초마다 넘김(멈춤 버튼 있음, 움직임 줄이기 설정이면 자동 넘김 없음) + 체험 버튼들
  function hxInit(onCleanup, startDemo) {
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

  root.hxHomeHTML = hxHomeHTML;
  root.hxInit = hxInit;
})(window);
