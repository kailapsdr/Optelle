/* Ringkasan hasil pemetaan bintik buta (prinsip 1).
 * Sapuan horizontal keluar (dari dekat fiksasi menjauh) -> titik hilang di tepi dalam.
 * Sapuan horizontal masuk (dari jauh mendekat) -> titik hilang di tepi luar.
 * Waktu reaksi menggeser kedua tepi ke arah berlawanan, jadi pusatnya tetap tidak bias. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util'));
  else { root.K10 = root.K10 || {}; root.K10.mapping = factory(root.K10.util); }
})(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  /**
   * @param s {outward:number[]|null[], inward, down, up} posisi (derajat) saat user menekan "hilang"; null = tidak hilang.
   * @param cfg config.mapping
   * @param defaultVertDeg posisi vertikal bawaan bila sapuan vertikal gagal
   */
  function summarizeSweeps(s, cfg, defaultVertDeg) {
    const inner = util.median(s.outward || []);
    const outer = util.median(s.inward || []);
    const out = { ok: false, innerDeg: inner, outerDeg: outer };

    if (inner === null || outer === null) {
      out.reason = 'tidak_hilang';
      return out;
    }
    if (outer <= inner) {
      out.reason = 'tidak_konsisten';
      return out;
    }
    const cx = (inner + outer) / 2;
    const width = outer - inner;
    if (cx < cfg.minCenterDeg || cx > cfg.maxCenterDeg || width < cfg.minWidthDeg || width > cfg.maxWidthDeg) {
      out.reason = 'di_luar_rentang';
      out.xDeg = cx; out.widthDeg = width;
      return out;
    }

    const top = util.median(s.down || []);
    const bottom = util.median(s.up || []);
    let cy = defaultVertDeg, height = null, vertEstimated = true;
    if (top !== null && bottom !== null && top > bottom) {
      const h = top - bottom;
      if (h >= cfg.minHeightDeg && h <= cfg.maxHeightDeg) {
        cy = (top + bottom) / 2; height = h; vertEstimated = false;
      }
    }
    return {
      ok: true, xDeg: cx, yDeg: cy, widthDeg: width, heightDeg: height,
      innerDeg: inner, outerDeg: outer, topDeg: top, bottomDeg: bottom,
      verticalEstimated: vertEstimated
    };
  }

  // Validasi setelah pemetaan: probe di pusat bintik buta tidak boleh terlihat, kontrol harus terlihat.
  function validationPassed(records, cfg) {
    let probes = 0, seen = 0, controls = 0, hits = 0;
    records.forEach(function (r) {
      if (r.type === 'probe') { probes++; if (r.hit) seen++; }
      if (r.type === 'control') { controls++; if (r.hit) hits++; }
    });
    const needHits = Math.max(1, controls - 1);
    return { passed: seen === 0 && hits >= needHits, probes: probes, probesSeen: seen, controls: controls, controlsHit: hits };
  }

  return { summarizeSweeps: summarizeSweeps, validationPassed: validationPassed };
});
