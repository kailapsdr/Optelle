/* Modul tes buta warna metode Ishihara (Peran 2).
 * Pelat dibuat sendiri dengan prinsip pseudoisokromatik; di antara pelat ada jeda fiksasi berisi probe. */
(function (K10) {
  'use strict';
  const cfg = K10.config, ish = K10.ishihara, util = K10.util, probes = K10.probes, bs = K10.blindspot;

  function renderPlate(plate, radiusCss) {
    const dpr = K10.stage.dpr;
    const size = Math.ceil(2 * radiusCss * dpr);
    // Topeng angka
    const m = document.createElement('canvas');
    m.width = m.height = size;
    const mc = m.getContext('2d');
    const txt = String(plate.number);
    let fs = size * 0.56;
    mc.font = 'bold ' + fs + 'px Arial, Helvetica, sans-serif';
    const w = mc.measureText(txt).width;
    if (w > size * 0.62) { fs *= size * 0.62 / w; mc.font = 'bold ' + fs + 'px Arial, Helvetica, sans-serif'; }
    mc.textAlign = 'center'; mc.textBaseline = 'middle';
    mc.lineWidth = fs * 0.035; mc.lineJoin = 'round';
    mc.fillStyle = mc.strokeStyle = '#000';
    mc.fillText(txt, size / 2, size / 2 + fs * 0.04);
    mc.strokeText(txt, size / 2, size / 2 + fs * 0.04);
    const mask = mc.getImageData(0, 0, size, size).data;

    // Titik berwarna
    const cv = document.createElement('canvas');
    cv.width = cv.height = size; cv.cssW = cv.cssH = 2 * radiusCss;
    const c = cv.getContext('2d');
    const rng = util.makeRng(plate.seed);
    const dots = ish.generateDots(rng, { radii: [0.025, 0.02, 0.016, 0.0125, 0.0095], attempts: 16000, gap: 0.003 });
    dots.forEach(function (d) {
      const px = (d.x + 1) / 2 * size, py = (d.y + 1) / 2 * size;
      const ix = util.clamp(Math.floor(px), 0, size - 1), iy = util.clamp(Math.floor(py), 0, size - 1);
      const fig = mask[(iy * size + ix) * 4 + 3] > 127;
      const col = ish.dotColor(plate.type, fig, rng, cfg.ishihara);
      c.fillStyle = 'rgb(' + col[0] + ',' + col[1] + ',' + col[2] + ')';
      c.beginPath(); c.arc(px, py, d.r * size / 2, 0, Math.PI * 2); c.fill();
    });
    return cv;
  }

  // Keypad angka. Resolve dengan string angka ('' = tidak terlihat angka).
  function askNumber(side) {
    return new Promise(function (resolve) {
      const el = K10.ui.el;
      let value = '';
      const display = el('div', { class: 'answer-display', 'aria-live': 'polite' });
      function refresh() { display.textContent = value || '–'; submit.disabled = !value; }
      function finish(v) {
        document.removeEventListener('keydown', onKey);
        K10.ui.answer = null;
        K10.ui.panel(null);
        resolve(v);
      }
      function add(d) { if (value.length < 2) { value += d; refresh(); } }
      const keys = el('div', { class: 'keypad' });
      '1234567890'.split('').forEach(function (d) {
        keys.appendChild(el('button', { type: 'button', class: 'key', text: d, onclick: function () { add(d); } }));
      });
      const del = el('button', { type: 'button', class: 'key key-wide', text: 'Hapus', onclick: function () { value = value.slice(0, -1); refresh(); } });
      keys.appendChild(del);
      const none = el('button', { type: 'button', class: 'btn secondary', text: 'Tidak terlihat angka', onclick: function () { finish(''); } });
      const submit = el('button', { type: 'button', class: 'btn', text: 'Kirim', onclick: function () { finish(value); } });
      const node = el('div', {}, [el('div', { class: 'panel-title', text: 'Angka yang kamu lihat' }), display, keys,
        el('div', { class: 'panel-actions' }, [none, submit])]);
      function onKey(e) {
        if (/^[0-9]$/.test(e.key)) { add(e.key); e.preventDefault(); }
        else if (e.key === 'Backspace') { value = value.slice(0, -1); refresh(); e.preventDefault(); }
        else if (e.key === 'Enter' && value) { finish(value); e.preventDefault(); }
      }
      document.addEventListener('keydown', onKey);
      K10.ui.answer = finish; // dipakai uji otomatis
      refresh();
      K10.ui.panel(node, side);
    });
  }

  async function run(ctx, session) {
    const icfg = cfg.ishihara;
    const plates = ish.buildPlateSet(ctx.rng, icfg);
    await K10.ui.instruct({
      step: 'Mata ' + bs.EYE[ctx.eye].toLowerCase() + ', tes buta warna Ishihara',
      title: 'Baca angka di dalam lingkaran.',
      html: '<ol><li>Lingkaran berisi titik warna akan muncul. Ketik angka yang kamu lihat, lalu tekan <b>Kirim</b>.</li>' +
        '<li>Kalau tidak ada angka, pilih <b>Tidak terlihat angka</b>.</li>' +
        '<li>Setelah tiap jawaban, tatap tanda <b>+</b>. Tekan <kbd>SPASI</kbd> atau ketuk layar <b>kalau melihat titik berkedip</b>.</li></ol>' +
        '<p class="muted">Mata ' + bs.OTHER[ctx.eye].toLowerCase() + ' tetap ' + (session.condition === 'dibuka' ? 'terbuka (uji kelayakan).' : 'ditutup.') + '</p>',
      button: 'Mulai tes warna', theme: 'ishihara'
    });
    K10.ui.show('screen-test');
    K10.ui.procedure('Mata ' + bs.EYE[ctx.eye].toLowerCase(), 'Tes buta warna, Ishihara', 'ishihara');
    const scheduler = probes.createScheduler(cfg.schedule, ctx.rng);
    const answers = [], events = [];
    const side = ctx.eye === 'right' ? 'right' : 'left';

    for (let i = 0; i < plates.length; i++) {
      const plate = plates[i];
      K10.ui.progress('Pelat', i + 1, plates.length);
      K10.ui.hud('Angka berapa yang kamu lihat?');
      const img = renderPlate(plate, ctx.plateRadiusPx);
      K10.stage.clear();
      K10.stage.image(img, ctx.layout.fixX, ctx.layout.fixY);
      K10.bus.emit('ishihara:plate', { index: i, type: plate.type, number: plate.number, eye: ctx.eye });
      const t0 = performance.now();
      const ans = await askNumber(side);
      answers.push({ index: i, type: plate.type, number: plate.number, answer: ans,
        correct: ish.isCorrect(plate, ans), rtMs: Math.round(performance.now() - t0) });
      events.push(await bs.runInterlude(ctx, scheduler.next(), 'ishihara'));
    }
    await bs.topUp(ctx, scheduler, events, 'ishihara');
    K10.ui.progress('');
    return {
      plates: answers,
      score: ish.score(answers, icfg),
      events: events,
      quality: K10.quality.summarize(events, cfg.quality)
    };
  }

  K10.ishiharaTest = { run: run, renderPlate: renderPlate };
})(window.K10);
