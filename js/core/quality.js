/* Indeks kualitas data (prinsip 6): disimpan bersama skor tes, seperti fixation-loss rate di perimetri. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util'));
  else { root.K10 = root.K10 || {}; root.K10.quality = factory(root.K10.util); }
})(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  const STATUS = { VALID: 'VALID', DOUBT: 'MERAGUKAN', INVALID: 'TIDAK VALID', NODATA: 'DATA KURANG' };
  const RANK = { 'VALID': 0, 'DATA KURANG': 1, 'MERAGUKAN': 1, 'TIDAK VALID': 2 };

  function summarize(records, qcfg) {
    let ps = 0, pSeen = 0, cs = 0, cHit = 0, blanks = 0, fa = 0;
    records.forEach(function (r) {
      if (r.type === 'probe') { ps++; if (r.hit) pSeen++; }
      else if (r.type === 'control') { cs++; if (r.hit) cHit++; }
      else blanks++;
      if (r.falseAlarm) fa++;
    });
    const probeRate = ps ? pSeen / ps : null;
    const ctrlRate = cs ? cHit / cs : null;
    const index = probeRate === null || ctrlRate === null ? null : (1 - probeRate) * ctrlRate;

    const reasons = [];
    let status = STATUS.VALID;
    if (!ps || !cs) {
      status = STATUS.NODATA;
      reasons.push('Jumlah probe atau titik kontrol belum cukup.');
    } else {
      if (probeRate >= qcfg.invalidProbeRate) {
        status = STATUS.INVALID;
        reasons.push('Probe di bintik buta terlihat ' + pSeen + ' dari ' + ps +
          ' kali: mata sebelah kemungkinan terbuka, pandangan bergeser, atau jarak berubah.');
      } else if (pSeen > 0) {
        status = STATUS.DOUBT;
        reasons.push('Probe di bintik buta terlihat ' + pSeen + ' dari ' + ps + ' kali.');
      }
      if (ctrlRate < qcfg.minControlHitRate) {
        if (status === STATUS.VALID) status = STATUS.DOUBT;
        reasons.push('Titik kontrol hanya diklik ' + cHit + ' dari ' + cs +
          ' kali: user mungkin tidak memperhatikan, jadi probe yang tidak diklik belum tentu benar-benar tidak terlihat.');
      }
      if (fa > qcfg.maxFalseAlarms) {
        if (status === STATUS.VALID) status = STATUS.DOUBT;
        reasons.push('Ada ' + fa + ' jeda dengan klik tanpa stimulus.');
      }
    }
    if (status === STATUS.VALID) reasons.push('Probe tidak terlihat dan titik kontrol diklik. Mata sebelah tertutup dan pandangan stabil.');

    return {
      probesShown: ps, probesSeen: pSeen, controlsShown: cs, controlsHit: cHit,
      blanks: blanks, falseAlarms: fa,
      probeSeenRate: util.round(probeRate, 3), controlHitRate: util.round(ctrlRate, 3),
      index: util.round(index, 3), status: status, reasons: reasons
    };
  }

  function worst(statuses) {
    let w = STATUS.VALID;
    statuses.forEach(function (s) { if (s && RANK[s] > RANK[w]) w = s; });
    return w;
  }

  return { STATUS: STATUS, summarize: summarize, worst: worst };
});
