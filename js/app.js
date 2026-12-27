/* =========================================================
   이멤버 리멤버 — 화면 동작
   데이터는 js/backend.js 를 통해 읽고 씁니다.
   ========================================================= */
(() => {
  'use strict';

  const DEFAULTS = {
    heroDate: '12.26',
    heroSub: 'SAT 17:00 · S GALLERY 4F',
    who:['SUMSARAM', 'JINNYZZANG', 'RWK'],
    wherePlace: 'S갤러리 4층, 401호 특별관',
    whereAddress: 'S갤러리',
    when: '2026-12-26T17:00',
    whatTitle: '당일 행사 일정',
    whatUrl: '',
    whyTitle: '우리가 다시 모이는 이유. 함께 찍힌 장면들',
    howTitle: '포틀럭 파티',
    howDesc: '각자 음식이나 음료를 한 가지씩 들고 와서 함께 나눠요. 빈손은 안 돼요.',
  };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const body = document.body;
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad = (n) => String(n).padStart(2, '0');

  let C = JSON.parse(JSON.stringify(DEFAULTS));
  let backend = null;
  let me = null;
  let resolveReady;
  const ready = new Promise((r) => { resolveReady = r; });

  const isMember = () => !!(me && me.status === 'approved');
  const isAdmin = () => !!(isMember() && me.isAdmin);

  /* ---------- 알림 ---------- */
  const toastEl = $('#toast');
  let toastT;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('is-on'), 2600);
  }
  const errText = (e) => (e && e.message) || '문제가 생겼어요. 다시 해 주세요.';

  /* =========================================================
     내용 그리기
     ========================================================= */
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  function whenLabel(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '날짜를 정해 주세요';
    const t = d.getMinutes() ? `${d.getHours()}시 ${d.getMinutes()}분` : `${d.getHours()}시`;
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEK[d.getDay()]}요일 ${t}`;
  }
  function dday(iso) {
    const t = new Date(iso);
    if (isNaN(t)) return '';
    const a = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    const n = new Date();
    const b = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    const d = Math.round((a - b) / 86400000);
    return d > 0 ? `D-${d}` : d === 0 ? 'D-DAY' : `D+${-d}`;
  }
  function tick() {
    $('#m-when').textContent = dday(C.when);
    const el = $('#count');
    const ms = new Date(C.when) - Date.now();
    if (isNaN(ms)) { el.textContent = ''; return; }
    if (ms > 0) {
      const s = Math.floor(ms / 1000);
      el.textContent = `${Math.floor(s / 86400)}일 ${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
      const sm = document.createElement('small');
      sm.textContent = '남음';
      el.append(sm);
    } else if (ms > -6 * 3600 * 1000) {
      el.textContent = '지금 파티 중이에요';
    } else {
      el.textContent = '지난 파티예요. 고마웠어요';
    }
  }

  const mapEmbed = (q) => `https://maps.google.com/maps?q=${encodeURIComponent(q)}&hl=ko&z=16&output=embed`;
  const mapSearch = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  const xIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  function renderWho() {
    const ul = $('#whoList');
    ul.replaceChildren();
    C.who.forEach((name, i) => {
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.className = 'who-name';
      span.textContent = name;
      span.dataset.index = i;
      if (isAdmin()) makeEditable(span, true);
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'x';
      x.setAttribute('aria-label', `${name} 삭제`);
      x.innerHTML = xIcon;
      x.addEventListener('click', () => {
        if (C.who.length <= 1) { toast('한 명은 남겨 두어야 해요'); return; }
        const next = C.who.slice(); next.splice(i, 1);
        save('who', next, '이름을 지웠어요');
      });
      li.append(span, x);
      ul.append(li);
    });
  }

  function renderMeta() {
    $('#m-who').textContent = `${C.who.length} PEOPLE`;
    $('#m-where').textContent = String(C.wherePlace).split(',')[0].trim();
  }

  function renderAll() {
    $$('[data-edit]').forEach((el) => { if (document.activeElement !== el) el.textContent = C[el.dataset.edit] || ''; });
    renderWho();
    renderMeta();
    $('#whenText').textContent = whenLabel(C.when);
    tick();
    const frame = $('#mapFrame');
    if (frame.dataset.loaded) frame.src = mapEmbed(C.whereAddress);
    $('#mapLink').href = mapSearch(C.whereAddress);
    const sheet = $('#sheetLink');
    const ok = /^https:\/\//i.test(C.whatUrl || '');
    if (ok) sheet.href = C.whatUrl; else sheet.removeAttribute('href');
    sheet.hidden = !ok;
    $('#sheetEmpty').hidden = ok;
    $('#whereAddress').value = C.whereAddress;
    $('#whenInput').value = C.when;
    $('#whatUrl').value = C.whatUrl;
  }

  // 관리자 저장 (모두에게 반영)
  async function save(key, value, msg = '저장했어요') {
    const prev = C[key];
    C[key] = value;
    renderAll();
    try {
      await ready;
      await backend.setContent(key, value);
      toast(msg);
    } catch (e) {
      C[key] = prev;
      renderAll();
      toast(`저장하지 못했어요. ${errText(e)}`);
    }
  }

  /* =========================================================
     색인 (드롭다운)
     ========================================================= */
  const items = $$('.acc-item');
  function setOpen(item, open) {
    item.classList.toggle('is-open', open);
    $('.acc-trigger', item).setAttribute('aria-expanded', String(open));
    if (!open) return;
    if (item.dataset.key === 'where') {
      const frame = $('#mapFrame');
      if (!frame.dataset.loaded) { frame.dataset.loaded = '1'; frame.src = mapEmbed(C.whereAddress); }
    }
    if (item.dataset.key === 'why') loadGallery();
  }
  items.forEach((item) => {
    const btn = $('.acc-trigger', item);
    btn.addEventListener('click', () => {
      const open = !item.classList.contains('is-open');
      items.forEach((other) => { if (other !== item) setOpen(other, false); });
      setOpen(item, open);
      if (open) {
        setTimeout(() => {
          const top = btn.getBoundingClientRect().top;
          const bar = parseFloat(getComputedStyle(root).getPropertyValue('--bar-h')) || 64;
          if (top < bar || top > innerHeight * 0.55) {
            scrollTo({ top: scrollY + top - bar - 8, behavior: reduced ? 'auto' : 'smooth' });
          }
        }, 440);
      }
    });
  });

  // 색인·맨 위로 링크: 부드럽게 이동
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href="#index"], a[href="#top"]');
    if (!a) return;
    e.preventDefault();
    if (!intro.done) intro.finish();
    const top = a.getAttribute('href') === '#top';
    if (top) scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    else $('#index').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    if (top && !me) setTimeout(() => $('#gateName').focus({ preventScroll: true }), reduced ? 0 : 700);
  });

  /* =========================================================
     첫 화면 연출
     ========================================================= */
  const title = $('#title');
  const brand = $('#brand');
  const photoImg = $('#photo img');

  let ci = 0;
  $$('.t-word', title).forEach((w) => {
    const chars = [...w.textContent];
    w.textContent = '';
    chars.forEach((c) => {
      const s = document.createElement('span');
      s.className = 'ch';
      s.style.setProperty('--i', ci++);
      s.textContent = c;
      w.append(s);
    });
  });

  const intro = {
    done: false,
    timers: [],
    at(ms, fn) { this.timers.push(setTimeout(fn, ms)); },
    dock(animate) {
      const first = title.getBoundingClientRect();
      brand.textContent = '이멤버 리멤버';
      body.classList.add('is-docked');
      if (!animate) return;
      const last = brand.getBoundingClientRect();
      const s = first.width / last.width;
      const dx = first.left - last.left;
      const dy = first.top + first.height / 2 - last.top - (last.height * s) / 2;
      brand.style.transformOrigin = '0 0';
      brand.animate(
        [{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'none' }],
        { duration: 1000, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' }
      );
    },
    start() {
      history.scrollRestoration = 'manual';
      scrollTo(0, 0);
      root.classList.add('is-locked');
      this.at(150, () => body.classList.add('is-title'));
      this.at(1600, () => this.dock(true));
      // 제목이 머리글로 거의 다 옮겨 간 뒤에 렌즈가 열림
      this.at(2350, () => body.classList.add('is-lens'));
      this.at(3550, () => body.classList.add('is-full'));
      this.at(4600, () => this.ready());
      const skip = (e) => {
        if (this.done) return;
        if (e.type === 'keydown' && !['ArrowDown', 'PageDown', ' ', 'Enter', 'Escape', 'End', 'Tab'].includes(e.key)) return;
        this.finish();
      };
      this.skip = skip;
      addEventListener('wheel', skip, { passive: true });
      addEventListener('touchmove', skip, { passive: true });
      addEventListener('keydown', skip);
      addEventListener('pointerdown', skip);
    },
    finish() {
      if (this.done) return;
      this.timers.forEach(clearTimeout);
      body.classList.add('is-title', 'is-lens', 'is-full');
      if (!body.classList.contains('is-docked')) this.dock(false);
      this.ready();
    },
    ready() {
      if (this.done) return;
      this.done = true;
      body.classList.add('is-ready');
      root.classList.remove('is-locked');
      if (this.skip) {
        ['wheel', 'touchmove', 'keydown', 'pointerdown'].forEach((t) => removeEventListener(t, this.skip));
      }
      photoImg.style.transition = 'transform 700ms cubic-bezier(0.23, 1, 0.32, 1), filter 600ms ease';
      onScroll();
    },
  };

  /* ---------- 스크롤로 움직이는 사선 면과 렌즈 ---------- */
  const stage = $('#top');
  const sticky = $('.stage-sticky', stage);
  const plane = $('#plane');
  const lens = $('#lens');
  const lensImg = $('#lensImg');
  const planeText = $('#planeText');
  const hint = $('#hint');
  const gate = $('#gate');
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; drawScroll(); });
  }
  function drawScroll() {
    if (!intro.done || reduced) return;
    const W = sticky.clientWidth;
    const H = sticky.clientHeight;
    const range = stage.offsetHeight - H;
    const p = clamp01((scrollY - stage.offsetTop) / range);
    const vm = Math.max(W, H) / 100;

    const pp = easeIO(clamp01((p - 0.06) / 0.86));
    plane.style.setProperty('--plane-y', `${150 * vm + 75 * vm * (1 - 2 * pp)}px`);

    const zoom = 1 + 0.08 * p;
    photoImg.style.transform = `scale(${zoom})`;
    photoImg.style.filter = `brightness(${0.92 - 0.35 * p})`;

    // 면의 경계선이 화면 가운데를 지날 때(p≈0.45) 렌즈가 열림
    const open = easeOut(clamp01((p - 0.4) / 0.14));
    const close = easeIO(clamp01((p - 0.8) / 0.16));
    const ls = open * (1 - close);
    lens.style.setProperty('--lens-s', ls.toFixed(4));
    lens.style.setProperty('--knob', `${p * 540}deg`);
    if (ls > 0) {
      const L = lens.offsetWidth;
      const c = Math.min(W / 1920, H / 1080) * zoom * 1.4;
      const w = 1920 * c, h = 1080 * c;
      lensImg.style.setProperty('--lbs', `${w}px ${h}px`);
      lensImg.style.setProperty('--lbp', `${L / 2 - w / 2}px ${L / 2 - h / 2}px`);
    }

    const t = easeOut(clamp01((p - 0.5) / 0.16));
    planeText.style.setProperty('--pt-o', t.toFixed(3));
    planeText.style.setProperty('--pt-y', `${24 * (1 - t)}px`);

    const fade = clamp01(1 - p * 8);
    hint.style.opacity = String(fade);
    // 이름·비밀번호를 적는 동안에는 키보드 때문에 화면이 밀려도 숨기지 않음
    const typing = gate.classList.contains('is-typing');
    gate.style.opacity = typing ? '1' : String(clamp01(1 - p * 5));
    gate.style.visibility = !typing && p > 0.2 ? 'hidden' : '';
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);

  /* =========================================================
     눈
     ========================================================= */
  function snow() {
    const cv = $('#snow');
    const ctx = cv.getContext('2d');
    let W, H, flakes = [], raf;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    function make(any) {
      const z = Math.random();
      return {
        x: Math.random() * W, y: any ? Math.random() * H : -10,
        r: 0.6 + z * 2.2, s: 0.25 + z * 0.9, a: 0.35 + z * 0.5,
        w: Math.random() * Math.PI * 2, ws: 0.004 + Math.random() * 0.01,
      };
    }
    function size() {
      W = innerWidth; H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = Array.from({ length: Math.min(110, Math.round((W * H) / 14000)) }, () => make(true));
    }
    function frame() {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#ffffff';
      for (const f of flakes) {
        f.y += f.s; f.w += f.ws; f.x += Math.sin(f.w) * 0.35;
        if (f.y > H + 10) Object.assign(f, make(false));
        ctx.globalAlpha = f.a;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    size();
    addEventListener('resize', size);
    document.addEventListener('visibilitychange', () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    });
    raf = requestAnimationFrame(frame);
  }

  /* =========================================================
     입장 (첫 화면)
     ========================================================= */
  const gateForm = $('#gateForm');
  const gateMsg = $('#gateMsg');

  // 아이패드·휴대폰: 화면 키보드가 상자를 가리지 않게, 적는 동안 상자를 위쪽으로 올림
  const vv = window.visualViewport;
  const typingInGate = () => gate.contains(document.activeElement) && document.activeElement.matches('input');
  const followView = () => gate.style.setProperty('--vv-top', `${vv ? Math.max(0, vv.offsetTop) : 0}px`);
  let typingT;
  gateForm.addEventListener('focusin', (e) => {
    if (!e.target.matches('input') || !matchMedia('(pointer: coarse)').matches) return;
    clearTimeout(typingT);
    gate.classList.add('is-typing');
    followView();
    drawScroll();
  });
  gateForm.addEventListener('focusout', () => {
    // 버튼을 누르는 순간 상자가 움직이면 빗나가므로 잠깐 기다렸다가 내림
    clearTimeout(typingT);
    typingT = setTimeout(() => {
      if (typingInGate()) return;
      gate.classList.remove('is-typing');
      drawScroll();
    }, 350);
  });
  if (vv) ['resize', 'scroll'].forEach((t) => vv.addEventListener(t, () => { if (gate.classList.contains('is-typing')) followView(); }));

  let gateMode = 'in'; // in: 입장, up: 입장 요청

  function setGateMode(mode) {
    gateMode = mode;
    $('#gateTitle').textContent = mode === 'in' ? '이름으로 입장하기' : '처음이면, 입장 요청하기';
    $('#gateSubmit').textContent = mode === 'in' ? '입장' : '요청 보내기';
    $('#gateSwitch').textContent = mode === 'in' ? '처음이에요 · 입장 요청하기' : '이미 요청했어요 · 입장하기';
    $('#gatePin').setAttribute('autocomplete', mode === 'in' ? 'current-password' : 'new-password');
    gateMsg.textContent = mode === 'up' ? '쓸 이름과 비밀번호(숫자 4자리 이상)를 정해 주세요. 관리자가 승인하면 입장돼요.' : '';
    gateMsg.classList.remove('is-err');
  }
  $('#gateSwitch').addEventListener('click', () => setGateMode(gateMode === 'in' ? 'up' : 'in'));

  gateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = window.RP.cleanName($('#gateName').value);
    const pin = $('#gatePin').value.trim();
    const fail = (m, el) => { gateMsg.textContent = m; gateMsg.classList.add('is-err'); if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } };
    $$('#gateName, #gatePin').forEach((el) => el.removeAttribute('aria-invalid'));
    if (!name) return fail('이름을 적어 주세요.', $('#gateName'));
    if (!/^\d{4,12}$/.test(pin)) return fail('비밀번호는 숫자 4자리 이상으로 적어 주세요.', $('#gatePin'));
    const btn = $('#gateSubmit');
    btn.disabled = true;
    gateMsg.classList.remove('is-err');
    gateMsg.textContent = gateMode === 'in' ? '확인하는 중…' : '요청을 보내는 중…';
    try {
      await ready;
      me = gateMode === 'in' ? await backend.signIn(name, pin) : await backend.signUp(name, pin);
      $('#gatePin').value = '';
      applyAuth();
      if (isMember()) toast(`${me.name}님, 어서 오세요`);
      else if (me && me.status === 'pending') toast('입장 요청을 보냈어요');
    } catch (err) {
      fail(errText(err));
    } finally {
      btn.disabled = false;
    }
  });

  async function logout() {
    try { await backend.signOut(); } catch {}
    me = null;
    applyAuth();
    setGateMode('in');
    toast('로그아웃했어요');
  }
  $('#gateOut').addEventListener('click', logout);
  $('#logout').addEventListener('click', logout);

  function applyAuth() {
    body.classList.toggle('is-member', isMember());
    body.classList.toggle('is-admin', isAdmin());

    // 첫 화면
    const done = !!me;
    gateForm.hidden = done;
    $('#gateDone').hidden = !done;
    if (me) {
      $('#gateHello').textContent = `${me.name}님`;
      $('#gateState').textContent = me.status === 'approved'
        ? (me.isAdmin ? '관리자로 입장했어요. 색인에서 내용을 고칠 수 있어요.' : '입장했어요. 아래로 내려가 사진을 보고 올려 보세요.')
        : me.status === 'pending'
          ? '관리자가 승인하면 사진을 보고 올릴 수 있어요. 승인 뒤 다시 들어와 주세요.'
          : '입장이 거절되었어요. 관리자에게 물어봐 주세요.';
    }
    $('#meLink').textContent = me ? (isMember() ? me.name : `${me.name} · 대기`) : 'LOGIN';
    $('#meLink').setAttribute('aria-label', me ? `${me.name}, 입장 상태 보기` : '입장하기');

    // 관리자
    $('#adminbar').hidden = !isAdmin();
    $$('[data-edit]').forEach((el) => makeEditable(el, isAdmin()));
    renderWho();
    if (isAdmin()) refreshPending();

    // 한마디
    $('#notesLock').hidden = isMember();
    $('#noteForm').hidden = !isMember();
    $('#noteMe').textContent = me ? me.name : '';
    renderNotes();

    // 갤러리
    $('#upForm').hidden = !isMember();
    Object.keys(galCache).forEach((k) => delete galCache[k]);
    if ($('.acc-item[data-key="why"]').classList.contains('is-open')) loadGallery();
    else renderGallery();
  }

  /* =========================================================
     관리자: 글 고치기
     ========================================================= */
  function makeEditable(el, on) {
    if (on) {
      try { el.contentEditable = 'plaintext-only'; } catch { /* 지원 안 함 */ }
      if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
      el.setAttribute('role', 'textbox');
      el.setAttribute('aria-label', '고칠 수 있는 글');
    } else {
      el.removeAttribute('contenteditable');
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
    }
  }

  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!isAdmin() || !(el instanceof HTMLElement)) return;
    if (el.dataset.edit) {
      const key = el.dataset.edit;
      const v = el.textContent.trim();
      if (!v) { el.textContent = C[key]; toast('비워 둘 수는 없어요'); return; }
      if (v !== C[key]) save(key, v);
    } else if (el.classList.contains('who-name')) {
      const i = +el.dataset.index;
      const v = el.textContent.trim();
      if (!v) { el.textContent = C.who[i]; return; }
      if (v !== C.who[i]) { const next = C.who.slice(); next[i] = v; save('who', next); }
    }
  });
  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (e.key === 'Enter' && !e.shiftKey && el instanceof HTMLElement && el.isContentEditable && !el.classList.contains('note-text')) {
      e.preventDefault(); el.blur();
    }
  });

  $('#resetAll').addEventListener('click', async () => {
    if (!confirm('첫 화면 날짜 글과 누가·어디서·언제·무엇을·왜·어떻게 내용을 처음 상태로 되돌릴까요? 한마디와 사진은 그대로 남아요.')) return;
    for (const k of Object.keys(DEFAULTS)) {
      if (JSON.stringify(C[k]) !== JSON.stringify(DEFAULTS[k])) await save(k, JSON.parse(JSON.stringify(DEFAULTS[k])), '처음 내용으로 되돌렸어요');
    }
  });

  $('#whoForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#whoAdd');
    const v = inp.value.trim();
    if (!v) { inp.focus(); return; }
    inp.value = '';
    save('who', C.who.concat(v), '이름을 추가했어요');
  });
  $('#whereForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#whereAddress').value.trim();
    if (!v) { $('#whereAddress').focus(); return; }
    $('#mapFrame').dataset.loaded = '1';
    save('whereAddress', v, '지도를 새 주소로 옮겼어요');
  });
  $('#whenForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#whenInput').value;
    if (!v || isNaN(new Date(v))) { toast('날짜와 시간을 모두 골라 주세요'); return; }
    save('when', v, '날짜를 바꿨어요');
  });
  $('#whatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#whatUrl');
    const v = inp.value.trim();
    if (v && !/^https:\/\//i.test(v)) { toast('https:// 로 시작하는 주소를 넣어 주세요'); inp.focus(); return; }
    save('whatUrl', v, v ? '일정표 링크를 넣었어요' : '일정표 링크를 지웠어요');
  });

  /* =========================================================
     관리자: 입장 요청 승인
     ========================================================= */
  const membersDlg = $('#membersDlg');
  const STATUS = { pending: '승인 대기', approved: '입장 가능', rejected: '거절됨' };

  async function refreshPending() {
    try {
      const list = await backend.listMembers();
      const n = list.filter((m) => m.status === 'pending').length;
      $('#pendingCount').textContent = String(n);
      return list;
    } catch (e) { toast(errText(e)); return []; }
  }
  async function renderMembers() {
    const ul = $('#membersList');
    const list = await refreshPending();
    ul.replaceChildren();
    const order = { pending: 0, approved: 1, rejected: 2 };
    list.sort((a, b) => order[a.status] - order[b.status] || a.at - b.at).forEach((m) => {
      const li = document.createElement('li');
      li.className = `member is-${m.status}`;
      const nm = document.createElement('span');
      nm.className = 'member-name';
      nm.textContent = m.name + (m.isAdmin ? ' (관리자)' : '');
      const st = document.createElement('span');
      st.className = 'member-state';
      st.textContent = STATUS[m.status] || m.status;
      const tools = document.createElement('span');
      tools.className = 'member-tools';
      if (!m.isAdmin) {
        if (m.status !== 'approved') tools.append(actionBtn('승인', 'btn-solid', () => setStatus(m, 'approved')));
        if (m.status !== 'rejected') tools.append(actionBtn(m.status === 'approved' ? '내보내기' : '거절', '', () => setStatus(m, 'rejected')));
      }
      li.append(nm, st, tools);
      ul.append(li);
    });
    if (!list.length) {
      const li = document.createElement('li');
      li.className = 'member';
      li.textContent = '아직 입장 요청이 없어요.';
      ul.append(li);
    }
  }
  async function setStatus(m, status) {
    if (status === 'rejected' && !confirm(`${m.name}님을 ${m.status === 'approved' ? '내보낼까요' : '거절할까요'}? 사진을 보고 올릴 수 없게 돼요.`)) return;
    try {
      await backend.setStatus(m.id, status);
      toast(status === 'approved' ? `${m.name}님을 승인했어요` : `${m.name}님을 거절했어요`);
      renderMembers();
    } catch (e) { toast(errText(e)); }
  }
  function actionBtn(label, cls, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${cls}`.trim();
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }
  $('#membersOpen').addEventListener('click', () => { membersDlg.showModal(); renderMembers(); });
  $('#membersClose').addEventListener('click', () => membersDlg.close());

  /* =========================================================
     한마디 (댓글)
     ========================================================= */
  const noteList = $('#noteList');
  const fmtTime = (ms) => { const d = new Date(ms); return `${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  let notes = [];

  async function loadNotes() {
    try { notes = await backend.listNotes(); } catch (e) { notes = []; toast(errText(e)); }
    renderNotes();
  }
  function renderNotes(newId) {
    noteList.replaceChildren();
    if (!notes.length) {
      const li = document.createElement('li');
      li.className = 'note-empty-list';
      li.textContent = '아직 남겨진 한마디가 없어요. 무엇을 들고 올지 첫 번째로 남겨 보세요.';
      noteList.append(li);
      return;
    }
    notes.slice().reverse().forEach((n) => {
      const li = document.createElement('li');
      li.className = 'note';
      if (n.id === newId) li.dataset.new = '';
      const who = document.createElement('div');
      const name = document.createElement('span');
      name.className = 'note-name'; name.textContent = n.name;
      const time = document.createElement('span');
      time.className = 'note-time'; time.textContent = fmtTime(n.at) + (n.edited ? ' · 수정됨' : '');
      who.append(name, time);
      const text = document.createElement('p');
      text.className = 'note-text'; text.textContent = n.text;
      const tools = document.createElement('div');
      tools.className = 'note-tools';
      const mine = me && n.userId === me.id;
      if (isAdmin()) {
        const edit = actionBtn('수정', '', async () => {
          if (text.isContentEditable) {
            const v = text.innerText.trim();
            if (!v) { toast('비워 둘 수는 없어요'); return; }
            try { await backend.updateNote(n.id, v); toast('한마디를 고쳤어요'); loadNotes(); } catch (e) { toast(errText(e)); }
          } else {
            text.contentEditable = 'true'; text.focus();
            edit.textContent = '저장'; edit.classList.add('btn-solid');
          }
        });
        tools.append(edit);
      }
      if (isAdmin() || mine) {
        tools.append(actionBtn('삭제', '', async () => {
          if (!confirm(`${n.name}님의 한마디를 지울까요? 되돌릴 수 없어요.`)) return;
          try { await backend.deleteNote(n.id); toast('한마디를 지웠어요'); loadNotes(); } catch (e) { toast(errText(e)); }
        }));
      }
      li.append(who, text, tools);
      noteList.append(li);
    });
  }

  $('#noteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('#noteText');
    const v = text.value.trim();
    $('#noteTextErr').textContent = v ? '' : '한마디를 적어 주세요';
    if (!v) { text.setAttribute('aria-invalid', 'true'); text.focus(); return; }
    text.removeAttribute('aria-invalid');
    const btn = $('#noteSubmit');
    btn.disabled = true;
    try {
      await backend.addNote(v);
      text.value = '';
      notes = await backend.listNotes();
      renderNotes(notes.length ? notes[notes.length - 1].id : undefined);
      toast('한마디를 남겼어요');
    } catch (err) {
      $('#noteTextErr').textContent = errText(err);
    } finally { btn.disabled = false; }
  });
  $('#noteText').addEventListener('input', (e) => {
    if (e.target.value.trim()) { e.target.removeAttribute('aria-invalid'); $('#noteTextErr').textContent = ''; }
  });

  /* =========================================================
     WHY: 갤러리
     ========================================================= */
  const gal = $('#gal');
  const galCache = {};
  let galYear = 2027;
  const playIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>';

  function selectYear(year, focus) {
    galYear = year;
    $$('.tab').forEach((t) => {
      const on = +t.dataset.year === year;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    $('#galPanel').setAttribute('aria-labelledby', `tab-${year}`);
    $('#upYear').value = String(year);
    loadGallery();
  }
  $$('.tab').forEach((t) => {
    t.addEventListener('click', () => selectYear(+t.dataset.year));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const ys = window.RP.YEARS;
      const i = ys.indexOf(galYear);
      selectYear(ys[(i + (e.key === 'ArrowRight' ? 1 : ys.length - 1)) % ys.length], true);
    });
  });

  async function loadGallery() {
    if (!isMember()) { renderGallery(); return; }
    if (!galCache[galYear]) {
      gal.setAttribute('aria-busy', 'true');
      renderGallery('loading');
      try { galCache[galYear] = await backend.listMedia(galYear); }
      catch (e) { galCache[galYear] = null; renderGallery('error', errText(e)); gal.removeAttribute('aria-busy'); return; }
      gal.removeAttribute('aria-busy');
    }
    renderGallery();
  }

  function renderGallery(state, msg) {
    const lock = $('#galLock');
    lock.hidden = isMember();
    const pending = !!(me && me.status !== 'approved');
    lock.firstChild.textContent = pending
      ? '관리자가 입장을 승인하면 사진과 영상을 볼 수 있어요. '
      : '사진과 영상은 입장한 사람만 볼 수 있어요. ';
    $('#galLogin').hidden = pending;
    gal.replaceChildren();
    if (!isMember()) return;
    const note = (t) => { const li = document.createElement('li'); li.className = 'gal-note'; li.textContent = t; gal.append(li); };
    if (state === 'loading') return note('불러오는 중…');
    if (state === 'error') return note(`불러오지 못했어요. ${msg}`);
    const list = galCache[galYear] || [];
    if (!list.length) return note(`아직 ${galYear}년 사진이 없어요. 아래에서 첫 장면을 올려 주세요.${galYear > window.RP.YEARS[0] ? ` 지난 사진은 위에서 ${galYear - 1}년을 누르면 볼 수 있어요.` : ''}`);
    list.forEach((m) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tile';
      b.setAttribute('aria-label', `${m.name}님이 올린 ${m.kind === 'video' ? '영상' : '사진'} 크게 보기`);
      if (m.kind === 'video') {
        const v = document.createElement('video');
        v.muted = true; v.playsInline = true; v.preload = 'metadata';
        if (m.url) v.src = `${m.url}#t=0.1`;
        const badge = document.createElement('span');
        badge.className = 'tile-play';
        badge.innerHTML = playIcon;
        b.append(v, badge);
      } else {
        const img = document.createElement('img');
        img.loading = 'lazy'; img.decoding = 'async'; img.alt = '';
        if (m.url) img.src = m.url;
        b.append(img);
      }
      const by = document.createElement('span');
      by.className = 'tile-by';
      by.textContent = m.name;
      b.append(by);
      b.addEventListener('click', () => openLightbox(m));
      li.append(b);
      gal.append(li);
    });
  }

  // 크게 보기
  const lb = $('#lb');
  let lbItem = null;
  async function openLightbox(m) {
    lbItem = m;
    const box = $('#lbMedia');
    box.replaceChildren();
    if (m.kind === 'video') {
      const v = document.createElement('video');
      v.controls = true; v.playsInline = true; v.src = m.url || '';
      box.append(v);
    } else {
      const img = document.createElement('img');
      img.src = m.url || ''; img.alt = `${m.name}님이 올린 사진`;
      box.append(img);
    }
    $('#lbInfo').textContent = `${m.name} · ${fmtTime(m.at)}`;
    const down = $('#lbDown');
    down.removeAttribute('href');
    down.setAttribute('aria-disabled', 'true');
    down.download = m.fileName || '';
    $('#lbDel').hidden = !(isAdmin() || (me && m.userId === me.id));
    lb.showModal();
    try {
      const url = await backend.downloadUrl(m);
      if (url && lbItem === m) { down.href = url; down.removeAttribute('aria-disabled'); }
    } catch (e) { toast(errText(e)); }
  }
  $('#lbClose').addEventListener('click', () => lb.close());
  lb.addEventListener('click', (e) => { if (e.target === lb) lb.close(); });
  lb.addEventListener('close', () => { const v = $('#lbMedia video'); if (v) v.pause(); });
  $('#lbDel').addEventListener('click', async () => {
    const m = lbItem;
    if (!m || !confirm('이 사진(영상)을 지울까요? 되돌릴 수 없어요.')) return;
    try {
      await backend.deleteMedia(m);
      lb.close();
      galCache[m.year] = null;
      toast('지웠어요');
      loadGallery();
    } catch (e) { toast(errText(e)); }
  });

  // 올리기
  const upFiles = $('#upFiles');
  upFiles.addEventListener('change', () => {
    const n = upFiles.files.length;
    $('#upPickText').textContent = n ? `${n}개 골랐어요` : '사진·영상 고르기';
    $('#upMsg').textContent = '';
  });
  $('#upForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const files = Array.from(upFiles.files || []);
    const msg = $('#upMsg');
    msg.classList.remove('is-err');
    if (!files.length) { msg.textContent = '먼저 올릴 사진이나 영상을 골라 주세요.'; msg.classList.add('is-err'); return; }
    const year = +$('#upYear').value;
    const ok = files.filter((f) => /^(image|video)\//.test(f.type) && f.size <= window.RP.MAX_BYTES);
    const skipped = files.length - ok.length;
    const btn = $('#upSubmit');
    btn.disabled = true;
    let done = 0, failed = 0;
    for (const f of ok) {
      msg.textContent = `올리는 중… ${done + failed + 1} / ${ok.length}`;
      try { await backend.upload(f, year); done++; }
      catch (err) { failed++; msg.textContent = errText(err); }
    }
    btn.disabled = false;
    upFiles.value = '';
    $('#upPickText').textContent = '사진·영상 고르기';
    const parts = [`${done}개를 ${year}년에 올렸어요.`];
    if (skipped) parts.push(`${skipped}개는 50MB가 넘거나 사진·영상이 아니라서 뺐어요.`);
    if (failed) parts.push(`${failed}개는 올리지 못했어요.`);
    msg.textContent = parts.join(' ');
    if (failed || skipped) msg.classList.add('is-err');
    galCache[year] = null;
    if (year !== galYear) selectYear(year); else loadGallery();
  });

  /* =========================================================
     시작
     ========================================================= */
  renderAll();
  renderGallery();
  setInterval(tick, 1000);

  if (reduced) {
    body.classList.add('is-title', 'is-lens', 'is-full');
    intro.dock(false);
    intro.ready();
  } else {
    snow();
    if (location.hash && location.hash !== '#top') {
      intro.finish();
      const t = $(location.hash);
      if (t) requestAnimationFrame(() => t.scrollIntoView());
    } else {
      intro.start();
    }
  }

  (async () => {
    try {
      backend = await window.RP.connect(DEFAULTS);
      resolveReady();
      $('#footMode').textContent = backend.mode === 'local' ? '미리보기 모드 · 이 브라우저에만 저장돼요' : '';
      me = backend.me();
      C = await backend.getContent();
      renderAll();
      applyAuth();
      loadNotes();
    } catch (e) {
      toast(`연결하지 못했어요. ${errText(e)}`);
    }
  })();
})();
