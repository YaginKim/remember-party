/* QR코드로 들어온 손님이 인생네컷을 받는 화면.
   주소의 # 뒤에는 Supabase가 만든 '기간 한정 열람 토큰'만 들어 있습니다. */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const NAME = '이멤버_리멤버_인생네컷';
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let photo = null, motion = null;
  const wantsMotion = () => !!motion && document.querySelector('[name="pick"]:checked').value === 'motion';
  const chosen = () => (wantsMotion() ? motion : photo);

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.classList.add('is-on');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('is-on'), 4000);
  }

  function photoUrl() {
    const token = location.hash.slice(1);
    const b64 = (token.split('.')[1] || '').replace(/-/g, '+').replace(/_/g, '/');
    const path = JSON.parse(atob(b64)).url;
    if (!/^gallery\/[\w\-./]+$/.test(path) || path.includes('..')) throw new Error('bad path');
    return `${window.RP_CONFIG.supabaseUrl}/storage/v1/object/sign/${path}?token=${encodeURIComponent(token)}`;
  }

  async function shareSheet() {
    try { await navigator.share({ files: [chosen()] }); }
    catch (e) { if (e.name !== 'AbortError') toast('공유 창을 열지 못했어요. 사진을 길게 눌러 저장해 주세요.'); }
  }
  const canShare = () => !!(navigator.canShare && navigator.canShare({ files: [chosen()] }));

  // 사진 뒤에 영상이 붙어 있으면(booth.js의 bundle) 둘로 나눔
  async function split(blob) {
    const tail = new DataView(await blob.slice(-8).arrayBuffer());
    const mark = tail.byteLength === 8 ? String.fromCharCode(...[0, 1, 2, 3].map((i) => tail.getUint8(i))) : '';
    const size = mark === 'RPMV' ? tail.getUint32(4) : 0;
    if (!size || size >= blob.size - 8) { photo = new File([blob], `${NAME}.jpg`, { type: 'image/jpeg' }); return; }
    photo = new File([blob.slice(0, size)], `${NAME}.jpg`, { type: 'image/jpeg' });
    const body = blob.slice(size, -8);
    const webm = new Uint8Array(await body.slice(0, 1).arrayBuffer())[0] === 0x1a;
    motion = new File([body], `${NAME}.${webm ? 'webm' : 'mp4'}`, { type: webm ? 'video/webm' : 'video/mp4' });
  }
  function sync() {
    $('#save').textContent = wantsMotion() ? '영상 저장하기' : '사진 저장하기';
    $('#kakao').hidden = !canShare();
    $('#tip').hidden = wantsMotion();
  }
  $('#pick').addEventListener('change', sync);

  $('#save').addEventListener('click', () => {
    // 아이폰은 공유 창의 '이미지 저장'으로 넣어야 사진 앱에 들어감
    if (isIOS && canShare()) { toast(`'${wantsMotion() ? '비디오' : '이미지'} 저장'을 누르면 사진 앱에 들어가요`); shareSheet(); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(chosen()); a.download = chosen().name;
    document.body.append(a); a.click(); a.remove();
    toast(`${wantsMotion() ? '영상' : '사진'}을 저장했어요`);
  });
  $('#kakao').addEventListener('click', shareSheet);

  (async () => {
    try {
      const url = photoUrl();
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      await split(await res.blob());
      $('#strip').src = url;
      $('#strip').hidden = false;
      $('#msg').textContent = '2026 이멤버, 리멤버';
      $('#save').hidden = false;
      if (motion) {
        $('#motion').src = URL.createObjectURL(motion);
        $('#motion').hidden = false;
        $('#motion').play().catch(() => {});
        $('#pick').hidden = false;
      }
      sync();
    } catch {
      $('#msg').textContent = navigator.onLine === false
        ? '인터넷에 연결한 뒤 다시 열어 주세요.'
        : '사진을 찾을 수 없어요. 링크 기간(30일)이 지났거나 사진이 지워졌을 수 있어요.';
    }
  })();
})();
