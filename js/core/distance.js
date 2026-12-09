/* Estimasi jarak dari lebar wajah di kamera dan status jarak (ideal / terlalu dekat / terlalu jauh).
 * Prinsip: lebar wajah di gambar berbanding terbalik dengan jarak (kamera lubang jarum),
 * jadi jarak = k / lebar, dengan k dikunci saat user duduk di jarak kalibrasi. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util'));
  else { root.K10 = root.K10 || {}; root.K10.distance = factory(root.K10.util); }
})(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  const STATUS = { IDEAL: 'ideal', NEAR: 'dekat', FAR: 'jauh', NOFACE: 'wajah_hilang' };
  const RAD = Math.PI / 180;

  /** Rentang ideal dari jarak kalibrasi dan toleransi relatif (mis. 0,10 = ±10%). */
  function idealRange(refCm, tol) {
    return { min: util.round(refCm * (1 - tol), 1), max: util.round(refCm * (1 + tol), 1) };
  }

  /**
   * Rentang jarak di mana probe (dipasang untuk jarak refCm) masih jatuh di dalam bintik buta.
   * marginDeg = setengah lebar bintik buta dikurangi jari-jari probe.
   */
  function blindSpotSafeRange(refCm, eccDeg, marginDeg) {
    const x = refCm * Math.tan(eccDeg * RAD);
    return {
      min: util.round(x / Math.tan((eccDeg + marginDeg) * RAD), 1),
      max: util.round(x / Math.tan((eccDeg - marginDeg) * RAD), 1)
    };
  }

  function createEstimator(cfg) {
    const c = cfg;
    let k = null, refCm = null, status = STATUS.NOFACE, lastSeen = -Infinity;
    const hist = [];

    function calibrate(widths, distanceCm) {
      const w = util.median(widths);
      if (!w) return false;
      k = w * distanceCm; refCm = distanceCm; hist.length = 0;
      return true;
    }

    function classify(d) {
      const lo = refCm * (1 - c.tolerance), hi = refCm * (1 + c.tolerance);
      const h = refCm * c.hysteresis;
      // histeresis: keluar dari "ideal" di batas, kembali ke "ideal" sedikit di dalam batas
      if (status === STATUS.NEAR) return d < lo + h ? STATUS.NEAR : (d > hi ? STATUS.FAR : STATUS.IDEAL);
      if (status === STATUS.FAR) return d > hi - h ? STATUS.FAR : (d < lo ? STATUS.NEAR : STATUS.IDEAL);
      return d < lo ? STATUS.NEAR : d > hi ? STATUS.FAR : STATUS.IDEAL;
    }

    /** widthNorm: lebar wajah / lebar frame (null = wajah tidak terdeteksi). tMs: waktu sampel. */
    function update(widthNorm, tMs) {
      if (widthNorm) {
        lastSeen = tMs;
        hist.push(widthNorm);
        if (hist.length > c.smoothFrames) hist.shift();
      } else if (tMs - lastSeen > c.faceLostMs) {
        hist.length = 0;
        status = STATUS.NOFACE;
        return { distanceCm: null, status: status, widthNorm: null };
      }
      const w = util.median(hist);
      if (!w || k === null) return { distanceCm: null, status: k === null ? 'belum_dikunci' : status, widthNorm: w };
      const d = k / w;
      status = classify(d);
      return { distanceCm: util.round(d, 1), status: status, widthNorm: w };
    }

    return {
      calibrate: calibrate, update: update,
      isCalibrated: function () { return k !== null; },
      reference: function () { return { k: k, refCm: refCm }; },
      estimate: function (widthNorm) { return k === null || !widthNorm ? null : k / widthNorm; },
      reset: function () { k = null; refCm = null; hist.length = 0; status = STATUS.NOFACE; }
    };
  }

  /** Ringkasan sampel jarak selama satu blok tes. */
  function summarize(samples) {
    const n = samples.length;
    const cnt = { ideal: 0, dekat: 0, jauh: 0, wajah_hilang: 0 };
    const ds = [];
    let events = 0, prev = null;
    samples.forEach(function (s) {
      if (cnt[s.status] !== undefined) cnt[s.status]++;
      if (s.distanceCm !== null && s.distanceCm !== undefined) ds.push(s.distanceCm);
      const out = s.status === STATUS.NEAR || s.status === STATUS.FAR;
      if (out && prev !== s.status) events++;
      prev = s.status;
    });
    function pct(x) { return n ? util.round(x / n * 100, 1) : null; }
    const mean = ds.length ? ds.reduce(function (a, b) { return a + b; }, 0) / ds.length : null;
    return {
      samples: n,
      pctIdeal: pct(cnt.ideal), pctNear: pct(cnt.dekat), pctFar: pct(cnt.jauh), pctNoFace: pct(cnt.wajah_hilang),
      outOfRangeEvents: events,
      meanCm: util.round(mean, 1),
      minCm: ds.length ? util.round(Math.min.apply(null, ds), 1) : null,
      maxCm: ds.length ? util.round(Math.max.apply(null, ds), 1) : null
    };
  }

  return { STATUS: STATUS, idealRange: idealRange, blindSpotSafeRange: blindSpotSafeRange, createEstimator: createEstimator, summarize: summarize };
});
