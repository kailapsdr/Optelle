/* Modul pemantauan jarak dengan kamera (opsional).
 * Alur: getUserMedia -> frame diperkecil ke 320 px -> abu-abu -> deteksi wajah MB-LBP -> lebar wajah
 * -> jarak = k / lebar -> status (ideal / terlalu dekat / terlalu jauh / wajah hilang).
 * Kamera hanya dipakai untuk mengukur. Frame diproses di memori lalu dibuang; tidak ada gambar
 * atau video yang direkam, disimpan, atau dikirim ke mana pun. Yang disimpan hanya angka jarak. */
(function (K10) {
  'use strict';
  const cfg = K10.config.camera, D = K10.distance, FD = K10.faceDetector, util = K10.util;

  const S = {
    state: 'mati', // mati | menyalakan | aktif | ditolak | tidak_ada | tidak_didukung | terputus | error
    stream: null, video: null, work: null, wctx: null, timer: null,
    frame: 0, lastFace: null, last: null, preview: null,
    est: D.createEstimator(cfg), samples: [], session: false, detectMs: 0
  };

  function emit() { K10.bus.emit('camera:update', snapshot()); render(); }
  function snapshot() {
    return {
      state: S.state, calibrated: S.est.isCalibrated(), reference: S.est.reference(),
      distanceCm: S.last ? S.last.distanceCm : null, status: S.last ? S.last.status : null,
      face: S.lastFace, detectMs: Math.round(S.detectMs)
    };
  }

  function ensureElements() {
    if (S.video) return;
    // Video pemrosesan: tidak terlihat, tidak direkam. Hanya sumber frame untuk diukur.
    S.video = document.createElement('video');
    S.video.muted = true; S.video.playsInline = true; S.video.setAttribute('playsinline', '');
    S.video.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none;';
    document.body.appendChild(S.video);
    S.work = document.createElement('canvas');
    S.wctx = S.work.getContext('2d', { willReadFrequently: true });
  }

  async function start() {
    if (S.state === 'aktif' || S.state === 'menyalakan') return S.state;
    ensureElements();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      S.state = 'tidak_didukung'; emit(); return S.state;
    }
    S.state = 'menyalakan'; emit();
    try {
      S.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false
      });
    } catch (e) {
      S.state = (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) ? 'ditolak'
        : (e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError' || e.name === 'NotReadableError')) ? 'tidak_ada' : 'error';
      S.error = e && e.name;
      emit(); return S.state;
    }
    S.stream.getVideoTracks().forEach(function (t) {
      t.addEventListener('ended', function () { if (S.state === 'aktif') { stop(); S.state = 'terputus'; emit(); } });
    });
    S.video.srcObject = S.stream;
    try { await S.video.play(); } catch (e) { /* autoplay muted biasanya diizinkan */ }
    if (S.preview) { S.preview.video.srcObject = S.stream; S.preview.video.play().catch(function () {}); }
    S.state = 'aktif'; S.frame = 0; S.lastFace = null;
    loop();
    emit();
    return S.state;
  }

  function stop() {
    clearTimeout(S.timer); S.timer = null;
    if (S.stream) S.stream.getTracks().forEach(function (t) { t.stop(); });
    S.stream = null;
    if (S.video) S.video.srcObject = null;
    if (S.preview) S.preview.video.srcObject = null;
    S.last = null; S.lastFace = null;
    if (S.state === 'aktif' || S.state === 'menyalakan') S.state = 'mati';
    emit();
  }

  function measure() {
    const v = S.video;
    if (!v || v.readyState < 2 || !v.videoWidth) return null;
    const W = cfg.frameWidth, H = Math.round(W * v.videoHeight / v.videoWidth);
    if (S.work.width !== W || S.work.height !== H) { S.work.width = W; S.work.height = H; }
    S.wctx.drawImage(v, 0, 0, W, H);
    let gray = FD.toGray(S.wctx.getImageData(0, 0, W, H).data, W, H); // frame hanya di memori
    const t0 = performance.now();
    let faces = [];
    const lf = S.lastFace;
    if (lf && S.frame % cfg.fullSearchEvery !== 0) {
      const m = cfg.trackMargin, fw = lf.w * W, fh = lf.h * W;
      faces = FD.detect(gray, W, H, {
        minSize: fw * cfg.trackScale[0], maxSize: fw * cfg.trackScale[1],
        roi: { x: lf.x * W - fw * m, y: lf.y * W - fh * m, w: fw * (1 + 2 * m), h: fh * (1 + 2 * m) }
      });
    }
    if (!faces.length) faces = FD.detect(gray, W, H, { minSize: Math.round(W * cfg.minFaceFrac) });
    gray = null;
    S.detectMs = 0.8 * S.detectMs + 0.2 * (performance.now() - t0);
    S.frame++;
    if (!faces.length) { S.lastFace = null; return { W: W, H: H, face: null }; }
    // pilih wajah terdekat dengan wajah sebelumnya, atau yang terbesar
    let best = faces[0];
    if (lf) {
      best = faces.slice().sort(function (a, b) {
        return Math.hypot(a.x / W - lf.x, a.y / W - lf.y) - Math.hypot(b.x / W - lf.x, b.y / W - lf.y);
      })[0];
    }
    S.lastFace = { x: best.x / W, y: best.y / W, w: best.w / W, h: best.h / W, frameH: H / W };
    return { W: W, H: H, face: S.lastFace };
  }

  function loop() {
    if (S.state !== 'aktif') return;
    const m = measure();
    if (m) {
      const now = performance.now();
      S.last = S.est.update(m.face ? m.face.w : null, now);
      if (S.session) S.samples.push({ t: Math.round(now), distanceCm: S.last.distanceCm, status: S.last.status });
      emit();
      drawPreview();
    }
    S.timer = setTimeout(loop, cfg.intervalMs);
  }

  // ---------- Kunci jarak referensi ----------
  async function lock(distanceCm) {
    if (S.state !== 'aktif') return { ok: false, reason: 'Kamera belum aktif.' };
    const widths = [];
    const end = performance.now() + cfg.lockMs;
    while (performance.now() < end) {
      if (S.lastFace) widths.push(S.lastFace.w);
      await K10.sleep(cfg.intervalMs);
    }
    if (widths.length < cfg.minLockSamples) return { ok: false, reason: 'Wajah kurang jelas terlihat kamera. Hadapkan wajah ke layar, cukupkan cahaya, lalu coba lagi.' };
    const before = S.est.estimate(util.median(widths));
    S.est.calibrate(widths, distanceCm);
    emit();
    return { ok: true, samples: widths.length, widthNorm: util.round(util.median(widths), 4), impliedBeforeCm: before === null ? null : util.round(before, 1) };
  }

  // ---------- Log per blok tes ----------
  function beginBlock() { return S.samples.length; }
  function endBlock(start) {
    if (!S.est.isCalibrated() || S.state !== 'aktif') return null;
    return D.summarize(S.samples.slice(start));
  }

  // ---------- Pratinjau di layar kalibrasi (tidak direkam) ----------
  function attachPreview(video, overlay) {
    S.preview = { video: video, overlay: overlay };
    if (S.stream) { video.srcObject = S.stream; video.play().catch(function () {}); }
  }
  function drawPreview() {
    const p = S.preview;
    if (!p || !p.overlay.offsetParent) return;
    const c = p.overlay, ctx = c.getContext('2d');
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    ctx.clearRect(0, 0, w, h);
    const f = S.lastFace;
    if (!f) return;
    const color = S.last && S.last.status === 'ideal' ? '#3b8c5a' : S.last && (S.last.status === 'dekat' || S.last.status === 'jauh') ? '#c2553a' : '#2f6f8f';
    ctx.strokeStyle = color; ctx.lineWidth = 3;
    // pratinjau dicerminkan lewat CSS, jadi koordinat x dibalik
    ctx.strokeRect(w - (f.x + f.w) * w, f.y * w * (h / (f.frameH * w)), f.w * w, f.h * w * (h / (f.frameH * w)));
  }

  // ---------- Indikator dan peringatan di layar ----------
  const TXT = {
    ideal: 'Jarak ideal', dekat: 'Terlalu dekat', jauh: 'Terlalu jauh', wajah_hilang: 'Wajah tidak terlihat kamera',
    belum_dikunci: 'Jarak belum dikunci'
  };
  function render() {
    const ind = document.getElementById('dist-indicator');
    const warn = document.getElementById('dist-warning');
    if (!ind || !warn) return;
    const show = S.session && S.state !== 'mati';
    ind.hidden = !show;
    if (!show) { warn.hidden = true; return; }
    if (S.state !== 'aktif') {
      ind.className = 'dist-ind off';
      ind.textContent = 'Kamera ' + stateText(S.state);
      warn.hidden = true;
      return;
    }
    const st = S.last ? S.last.status : 'wajah_hilang';
    const d = S.last ? S.last.distanceCm : null;
    const ref = S.est.reference();
    const range = ref.refCm ? D.idealRange(ref.refCm, cfg.tolerance) : null;
    // indikator ringkas: titik status dan jarak, tidak lebih
    ind.className = 'dist-ind ' + st;
    ind.innerHTML = '<i></i>' + (d !== null ? d.toFixed(1).replace('.', ',') + ' cm' : '–');
    ind.title = TXT[st] || st;
    const ideal = range ? ' Ideal ' + Math.round(range.min) + '–' + Math.round(range.max) + ' cm.' : '';
    if (st === 'dekat' || st === 'jauh') {
      warn.hidden = false;
      warn.className = 'dist-warn ' + st;
      warn.innerHTML = st === 'dekat'
        ? '<b>Terlalu dekat.</b> Mundur sedikit.' + ideal
        : '<b>Terlalu jauh.</b> Maju sedikit.' + ideal;
    } else if (st === 'wajah_hilang') {
      warn.hidden = false;
      warn.className = 'dist-warn noface';
      warn.innerHTML = '<b>Wajah tidak terlihat.</b> Hadapkan wajah ke layar.';
    } else warn.hidden = true;
  }

  function stateText(s) {
    return {
      mati: 'mati', menyalakan: 'menyalakan…', aktif: 'aktif', ditolak: 'izin ditolak', tidak_ada: 'tidak ditemukan',
      tidak_didukung: 'tidak didukung browser ini', terputus: 'terputus', error: 'gagal dinyalakan'
    }[s] || s;
  }

  function setSession(on) {
    S.session = on;
    if (on) S.samples = [];
    render();
  }

  window.addEventListener('pagehide', stop);

  K10.camera = {
    start: start, stop: stop, lock: lock, beginBlock: beginBlock, endBlock: endBlock, attachPreview: attachPreview,
    setSession: setSession, snapshot: snapshot, stateText: stateText,
    isActive: function () { return S.state === 'aktif'; },
    isCalibrated: function () { return S.est.isCalibrated(); },
    resetCalibration: function () { S.est.reset(); emit(); },
    _state: S
  };
})(window.K10);
