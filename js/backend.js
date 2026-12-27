/* =========================================================
   데이터 연결
   - js/config.js 에 Supabase 정보가 있으면 Supabase(모두에게 공유)
   - 없으면 미리보기 모드(이 브라우저에만 저장)
   둘 다 같은 함수 이름을 써서, 화면 코드는 어느 쪽인지 몰라도 됩니다.
   ========================================================= */
(() => {
  'use strict';

  const YEARS = [2025, 2026, 2027];
  const MAX_BYTES = 50 * 1024 * 1024; // Supabase 무료 요금제의 파일 하나당 한도

  const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  const pinToPassword = (pin) => `${pin}::remember-party`; // Supabase 최소 길이(6자)를 맞추기 위함

  async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // 한글 이름도 쓸 수 있게, 이름을 가짜 이메일 주소로 바꿔 로그인 아이디로 씀 (메일은 보내지 않음)
  const emailFor = async (name) => `u${(await sha256(cleanName(name).toLowerCase())).slice(0, 40)}@example.com`;

  function friendly(err) {
    const m = String((err && (err.message || err.error_description)) || err || '');
    if (/invalid login credentials/i.test(m)) return new Error('이름이나 비밀번호가 맞지 않아요.');
    if (/media_year_check/i.test(m)) return Object.assign(new Error('이 연도의 갤러리 설정이 아직 끝나지 않았어요. 관리자에게 알려 주세요.'), { code: 'year' }); // supabase/add-years.sql 을 실행하면 됨
    if (/already registered|already exists|duplicate|unique/i.test(m)) return new Error('이미 있는 이름이에요. "입장하기"로 들어와 주세요.');
    if (/database error saving new user/i.test(m)) return new Error('이미 있는 이름이거나 저장에 실패했어요. 다른 이름으로 해 보세요.');
    if (/email not confirmed/i.test(m)) return new Error('Supabase 설정에서 "Confirm email"을 꺼야 해요. 관리자에게 알려 주세요.');
    if (/row-level security|permission|not authorized|unauthorized|403/i.test(m)) return new Error('권한이 없어요. 관리자 승인 후에 할 수 있어요.');
    if (/payload too large|maximum allowed size|exceeded/i.test(m)) return new Error('파일이 너무 커요. 50MB 이하만 올릴 수 있어요.');
    if (/failed to fetch|network/i.test(m)) return new Error('인터넷 연결을 확인해 주세요.');
    return new Error(m || '알 수 없는 문제가 생겼어요.');
  }

  /* ---------------------------------------------------------
     Supabase
     --------------------------------------------------------- */
  async function supabaseBackend(cfg, DEFAULTS) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    let me = null;

    async function loadMe() {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) { me = null; return me; }
      const { data } = await sb.from('profiles').select('id,name,status,is_admin').eq('id', session.user.id).maybeSingle();
      me = data ? { id: data.id, name: data.name, status: data.status, isAdmin: !!data.is_admin } : null;
      return me;
    }
    const must = ({ data, error }) => { if (error) throw friendly(error); return data; };
    await loadMe();

    return {
      mode: 'supabase',
      me: () => me,
      async signUp(name, pin) {
        name = cleanName(name);
        const r = await sb.auth.signUp({ email: await emailFor(name), password: pinToPassword(pin), options: { data: { name } } });
        if (r.error) throw friendly(r.error);
        if (!r.data.session) throw friendly('Email not confirmed');
        return loadMe();
      },
      async signIn(name, pin) {
        const r = await sb.auth.signInWithPassword({ email: await emailFor(name), password: pinToPassword(pin) });
        if (r.error) throw friendly(r.error);
        return loadMe();
      },
      async refresh() { return loadMe(); },
      async signOut() { await sb.auth.signOut(); me = null; },

      async getContent() {
        const rows = must(await sb.from('content').select('key,value'));
        const c = JSON.parse(JSON.stringify(DEFAULTS));
        rows.forEach((r) => { if (r.key in c) c[r.key] = r.value; });
        return c;
      },
      async setContent(key, value) { must(await sb.from('content').upsert({ key, value, updated_at: new Date().toISOString() })); },

      async listNotes() {
        const rows = must(await sb.from('notes').select('id,user_id,name,body,edited,created_at').order('created_at'));
        return rows.map((n) => ({ id: n.id, userId: n.user_id, name: n.name, text: n.body, edited: n.edited, at: Date.parse(n.created_at) }));
      },
      async addNote(text) { must(await sb.from('notes').insert({ body: text })); },
      async updateNote(id, text) { must(await sb.from('notes').update({ body: text, edited: true }).eq('id', id)); },
      async deleteNote(id) { must(await sb.from('notes').delete().eq('id', id)); },

      async listMembers() {
        const rows = must(await sb.from('profiles').select('id,name,status,is_admin,created_at').order('created_at'));
        return rows.map((p) => ({ id: p.id, name: p.name, status: p.status, isAdmin: p.is_admin, at: Date.parse(p.created_at) }));
      },
      async setStatus(id, status) { must(await sb.from('profiles').update({ status }).eq('id', id)); },

      async listMedia(year) {
        const rows = must(await sb.from('media').select('id,user_id,name,year,path,kind,file_name,created_at').eq('year', year).order('created_at', { ascending: false }));
        if (!rows.length) return [];
        const signed = must(await sb.storage.from('gallery').createSignedUrls(rows.map((m) => m.path), 3600));
        return rows.map((m, i) => ({
          id: m.id, userId: m.user_id, name: m.name, year: m.year, path: m.path, kind: m.kind,
          fileName: m.file_name, at: Date.parse(m.created_at), url: signed[i] && signed[i].signedUrl,
        }));
      },
      async upload(file, year) {
        if (!me) throw new Error('먼저 입장해 주세요.');
        const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
        const path = `${year}/${me.id}/${crypto.randomUUID()}.${ext}`;
        const up = await sb.storage.from('gallery').upload(path, file, { contentType: file.type, upsert: false });
        if (up.error) throw friendly(up.error);
        const ins = await sb.from('media').insert({ year, path, kind: file.type.startsWith('video/') ? 'video' : 'image', file_name: file.name.slice(0, 120) });
        if (ins.error) { await sb.storage.from('gallery').remove([path]); throw friendly(ins.error); }
        return path;
      },
      // 갤러리에 올리고, 로그인 없이도 정해진 기간 동안 볼 수 있는 주소를 돌려줌 (인생네컷 QR)
      async uploadAndLink(file, year, seconds) {
        const path = await this.upload(file, year);
        return must(await sb.storage.from('gallery').createSignedUrl(path, seconds)).signedUrl;
      },
      async deleteMedia(item) {
        must(await sb.storage.from('gallery').remove([item.path]));
        must(await sb.from('media').delete().eq('id', item.id));
      },
      async downloadUrl(item) {
        const d = must(await sb.storage.from('gallery').createSignedUrl(item.path, 600, { download: item.fileName || true }));
        return d.signedUrl;
      },
    };
  }

  /* ---------------------------------------------------------
     미리보기 모드 (이 브라우저에만 저장)
     --------------------------------------------------------- */
  const idb = (() => {
    let p;
    const open = () => p || (p = new Promise((res, rej) => {
      const r = indexedDB.open('remember-party', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const run = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction('files', mode);
        const req = fn(t.objectStore('files'));
        t.oncomplete = () => res(req && req.result);
        t.onerror = () => rej(t.error);
      });
    };
    return { put: (k, v) => run('readwrite', (s) => s.put(v, k)), get: (k) => run('readonly', (s) => s.get(k)), del: (k) => run('readwrite', (s) => s.delete(k)) };
  })();

  async function localBackend(DEFAULTS) {
    const KEY = 'remember-party-preview-v2';
    const SES = 'remember-party-preview-session';
    let db;
    try { db = JSON.parse(localStorage.getItem(KEY)) || null; } catch { db = null; }
    if (!db) db = { content: {}, users: [], notes: [], media: [] };
    const save = () => localStorage.setItem(KEY, JSON.stringify(db));
    const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const hashOf = (name, pin) => sha256(`${cleanName(name).toLowerCase()}|${pin}`);

    // 미리보기용 관리자 계정 (Supabase에서는 처음 가입한 '관리자'가 관리자가 됨)
    if (!db.users.some((u) => u.isAdmin)) {
      db.users.push({ id: id(), name: '관리자', hash: await hashOf('관리자', '2123'), status: 'approved', isAdmin: true, at: Date.now() });
      save();
    }
    const urls = new Map();
    const pub = (u) => (u ? { id: u.id, name: u.name, status: u.status, isAdmin: !!u.isAdmin } : null);
    const current = () => db.users.find((u) => u.id === localStorage.getItem(SES)) || null;
    const need = (cond) => { if (!cond) throw new Error('권한이 없어요. 관리자 승인 후에 할 수 있어요.'); };
    const approved = () => { const u = current(); return !!(u && u.status === 'approved'); };
    const admin = () => { const u = current(); return !!(u && u.status === 'approved' && u.isAdmin); };

    return {
      mode: 'local',
      me: () => pub(current()),
      async signUp(name, pin) {
        name = cleanName(name);
        if (db.users.some((u) => u.name.toLowerCase() === name.toLowerCase())) throw friendly('already registered');
        const u = { id: id(), name, hash: await hashOf(name, pin), status: 'pending', isAdmin: false, at: Date.now() };
        db.users.push(u); save(); localStorage.setItem(SES, u.id);
        return pub(u);
      },
      async signIn(name, pin) {
        const h = await hashOf(name, pin);
        const u = db.users.find((x) => x.name.toLowerCase() === cleanName(name).toLowerCase() && x.hash === h);
        if (!u) throw friendly('Invalid login credentials');
        localStorage.setItem(SES, u.id);
        return pub(u);
      },
      async refresh() { return pub(current()); },
      async signOut() { localStorage.removeItem(SES); },

      async getContent() { return Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), db.content); },
      async setContent(key, value) { need(admin()); db.content[key] = value; save(); },

      async listNotes() { return db.notes.slice(); },
      async addNote(text) { need(approved()); const u = current(); db.notes.push({ id: id(), userId: u.id, name: u.name, text, at: Date.now() }); save(); },
      async updateNote(nid, text) { need(admin()); const n = db.notes.find((x) => x.id === nid); if (n) { n.text = text; n.edited = true; save(); } },
      async deleteNote(nid) { const n = db.notes.find((x) => x.id === nid); need(admin() || (n && current() && n.userId === current().id)); db.notes = db.notes.filter((x) => x.id !== nid); save(); },

      async listMembers() { need(admin()); return db.users.map(pub).map((p, i) => ({ ...p, at: db.users[i].at })); },
      async setStatus(uid, status) { need(admin()); const u = db.users.find((x) => x.id === uid); if (u) { u.status = status; save(); } },

      async listMedia(year) {
        need(approved());
        const items = db.media.filter((m) => m.year === year).sort((a, b) => b.at - a.at);
        for (const m of items) {
          if (!urls.has(m.id)) { const blob = await idb.get(m.id); if (blob) urls.set(m.id, URL.createObjectURL(blob)); }
        }
        return items.map((m) => ({ ...m, url: urls.get(m.id) }));
      },
      async upload(file, year) {
        need(approved());
        const u = current();
        const m = { id: id(), userId: u.id, name: u.name, year, kind: file.type.startsWith('video/') ? 'video' : 'image', fileName: file.name.slice(0, 120), at: Date.now() };
        await idb.put(m.id, file);
        db.media.push(m); save();
      },
      async uploadAndLink() { throw new Error('미리보기 모드에서는 QR코드를 만들 수 없어요.'); },
      async deleteMedia(item) {
        need(admin() || (current() && item.userId === current().id));
        await idb.del(item.id);
        db.media = db.media.filter((m) => m.id !== item.id); save();
        if (urls.has(item.id)) { URL.revokeObjectURL(urls.get(item.id)); urls.delete(item.id); }
      },
      async downloadUrl(item) { need(approved()); return urls.get(item.id); },
    };
  }

  window.RP = {
    YEARS, MAX_BYTES, cleanName,
    async connect(DEFAULTS) {
      const cfg = window.RP_CONFIG || {};
      if (cfg.supabaseUrl && cfg.supabaseAnonKey) return supabaseBackend(cfg, DEFAULTS);
      return localBackend(DEFAULTS);
    },
  };
})();
