/* Utilitas umum: RNG berbenih, acak urutan, median, clamp.
 * Pola UMD: bisa dipakai di browser (window.K10.util) dan di Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.K10 = root.K10 || {}; root.K10.util = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // mulberry32: RNG kecil dan cepat, cukup untuk mengacak stimulus.
  function makeRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function median(values) {
    const v = values.filter(function (x) { return typeof x === 'number' && isFinite(x); })
      .sort(function (a, b) { return a - b; });
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }

  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }

  function round(x, digits) {
    if (x === null || x === undefined || !isFinite(x)) return null;
    const f = Math.pow(10, digits || 0);
    return Math.round(x * f) / f;
  }

  function uid() {
    const d = new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return 'S' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' +
      pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '-' +
      Math.floor(Math.random() * 1e4).toString().padStart(4, '0');
  }

  return { makeRng: makeRng, shuffle: shuffle, median: median, clamp: clamp, round: round, uid: uid };
});
