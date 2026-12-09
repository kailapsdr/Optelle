/* Tes sensitivitas kontras metode Pelli-Robson.
 * 16 triplet huruf Sloan, kontras turun 0,15 log unit tiap triplet (logCS 0,00 sampai 2,25).
 * Skor huruf per huruf: logCS = 0,05 x huruf benar - 0,15. Tes berhenti bila triplet hanya benar <= 1 huruf. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util'));
  else { root.K10 = root.K10 || {}; root.K10.pelli = factory(root.K10.util); }
})(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  function generateTriplets(n, letters, rng) {
    const out = [];
    let prev = '';
    for (let i = 0; i < n; i++) {
      let t;
      do { t = util.shuffle(letters.split(''), rng).slice(0, 3).join(''); } while (t === prev);
      out.push(t); prev = t;
    }
    return out;
  }

  function logContrastAt(i, step) { return util.round(i * step, 2); } // nilai logCS triplet ke-i
  function contrastAt(i, step) { return Math.pow(10, -i * step); }   // kontras Weber

  // Hitung huruf benar tanpa memperhatikan urutan (setiap huruf hanya dihitung sekali).
  function countCorrect(shown, answer) {
    const pool = (shown || '').toUpperCase().split('');
    let n = 0;
    (answer || '').toUpperCase().split('').forEach(function (ch) {
      const k = pool.indexOf(ch);
      if (k >= 0) { n++; pool.splice(k, 1); }
    });
    return n;
  }

  function shouldStop(correct) { return correct <= 1; }

  function score(records, cfg) {
    let total = 0, lastPass = null;
    records.forEach(function (r) {
      total += r.correct;
      if (r.correct >= 2) lastPass = r.index;
    });
    const letterScore = Math.max(0, util.round(0.05 * total - 0.15, 2));
    const tripletScore = lastPass === null ? 0 : util.round(lastPass * cfg.stepLog, 2);
    let note;
    if (letterScore >= cfg.normalMinLogCS) note = 'Sensitivitas kontras dalam rentang normal dewasa (≥ ' + cfg.normalMinLogCS.toFixed(2).replace('.', ',') + ' logCS).';
    else if (letterScore >= cfg.reducedBelowLogCS) note = 'Sensitivitas kontras sedikit di bawah batas normal.';
    else note = 'Sensitivitas kontras menurun (< ' + cfg.reducedBelowLogCS.toFixed(2).replace('.', ',') + ' logCS). Perlu pemeriksaan klinis.';
    return { lettersCorrect: total, logCS: letterScore, logCSTriplet: tripletScore, tripletsShown: records.length, note: note };
  }

  /**
   * Level abu-abu untuk huruf dengan kontras Weber C di atas latar bgSrgb (0..255).
   * Layar 8-bit tidak punya cukup tingkat abu-abu untuk kontras sangat rendah, jadi
   * tiap piksel huruf memilih acak antara dua level terdekat (dithering) supaya rata-ratanya tepat.
   */
  function ditherLevels(bgSrgb, C, srgb8ToLin) {
    const bgLin = srgb8ToLin(bgSrgb);
    const target = bgLin * (1 - C);
    // cari dua level sRGB yang mengapit target
    let lo = 0;
    for (let v = 0; v <= bgSrgb; v++) { if (srgb8ToLin(v) <= target) lo = v; }
    const hi = Math.min(lo + 1, bgSrgb);
    const linLo = srgb8ToLin(lo), linHi = srgb8ToLin(hi);
    const pHi = hi === lo ? 0 : util.clamp((target - linLo) / (linHi - linLo), 0, 1);
    return { lo: lo, hi: hi, pHi: pHi, targetLin: target, bgLin: bgLin };
  }

  return {
    generateTriplets: generateTriplets, logContrastAt: logContrastAt, contrastAt: contrastAt,
    countCorrect: countCorrect, shouldStop: shouldStop, score: score, ditherLevels: ditherLevels
  };
});
