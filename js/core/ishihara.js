/* Tes buta warna metode Ishihara: pelat pseudoisokromatik buatan sendiri.
 * Warna angka dan latar diambil dari satu garis kebingungan (confusion line) di diagram CIE xy,
 * jadi orang dengan defek pada sumbu itu melihat keduanya sama. Luminans tiap titik diacak
 * supaya angka tidak bisa dibaca dari terang-gelap. Asumsi: layar mendekati sRGB. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util'));
  else { root.K10 = root.K10 || {}; root.K10.ishihara = factory(root.K10.util); }
})(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  // Titik kopunktal tiap jenis dikromasi (CIE 1931 xy)
  const COPUNCTAL = { protan: [0.747, 0.253], deutan: [1.40, -0.40], tritan: [0.171, 0.0] };
  const CENTER = { protan: [0.40, 0.42], deutan: [0.40, 0.42], tritan: [0.31, 0.33] };
  const M = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]];

  function linToSrgb8(c) {
    c = util.clamp(c, 0, 1);
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.round(s * 255);
  }
  function srgb8ToLin(v) {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }
  function xyYToLinear(x, y, Y) {
    const X = x * Y / y, Z = (1 - x - y) * Y / y;
    return M.map(function (r) { return r[0] * X + r[1] * Y + r[2] * Z; });
  }
  function inGamut(lin) { return lin.every(function (v) { return v >= -1e-6 && v <= 1 + 1e-6; }); }
  function xyYToSrgb8(x, y, Y) { return xyYToLinear(x, y, Y).map(linToSrgb8); }

  function lineDir(type) {
    const p = COPUNCTAL[type], c = CENTER[type];
    const u = [c[0] - p[0], c[1] - p[1]];
    const n = Math.hypot(u[0], u[1]);
    return [u[0] / n, u[1] / n];
  }

  /** Warna satu titik. type: 'demo'|'protan'|'deutan'|'tritan'. Mengembalikan [r,g,b] 0..255. */
  function dotColor(type, isFigure, rng, cfg) {
    const Y0 = cfg.Yrange[0], Y1 = cfg.Yrange[1];
    if (type === 'demo') {
      // Pelat demo: angka dibedakan oleh luminans dan warna, terbaca oleh semua orang.
      if (isFigure) return xyYToSrgb8(0.50 + (rng() - 0.5) * 0.02, 0.40, 0.08 + rng() * 0.04);
      return xyYToSrgb8(0.36 + (rng() - 0.5) * 0.02, 0.42, 0.32 + rng() * 0.08);
    }
    const c = CENTER[type], u = lineDir(type);
    const side = isFigure ? -1 : 1; // figur ke arah kopunktal (lebih merah/biru), latar menjauh
    const t = side * cfg.delta + (rng() * 2 - 1) * cfg.jitter;
    const Y = Y0 + rng() * (Y1 - Y0);
    return xyYToSrgb8(c[0] + t * u[0], c[1] + t * u[1], Y);
  }

  /** Susunan titik acak dalam lingkaran berjari-jari 1 (koordinat ternormalisasi). */
  function generateDots(rng, opts) {
    const o = opts || {};
    const radii = o.radii || [0.034, 0.028, 0.023, 0.018, 0.014];
    const attempts = o.attempts || 9000;
    const gap = o.gap === undefined ? 0.004 : o.gap;
    const cell = 0.07;
    const grid = new Map();
    const dots = [];
    function key(i, j) { return i + ',' + j; }
    function fits(x, y, r) {
      if (Math.hypot(x, y) + r > 1) return false;
      const ci = Math.floor(x / cell), cj = Math.floor(y / cell);
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
        const list = grid.get(key(i, j));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const d = list[k];
          if (Math.hypot(d.x - x, d.y - y) < d.r + r + gap) return false;
        }
      }
      return true;
    }
    radii.forEach(function (r, ri) {
      const n = Math.floor(attempts / radii.length) * (ri + 1);
      for (let a = 0; a < n; a++) {
        const ang = rng() * Math.PI * 2, rad = Math.sqrt(rng()) * (1 - r);
        const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
        const rr = r * (0.85 + rng() * 0.3);
        if (fits(x, y, rr)) {
          const d = { x: x, y: y, r: rr };
          dots.push(d);
          const k = key(Math.floor(x / cell), Math.floor(y / cell));
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(d);
        }
      }
    });
    return dots;
  }

  /** Daftar pelat untuk satu mata: 1 demo + protan + deutan + tritan (diacak, demo selalu pertama). */
  function buildPlateSet(rng, cfg) {
    const pool = util.shuffle(cfg.numbers, rng);
    const plates = [];
    ['protan', 'deutan', 'tritan'].forEach(function (type) {
      for (let i = 0; i < cfg.perType[type]; i++) plates.push({ type: type, number: pool.pop() });
    });
    const shuffled = util.shuffle(plates, rng);
    shuffled.unshift({ type: 'demo', number: cfg.demoNumber });
    return shuffled.map(function (p, i) {
      return { index: i, type: p.type, number: p.number, seed: Math.floor(rng() * 1e9) };
    });
  }

  function isCorrect(plate, answer) {
    if (answer === null || answer === undefined || answer === '') return false;
    return String(parseInt(answer, 10)) === String(plate.number);
  }

  function score(records, cfg) {
    const s = { demoCorrect: null, protan: [0, 0], deutan: [0, 0], tritan: [0, 0] };
    records.forEach(function (r) {
      const ok = isCorrect(r, r.answer);
      if (r.type === 'demo') s.demoCorrect = ok;
      else { s[r.type][1]++; if (ok) s[r.type][0]++; }
    });
    const rgCorrect = s.protan[0] + s.deutan[0];
    const rgTotal = s.protan[1] + s.deutan[1];
    const rgMin = Math.round(cfg.rgNormalMin * rgTotal / (cfg.perType.protan + cfg.perType.deutan));
    const tMin = Math.round(cfg.tritanNormalMin * s.tritan[1] / cfg.perType.tritan);
    const notes = [];
    let rgIndication = null, tritanIndication = null;
    if (s.demoCorrect === false) {
      notes.push('Pelat demo salah dibaca. Hasil warna tidak bisa ditafsirkan (cek perhatian, ketajaman penglihatan, atau cara menjawab).');
    } else {
      rgIndication = rgTotal ? rgCorrect < rgMin : null;
      tritanIndication = s.tritan[1] ? s.tritan[0] < tMin : null;
      notes.push(rgIndication ? 'Ada indikasi defisiensi merah-hijau.' : 'Tidak ada indikasi defisiensi merah-hijau.');
      notes.push(tritanIndication ? 'Ada indikasi defisiensi biru-kuning (tritan).' : 'Tidak ada indikasi defisiensi biru-kuning.');
      if (rgIndication || tritanIndication) notes.push('Ini skrining, bukan diagnosis. Perlu konfirmasi pemeriksaan klinis (anomaloskop).');
    }
    return {
      demoCorrect: s.demoCorrect, rgCorrect: rgCorrect, rgTotal: rgTotal,
      protanCorrect: s.protan[0], protanTotal: s.protan[1],
      deutanCorrect: s.deutan[0], deutanTotal: s.deutan[1],
      tritanCorrect: s.tritan[0], tritanTotal: s.tritan[1],
      rgIndication: rgIndication, tritanIndication: tritanIndication, notes: notes
    };
  }

  return {
    COPUNCTAL: COPUNCTAL, CENTER: CENTER, xyYToLinear: xyYToLinear, xyYToSrgb8: xyYToSrgb8, inGamut: inGamut,
    linToSrgb8: linToSrgb8, srgb8ToLin: srgb8ToLin, lineDir: lineDir,
    dotColor: dotColor, generateDots: generateDots, buildPlateSet: buildPlateSet, isCorrect: isCorrect, score: score
  };
});
