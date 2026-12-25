/* 인생네컷: 촬영 → 확인 → 네 컷 합성 → 저장·QR·공유
   아이패드 에어 4 / 아이폰 15 Pro (Safari), 갤럭시 S23 울트라 (Chrome) 기준 */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const CAPTION = '2026 이멤버, 리멤버';
  const TOTAL = 4;
  const CUT = { w: 1080, h: 810 };              // 한 컷 4:3
  const SHEET = { w: 1200, pad: 60, gap: 36, foot: 420 };
  const LINK_DAYS = 30;                         // QR 링크가 열리는 기간
  const QR_LIB = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm';

  const video = $('#video');
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const cuts = [];        // 완성된 컷(canvas)
  let pending = null;     // 확인 중인 컷
  let stream = null;
  let camRun = 0;         // 카메라를 연달아 바꿀 때 늦게 도착한 응답을 버리기 위한 번호
  let countTimer = 0;
  let resultFile = null;
  let resultUrl = '';
  let backendP = null;

  const setState = (s) => { document.body.dataset.state = s; };
  const state = () => document.body.dataset.state;
  const picked = (name) => document.querySelector(`input[name="${name}"]:checked`).value;

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.classList.add('is-on');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('is-on'), 4000);
  }

  /* ---------- 카메라 ---------- */
  function stopCamera() {
    if (stream) stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    stream = null;
    video.srcObject = null;
  }

  function camError(err) {
    const kakao = /KAKAOTALK/i.test(navigator.userAgent);
    const n = err && err.name;
    let msg = '카메라를 켜지 못했어요. 다시 눌러 주세요.';
    if (kakao || !navigator.mediaDevices) msg = '이 화면에서는 카메라를 쓸 수 없어요. 아이패드·아이폰은 Safari, 갤럭시는 Chrome에서 열어 주세요.';
    else if (n === 'NotAllowedError') msg = '카메라 사용을 허용해 주세요. 주소창 옆 메뉴의 웹사이트 설정에서 바꿀 수 있어요.';
    else if (n === 'NotReadableError') msg = '다른 앱이 카메라를 쓰고 있어요. 그 앱을 닫고 다시 눌러 주세요.';
    else if (n === 'NotFoundError' || n === 'OverconstrainedError') msg = '이 기기에서 카메라를 찾지 못했어요.';
    $('#camMsgText').textContent = msg;
    const ext = $('#camExternal');
    ext.hidden = !kakao;
    if (kakao) ext.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`;
    $('#camMsg').hidden = false;
  }

  async function startCamera() {
    const run = ++camRun;
    const want = picked('facing');
    $('#shoot').disabled = true;
    $('#camMsg').hidden = true;
    stopCamera(); // 아이폰·갤럭시는 앞뒤 카메라를 동시에 못 켜므로 먼저 끔
    try {
      if (!navigator.mediaDevices) throw new Error('unsupported');
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: want }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (run !== camRun) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      const track = s.getVideoTracks()[0];
      track.onended = () => { if (run === camRun) { cancelCount(); camError(); } };
      const facing = track.getSettings().facingMode || want;
      video.classList.toggle('is-mirror', facing !== 'environment'); // 미리보기만 거울처럼
      video.srcObject = s;
      await video.play().catch(() => {});
      if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadeddata', r, { once: true }));
      if (run !== camRun) return;
      $('#shoot').disabled = false;
    } catch (err) {
      if (run === camRun) camError(err);
    }
  }

  // 화면에 보이던 4:3 범위 그대로 잘라 냄. 글씨가 뒤집히지 않게 저장본은 거울 반전하지 않음
  function grab() {
    const vw = video.videoWidth, vh = video.videoHeight;
    const k = Math.min(vw / CUT.w, vh / CUT.h);
    const sw = CUT.w * k, sh = CUT.h * k;
    const c = document.createElement('canvas');
    c.width = CUT.w; c.height = CUT.h;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, CUT.w, CUT.h);
    return c;
  }

  /* ---------- 촬영 ---------- */
  function renderCuts() {
    $('#cuts').replaceChildren(...Array.from({ length: TOTAL }, (_, i) => {
      const li = document.createElement('li');
      const c = cuts[i] || (i === cuts.length ? pending : null);
      if (c) { const img = new Image(); img.src = c.toDataURL('image/jpeg', .6); img.alt = `${i + 1}번째 컷`; li.append(img); }
      else li.textContent = i + 1;
      if (i === cuts.length) li.className = 'is-now';
      return li;
    }));
  }

  function startCount() {
    if (state() !== 'shoot' || !stream) return;
    const end = performance.now() + Number(picked('timer')) * 1000;
    setState('count');
    const step = () => {
      const left = end - performance.now();
      if (left <= 0) { cancelCount(); capture(); return; }
      const n = String(Math.ceil(left / 1000));
      if ($('#count').textContent !== n) $('#count').textContent = n;
      countTimer = setTimeout(step, Math.min(left, 50));
    };
    step();
  }
  function cancelCount() {
    clearTimeout(countTimer);
    $('#count').textContent = '';
    if (state() === 'count') setState('shoot');
  }

  function capture() {
    if (!stream || !video.videoWidth) { camError(); return; }
    pending = grab();
    $('#flash').classList.remove('is-on'); void $('#flash').offsetWidth; $('#flash').classList.add('is-on');
    $('#shot').src = pending.toDataURL('image/jpeg', .92);
    $('#shot').hidden = false;
    $('#next').textContent = cuts.length === TOTAL - 1 ? '완성하기' : '다음 컷';
    setState('review');
    renderCuts();
  }
  function backToLive() {
    pending = null;
    $('#shot').hidden = true;
    setState('shoot');
    renderCuts();
    video.play().catch(() => {});
  }

  async function acceptCut() {
    if (!pending) return;
    if (cuts.length < TOTAL - 1) { cuts.push(pending); backToLive(); return; }
    const btn = $('#next');
    btn.disabled = true;
    try {
      const blob = await compose([...cuts, pending]);
      showResult(blob);
      cuts.push(pending);
      pending = null;
    } catch { toast('사진을 합치지 못했어요. 다시 눌러 주세요.'); }
    btn.disabled = false;
  }

  /* ---------- 네 컷 합성 ---------- */
  async function compose(list) {
    const { w, pad, gap, foot } = SHEET;
    const photosEnd = pad + CUT.h * TOTAL + gap * (TOTAL - 1);
    const h = photosEnd + foot;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#0b0b0b';
    g.fillRect(0, 0, w, h);

    // 눈: 사진 뒤에 깔려서 여백과 글귀 주변에만 보임
    g.fillStyle = '#f3f2ee';
    for (let i = 0; i < 420; i++) {
      const y = i < 260 ? Math.random() * h : photosEnd + Math.random() * foot;
      if (Math.abs(y - (photosEnd + foot / 2)) < 80) continue; // 글귀 위에는 눈을 뿌리지 않음
      g.globalAlpha = .25 + Math.random() * .6;
      g.beginPath();
      g.arc(Math.random() * w, y, 1.2 + Math.random() * 3.6, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    list.forEach((cut, i) => g.drawImage(cut, pad, pad + i * (CUT.h + gap)));

    const font = (px) => `${px}px "KR Local", sans-serif`;
    await document.fonts.load(font(100), CAPTION).catch(() => {});
    g.font = font(100);
    const px = Math.min(170, 100 * (w - pad * 2) / g.measureText(CAPTION).width);
    g.font = font(px);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const m = g.measureText(CAPTION);
    g.fillStyle = '#f3f2ee';
    g.fillText(CAPTION, w / 2, photosEnd + foot / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);

    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('blob'))), 'image/jpeg', .92));
  }

  function showResult(blob) {
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    const name = `이멤버_리멤버_${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.jpg`;
    resultFile = new File([blob], name, { type: 'image/jpeg' });
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    $('#strip').src = resultUrl;
    $('#down').href = resultUrl;
    $('#down').download = name;
    $('#qrBox').hidden = true;
    $('#qrMake').hidden = false;
    $('#booth').hidden = true;
    $('#result').hidden = false;
    setState('result');
    scrollTo(0, 0);
  }

  function reset() {
    cuts.length = 0;
    resultFile = null;
    $('#result').hidden = true;
    $('#booth').hidden = false;
    backToLive();
    if (!stream || stream.getVideoTracks()[0].readyState === 'ended') startCamera();
  }

  /* ---------- 저장 · 공유 ---------- */
  $('#down').addEventListener('click', () => {
    toast(isIOS ? "'다운로드' 폴더에 저장돼요. 사진 앱에 넣으려면 공유 창에서 '이미지 저장'을 누르세요." : '사진을 저장했어요');
  });

  $('#kakao').addEventListener('click', async () => {
    if (!(navigator.canShare && navigator.canShare({ files: [resultFile] }))) {
      toast('이 브라우저는 바로 공유할 수 없어요. 다운로드한 뒤 카카오톡에서 보내 주세요.');
      return;
    }
    try { await navigator.share({ files: [resultFile] }); }
    catch (e) { if (e.name !== 'AbortError') toast('공유 창을 열지 못했어요. 다시 눌러 주세요.'); }
  });

  /* ---------- QR ---------- */
  function backend() {
    if (!backendP) {
      backendP = window.RP.connect({});
      backendP.catch(() => { backendP = null; });
    }
    return backendP;
  }

  // 서명된 주소는 길어서 QR이 빽빽해짐. 토큰 안에 파일 위치가 이미 있으므로 토큰만 담음
  function guestLink(signedUrl) {
    return new URL('../p/', location.href).href + '#' + new URL(signedUrl).searchParams.get('token');
  }

  async function drawQr(text) {
    const mod = await import(QR_LIB);
    const qr = (mod.default || mod)(0, 'L');
    qr.addData(text, 'Byte');
    qr.make();
    const n = qr.getModuleCount(), quiet = 4, k = Math.max(6, Math.ceil(900 / (n + quiet * 2)));
    const c = $('#qr');
    c.width = c.height = (n + quiet * 2) * k;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + quiet) * k, (y + quiet) * k, k, k);
  }

  const shared = new WeakMap(); // 같은 사진을 두 번 올리지 않도록 링크를 기억
  async function makeQr() {
    const btn = $('#qrMake');
    const file = resultFile;
    btn.disabled = true;
    btn.textContent = 'QR코드 만드는 중…';
    try {
      const b = await backend();
      const me = await b.refresh();
      if (!me) { $('#loginErr').textContent = ''; $('#loginDlg').showModal(); return; }
      if (me.status !== 'approved') { toast('아직 입장 승인 전이에요. 관리자가 승인하면 만들 수 있어요.'); return; }
      if (!shared.has(file)) shared.set(file, guestLink(await b.uploadAndLink(file, 2026, LINK_DAYS * 86400)));
      await drawQr(shared.get(file));
      if (file !== resultFile) return; // 만드는 사이 새로 찍기 시작함
      $('#qrBox').hidden = false;
      btn.hidden = true;
      $('#qrBox').scrollIntoView({ block: 'nearest' });
    } catch (e) {
      toast(/import|fetch|network/i.test(String(e && e.message)) ? '인터넷 연결을 확인하고 다시 눌러 주세요.' : (e && e.message) || 'QR코드를 만들지 못했어요. 다시 눌러 주세요.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'QR코드 만들기';
    }
  }
  $('#qrMake').addEventListener('click', makeQr);

  $('#loginCancel').addEventListener('click', () => $('#loginDlg').close());
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#loginName').value.trim(), pin = $('#loginPin').value;
    if (!name || !pin) { $('#loginErr').textContent = '이름과 비밀번호를 모두 넣어 주세요.'; return; }
    $('#loginOk').disabled = true;
    try {
      await (await backend()).signIn(name, pin);
      $('#loginPin').value = '';
      $('#loginDlg').close();
      makeQr();
    } catch (err) { $('#loginErr').textContent = (err && err.message) || '입장하지 못했어요. 다시 해 주세요.'; }
    $('#loginOk').disabled = false;
  });

  /* ---------- 버튼 연결 ---------- */
  $('#shoot').addEventListener('click', startCount);
  $('#cancel').addEventListener('click', cancelCount);
  $('#next').addEventListener('click', acceptCut);
  $('#retake').addEventListener('click', backToLive);
  $('#camRetry').addEventListener('click', startCamera);
  $('#facing').addEventListener('change', startCamera);
  $('#again').addEventListener('click', () => { $('#againDlg').returnValue = ''; $('#againDlg').showModal(); });
  $('#againDlg').addEventListener('close', () => { if ($('#againDlg').returnValue === 'yes') reset(); });

  // 파티 중에 화면이 꺼지지 않게 (지원하는 기기에서만)
  async function keepAwake() { try { await navigator.wakeLock.request('screen'); } catch { /* 지원 안 함 */ } }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelCount(); return; }
    keepAwake();
    const t = stream && stream.getVideoTracks()[0];
    if (state() === 'result') return;
    if (!t || t.readyState === 'ended') startCamera(); else video.play().catch(() => {});
  });
  addEventListener('pagehide', stopCamera);
  addEventListener('pageshow', (e) => { if (e.persisted) startCamera(); });

  renderCuts();
  keepAwake();
  startCamera();
})();
