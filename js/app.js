/* =========================================================
   이멤버 리멤버
   - 내용과 한마디는 이 브라우저(localStorage)에 저장됩니다.
   ========================================================= */
(() => {
  'use strict';

  const ADMIN_PASSWORD = '2123';
  const STORE_KEY = 'remember-party-v1';
  const ADMIN_KEY = 'remember-party-admin';

  const DEFAULTS = {
    who: ['SUMSARAM', 'JINNYZZANG', 'RWK'],
    wherePlace: 'S갤러리 4층, 401호 특별관',
    whereAddress: 'S갤러리',
    when: '2026-12-26T17:00',
    whatTitle: '당일 행사 일정',
    whatUrl: '',
    howTitle: '포틀럭 파티',
    howDesc: '각자 음식이나 음료를 한 가지씩 들고 와서 함께 나눠요. 빈손은 안 돼요.',
  };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const body = document.body;
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 저장소 ---------- */
  const store = (() => {
    let data;
    try { data = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { data = {}; }
    data.content = Object.assign({}, DEFAULTS, data.content || {});
    data.notes = Array.isArray(data.notes) ? data.notes : [];
    const save = () => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); }
      catch { toast('저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.'); }
    };
    return { data, save };
  })();
  const C = store.data.content;

  /* ---------- 알림 ---------- */
  const toastEl = $('#toast');
  let toastT;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('is-on'), 2400);
  }

  /* =========================================================
     내용 그리기
     ========================================================= */
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  const pad = (n) => String(n).padStart(2, '0');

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
      const d = Math.floor(s / 86400);
      el.textContent = `${d}일 ${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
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
      x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      x.addEventListener('click', () => {
        if (C.who.length <= 1) { toast('한 명은 남겨 두어야 해요'); return; }
        C.who.splice(i, 1); store.save(); renderWho(); renderMeta();
      });
      li.append(span, x);
      ul.append(li);
    });
  }

  function renderMeta() {
    $('#m-who').textContent = `${C.who.length} PEOPLE`;
    $('#m-where').textContent = C.wherePlace.split(',')[0].trim();
  }

  function renderAll() {
    $$('[data-edit]').forEach((el) => { el.textContent = C[el.dataset.edit] || ''; });
    renderWho();
    renderMeta();
    $('#whenText').textContent = whenLabel(C.when);
    tick();

    const frame = $('#mapFrame');
    if (frame.dataset.loaded) frame.src = mapEmbed(C.whereAddress);
    $('#mapLink').href = mapSearch(C.whereAddress);

    const sheet = $('#sheetLink');
    if (C.whatUrl) { sheet.href = C.whatUrl; sheet.hidden = false; $('#sheetEmpty').hidden = true; }
    else { sheet.removeAttribute('href'); sheet.hidden = true; $('#sheetEmpty').hidden = false; }

    $('#whereAddress').value = C.whereAddress;
    $('#whenInput').value = C.when;
    $('#whatUrl').value = C.whatUrl;
  }

  /* =========================================================
     색인 (드롭다운)
     ========================================================= */
  const items = $$('.acc-item');
  function setOpen(item, open) {
    item.classList.toggle('is-open', open);
    $('.acc-trigger', item).setAttribute('aria-expanded', String(open));
    if (open && item.dataset.key === 'where') {
      const frame = $('#mapFrame');
      if (!frame.dataset.loaded) { frame.dataset.loaded = '1'; frame.src = mapEmbed(C.whereAddress); }
    }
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

  // '색인으로' / 머리글 링크: 부드럽게 이동
  $$('a[href="#index"], a[href="#top"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const target = $(a.getAttribute('href'));
      if (!intro.done) intro.finish();
      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      if (a.classList.contains('back')) $('#indexTitle').setAttribute('tabindex', '-1');
    });
  });

  /* =========================================================
     첫 화면 연출
     ========================================================= */
  const title = $('#title');
  const brand = $('#brand');
  const photoImg = $('#photo img');

  // 제목 글자 나누기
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
      // 기다리기 싫으면: 스크롤·터치·키 입력으로 건너뛰기
      const skip = (e) => {
        if (this.done) return;
        if (e.type === 'keydown' && !['ArrowDown', 'PageDown', ' ', 'Enter', 'Escape', 'End'].includes(e.key)) return;
        this.finish();
      };
      this.skip = skip;
      addEventListener('wheel', skip, { passive: true });
      addEventListener('touchmove', skip, { passive: true });
      addEventListener('keydown', skip);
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
        removeEventListener('wheel', this.skip);
        removeEventListener('touchmove', this.skip);
        removeEventListener('keydown', this.skip);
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
  const toIndex = $('#toIndex');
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

    // 사선 면
    const pp = easeIO(clamp01((p - 0.06) / 0.86));
    plane.style.setProperty('--plane-y', `${150 * vm + 75 * vm * (1 - 2 * pp)}px`);

    // 사진: 천천히 다가오고 어두워짐
    const zoom = 1 + 0.08 * p;
    photoImg.style.transform = `scale(${zoom})`;
    photoImg.style.filter = `brightness(${0.92 - 0.35 * p})`;

    // 렌즈: 면이 지나갈 때 열렸다가 닫힘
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

    // 날짜 글자
    const t = easeOut(clamp01((p - 0.5) / 0.16));
    planeText.style.setProperty('--pt-o', t.toFixed(3));
    planeText.style.setProperty('--pt-y', `${24 * (1 - t)}px`);

    hint.style.opacity = String(clamp01(1 - p * 8));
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
    function size() {
      W = innerWidth; H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(110, Math.round((W * H) / 14000));
      flakes = Array.from({ length: n }, () => make(true));
    }
    function make(any) {
      const z = Math.random();
      return {
        x: Math.random() * W, y: any ? Math.random() * H : -10,
        r: 0.6 + z * 2.2, s: 0.25 + z * 0.9, a: 0.35 + z * 0.5,
        w: Math.random() * Math.PI * 2, ws: 0.004 + Math.random() * 0.01,
      };
    }
    function frame() {
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.s; f.w += f.ws; f.x += Math.sin(f.w) * 0.35;
        if (f.y > H + 10) Object.assign(f, make(false));
        ctx.globalAlpha = f.a;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    size();
    addEventListener('resize', size);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancelAnimationFrame(raf); else raf = requestAnimationFrame(frame);
    });
    raf = requestAnimationFrame(frame);
  }

  /* =========================================================
     관리자
     ========================================================= */
  const isAdmin = () => body.classList.contains('is-admin');

  function makeEditable(el, on) {
    if (on) {
      try { el.contentEditable = 'plaintext-only'; } catch { el.contentEditable = 'true'; }
      if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
      el.setAttribute('role', 'textbox');
      el.setAttribute('aria-label', '고칠 수 있는 글');
    } else {
      el.removeAttribute('contenteditable');
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
    }
  }

  function setAdmin(on) {
    body.classList.toggle('is-admin', on);
    $('#adminbar').hidden = !on;
    try { on ? sessionStorage.setItem(ADMIN_KEY, '1') : sessionStorage.removeItem(ADMIN_KEY); } catch {}
    $$('[data-edit]').forEach((el) => makeEditable(el, on));
    renderWho();
    renderNotes();
  }

  // 고친 글 저장 (포커스가 빠질 때)
  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!isAdmin() || !(el instanceof HTMLElement)) return;
    if (el.dataset.edit) {
      const v = el.textContent.trim();
      if (!v) { el.textContent = C[el.dataset.edit]; toast('비워 둘 수는 없어요'); return; }
      if (v !== C[el.dataset.edit]) { C[el.dataset.edit] = v; store.save(); renderMeta(); toast('저장했어요'); }
    } else if (el.classList.contains('who-name')) {
      const i = +el.dataset.index;
      const v = el.textContent.trim();
      if (!v) { el.textContent = C.who[i]; return; }
      if (v !== C.who[i]) { C.who[i] = v; store.save(); toast('저장했어요'); }
    }
  });
  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (e.key === 'Enter' && !e.shiftKey && el instanceof HTMLElement && el.isContentEditable && !el.classList.contains('note-text')) {
      e.preventDefault(); el.blur();
    }
  });
  // 관리자 모드에서는 드롭다운 제목 안 글자를 눌러도 펼쳐지기만 하고, 글은 패널 안에서 고칩니다.

  const dlg = $('#loginDlg');
  const pw = $('#pw');
  const pwErr = $('#pwErr');
  $('#adminOpen').addEventListener('click', () => {
    if (isAdmin()) { toast('이미 관리자 모드예요'); return; }
    pw.value = ''; pwErr.textContent = ''; pw.removeAttribute('aria-invalid');
    dlg.showModal(); pw.focus();
  });
  $('#loginCancel').addEventListener('click', () => dlg.close());
  $('#loginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (pw.value === ADMIN_PASSWORD) {
      dlg.close(); setAdmin(true); toast('관리자 모드를 켰어요');
    } else {
      pwErr.textContent = '비밀번호가 맞지 않아요. 다시 입력해 주세요.';
      pw.setAttribute('aria-invalid', 'true'); pw.select();
    }
  });
  $('#logout').addEventListener('click', () => { setAdmin(false); toast('로그아웃했어요'); });
  $('#resetAll').addEventListener('click', () => {
    if (!confirm('누가·어디서·언제·무엇을·어떻게 내용을 처음 상태로 되돌릴까요? 한마디(댓글)는 그대로 남아요.')) return;
    Object.assign(C, JSON.parse(JSON.stringify(DEFAULTS)));
    store.save(); renderAll(); setAdmin(true); toast('처음 내용으로 되돌렸어요');
  });

  $('#whoForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#whoAdd');
    const v = inp.value.trim();
    if (!v) { inp.focus(); return; }
    C.who.push(v); store.save(); inp.value = ''; renderWho(); renderMeta(); toast('이름을 추가했어요');
  });
  $('#whereForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#whereAddress').value.trim();
    if (!v) { $('#whereAddress').focus(); return; }
    C.whereAddress = v; store.save();
    const frame = $('#mapFrame'); frame.dataset.loaded = '1'; frame.src = mapEmbed(v);
    $('#mapLink').href = mapSearch(v);
    toast('지도를 새 주소로 옮겼어요');
  });
  $('#whenForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#whenInput').value;
    if (!v || isNaN(new Date(v))) { toast('날짜와 시간을 모두 골라 주세요'); return; }
    C.when = v; store.save(); $('#whenText').textContent = whenLabel(v); tick(); toast('날짜를 바꿨어요');
  });
  $('#whatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#whatUrl');
    const v = inp.value.trim();
    if (v && !/^https?:\/\//i.test(v)) { toast('https:// 로 시작하는 주소를 넣어 주세요'); inp.focus(); return; }
    C.whatUrl = v; store.save(); renderAll(); toast(v ? '일정표 링크를 넣었어요' : '일정표 링크를 지웠어요');
  });

  /* =========================================================
     한마디 (댓글)
     ========================================================= */
  const noteList = $('#noteList');
  const fmtTime = (ms) => { const d = new Date(ms); return `${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

  function renderNotes(newId) {
    noteList.replaceChildren();
    const notes = store.data.notes;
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
      const edit = button('수정');
      const del = button('삭제');
      edit.addEventListener('click', () => {
        if (text.isContentEditable) {
          const v = text.innerText.trim();
          if (!v) { toast('비워 둘 수는 없어요'); return; }
          n.text = v; n.edited = true; store.save(); renderNotes(); toast('한마디를 고쳤어요');
        } else {
          makeEditable(text, true); text.contentEditable = 'true'; text.focus();
          edit.textContent = '저장'; edit.classList.add('btn-solid');
        }
      });
      del.addEventListener('click', () => {
        if (!confirm(`${n.name}님의 한마디를 지울까요? 되돌릴 수 없어요.`)) return;
        store.data.notes = store.data.notes.filter((x) => x.id !== n.id);
        store.save(); renderNotes(); toast('한마디를 지웠어요');
      });
      tools.append(edit, del);
      li.append(who, text, tools);
      noteList.append(li);
    });
  }
  function button(label) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn'; b.textContent = label;
    return b;
  }

  $('#noteForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#noteName');
    const text = $('#noteText');
    let ok = true;
    [[name, '#noteNameErr', '이름을 적어 주세요'], [text, '#noteTextErr', '한마디를 적어 주세요']].forEach(([el, err, msg]) => {
      const empty = !el.value.trim();
      $(err).textContent = empty ? msg : '';
      empty ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid');
      if (empty && ok) { el.focus(); ok = false; }
    });
    if (!ok) return;
    const n = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name.value.trim(), text: text.value.trim(), at: Date.now() };
    store.data.notes.push(n); store.save();
    text.value = '';
    renderNotes(n.id);
    toast('한마디를 남겼어요');
  });
  ['#noteName', '#noteText'].forEach((s) => $(s).addEventListener('input', (e) => {
    if (e.target.value.trim()) { e.target.removeAttribute('aria-invalid'); $(s + 'Err').textContent = ''; }
  }));

  /* =========================================================
     시작
     ========================================================= */
  renderAll();
  renderNotes();
  setInterval(tick, 1000);
  try { if (sessionStorage.getItem(ADMIN_KEY) === '1') setAdmin(true); } catch {}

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
})();
