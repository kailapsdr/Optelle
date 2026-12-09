/* Pengamat simulasi untuk uji otomatis end-to-end.
 * Disuntikkan sebelum aplikasi dimuat (Playwright addInitScript). Tidak dipakai saat aplikasi dijalankan biasa.
 * Pengamat punya bintik buta "asli" di 15,5° / -1,5° (elips 5,5° x 7,5°). Kalau mata sebelah dibuka,
 * mata sebelah melihat semua titik, termasuk yang jatuh di bintik buta. */
(function () {
  const S = window.__SIM_CFG || {};
  const cfg = Object.assign({
    eyeOpen: false, rgDefect: false, tritanDefect: false, logCSThreshold: 1.65,
    rtMs: 140, inattentive: false, useCamera: false, bsX: 15.5, bsY: -1.5, halfW: 2.75, halfH: 3.75, probeR: 0.5, cardPx: 323, distanceCm: 40
  }, S);
  const log = (window.__SIM_LOG = []);

  function inBlindSpot(x, y) {
    if (x === null || x === undefined) return false;
    const a = cfg.halfW - cfg.probeR, b = cfg.halfH - cfg.probeR;
    return Math.pow((x - cfg.bsX) / a, 2) + Math.pow((y - cfg.bsY) / b, 2) <= 1;
  }
  function press() { window.K10.input.press(); }

  document.addEventListener('DOMContentLoaded', function () {
    const K10 = window.K10;
    let sweepDone = false;
    K10.bus.on('instruct', function (d) { log.push(['instruct', d.title]); setTimeout(function () { document.getElementById('instruct-next').click(); }, cfg.instructDelayMs || 40); });
    K10.bus.on('screen', function (d) {
      if (d.id === 'screen-calib') {
        setTimeout(async function () {
          const s = document.getElementById('card-slider');
          s.value = cfg.cardPx; s.dispatchEvent(new Event('input'));
          const dist = document.getElementById('distance-cm');
          dist.value = cfg.distanceCm; dist.dispatchEvent(new Event('input'));
          if (cfg.useCamera) {
            // nyalakan kamera, tunggu wajah, kunci jarak (input kamera nyata dari webcam palsu Chrome)
            document.getElementById('cam-start').click();
            const wait = async function (f) { for (let i = 0; i < 300 && !f(); i++) await new Promise(function (r) { setTimeout(r, 100); }); };
            await wait(function () { return K10.camera.snapshot().face; });
            document.getElementById('cam-lock').click();
            await wait(function () { return K10.camera.isCalibrated(); });
            log.push(['camera-locked', K10.camera.snapshot().reference]);
          }
          document.getElementById('calib-next').click();
        }, 60);
      }
    });
    K10.bus.on('sweep:start', function () { sweepDone = false; });
    K10.bus.on('sweep:pos', function (d) {
      if (sweepDone || cfg.inattentive || cfg.eyeOpen) return;
      if (inBlindSpot(d.xDeg, d.yDeg)) { sweepDone = true; setTimeout(press, cfg.rtMs); }
    });
    K10.bus.on('stim', function (d) {
      if (!d.on || d.type === 'blank' || cfg.inattentive) return;
      const seen = cfg.eyeOpen || !inBlindSpot(d.xDeg, d.yDeg);
      log.push(['stim', d.type, Math.round(d.xDeg * 10) / 10, Math.round(d.yDeg * 10) / 10, seen]);
      if (seen) setTimeout(press, cfg.rtMs);
    });
    K10.bus.on('ishihara:plate', function (p) {
      let ans = String(p.number);
      if ((cfg.rgDefect && (p.type === 'protan' || p.type === 'deutan')) || (cfg.tritanDefect && p.type === 'tritan')) ans = '';
      setTimeout(function () { K10.ui.answer(ans); }, 60);
    });
    K10.bus.on('pelli:triplet', function (t) {
      let ans = t.letters;
      if (t.logCS > cfg.logCSThreshold) ans = K10.config.pelli.letters.split('').filter(function (c) { return t.letters.indexOf(c) < 0; }).slice(0, 3).join('');
      setTimeout(function () { K10.ui.answer(ans); }, 60);
    });
    K10.bus.on('mapping:done', function (m) { log.push(['mapping', m.status, m.xDeg, m.yDeg, m.widthDeg]); });
    K10.bus.on('session:done', function (s) { window.__SIM_DONE = s; });
  });
})();
