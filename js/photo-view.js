/* QR코드로 들어온 손님이 인생네컷을 받는 화면.
   주소의 # 뒤에는 Supabase가 만든 '기간 한정 열람 토큰'만 들어 있습니다. */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const FILE = '이멤버_리멤버_인생네컷.jpg';
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let file = null;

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
    try { await navigator.share({ files: [file] }); }
    catch (e) { if (e.name !== 'AbortError') toast('공유 창을 열지 못했어요. 사진을 길게 눌러 저장해 주세요.'); }
  }
  const canShare = () => !!(navigator.canShare && navigator.canShare({ files: [file] }));

  $('#save').addEventListener('click', () => {
    // 아이폰은 공유 창의 '이미지 저장'으로 넣어야 사진 앱에 들어감
    if (isIOS && canShare()) { toast("'이미지 저장'을 누르면 사진 앱에 들어가요"); shareSheet(); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = FILE;
    document.body.append(a); a.click(); a.remove();
    toast('사진을 저장했어요');
  });
  $('#kakao').addEventListener('click', shareSheet);

  (async () => {
    try {
      const url = photoUrl();
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      file = new File([await res.blob()], FILE, { type: 'image/jpeg' });
      $('#strip').src = url;
      $('#strip').hidden = false;
      $('#msg').textContent = '2026 이멤버, 리멤버';
      $('#save').hidden = false;
      $('#tip').hidden = false;
      $('#kakao').hidden = !canShare();
    } catch {
      $('#msg').textContent = navigator.onLine === false
        ? '인터넷에 연결한 뒤 다시 열어 주세요.'
        : '사진을 찾을 수 없어요. 링크 기간(30일)이 지났거나 사진이 지워졌을 수 있어요.';
    }
  })();
})();
