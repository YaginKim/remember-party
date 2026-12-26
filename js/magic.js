/* 마술쑈쑈쑈: TV에 띄우는 마술 제목 + 순서별 BGM
   - 제목은 아래 ACTS, 기본 BGM은 magic/bgm/1~9.mp3 (저작권이 끝난 곡을 직접 합성)
   - 바꾼 BGM은 이 기기의 IndexedDB에만 저장
   - 비법은 magic/secret.json 에 비밀번호로 잠겨 있고, 입장할 때만 풀림 */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const ACTS = [
    'FLOWER FOR YOU',
    'ONLY 1 CARD',
    '❤️ COUNT DOWN',
    'A❤️ 찾기',
    '김아근 선생님 코는 돼지코🐽',
    '사랑이 가득한 크리스마스🎄',
    '거꾸로 마술',
    '이 동전은 영국에서 최초로 시작되었으며...더보기',
    '보너스 마술(안해도 되는거!)',
  ];
  const TUNES = ['아름답고 푸른 도나우', '산왕의 궁전에서', '째깍째깍 카운트다운', '하바네라', '엔터테이너', '고요한 밤 거룩한 밤', '사탕요정의 춤', '런던 다리', '징글벨'];
  const CLOSE_MS = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 750;

  const bgm = $('#bgm');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('is-on');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('is-on'), 4000);
  }

  /* ---------- BGM 보관 ---------- */
  const store = (() => {
    let p;
    const open = () => p || (p = new Promise((res, rej) => {
      const r = indexedDB.open('remember-magic', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('bgm');
      r.onsuccess = () => res(r.result);
      r.onerror = () => { p = null; rej(r.error); };
    }));
    const run = async (mode, fn) => {
      const t = (await open()).transaction('bgm', mode);
      const req = fn(t.objectStore('bgm'));
      return new Promise((res, rej) => { t.oncomplete = () => res(req.result); t.onerror = t.onabort = () => rej(t.error); });
    };
    return { get: (i) => run('readonly', (s) => s.get(i)), put: (i, v) => run('readwrite', (s) => s.put(v, i)), del: (i) => run('readwrite', (s) => s.delete(i)) };
  })();

  // 누르는 즉시 소리가 나야 하므로(아이패드 규칙) 주소를 미리 준비해 둠
  const tracks = ACTS.map((_, i) => ({ url: `bgm/${i + 1}.mp3`, base: `bgm/${i + 1}.mp3`, name: '' }));
  const ready = Promise.all(tracks.map(async (t, i) => {
    const own = await store.get(i).catch(() => null);
    if (own) { t.url = URL.createObjectURL(new Blob([own.data], { type: own.type })); t.name = own.name; }
    // 공연 중에 인터넷이 끊겨도 나오도록 기본 음악도 미리 받아 둠
    try {
      const r = await fetch(t.base);
      if (!r.ok) return;
      const local = URL.createObjectURL(await r.blob());
      if (t.url === t.base) t.url = local;
      t.base = local;
    } catch { /* 못 받으면 원래 주소로 재생 */ }
  }));

  function play(i) {
    bgm.src = tracks[i].url;
    bgm.play().catch((e) => { if (e.name !== 'AbortError') { setMuted(true); toast("음악을 틀지 못했어요. '음악 틀기'를 눌러 주세요."); } });
  }
  function stop() { bgm.pause(); bgm.removeAttribute('src'); bgm.load(); }

  /* ---------- 마술쇼 ---------- */
  let at = -1;      // 지금 순서
  let run = 0;      // 커튼이 움직이는 중에 또 누르면 앞의 움직임을 버림
  let muted = false;
  const curtain = (open) => $('#theater').classList.toggle('is-open', open);

  function setMuted(m) {
    muted = m;
    $('#mute').textContent = m ? '음악 틀기' : '음악 멈추기';
    $('#mute').setAttribute('aria-pressed', String(m));
  }

  // 무대 안에 꽉 차는 가장 큰 글자 크기를 찾음
  function fit() {
    const box = $('#stage'), t = $('#act');
    const cs = getComputedStyle(box);
    const w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const h = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    let lo = 16, hi = Math.min(innerHeight * .34, 260);
    while (hi - lo > 1) {
      const mid = (lo + hi) / 2;
      t.style.fontSize = `${mid}px`;
      if (t.scrollWidth <= w + 1 && t.offsetHeight <= h) lo = mid; else hi = mid;
    }
    t.style.fontSize = `${lo}px`;
  }
  function setTitle(i) {
    const t = $('#act'), more = '...더보기', s = ACTS[i];
    t.replaceChildren(s.replace(more, ''));
    if (s.endsWith(more)) t.append('...', el('span', 'more', '더보기'));
    fit();
  }

  async function show(i) {
    const mine = ++run;
    at = i;
    $('#pos').textContent = `${i + 1} / ${ACTS.length}`;
    $('#prev').disabled = i === 0;
    $('#next').textContent = i === ACTS.length - 1 ? '마치기' : '다음';
    setMuted(false);
    play(i);
    curtain(false);
    await wait(CLOSE_MS);
    if (mine !== run) return;
    setTitle(i);
    curtain(true);
  }
  function start() {
    document.body.dataset.view = 'show';
    const root = document.documentElement;
    const full = root.requestFullscreen || root.webkitRequestFullscreen;
    if (full) { try { const p = full.call(root); if (p) p.catch(() => {}); } catch { /* 전체 화면을 못 쓰는 기기 */ } }
    keepAwake();
    show(0);
    $('#next').focus({ preventScroll: true });
    wake();
  }
  function quit() {
    run++; at = -1;
    stop();
    curtain(false);
    document.body.dataset.view = 'home';
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
  }
  const next = () => (at >= ACTS.length - 1 ? quit() : show(at + 1));
  const prev = () => { if (at > 0) show(at - 1); };

  $('#start').addEventListener('click', start);
  $('#quit').addEventListener('click', quit);
  $('#next').addEventListener('click', next);
  $('#prev').addEventListener('click', prev);
  $('#mute').addEventListener('click', () => {
    if (!muted) { bgm.pause(); setMuted(true); return; }
    setMuted(false);
    bgm.play().catch(() => { setMuted(true); toast('음악 파일을 틀 수 없어요. 관리자 화면에서 BGM을 확인해 주세요.'); });
  });
  // 키보드와 발표용 리모컨
  addEventListener('keydown', (e) => {
    if (document.body.dataset.view !== 'show' || e.repeat) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); prev(); }
    else if (e.key === 'Escape' && !document.fullscreenElement) quit();
  });

  // 진행 버튼은 TV에서 거슬리지 않게 잠시 뒤 흐려짐 (흐려져도 바로 눌림)
  let dimT = 0;
  function wake() {
    $('#ctrl').classList.remove('is-dim');
    clearTimeout(dimT);
    dimT = setTimeout(() => $('#ctrl').classList.add('is-dim'), 3000);
  }
  ['pointerdown', 'pointermove', 'keydown'].forEach((t) => addEventListener(t, wake, { passive: true }));

  async function keepAwake() { try { await navigator.wakeLock.request('screen'); } catch { /* 지원 안 함 */ } }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || at < 0) return;
    keepAwake();
    if (!muted && bgm.paused) bgm.play().catch(() => setMuted(true));
  });
  addEventListener('resize', () => { if (at >= 0) fit(); });

  /* ---------- 관리자 ---------- */
  async function unlock(pin) {
    const res = await fetch('secret.json');
    if (!res.ok) throw new Error('network');
    const box = await res.json();
    const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(box.salt), iterations: box.rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(box.iv) }, key, bytes(box.data)))); }
    catch { throw new Error('pin'); }
  }

  let picking = -1, previewing = -1;
  const rows = [];
  function preview(i) {
    const same = previewing === i;
    if (previewing >= 0) { stop(); previewing = -1; }
    if (!same && i >= 0) { previewing = i; play(i); }
    rows.forEach((r, k) => { r.listen.textContent = k === previewing ? '멈추기' : '들어보기'; });
  }
  function syncRow(i) {
    const own = tracks[i].name;
    rows[i].name.textContent = own || `${TUNES[i]} (기본)`;
    rows[i].reset.hidden = !own;
  }
  // 글 속의 주소는 누를 수 있는 링크로
  function secretBody(text) {
    const p = el('p', 'secret');
    text.split(/(https:\/\/\S+)/).forEach((part) => {
      if (/^https:\/\/(youtu\.be|www\.youtube\.com)\//.test(part)) {
        const a = el('a', '', '유튜브로 비법 영상 보기');
        a.href = part; a.target = '_blank'; a.rel = 'noopener';
        p.append(a);
      } else if (part.trim()) p.append(el('span', '', part.trim()));
    });
    return p;
  }
  function openAdmin(secrets) {
    rows.length = 0;
    $('#list').replaceChildren(...ACTS.map((title, i) => {
      const li = el('li'), name = el('span', 'tune'), acts = el('div', 'row-btns');
      const listen = el('button', 'btn', '들어보기'), change = el('button', 'btn', 'BGM 바꾸기'), reset = el('button', 'btn', '기본 음악으로');
      [listen, change, reset].forEach((b) => { b.type = 'button'; });
      listen.addEventListener('click', () => preview(i));
      change.addEventListener('click', () => { picking = i; $('#file').click(); });
      reset.addEventListener('click', async () => {
        if (previewing === i) preview(-1);
        try { await store.del(i); } catch { toast('되돌리지 못했어요. 다시 눌러 주세요.'); return; }
        URL.revokeObjectURL(tracks[i].url);
        tracks[i].url = tracks[i].base; tracks[i].name = '';
        syncRow(i);
      });
      const how = el('details');
      how.append(el('summary', '', '비법 보기'), secretBody(secrets[i]));
      const line = el('p', 'bgm-line', 'BGM: '); line.append(name);
      acts.append(listen, change, reset);
      li.append(el('h2', '', title), line, acts, how);
      rows[i] = { name, listen, reset };
      return li;
    }));
    ACTS.forEach((_, i) => syncRow(i));
    $('#theater').hidden = true;
    $('#admin').hidden = false;
    scrollTo(0, 0);
  }

  // 이 기기에서 실제로 틀 수 있는 파일인지 먼저 확인
  const playable = (url) => new Promise((res) => {
    const a = new Audio();
    const done = (ok) => { clearTimeout(t); a.removeAttribute('src'); res(ok); };
    const t = setTimeout(() => done(false), 8000);
    a.onloadedmetadata = () => done(true);
    a.onerror = () => done(false);
    a.preload = 'metadata'; a.src = url; a.load();
  });
  $('#file').addEventListener('change', async (e) => {
    const file = e.target.files[0], i = picking;
    e.target.value = '';
    if (!file || i < 0) return;
    if (previewing === i) preview(-1);
    const url = URL.createObjectURL(file);
    if (!(await playable(url))) { URL.revokeObjectURL(url); toast('이 파일은 틀 수 없어요. mp3나 m4a 파일을 골라 주세요.'); return; }
    try { await store.put(i, { name: file.name, type: file.type || 'audio/mpeg', data: await file.arrayBuffer() }); }
    catch { URL.revokeObjectURL(url); toast('저장하지 못했어요. 기기 저장 공간을 확인해 주세요.'); return; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if (tracks[i].name) URL.revokeObjectURL(tracks[i].url);
    tracks[i].url = url; tracks[i].name = file.name;
    syncRow(i);
    toast(`${i + 1}번 BGM을 바꿨어요`);
  });

  $('#adminOpen').addEventListener('click', () => { $('#pin').value = ''; $('#pinErr').textContent = ''; $('#pinDlg').showModal(); });
  $('#pinCancel').addEventListener('click', () => $('#pinDlg').close());
  $('#pinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#pinOk').disabled = true;
    $('#pinErr').textContent = '';
    try {
      const secrets = await unlock($('#pin').value.trim());
      await ready.catch(() => {});
      $('#pinDlg').close();
      openAdmin(secrets);
    } catch (err) {
      $('#pinErr').textContent = err.message === 'pin' ? '비밀번호가 맞지 않아요.' : '비법을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.';
      $('#pin').select();
    }
    $('#pin').value = $('#pinErr').textContent ? $('#pin').value : '';
    $('#pinOk').disabled = false;
  });
  $('#adminClose').addEventListener('click', () => {
    preview(-1);
    $('#list').replaceChildren(); // 비법을 화면에서 지움
    $('#admin').hidden = true;
    $('#theater').hidden = false;
  });
})();
