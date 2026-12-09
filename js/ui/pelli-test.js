/* Modul tes sensitivitas kontras metode Pelli-Robson (Peran 3).
 * Triplet huruf ditampilkan satu per satu dengan kontras turun 0,15 log unit. */
(function (K10) {
  'use strict';
  const cfg = K10.config, pr = K10.pelli, ish = K10.ishihara, util = K10.util, probes = K10.probes, bs = K10.blindspot;
  const FONT = 'bold {s}px Arial, Helvetica, sans-serif';

  /** Gambar triplet huruf dengan kontras Weber C. Piksel huruf di-dither antara dua level abu-abu. */
  function renderTriplet(letters, C, letterHeightCss, rng) {
    const dpr = K10.stage.dpr;
    const h = letterHeightCss * dpr;
    const W = Math.ceil(h * 6.2), H = Math.ceil(h * 1.8);
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H; cv.cssW = W / dpr; cv.cssH = H / dpr;
    const c = cv.getContext('2d');
    // ukur tinggi huruf kapital supaya tinggi huruf tepat sesuai derajat
    c.font = FONT.replace('{s}', 100);
    const capH = c.measureText('H').actualBoundingBoxAscent || 72;
    const fs = h * 100 / capH;
    c.font = FONT.replace('{s}', fs);
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillStyle = '#000';
    letters.split('').forEach(function (ch, i) {
      c.fillText(ch, W / 2 + (i - 1) * 2 * h, H / 2 + h / 2);
    });
    const img = c.getImageData(0, 0, W, H);
    const d = img.data;
    const bg = cfg.pelli.backgroundSrgb;
    const lv = pr.ditherLevels(bg, C, ish.srgb8ToLin);
    for (let p = 0; p < d.length; p += 4) {
      let v = bg;
      if (d[p + 3] > 127) v = rng() < lv.pHi ? lv.hi : lv.lo;
      d[p] = d[p + 1] = d[p + 2] = v; d[p + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    return cv;
  }

  // Pilih huruf yang terlihat (maks. 3). Resolve dengan string huruf ('' = tidak terlihat).
  function askLetters(side) {
    return new Promise(function (resolve) {
      const el = K10.ui.el;
      let value = '';
      const display = el('div', { class: 'answer-display letters' });
      function refresh() { display.textContent = value ? value.split('').join(' ') : '–'; submit.disabled = !value; }
      function finish(v) {
        document.removeEventListener('keydown', onKey);
        K10.ui.answer = null;
        K10.ui.panel(null);
        resolve(v);
      }
      function add(ch) { if (value.length < 3) { value += ch; refresh(); } }
      const keys = el('div', { class: 'keypad letters' });
      cfg.pelli.letters.split('').forEach(function (ch) {
        keys.appendChild(el('button', { type: 'button', class: 'key', text: ch, onclick: function () { add(ch); } }));
      });
      keys.appendChild(el('button', { type: 'button', class: 'key key-wide', text: 'Hapus', onclick: function () { value = value.slice(0, -1); refresh(); } }));
      const none = el('button', { type: 'button', class: 'btn secondary', text: 'Tidak terlihat', onclick: function () { finish(''); } });
      const submit = el('button', { type: 'button', class: 'btn', text: 'Kirim', onclick: function () { finish(value); } });
      const node = el('div', {}, [el('div', { class: 'panel-title', text: 'Huruf yang kamu lihat (urutan bebas)' }), display, keys,
        el('div', { class: 'panel-actions' }, [none, submit])]);
      function onKey(e) {
        const k = (e.key || '').toUpperCase();
        if (k.length === 1 && cfg.pelli.letters.indexOf(k) >= 0) { add(k); e.preventDefault(); }
        else if (e.key === 'Backspace') { value = value.slice(0, -1); refresh(); e.preventDefault(); }
        else if (e.key === 'Enter' && value) { finish(value); e.preventDefault(); }
      }
      document.addEventListener('keydown', onKey);
      K10.ui.answer = finish;
      refresh();
      K10.ui.panel(node, side);
    });
  }

  async function run(ctx, session) {
    const pc = cfg.pelli;
    const triplets = pr.generateTriplets(pc.triplets, pc.letters, ctx.rng);
    const letterPx = K10.geometry.degSizeToPx(pc.letterDeg, ctx.layout);
    await K10.ui.instruct({
      step: 'Mata ' + bs.EYE[ctx.eye].toLowerCase() + ', tes sensitivitas kontras Pelli-Robson',
      title: 'Baca tiga huruf yang makin samar.',
      html: '<ol><li>Tiga huruf akan muncul, makin lama makin pudar. Pilih huruf yang kamu lihat, urutannya bebas, lalu tekan <b>Kirim</b>.</li>' +
        '<li>Boleh menebak kalau ragu. Tes berhenti sendiri saat huruf tidak lagi terbaca.</li>' +
        '<li>Di antara huruf, tatap tanda <b>+</b>. Tekan <kbd>SPASI</kbd> atau ketuk layar <b>kalau melihat titik berkedip</b>.</li></ol>' +
        '<p class="muted">Huruf yang dipakai: ' + pc.letters.split('').join(' ') + '. Mata ' + bs.OTHER[ctx.eye].toLowerCase() + ' tetap ' +
        (session.condition === 'dibuka' ? 'terbuka (uji kelayakan).' : 'ditutup.') + '</p>',
      button: 'Mulai tes kontras', theme: 'pelli'
    });
    K10.ui.show('screen-test');
    K10.ui.procedure('Mata ' + bs.EYE[ctx.eye].toLowerCase(), 'Tes kontras, Pelli-Robson', 'pelli');
    const scheduler = probes.createScheduler(cfg.schedule, ctx.rng);
    const answers = [], events = [];
    const side = ctx.eye === 'right' ? 'right' : 'left';

    for (let i = 0; i < triplets.length; i++) {
      const C = pr.contrastAt(i, pc.stepLog);
      const lc = pr.logContrastAt(i, pc.stepLog);
      K10.ui.progress('Triplet', i + 1, triplets.length, 'kontras ' + lc.toFixed(2).replace('.', ',') + ' logCS');
      K10.ui.hud('Huruf apa saja yang kamu lihat?');
      K10.stage.clear();
      K10.stage.image(renderTriplet(triplets[i], C, letterPx, ctx.rng), ctx.layout.fixX, ctx.layout.fixY);
      K10.bus.emit('pelli:triplet', { index: i, letters: triplets[i], logCS: lc, contrast: C, eye: ctx.eye });
      const t0 = performance.now();
      const ans = await askLetters(side);
      const correct = pr.countCorrect(triplets[i], ans);
      answers.push({ index: i, letters: triplets[i], logCS: lc, contrast: util.round(C, 5), answer: ans, correct: correct,
        rtMs: Math.round(performance.now() - t0) });
      events.push(await bs.runInterlude(ctx, scheduler.next(), 'pelli'));
      if (pr.shouldStop(correct)) break;
    }
    await bs.topUp(ctx, scheduler, events, 'pelli');
    K10.ui.progress('');
    return {
      triplets: answers,
      score: pr.score(answers, pc),
      events: events,
      quality: K10.quality.summarize(events, cfg.quality)
    };
  }

  K10.pelliTest = { run: run, renderTriplet: renderTriplet };
})(window.K10);
