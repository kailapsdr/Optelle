/* Jadwal probe acak dan klasifikasi respons (prinsip 2, 3, 4).
 * Tiap jeda fiksasi berisi satu kejadian: probe (di bintik buta), kontrol (di lapang normal), atau kosong. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util'));
  else { root.K10 = root.K10 || {}; root.K10.probes = factory(root.K10.util); }
})(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  function createScheduler(cfg, rng) {
    let bag = [];
    const counts = { probe: 0, control: 0, blank: 0 };

    function next() {
      if (!bag.length) bag = util.shuffle(cfg.bag, rng);
      const t = bag.pop();
      counts[t]++;
      return t;
    }
    // Setelah item tes habis, tambah jeda sampai jumlah minimum probe dan kontrol terpenuhi.
    function nextTopUp() {
      const needP = counts.probe < cfg.minProbes;
      const needC = counts.control < cfg.minControls;
      if (!needP && !needC) return null;
      const t = needP && (!needC || rng() < 0.5) ? 'probe' : 'control';
      counts[t]++;
      return t;
    }
    return { next: next, nextTopUp: nextTopUp, counts: counts };
  }

  // Durasi jeda dan saat probe muncul, keduanya acak supaya user tidak bisa menebak.
  function planInterlude(icfg, pcfg, rng, speed) {
    const k = speed || 1;
    const duration = (icfg.minMs + rng() * (icfg.maxMs - icfg.minMs)) * k;
    const window = pcfg.responseWindowMs * Math.max(k, 0.4);
    const onsetMin = icfg.onsetMinMs * k;
    const onsetMax = Math.max(onsetMin, duration - window);
    const onset = onsetMin + rng() * (onsetMax - onsetMin);
    return { durationMs: Math.max(duration, onset + window), onsetMs: onset, windowMs: window };
  }

  /**
   * @param type 'probe'|'control'|'blank'
   * @param presses waktu tekan (ms sejak jeda mulai)
   * @return {hit:boolean, falseAlarm:boolean, rtMs:number|null}
   */
  function classify(type, plan, presses, minRtMs) {
    let hit = false, rt = null, fa = false;
    presses.forEach(function (t) {
      const dt = t - plan.onsetMs;
      const inWindow = type !== 'blank' && dt >= minRtMs && dt <= plan.windowMs;
      if (inWindow && !hit) { hit = true; rt = dt; }
      else if (!inWindow) fa = true;
    });
    return { hit: hit, falseAlarm: fa, rtMs: rt };
  }

  function pickControlOffset(offsets, rng) { return offsets[Math.floor(rng() * offsets.length)]; }

  return { createScheduler: createScheduler, planInterlude: planInterlude, classify: classify, pickControlOffset: pickControlOffset };
});
