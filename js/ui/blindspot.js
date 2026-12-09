/* Modul bintik buta (Peran 4): tata letak per mata, pemetaan bintik buta + validasi/pemetaan ulang,
 * dan jeda fiksasi berisi probe acak / titik kontrol / kosong yang dipakai kedua tes. */
(function (K10) {
  'use strict';
  const cfg = K10.config, geo = K10.geometry, util = K10.util, mapping = K10.mapping, probes = K10.probes;

  /** Konteks satu mata: tata letak layar + lokasi bintik buta yang dipakai probe. */
  function createContext(eye, calib, session) {
    K10.stage.resize();
    const distMm = calib.distanceCm * 10;
    const tmp = { distMm: distMm, pxPerMm: calib.pxPerMm };
    const plateR = geo.degSizeToPx(cfg.ishihara.plateDiameterDeg / 2, tmp);
    const layout = geo.computeLayout({
      eye: eye, widthPx: K10.stage.w, heightPx: K10.stage.h, pxPerMm: calib.pxPerMm, distMm: distMm,
      plateRadiusPx: plateR, marginPx: 12, eccDeg: cfg.blindSpot.eccDeg, vertDeg: cfg.blindSpot.vertDeg
    });
    const ctx = {
      eye: eye, layout: layout, calib: calib, rng: session.rng, speed: session.speed,
      plateRadiusPx: plateR,
      probeDiamPx: geo.degSizeToPx(cfg.probe.diameterDeg, layout),
      fixSizePx: Math.max(14, geo.degSizeToPx(0.8, layout))
    };
    setBlindSpot(ctx, cfg.blindSpot.eccDeg, cfg.blindSpot.vertDeg);
    return ctx;
  }

  function setBlindSpot(ctx, xDeg, yDeg) {
    ctx.bsDeg = { xDeg: xDeg, yDeg: yDeg };
    ctx.bsPx = geo.toScreen(ctx.layout, xDeg, yDeg);
  }

  function drawFix(ctx) {
    K10.stage.clear();
    K10.stage.fixation(ctx.layout.fixX, ctx.layout.fixY, ctx.fixSizePx);
  }

  function controlPosition(ctx) {
    const pad = ctx.probeDiamPx;
    const valid = cfg.controlOffsetsDeg.map(function (o) {
      return { off: o, p: geo.toScreen(ctx.layout, ctx.bsDeg.xDeg + o.dx, ctx.bsDeg.yDeg + o.dy) };
    }).filter(function (c) { return geo.inScreen(ctx.layout, c.p, pad); });
    if (valid.length) return valid[Math.floor(ctx.rng() * valid.length)].p;
    // cadangan: sisi nasal 8 derajat (dilihat oleh mata yang diuji)
    return geo.toScreen(ctx.layout, -8, 0);
  }

  /**
   * Satu jeda fiksasi. type: 'probe' | 'control' | 'blank'.
   * Probe muncul di bintik buta mata yang diuji; kontrol identik tapi di lapang pandang normal.
   */
  async function runInterlude(ctx, type, label) {
    const plan = probes.planInterlude(cfg.interlude, cfg.probe, ctx.rng, ctx.speed);
    const pos = type === 'probe' ? ctx.bsPx : type === 'control' ? controlPosition(ctx) : null;
    const showMs = Math.max(cfg.probe.durationMs * Math.min(1, ctx.speed * 1.5), 50);
    const presses = [];
    let t0 = null, shown = false;
    K10.ui.hud('Tatap tanda +. Tekan SPASI atau ketuk layar kalau melihat titik berkedip.');
    drawFix(ctx);
    K10.input.capture(function (t) { if (t0 !== null) presses.push(t - t0); });
    await K10.animate(function (now) {
      if (t0 === null) t0 = now;
      const el = now - t0;
      if (el >= plan.durationMs) return true;
      const on = pos && el >= plan.onsetMs && el < plan.onsetMs + showMs;
      if (on !== shown) {
        shown = on;
        drawFix(ctx);
        if (on) K10.stage.dot(pos.x, pos.y, ctx.probeDiamPx, cfg.probe.color);
        const d = pos ? geo.fromScreen(ctx.layout, pos.x, pos.y) : null;
        K10.bus.emit('stim', { type: type, on: on, xDeg: d && d.xDeg, yDeg: d && d.yDeg, eye: ctx.eye });
      }
      return undefined;
    });
    K10.input.release();
    const c = probes.classify(type, plan, presses, cfg.probe.minRtMs);
    const deg = pos ? geo.fromScreen(ctx.layout, pos.x, pos.y) : null;
    return {
      type: type, label: label || '', hit: c.hit, falseAlarm: c.falseAlarm, rtMs: c.rtMs === null ? null : Math.round(c.rtMs),
      onsetMs: Math.round(plan.onsetMs), durationMs: Math.round(plan.durationMs), presses: presses.map(Math.round),
      xDeg: deg ? util.round(deg.xDeg, 2) : null, yDeg: deg ? util.round(deg.yDeg, 2) : null, t: Date.now()
    };
  }

  /** Satu sapuan titik bergerak. Mengembalikan posisi (derajat) saat user menekan "hilang", atau null. */
  async function sweep(ctx, kind, cx, cy, outerDeg) {
    const mc = cfg.mapping;
    const speed = mc.sweepSpeedDegPerSec / ctx.speed;
    let from, to;
    if (kind === 'out') { from = mc.innerStartDeg; to = outerDeg; }
    else if (kind === 'in') { from = outerDeg; to = mc.innerStartDeg; }
    else if (kind === 'down') { from = cy + mc.vertRangeDeg; to = cy - mc.vertRangeDeg; }
    else { from = cy - mc.vertRangeDeg; to = cy + mc.vertRangeDeg; }
    const dir = to > from ? 1 : -1;
    const durMs = Math.abs(to - from) / speed * 1000;
    const horizontal = kind === 'out' || kind === 'in';
    let t0 = null, pressedAt = null;
    const minRt = mc.minRtMs * Math.max(ctx.speed, 0.3);
    K10.input.capture(function (t) { if (t0 !== null && pressedAt === null && t - t0 >= minRt) pressedAt = t; });
    K10.bus.emit('sweep:start', { kind: kind, eye: ctx.eye });
    const result = await K10.animate(function (now) {
      if (t0 === null) t0 = now;
      if (pressedAt !== null) return { deg: from + dir * speed * (pressedAt - t0) / 1000 };
      const el = now - t0;
      if (el >= durMs) return { deg: null };
      const v = from + dir * speed * el / 1000;
      const xDeg = horizontal ? v : cx, yDeg = horizontal ? cy : v;
      const p = geo.toScreen(ctx.layout, xDeg, yDeg);
      drawFix(ctx);
      K10.stage.dot(p.x, p.y, ctx.probeDiamPx, cfg.probe.color);
      K10.bus.emit('sweep:pos', { kind: kind, xDeg: xDeg, yDeg: yDeg, eye: ctx.eye });
      return undefined;
    });
    K10.input.release();
    drawFix(ctx);
    K10.bus.emit('sweep:end', { kind: kind, deg: result.deg });
    return result.deg === null ? null : util.round(result.deg, 2);
  }

  const EYE = { right: 'KANAN', left: 'KIRI' };
  const OTHER = { right: 'KIRI', left: 'KANAN' };

  /** Pemetaan bintik buta + validasi, dengan pemetaan ulang bila gagal (prinsip 1). */
  async function runMapping(ctx, session) {
    const mc = cfg.mapping;
    const outerDeg = Math.min(mc.outerStartDeg, ctx.layout.maxEccDeg - cfg.probe.diameterDeg);
    const attempts = [];
    let success = null;

    for (let a = 1; a <= mc.maxAttempts; a++) {
      await K10.ui.instruct({
        step: 'Mata ' + EYE[ctx.eye].toLowerCase() + ', pemetaan bintik buta' + (a > 1 ? ', percobaan ' + a : ''),
        title: a === 1 ? 'Cari bintik buta mata ' + EYE[ctx.eye].toLowerCase() + '.' : 'Petakan ulang.',
        html: (a > 1 ? '<p class="note warn">' + K10.ui.escape(attempts[a - 2].message) + '</p>' : '') +
          '<ol><li>Tatap tanda <b>+</b> terus, jangan melirik.</li>' +
          '<li>Titik hitam akan bergerak pelan, menjauh atau mendekati tanda +.</li>' +
          '<li>Tekan <kbd>SPASI</kbd> atau ketuk layar <b>begitu titik itu HILANG</b>.</li>' +
          '<li>Kalau titik tidak pernah hilang, biarkan saja sampai selesai.</li></ol>',
        button: 'Mulai pemetaan', theme: 'map'
      });
      K10.ui.show('screen-test');
      K10.ui.panel(null);
      K10.ui.procedure('Mata ' + EYE[ctx.eye].toLowerCase(), 'Pemetaan bintik buta' + (a > 1 ? ', percobaan ' + a : ''), 'map');
      drawFix(ctx);
      await K10.sleep(mc.pauseMs * ctx.speed);

      const s = { outward: [], inward: [], down: [], up: [] };
      const hKinds = ['out', 'in', 'out', 'in'];
      for (let i = 0; i < hKinds.length; i++) {
        K10.ui.hud('Tatap tanda +. Tekan SPASI saat titik HILANG.');
        K10.ui.progress('Sapuan', i + 1, 6);
        const v = await sweep(ctx, hKinds[i], 0, cfg.blindSpot.vertDeg, outerDeg);
        (hKinds[i] === 'out' ? s.outward : s.inward).push(v);
        await K10.sleep(mc.pauseMs * ctx.speed);
      }
      let summary = mapping.summarizeSweeps(s, mc, cfg.blindSpot.vertDeg);
      if (summary.ok) {
        const vKinds = ['down', 'up'];
        for (let i = 0; i < vKinds.length; i++) {
          K10.ui.progress('Sapuan', i + 5, 6);
          const v = await sweep(ctx, vKinds[i], summary.xDeg, cfg.blindSpot.vertDeg, outerDeg);
          (vKinds[i] === 'down' ? s.down : s.up).push(v);
          await K10.sleep(mc.pauseMs * ctx.speed);
        }
        summary = mapping.summarizeSweeps(s, mc, cfg.blindSpot.vertDeg);
      }
      const attempt = { attempt: a, sweeps: s, summary: summary };
      attempts.push(attempt);
      if (!summary.ok) {
        attempt.message = summary.reason === 'tidak_hilang'
          ? 'Titik tidak pernah dilaporkan hilang. Pastikan mata ' + OTHER[ctx.eye].toLowerCase() + ' tertutup rapat, kepala diam, dan tatapan tetap di tanda +.'
          : 'Hasil sapuan tidak konsisten. Coba tekan SPASI tepat saat titik hilang, dan jangan melirik ke titik.';
        continue;
      }

      // Validasi: probe di pusat hasil pemetaan tidak boleh terlihat, kontrol harus terlihat.
      setBlindSpot(ctx, summary.xDeg, summary.yDeg);
      await K10.ui.instruct({
        step: 'Mata ' + EYE[ctx.eye].toLowerCase() + ', cek hasil pemetaan',
        title: 'Sekarang aturannya terbalik.',
        html: '<ol><li>Tatap tanda <b>+</b> terus. Sesekali titik akan <b>berkedip</b> di sekitar layar.</li>' +
          '<li>Tekan <kbd>SPASI</kbd> atau ketuk layar <b>kalau kamu melihat titik</b>.</li>' +
          '<li>Kalau tidak melihat apa pun, diam saja.</li></ol>',
        button: 'Mulai', theme: 'check'
      });
      K10.ui.show('screen-test');
      K10.ui.panel(null);
      K10.ui.procedure('Mata ' + EYE[ctx.eye].toLowerCase(), 'Cek hasil pemetaan', 'map');
      const types = util.shuffle(
        Array(mc.validProbes).fill('probe').concat(Array(mc.validControls).fill('control')), ctx.rng);
      const recs = [];
      for (let i = 0; i < types.length; i++) {
        K10.ui.progress('Cek hasil pemetaan', i + 1, types.length);
        recs.push(await runInterlude(ctx, types[i], 'validasi'));
      }
      const v = mapping.validationPassed(recs, mc);
      attempt.validation = v; attempt.records = recs;
      if (v.passed) { success = attempt; break; }
      attempt.message = v.probesSeen > 0
        ? 'Titik di lokasi bintik buta masih terlihat. Mungkin mata ' + OTHER[ctx.eye].toLowerCase() + ' terbuka atau tatapan bergeser.'
        : 'Beberapa titik kontrol terlewat. Perhatikan seluruh layar sambil tetap menatap tanda +.';
    }

    let status, used;
    if (success) { status = 'berhasil'; used = success.summary; }
    else {
      const lastOk = attempts.slice().reverse().find(function (a) { return a.summary.ok; });
      if (lastOk) { status = 'gagal_validasi'; used = lastOk.summary; }
      else { status = 'tidak_ditemukan'; used = null; }
    }
    if (used) setBlindSpot(ctx, used.xDeg, used.yDeg);
    else setBlindSpot(ctx, cfg.blindSpot.eccDeg, cfg.blindSpot.vertDeg);

    const distCm = ctx.calib.distanceCm;
    const estCm = used ? distCm * Math.tan(used.xDeg * Math.PI / 180) / Math.tan(cfg.blindSpot.eccDeg * Math.PI / 180) : null;
    const result = {
      status: status,
      attempts: attempts.length,
      xDeg: util.round(ctx.bsDeg.xDeg, 2), yDeg: util.round(ctx.bsDeg.yDeg, 2),
      widthDeg: used ? util.round(used.widthDeg, 2) : null,
      heightDeg: used && used.heightDeg ? util.round(used.heightDeg, 2) : null,
      verticalEstimated: used ? used.verticalEstimated : true,
      estDistanceCm: util.round(estCm, 1),
      distanceWarning: estCm !== null && Math.abs(estCm - distCm) / distCm > cfg.calibration.distanceWarnRatio,
      px: { x: Math.round(ctx.bsPx.x), y: Math.round(ctx.bsPx.y) },
      fixPx: { x: Math.round(ctx.layout.fixX), y: Math.round(ctx.layout.fixY) },
      detail: attempts.map(function (a) {
        return { attempt: a.attempt, sweeps: a.sweeps, summary: a.summary, validation: a.validation || null, records: a.records || [] };
      })
    };
    K10.bus.emit('mapping:done', result);
    return result;
  }

  /** Jalankan jeda tambahan sampai minimum probe & kontrol terpenuhi. */
  async function topUp(ctx, scheduler, records, label) {
    let t, guard = 0;
    while ((t = scheduler.nextTopUp()) && guard++ < 30) {
      K10.ui.progress('Cek tambahan');
      records.push(await runInterlude(ctx, t, label));
    }
  }

  K10.blindspot = {
    createContext: createContext, runMapping: runMapping, runInterlude: runInterlude,
    topUp: topUp, drawFix: drawFix, EYE: EYE, OTHER: OTHER
  };
})(window.K10);
