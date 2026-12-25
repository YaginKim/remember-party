/* 영상 네컷: 카운트다운 동안의 움직임을 모아 소리 없는 영상 하나로 합침.
   - 촬영 중에는 작은 JPEG 장면만 모음 (기기마다 다른 녹화 기능에 기대지 않으려고)
   - 합칠 때는 WebCodecs로 mp4를 만들고, 안 되는 기기에서는 MediaRecorder로 녹화 */
window.RP_MOTION = (() => {
  'use strict';
  const FPS = 15;
  const HOLD = 1.5;                       // 마지막에 완성 사진으로 멈춰 있는 시간(초)
  const CLIP = { w: 544, h: 408 };
  const OUT = { w: 592, h: 1888 };        // 네컷 비율 그대로, 영상 압축에 맞는 16의 배수
  const BITRATE = 2500000;
  const MUXER = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/+esm';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // 원본을 칸에 꽉 차게 잘라 그림. px, py는 넘치는 부분을 어디에 맞출지(0~1)
  function drawCover(g, src, sw, sh, w, h, px = .5, py = .5) {
    const k = Math.min(sw / w, sh / h);
    g.drawImage(src, (sw - w * k) * px, (sh - h * k) * py, w * k, h * k, 0, 0, w, h);
  }

  function record(video) {
    const c = document.createElement('canvas');
    c.width = CLIP.w; c.height = CLIP.h;
    const g = c.getContext('2d');
    const t0 = performance.now();
    const clip = { frames: [], total: 0 };
    let busy = 0;
    const timer = setInterval(() => {
      if (busy > 2 || !video.videoWidth) return; // 기기가 버거우면 장면을 건너뜀
      drawCover(g, video, video.videoWidth, video.videoHeight, CLIP.w, CLIP.h);
      const t = performance.now() - t0;
      busy++;
      c.toBlob((b) => { busy--; if (b) clip.frames.push({ t, b }); }, 'image/jpeg', .72);
    }, 1000 / FPS);
    return { stop() { clearInterval(timer); clip.total = performance.now() - t0; return clip; } };
  }

  // 각 칸의 '찰칵' 순간이 같이 오도록 끝을 맞춰서 i번째 장면을 그리는 함수를 만듦
  function painter(canvas, sheet, clips, rects) {
    canvas.width = OUT.w; canvas.height = OUT.h;
    const g = canvas.getContext('2d');
    const bg = document.createElement('canvas');
    bg.width = OUT.w; bg.height = OUT.h;
    const b = bg.getContext('2d');
    b.imageSmoothingQuality = 'high';
    b.drawImage(sheet, 0, 0, OUT.w, OUT.h);
    const kx = OUT.w / sheet.width, ky = OUT.h / sheet.height;
    const lanes = clips.map((clip, i) => {
      if (!clip || !clip.frames.length) return null;
      const r = rects[i];
      const x = Math.floor(r.x * kx), y = Math.floor(r.y * ky);
      return {
        frames: clip.frames.slice().sort((p, q) => p.t - q.t), total: clip.total, at: -1, img: null,
        x, y, w: Math.ceil((r.x + r.w) * kx) - x, h: Math.ceil((r.y + r.h) * ky) - y,
      };
    });
    const length = Math.max(...lanes.map((l) => (l ? l.total : 0)));
    const paint = async (ms) => {
      const live = ms < length;
      if (live) {
        await Promise.all(lanes.map(async (l) => {
          if (!l) return;
          const u = ms - (length - l.total);
          let n = 0;
          while (n + 1 < l.frames.length && l.frames[n + 1].t <= u) n++;
          if (n === l.at) return;
          const img = await createImageBitmap(l.frames[n].b);
          if (l.img) l.img.close();
          l.img = img; l.at = n;
        }));
      }
      g.drawImage(bg, 0, 0);
      if (live) lanes.forEach((l) => { if (l) g.drawImage(l.img, l.x, l.y, l.w, l.h); });
    };
    return { paint, count: Math.round((length / 1000 + HOLD) * FPS) };
  }

  async function encodeMp4(canvas, p, alive) {
    if (!('VideoEncoder' in window)) throw new Error('no WebCodecs');
    const { Muxer, ArrayBufferTarget } = await import(MUXER);
    let config = null;
    for (const codec of ['avc1.42e028', 'avc1.4d0028', 'avc1.640028']) {
      const c = { codec, width: OUT.w, height: OUT.h, bitrate: BITRATE, framerate: FPS };
      const s = await VideoEncoder.isConfigSupported(c).catch(() => null);
      if (s && s.supported) { config = c; break; }
    }
    if (!config) throw new Error('no H.264');
    const muxer = new Muxer({ target: new ArrayBufferTarget(), fastStart: 'in-memory', video: { codec: 'avc', width: OUT.w, height: OUT.h, frameRate: FPS } });
    let failed = null;
    const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failed = e; } });
    enc.configure(config);
    try {
      for (let i = 0; i < p.count; i++) {
        if (!alive()) return null;
        await p.paint(i * 1000 / FPS);
        const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
        enc.encode(f, { keyFrame: i % (FPS * 2) === 0 });
        f.close();
        for (let n = 0; enc.encodeQueueSize > 4 && !failed; n++) { if (n > 1000) throw new Error('encoder stuck'); await sleep(5); }
        if (failed) throw failed;
      }
      await Promise.race([enc.flush(), sleep(15000).then(() => { throw new Error('encoder stuck'); })]);
      if (failed) throw failed;
    } finally { if (enc.state !== 'closed') enc.close(); }
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  }

  async function encodeLive(canvas, p, alive) {
    if (!window.MediaRecorder || !canvas.captureStream) throw new Error('no MediaRecorder');
    const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) throw new Error('no format');
    await p.paint(0);
    const rec = new MediaRecorder(canvas.captureStream(FPS), { mimeType: type, videoBitsPerSecond: BITRATE });
    const parts = [];
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const stopped = new Promise((res, rej) => { rec.onstop = res; rec.onerror = () => rej(new Error('recorder')); });
    rec.start(500);
    const t0 = performance.now(), end = p.count * 1000 / FPS;
    for (let t = 0; t < end && alive(); t = performance.now() - t0) { await p.paint(t); await sleep(1000 / FPS / 2); }
    rec.stop();
    await stopped;
    return alive() && parts.length ? new Blob(parts, { type: type.split(';')[0] }) : null;
  }

  // 만드는 과정이 canvas에 그대로 보임. 파일을 못 만들면 null을 돌려주고 canvas에서 계속 재생
  async function make({ canvas, sheet, clips, rects, alive }) {
    const p = painter(canvas, sheet, clips, rects);
    for (const encode of [encodeMp4, encodeLive]) {
      try { return await encode(canvas, p, alive); }
      catch (e) { console.warn('영상 네컷:', e && e.message); }
    }
    (async () => {
      while (alive()) {
        const t0 = performance.now(), end = p.count * 1000 / FPS;
        for (let t = 0; t < end && alive(); t = performance.now() - t0) { await p.paint(t); await sleep(1000 / FPS); }
      }
    })();
    return null;
  }

  return { record, make, drawCover };
})();
