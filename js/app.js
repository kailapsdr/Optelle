/* Koordinator alur (Peran 1): beranda -> kalibrasi -> per mata [pemetaan -> Ishihara -> Pelli-Robson] -> hasil. */
(function (K10) {
  'use strict';
  const util = K10.util, bs = K10.blindspot;

  const params = new URLSearchParams(location.search);
  // ?fast=0.3 mempercepat semua waktu (untuk uji otomatis/demo). ?seed=123 membuat urutan acak bisa diulang.
  const SPEED = util.clamp(Number(params.get('fast')) || 1, 0.05, 1);

  function readSettings() {
    const f = document.getElementById('home-form');
    const eyes = f.eyes.value === 'both' ? ['right', 'left'] : [f.eyes.value];
    const tests = f.tests.value === 'both' ? ['ishihara', 'pelli'] : [f.tests.value];
    return {
      participant: (f.participant.value || 'Tanpa kode').trim(),
      condition: f.condition.value,
      eyes: eyes, tests: tests,
      fullscreen: f.fullscreen.checked
    };
  }

  async function runSession(settings) {
    const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9);
    const session = {
      id: util.uid(), createdAt: new Date().toISOString(), version: K10.VERSION,
      participant: settings.participant, condition: settings.condition,
      eyes: settings.eyes, tests: settings.tests, seed: seed,
      userAgent: navigator.userAgent, results: {}
    };
    const runtime = { rng: util.makeRng(seed), speed: SPEED, condition: settings.condition };

    session.calibration = await K10.calibration.run();
    session.camera = session.calibration.camera;
    const camOn = session.camera && session.camera.used;
    K10.camera.setSession(camOn);

    K10.ui.setPlan(settings.eyes, settings.tests);
    for (let i = 0; i < settings.eyes.length; i++) {
      const eye = settings.eyes[i];
      K10.ui.setPlanEye(i);
      const open = settings.condition === 'dibuka';
      K10.ui.railDetail('Mata ' + bs.EYE[eye].toLowerCase());
      await K10.ui.instruct({
        step: 'Mata ' + (i + 1) + ' dari ' + settings.eyes.length,
        title: 'Periksa mata ' + bs.EYE[eye].toLowerCase() + '.',
        html: (open
          ? '<p class="note warn"><b>Uji kelayakan:</b> biarkan mata ' + bs.OTHER[eye].toLowerCase() + ' tetap terbuka selama blok ini. Sistem seharusnya menandai tes sebagai tidak valid.</p><ol>'
          : '<ol><li>Tutup mata <b>' + bs.OTHER[eye].toLowerCase() + '</b> dengan telapak tangan. Jangan ditekan, dan jangan dibuka sampai blok ini selesai.</li>') +
          '<li>Duduk sejauh <b>' + session.calibration.distanceCm + ' cm</b> dari layar, sejajar dengan tengah layar.</li>' +
          '<li>Jaga kepala tetap diam. Bersandar atau menopang dagu bisa membantu.</li></ol>',
        button: 'Siap', theme: open ? 'eye-open' : 'eye'
      });

      const ctx = bs.createContext(eye, session.calibration, runtime);
      const r = { eye: eye, layout: { fixX: Math.round(ctx.layout.fixX), fixY: Math.round(ctx.layout.fixY), maxEccDeg: util.round(ctx.layout.maxEccDeg, 1), fits: ctx.layout.fits } };
      if (camOn && K10.camera.isActive()) r.cameraRelock = await relockCamera(ctx, session.calibration.distanceCm);
      let cb = K10.camera.beginBlock();
      r.mapping = await bs.runMapping(ctx, runtime);
      r.mapping.camera = camOn ? K10.camera.endBlock(cb) : null;
      if (settings.tests.indexOf('ishihara') >= 0) {
        cb = K10.camera.beginBlock();
        r.ishihara = await K10.ishiharaTest.run(ctx, runtime);
        r.ishihara.camera = camOn ? K10.camera.endBlock(cb) : null;
      }
      if (settings.tests.indexOf('pelli') >= 0) {
        cb = K10.camera.beginBlock();
        r.pelli = await K10.pelliTest.run(ctx, runtime);
        r.pelli.camera = camOn ? K10.camera.endBlock(cb) : null;
      }
      session.results[eye] = K10.results.finalizeEye(r);
      K10.ui.panel(null);
    }

    K10.camera.setSession(false);
    K10.camera.stop(); // kamera selalu dimatikan saat sesi selesai
    session.finishedAt = new Date().toISOString();
    const saved = K10.results.store.save(session);
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
    K10.bus.emit('session:done', session);
    K10.results.renderResults(session);
    if (!saved) K10.ui.toast('Browser tidak mengizinkan penyimpanan. Unduh CSV/JSON sekarang supaya data tidak hilang.', 6000);
    return session;
  }

  // Mata sebelah kini ditutup tangan, jadi kotak wajah bisa sedikit berubah. Kunci ulang referensi
  // kamera di jarak kalibrasi supaya perubahan jarak selama blok ini terukur dari posisi awal yang benar.
  async function relockCamera(ctx, distanceCm) {
    K10.ui.show('screen-test');
    K10.ui.panel(null);
    bs.drawFix(ctx);
    K10.ui.hud('Tatap tanda + dan diam sebentar. Kamera mengukur posisi kepala.');
    K10.ui.progress('');
    K10.ui.procedure('Mata ' + bs.EYE[ctx.eye].toLowerCase(), 'Mengukur posisi kepala', 'map');
    const res = await K10.camera.lock(distanceCm);
    K10.ui.hud('');
    return res;
  }

  function init() {
    K10.stage.init();
    const f = document.getElementById('home-form');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      const s = readSettings();
      if (s.fullscreen && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(function () {});
      }
      runSession(s).catch(function (err) {
        console.error(err);
        K10.camera.setSession(false);
        K10.camera.stop();
        K10.ui.show('screen-home');
        K10.ui.toast('Terjadi kesalahan: ' + err.message, 6000);
      });
    });
    document.querySelectorAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.go === 'home') { K10.camera.setSession(false); K10.camera.stop(); }
        if (b.dataset.go === 'history') K10.results.renderHistory();
        else K10.ui.show('screen-' + b.dataset.go);
      });
    });
    if (SPEED < 1) document.getElementById('fast-flag').hidden = false;
    const rv = document.getElementById('rail-version');
    if (rv) rv.textContent = K10.VERSION;
    K10.ui.show('screen-home');
    K10.ui.initReveal();
    K10.ready = true;
    K10.bus.emit('ready', {});
  }

  K10.VERSION = '1.2.0';
  K10.app = { runSession: runSession };
  document.addEventListener('DOMContentLoaded', init);
})(window.K10);
