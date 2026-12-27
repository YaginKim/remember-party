/* 인생네컷: 촬영 → 확인 → 네 컷 합성 → 저장·QR·공유
   아이패드 에어 4 / 아이폰 15 Pro (Safari), 갤럭시 S23 울트라 (Chrome) 기준 */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const CAPTION = '2027 이멤버, 리멤버';     // 기본 글귀. 결과 화면의 '글귀 바꾸기'로 고칠 수 있음
  const CAPTION_KEY = 'remember-booth-caption';
  const TOTAL = 4;
  const CUT = { w: 1080, h: 810 };              // 한 컷 4:3
  const SHEET = { w: 1200, pad: 60, gap: 36, foot: 420 };
  const GALLERY_YEAR = 2027;                    // QR을 만들면 올라가는 갤러리
  const LINK_DAYS = 30;                         // QR 링크가 열리는 기간
  const QR_LIB = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm';

  const video = $('#video');
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // 한 컷 = { canvas: 사진, clip: 카운트다운 움직임, img·x·y: 갤러리 사진과 그 위치 }
  const cuts = [];        // 완성된 컷
  let pending = null;     // 확인 중인 컷
  let queue = [];         // 갤러리에서 고른 뒤 차례를 기다리는 사진
  let recorder = null;    // 카운트다운 동안 움직임을 담는 중
  let stream = null;
  let camRun = 0;         // 카메라를 연달아 바꿀 때 늦게 도착한 응답을 버리기 위한 번호
  let countTimer = 0;
  let resultFile = null;
  let resultUrl = '';
  let shown = null;       // 지금 결과 화면에 있는 네 컷 (글귀를 바꿔 다시 합칠 때 씀)
  let motionFile = null;  // 영상 네컷 파일
  let motionUrl = '';
  let motionJob = Promise.resolve(null);
  let resultRun = 0;      // 새로 찍기 시작하면 만들던 영상을 멈추기 위한 번호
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
    const c = document.createElement('canvas');
    c.width = CUT.w; c.height = CUT.h;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    window.RP_MOTION.drawCover(g, video, video.videoWidth, video.videoHeight, CUT.w, CUT.h);
    return c;
  }

  /* ---------- 촬영 ---------- */
  function renderCuts() {
    $('#cuts').replaceChildren(...Array.from({ length: TOTAL }, (_, i) => {
      const li = document.createElement('li');
      const c = cuts[i] || (i === cuts.length ? pending : null);
      if (c) { const img = new Image(); img.src = c.canvas.toDataURL('image/jpeg', .6); img.alt = `${i + 1}번째 컷`; li.append(img); }
      else li.textContent = i + 1;
      if (i === cuts.length) li.className = 'is-now';
      return li;
    }));
  }

  function startCount() {
    if (state() !== 'shoot' || !stream) return;
    const end = performance.now() + Number(picked('timer')) * 1000;
    setState('count');
    recorder = window.RP_MOTION.record(video);
    const step = () => {
      const left = end - performance.now();
      if (left <= 0) { const clip = recorder.stop(); recorder = null; cancelCount(); capture(clip); return; }
      const n = String(Math.ceil(left / 1000));
      if ($('#count').textContent !== n) $('#count').textContent = n;
      countTimer = setTimeout(step, Math.min(left, 50));
    };
    step();
  }
  function cancelCount() {
    clearTimeout(countTimer);
    if (recorder) { recorder.stop(); recorder = null; }
    $('#count').textContent = '';
    if (state() === 'count') setState('shoot');
  }

  function capture(clip) {
    if (!stream || !video.videoWidth) { camError(); return; }
    const canvas = grab();
    $('#flash').classList.remove('is-on'); void $('#flash').offsetWidth; $('#flash').classList.add('is-on');
    review({ canvas, clip });
  }
  function showShot() { $('#shot').getContext('2d').drawImage(pending.canvas, 0, 0); }
  function review(cut) {
    pending = cut;
    showShot();
    $('#shot').hidden = false;
    $('#next').textContent = cuts.length === TOTAL - 1 ? '완성하기' : '다음 컷';
    $('#retake').textContent = cut.img ? '빼기' : '다시 찍기';
    $('#dragTip').hidden = !cut.img;
    $('#stage').classList.toggle('is-drag', !!cut.img);
    setState('review');
    renderCuts();
  }
  function backToLive() {
    pending = null;
    $('#shot').hidden = true;
    $('#dragTip').hidden = true;
    $('#stage').classList.remove('is-drag');
    setState('shoot');
    renderCuts();
    if (!stream || stream.getVideoTracks()[0].readyState === 'ended') startCamera();
    else video.play().catch(() => {});
  }

  /* ---------- 갤러리 사진 넣기 ---------- */
  async function loadPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      // 원본이 아주 커도 가볍게 끌 수 있도록 필요한 만큼만 줄여 둠
      const k = Math.min(1, 2 * Math.max(CUT.w / img.naturalWidth, CUT.h / img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  function placePhoto(cut) {
    const g = cut.canvas.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#fff'; g.fillRect(0, 0, CUT.w, CUT.h); // 투명한 그림도 검게 나오지 않게
    window.RP_MOTION.drawCover(g, cut.img, cut.img.width, cut.img.height, CUT.w, CUT.h, cut.x, cut.y);
  }
  async function nextFromQueue() {
    while (queue.length) {
      const file = queue.shift();
      try {
        const canvas = document.createElement('canvas');
        canvas.width = CUT.w; canvas.height = CUT.h;
        const cut = { canvas, clip: null, img: await loadPhoto(file), x: .5, y: .4 };
        placePhoto(cut);
        review(cut);
        return true;
      } catch { toast('이 사진은 열 수 없어요. 다른 사진을 골라 주세요.'); }
    }
    return false;
  }
  $('#album').addEventListener('click', () => $('#albumFiles').click());
  $('#albumFiles').addEventListener('change', (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (state() !== 'shoot' || !files.length) return;
    const room = TOTAL - cuts.length;
    if (files.length > room) toast(`남은 칸이 ${room}개라 앞의 ${room}장만 넣을게요`);
    queue = files.slice(0, room);
    nextFromQueue();
  });

  // 칸보다 넘치는 방향으로 끌어서 위치를 맞춤
  let drag = null;
  $('#stage').addEventListener('pointerdown', (e) => {
    if (state() !== 'review' || !pending || !pending.img) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    $('#stage').setPointerCapture(e.pointerId);
  });
  $('#stage').addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || !pending || !pending.img) return;
    const { img } = pending, box = $('#stage').getBoundingClientRect();
    const k = Math.max(box.width / img.width, box.height / img.height);
    const overX = img.width * k - box.width, overY = img.height * k - box.height;
    const clamp = (v) => Math.min(1, Math.max(0, v));
    if (overX > 1) pending.x = clamp(pending.x - (e.clientX - drag.x) / overX);
    if (overY > 1) pending.y = clamp(pending.y - (e.clientY - drag.y) / overY);
    drag.x = e.clientX; drag.y = e.clientY;
    placePhoto(pending); showShot();
  });
  const endDrag = () => { if (drag) { drag = null; if (pending) renderCuts(); } };
  $('#stage').addEventListener('pointerup', endDrag);
  $('#stage').addEventListener('pointercancel', endDrag);

  async function acceptCut() {
    if (!pending) return;
    const btn = $('#next');
    btn.disabled = true;
    if (cuts.length < TOTAL - 1) {
      cuts.push(pending);
      if (!(await nextFromQueue())) backToLive();
      btn.disabled = false;
      return;
    }
    try {
      const all = [...cuts, pending];
      await build(all);
      cuts.length = 0;
      pending = null;
    } catch { toast('사진을 합치지 못했어요. 다시 눌러 주세요.'); }
    btn.disabled = false;
  }

  /* ---------- 네 컷 합성 ---------- */
  // 직접 쓴 글귀는 이 기기에 기억해서 다음 네컷에도 씀
  let ownCaption = '';
  try { ownCaption = localStorage.getItem(CAPTION_KEY) || ''; } catch { /* 저장을 막아 둔 브라우저 */ }
  const caption = () => ownCaption || CAPTION;
  function setCaption(text) {
    ownCaption = text === CAPTION ? '' : text;
    try { if (ownCaption) localStorage.setItem(CAPTION_KEY, ownCaption); else localStorage.removeItem(CAPTION_KEY); } catch { /* 이번에만 씀 */ }
  }

  // 글귀를 사진 폭에 맞춤. 길어서 너무 작아지면 두 줄로 나눔
  async function drawCaption(g, text, cx, cy, width) {
    const font = (px) => `${px}px "KR Local", sans-serif`;
    await document.fonts.load(font(100), text).catch(() => {});
    const sizeFor = (lines) => { g.font = font(100); return 100 * width / Math.max(...lines.map((l) => g.measureText(l).width)); };
    let lines = [text], px = Math.min(170, sizeFor(lines));
    if (px < 62) {
      const letters = [...text], mid = letters.length / 2;
      const gaps = letters.map((ch, i) => (ch === ' ' ? i : -1)).filter((i) => i > 0);
      const near = gaps.sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid))[0];
      const cut = near && Math.abs(near - mid) < mid * .6 ? near : Math.ceil(mid);
      lines = [letters.slice(0, cut).join('').trim(), letters.slice(cut).join('').trim()];
      px = Math.min(64, sizeFor(lines));
    }
    g.font = font(px);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#f3f2ee';
    lines.forEach((line, i) => {
      const m = g.measureText(line), y = cy + (i - (lines.length - 1) / 2) * px * 1.2;
      g.fillText(line, cx, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    });
  }

  async function build(all) {
    const { sheet, blob } = await compose(all.map((c) => c.canvas));
    clearMotion();
    showResult(blob);
    startMotion(sheet, all);
    shown = all;
  }

  const cutRect = (i) => ({ x: SHEET.pad, y: SHEET.pad + i * (CUT.h + SHEET.gap), w: CUT.w, h: CUT.h });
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

    list.forEach((cut, i) => g.drawImage(cut, cutRect(i).x, cutRect(i).y));

    await drawCaption(g, caption(), w / 2, photosEnd + foot / 2, w - pad * 2);

    const blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('blob'))), 'image/jpeg', .92));
    return { sheet: c, blob };
  }

  function showResult(blob) {
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    const name = `이멤버_리멤버_${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.jpg`;
    resultFile = new File([blob], name, { type: 'image/jpeg' });
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    $('#strip').src = resultUrl;
    $('#strip').alt = `완성된 인생네컷. 사진 네 장 아래에 '${caption()}'라고 적혀 있다`;
    $('#qrBox').hidden = true;
    $('#qrMake').hidden = false;
    $('#booth').hidden = true;
    $('#result').hidden = false;
    setState('result');
    scrollTo(0, 0);
  }

  /* ---------- 영상 네컷 ---------- */
  function startMotion(sheet, all) {
    const run = ++resultRun;
    const alive = () => run === resultRun;
    const canvas = $('#motionLive'), player = $('#motion');
    const has = all.some((c) => c.clip && c.clip.frames.length); // 네 장 모두 갤러리 사진이면 영상은 없음
    motionFile = null;
    document.querySelector('[name="pick"][value="photo"]').checked = true;
    $('#motionFig').hidden = !has;
    $('#pick').hidden = !has;
    canvas.hidden = false;
    player.hidden = true;
    $('#viewMotion').disabled = true;
    $('#viewMotion').textContent = '영상 만드는 중…';
    syncPick();
    if (!has) { motionJob = Promise.resolve(null); return; }
    motionJob = window.RP_MOTION.make({ canvas, sheet, clips: all.map((c) => c.clip), rects: all.map((_, i) => cutRect(i)), alive })
      .catch(() => null)
      .then((blob) => {
        if (!alive()) return null;
        $('#viewMotion').disabled = false;
        $('#viewMotion').textContent = '영상 크게 보기';
        if (blob) {
          const ext = blob.type === 'video/mp4' ? 'mp4' : 'webm';
          motionFile = new File([blob], resultFile.name.replace(/jpg$/, ext), { type: blob.type });
          motionUrl = URL.createObjectURL(blob);
          player.src = motionUrl;
          player.onplaying = () => { if (alive()) { canvas.hidden = true; player.hidden = false; } };
          player.play().catch(() => {});
        } else {
          $('#pick').hidden = true;
          document.querySelector('[name="pick"][value="photo"]').checked = true;
          toast('이 기기에서는 영상을 파일로 저장할 수 없어서 화면으로만 보여 드려요.');
        }
        syncPick();
        return blob;
      });
  }
  function clearMotion() {
    resultRun++;
    const player = $('#motion');
    player.onplaying = null;
    player.removeAttribute('src'); player.load();
    if (motionUrl) URL.revokeObjectURL(motionUrl);
    motionUrl = ''; motionFile = null;
  }

  // 다운로드·카카오톡 버튼이 사진과 영상 중 고른 쪽을 내보내게 함
  const wantsMotion = () => picked('pick') === 'motion';
  const chosenFile = () => (wantsMotion() ? motionFile : resultFile);
  function syncPick() {
    const f = chosenFile(), down = $('#down');
    if (f) { down.href = wantsMotion() ? motionUrl : resultUrl; down.download = f.name; } else down.removeAttribute('href');
    down.classList.toggle('is-off', !f);
    $('#kakao').disabled = !f;
  }
  $('#pick').addEventListener('change', syncPick);

  /* ---------- 하나만 크게 보기 ----------
     네컷은 세로로 길어서 가로 화면에서는 키워도 거의 그대로임.
     그래서 가로 화면에서는 같은 네 컷을 2×2로 놓아 훨씬 크게 보여 줌. */
  let viewLoop = 0;
  function viewSource(kind) {
    if (kind === 'photo') return $('#strip');
    return $('#motion').hidden ? $('#motionLive') : $('#motion');
  }
  function paintView(kind) {
    const src = viewSource(kind), c = $('#viewCanvas'), g = c.getContext('2d');
    const { w, pad, gap, foot } = SHEET;
    const sheetH = cutRect(TOTAL - 1).y + CUT.h + foot;
    const k = (src.videoWidth || src.naturalWidth || src.width) / w; // 원본 픽셀 / 네컷 좌표
    if (!k) return;
    const wide = innerWidth > innerHeight;
    const band = 160, W = wide ? pad * 2 + CUT.w * 2 + gap : w;
    const H = wide ? pad + CUT.h * 2 + gap * 2 + band + pad / 2 : sheetH;
    const out = Math.min(1, 1600 / Math.max(W, H));
    const cw = Math.round(W * out), ch = Math.round(H * out);
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const put = (x, y, sw, sh, dx, dy) => g.drawImage(src, x * k, y * k, sw * k, sh * k, dx * out, dy * out, sw * out, sh * out);
    g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, cw, ch);
    if (!wide) { put(0, 0, w, sheetH, 0, 0); return; }
    for (let i = 0; i < TOTAL; i++) { const r = cutRect(i); put(r.x, r.y, r.w, r.h, pad + (i % 2) * (CUT.w + gap), pad + Math.floor(i / 2) * (CUT.h + gap)); }
    put(0, sheetH - foot / 2 - band / 2, w, band, (W - w) / 2, pad + CUT.h * 2 + gap * 2);
  }
  function openView(kind) {
    $('#viewCanvas').setAttribute('aria-label', kind === 'photo' ? '사진 네컷 크게 보기' : '영상 네컷 크게 보기');
    if (kind === 'motion') $('#motion').play().catch(() => {});
    $('#viewDlg').showModal();
    const loop = () => { paintView(kind); viewLoop = requestAnimationFrame(loop); };
    loop();
  }
  $('#viewPhoto').addEventListener('click', () => openView('photo'));
  $('#viewMotion').addEventListener('click', () => openView('motion'));
  $('#viewClose').addEventListener('click', () => $('#viewDlg').close());
  $('#viewDlg').addEventListener('close', () => cancelAnimationFrame(viewLoop));

  function reset() {
    cuts.length = 0;
    queue = [];
    clearMotion();
    shown = null;
    resultFile = null;
    $('#result').hidden = true;
    $('#booth').hidden = false;
    backToLive();
  }

  /* ---------- 글귀 바꾸기 ---------- */
  $('#captionOpen').addEventListener('click', () => {
    $('#captionText').value = caption();
    $('#captionText').placeholder = CAPTION;
    $('#captionErr').textContent = '';
    $('#captionDlg').showModal();
    $('#captionText').select();
  });
  $('#captionCancel').addEventListener('click', () => $('#captionDlg').close());
  $('#captionReset').addEventListener('click', () => { $('#captionText').value = CAPTION; });
  $('#captionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('#captionText').value.replace(/\s+/g, ' ').trim() || CAPTION;
    if (text === caption()) { $('#captionDlg').close(); return; }
    const before = caption(), ok = $('#captionOk');
    ok.disabled = true;
    try {
      setCaption(text);
      await build(shown);
      $('#captionDlg').close();
      toast('글귀를 바꿨어요');
    } catch {
      setCaption(before);
      $('#captionErr').textContent = '글귀를 바꾸지 못했어요. 다시 눌러 주세요.';
    }
    ok.disabled = false;
  });

  /* ---------- 저장 · 공유 ---------- */
  $('#down').addEventListener('click', () => {
    if (!chosenFile()) return;
    const save = wantsMotion() ? '비디오 저장' : '이미지 저장';
    toast(isIOS ? `'다운로드' 폴더에 저장돼요. 사진 앱에 넣으려면 공유 창에서 '${save}'을 누르세요.` : `${wantsMotion() ? '영상' : '사진'}을 저장했어요`);
  });

  $('#kakao').addEventListener('click', async () => {
    const file = chosenFile();
    if (!(navigator.canShare && navigator.canShare({ files: [file] }))) {
      toast('이 브라우저는 바로 공유할 수 없어요. 다운로드한 뒤 카카오톡에서 보내 주세요.');
      return;
    }
    try { await navigator.share({ files: [file] }); }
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

  // QR 하나로 둘 다 받게, 사진 파일 뒤에 영상을 이어 붙임 (갤러리에서는 보통 사진으로 보임).
  // 끝 8바이트 = 'RPMV' + 사진 크기. 손님 화면(photo-view.js)이 이걸 보고 둘로 나눔
  function bundle(photo, motion) {
    if (!motion) return photo;
    const tail = new DataView(new ArrayBuffer(8));
    [...'RPMV'].forEach((ch, i) => tail.setUint8(i, ch.charCodeAt(0)));
    tail.setUint32(4, photo.size);
    return new File([photo, motion, tail.buffer], photo.name, { type: photo.type });
  }

  // 데이터베이스가 새 연도를 아직 안 받으면 지난 갤러리에 올려서 QR은 계속 되게 함
  async function upload(b, file) {
    const send = (year) => b.uploadAndLink(file, year, LINK_DAYS * 86400);
    try { return await send(GALLERY_YEAR); }
    catch (e) {
      if (e.code !== 'year') throw e;
      const link = await send(GALLERY_YEAR - 1);
      toast(`${GALLERY_YEAR} 갤러리 설정 전이라 ${GALLERY_YEAR - 1} 갤러리에 올렸어요`);
      return link;
    }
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
      if (!shared.has(file)) {
        const motion = await motionJob; // 영상이 다 만들어질 때까지 기다림
        if (file !== resultFile) return;
        $('#qrWhat').textContent = motion ? '사진과 영상을' : '사진을';
        shared.set(file, guestLink(await upload(b, bundle(file, motion))));
      }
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
  // 갤러리에서 여러 장 골랐다면 빼기를 눌러도 다음 사진으로 이어짐
  $('#retake').addEventListener('click', async () => { if (!(await nextFromQueue())) backToLive(); });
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
