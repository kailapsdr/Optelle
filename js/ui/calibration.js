/* Modul kalibrasi layar (Peran 4): skala piksel per mm dan jarak pandang. */
(function (K10) {
  'use strict';
  const cfg = K10.config, geo = K10.geometry, util = K10.util;
  const STORE_KEY = 'k10_calibration';

  function loadSaved() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { return null; }
  }
  function save(c) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(c)); } catch (e) { /* penyimpanan tidak tersedia */ }
  }

  function run() {
    return new Promise(function (resolve) {
      const el = document.getElementById('screen-calib');
      const slider = el.querySelector('#card-slider');
      const card = el.querySelector('#card-box');
      const rulerLine = el.querySelector('#ruler-line');
      const rulerInput = el.querySelector('#ruler-mm');
      const distInput = el.querySelector('#distance-cm');
      const info = el.querySelector('#calib-info');
      const next = el.querySelector('#calib-next');
      const tabs = el.querySelectorAll('[data-method]');
      let method = 'card';

      const saved = loadSaved();
      if (saved && saved.cardPx) slider.value = saved.cardPx;
      if (saved && saved.distanceCm) distInput.value = saved.distanceCm;
      rulerLine.style.width = cfg.calibration.rulerLinePx + 'px';

      function pxPerMm() {
        if (method === 'card') return Number(slider.value) / cfg.calibration.cardWidthMm;
        const mm = Number(rulerInput.value);
        return mm > 0 ? cfg.calibration.rulerLinePx / mm : null;
      }

      function spec(sel, text, cls) { const e = el.querySelector(sel); e.textContent = text; e.className = cls || ''; }

      function update() {
        const w = Number(slider.value);
        card.style.width = w + 'px';
        card.style.height = (w * cfg.calibration.cardHeightMm / cfg.calibration.cardWidthMm) + 'px';
        const ppm = pxPerMm();
        const d = Number(distInput.value);
        const okDist = d >= cfg.calibration.minDistanceCm && d <= cfg.calibration.maxDistanceCm;
        if (!ppm || !okDist) {
          ['#spec-scale', '#spec-width', '#spec-x', '#spec-fit'].forEach(function (k) { spec(k, '–'); });
          info.className = 'status-line warn';
          info.textContent = !ppm ? 'Isi panjang garis menurut penggaris.' :
            'Jarak pandang harus antara ' + cfg.calibration.minDistanceCm + ' dan ' + cfg.calibration.maxDistanceCm + ' cm.';
          next.disabled = true;
          return;
        }
        const plateR = geo.degSizeToPx(cfg.ishihara.plateDiameterDeg / 2, { distMm: d * 10, pxPerMm: ppm });
        const lay = geo.computeLayout({ eye: 'right', widthPx: window.innerWidth, heightPx: window.innerHeight,
          pxPerMm: ppm, distMm: d * 10, plateRadiusPx: plateR, marginPx: 12, eccDeg: cfg.blindSpot.eccDeg });
        const x = geo.blindSpotOffsetMm(d * 10, cfg.blindSpot.eccDeg) / 10;
        const daLabel = el.querySelector('#da-label');
        if (daLabel) daLabel.textContent = d + ' cm';
        const screenW = window.innerWidth / ppm / 10;
        const fmt = function (v, n) { return v.toFixed(n).replace('.', ','); };
        spec('#spec-scale', fmt(ppm, 2) + ' px/mm');
        spec('#spec-width', fmt(screenW, 1) + ' cm');
        spec('#spec-x', fmt(x, 1) + ' cm');
        spec('#spec-fit', lay.fits ? 'Cukup' : 'Kurang', lay.fits ? 'ok' : 'warn');
        let msg;
        if (lay.fits) { info.className = 'status-line ok'; msg = 'Ukuran layar cukup untuk jarak ini.'; }
        else {
          info.className = 'status-line warn';
          msg = 'Layar kurang lebar untuk jarak ini. Pakai layar penuh, atau dekatkan jarak ke sekitar 33 cm.';
        }
        info.textContent = msg;
        next.disabled = false;
      }

      tabs.forEach(function (t) {
        t.onclick = function () {
          method = t.dataset.method;
          tabs.forEach(function (x) { x.classList.toggle('active', x === t); });
          el.querySelector('#method-card').hidden = method !== 'card';
          el.querySelector('#method-ruler').hidden = method !== 'ruler';
          update();
        };
      });
      slider.oninput = update; rulerInput.oninput = update;
      el.querySelectorAll('.step-btn').forEach(function (b) {
        b.onclick = function () {
          const v = Math.min(cfg.calibration.maxDistanceCm, Math.max(cfg.calibration.minDistanceCm, (Number(distInput.value) || 40) + Number(b.dataset.step)));
          distInput.value = v;
          distInput.dispatchEvent(new Event('input'));
        };
      });
      distInput.oninput = function () {
        update();
        if (K10.camera.isCalibrated()) { distChanged = true; K10.camera.resetCalibration(); }
      };

      // ---------- Kamera (opsional) ----------
      const cam = K10.camera, D = K10.distance, ccfg = cfg.camera;
      const camStart = el.querySelector('#cam-start'), camLock = el.querySelector('#cam-lock'), camStop = el.querySelector('#cam-stop');
      const camStatus = el.querySelector('#cam-status'), camReadout = el.querySelector('#cam-readout');
      const camPreview = el.querySelector('#cam-preview');
      let lockResult = null, distChanged = false;
      cam.attachPreview(el.querySelector('#cam-video'), el.querySelector('#cam-overlay'));
      function camMsg(text, kind) { camStatus.className = 'status-line ' + (kind || ''); camStatus.textContent = text; }
      function refreshCam(snap) {
        const st = snap.state;
        camPreview.hidden = st !== 'aktif';
        camStart.hidden = st === 'aktif' || st === 'menyalakan';
        camStop.hidden = st !== 'aktif';
        camLock.disabled = st !== 'aktif';
        camLock.hidden = st !== 'aktif';
        if (st === 'ditolak') camMsg('Izin kamera ditolak. Tes tetap bisa jalan tanpa kamera. Untuk memakai kamera, izinkan akses kamera di pengaturan situs browser lalu klik Nyalakan kamera lagi.', 'warn');
        else if (st === 'tidak_ada') camMsg('Kamera tidak ditemukan atau sedang dipakai aplikasi lain. Tes tetap bisa jalan tanpa kamera.', 'warn');
        else if (st === 'tidak_didukung') camMsg('Browser ini tidak mendukung akses kamera. Pakai Chrome atau Edge versi terbaru, atau lanjut tanpa kamera.', 'warn');
        else if (st === 'error') camMsg('Kamera gagal dinyalakan. Tes tetap bisa jalan tanpa kamera.', 'warn');
        else if (st === 'terputus') camMsg('Kamera terputus. Nyalakan lagi atau lanjut tanpa kamera.', 'warn');
        else if (st === 'menyalakan') camMsg('Menyalakan kamera… izinkan akses kalau browser bertanya.');
        else if (st === 'mati') camMsg('Kamera mati.');
        if (st !== 'aktif') { camReadout.hidden = true; return; }
        camReadout.hidden = false;
        const refCm = snap.calibrated ? snap.reference.refCm : Number(distInput.value) || 40;
        if (!snap.face && !snap.calibrated) {
          K10.ui.gauge(camReadout, { value: null, refCm: refCm, tol: ccfg.tolerance, status: 'wajah_hilang', state: 'Wajah belum terdeteksi', sub: 'Hadapkan wajah ke layar, cukupkan cahaya' });
        } else if (!snap.calibrated) {
          K10.ui.gauge(camReadout, { value: null, refCm: refCm, tol: ccfg.tolerance, status: 'belum', state: 'Wajah terdeteksi', sub: 'Duduk di ' + refCm + ' cm, lalu kunci jarak' });
        } else {
          const label = { ideal: 'Jarak ideal', dekat: 'Terlalu dekat', jauh: 'Terlalu jauh', wajah_hilang: 'Wajah tidak terlihat' }[snap.status] || '';
          const sub = { ideal: 'Pertahankan posisi ini', dekat: 'Mundur sedikit', jauh: 'Maju sedikit', wajah_hilang: 'Hadapkan wajah ke layar' }[snap.status] || '';
          K10.ui.gauge(camReadout, { value: snap.distanceCm, refCm: refCm, tol: ccfg.tolerance, status: snap.status, state: label, sub: sub });
        }
        if (camStatus.dataset.busy) camMsg('Mengunci jarak… diam sebentar sambil menatap layar.');
        else if (snap.calibrated) camMsg('Jarak terkunci di ' + snap.reference.refCm + ' cm. Kamera akan memantau jarak selama tes.', 'ok');
        else if (lockResult && !lockResult.ok) camMsg(lockResult.reason, 'warn');
        else if (distChanged) camMsg('Jarak diubah. Kunci ulang jarak kamera.', 'warn');
        else camMsg('Kamera aktif. Jarak belum dikunci.');
      }
      K10.bus.on('camera:update', refreshCam);
      camStart.onclick = function () { cam.start(); };
      camStop.onclick = function () { cam.stop(); lockResult = null; };
      camLock.onclick = async function () {
        camLock.disabled = true; camStatus.dataset.busy = '1';
        camMsg('Mengunci jarak… diam sebentar sambil menatap layar.');
        lockResult = await cam.lock(Number(distInput.value));
        if (lockResult.ok) distChanged = false;
        camStatus.dataset.busy = '';
        camLock.disabled = false;
        if (!lockResult.ok) camMsg(lockResult.reason, 'warn');
        refreshCam(cam.snapshot());
      };
      refreshCam(cam.snapshot());
      window.addEventListener('resize', update);
      el.querySelector('#fullscreen-btn').onclick = function () {
        const r = document.documentElement.requestFullscreen;
        if (r) document.documentElement.requestFullscreen().catch(function () {});
      };
      next.onclick = function () {
        const ppm = pxPerMm();
        const d = Number(distInput.value);
        window.removeEventListener('resize', update);
        const c = { method: method, pxPerMm: ppm, cardPx: Number(slider.value), rulerMm: Number(rulerInput.value) || null,
          distanceCm: d, windowW: window.innerWidth, windowH: window.innerHeight, dpr: window.devicePixelRatio || 1 };
        K10.bus.off('camera:update', refreshCam);
        const used = cam.isActive() && cam.isCalibrated();
        c.camera = {
          used: used, state: cam.snapshot().state,
          tolerance: ccfg.tolerance,
          idealRange: used ? D.idealRange(d, ccfg.tolerance) : null,
          blindSpotSafeRange: D.blindSpotSafeRange(d, cfg.blindSpot.eccDeg, ccfg.blindSpotMarginDeg),
          lock: lockResult
        };
        // Kamera menyala tapi belum dikunci: matikan supaya tidak berjalan tanpa guna.
        if (cam.isActive() && !cam.isCalibrated()) cam.stop();
        save(c);
        resolve(c);
      };
      K10.ui.show('screen-calib');
      update();
    });
  }

  K10.calibration = { run: run, loadSaved: loadSaved };
})(window.K10);
