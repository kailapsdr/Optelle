// Uji unit logika inti. Jalankan: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const util = require('../js/core/util');
const cfg = require('../js/core/config');
const geo = require('../js/core/geometry');
const mapping = require('../js/core/mapping');
const probes = require('../js/core/probes');
const quality = require('../js/core/quality');
const ish = require('../js/core/ishihara');
const pelli = require('../js/core/pelli');

test('geometri: x = d * tan 15,5 sesuai paper (9,2 cm @33 cm, 11,1 cm @40 cm)', () => {
  assert.equal(util.round(geo.blindSpotOffsetMm(330) / 10, 1), 9.2);
  assert.equal(util.round(geo.blindSpotOffsetMm(400) / 10, 1), 11.1);
  assert.equal(util.round(geo.estimateDistanceMm(geo.blindSpotOffsetMm(400)), 6), 400);
});

test('geometri: bintik buta mata kanan di kanan fiksasi, mata kiri di kiri', () => {
  const base = { widthPx: 1500, heightPx: 900, pxPerMm: 4, distMm: 400, plateRadiusPx: 140, marginPx: 20 };
  const r = geo.computeLayout(Object.assign({ eye: 'right' }, base));
  const l = geo.computeLayout(Object.assign({ eye: 'left' }, base));
  assert.ok(r.predictedBs.x > r.fixX);
  assert.ok(l.predictedBs.x < l.fixX);
  assert.ok(r.predictedBs.y > r.fixY, 'pusat bintik buta sedikit di bawah fiksasi');
  const back = geo.fromScreen(r, r.predictedBs.x, r.predictedBs.y);
  assert.ok(Math.abs(back.xDeg - 15.5) < 1e-9 && Math.abs(back.yDeg + 1.5) < 1e-9);
  assert.ok(r.fits && l.fits);
});

test('geometri: layar sempit ditandai tidak muat', () => {
  const r = geo.computeLayout({ eye: 'right', widthPx: 500, heightPx: 800, pxPerMm: 4, distMm: 400, plateRadiusPx: 100, marginPx: 10 });
  assert.equal(r.fits, false);
});

test('pemetaan: pusat dari rata-rata tepi dalam dan luar', () => {
  const s = mapping.summarizeSweeps({ outward: [13, 13.4], inward: [18, 17.6], down: [1.5], up: [-4.5] }, cfg.mapping, -1.5);
  assert.equal(s.ok, true);
  assert.ok(Math.abs(s.xDeg - 15.5) < 1e-9);
  assert.ok(Math.abs(s.yDeg + 1.5) < 1e-9);
  assert.equal(s.verticalEstimated, false);
});

test('pemetaan: gagal bila titik tidak pernah hilang (mata sebelah terbuka)', () => {
  const s = mapping.summarizeSweeps({ outward: [null, null], inward: [null, null] }, cfg.mapping, -1.5);
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'tidak_hilang');
});

test('pemetaan: vertikal gagal memakai posisi bawaan', () => {
  const s = mapping.summarizeSweeps({ outward: [13], inward: [18], down: [null], up: [null] }, cfg.mapping, -1.5);
  assert.equal(s.ok, true);
  assert.equal(s.yDeg, -1.5);
  assert.equal(s.verticalEstimated, true);
});

test('validasi pemetaan: probe terlihat -> gagal', () => {
  const ok = mapping.validationPassed([{ type: 'probe', hit: false }, { type: 'control', hit: true }, { type: 'control', hit: true }], cfg.mapping);
  const bad = mapping.validationPassed([{ type: 'probe', hit: true }, { type: 'control', hit: true }], cfg.mapping);
  assert.equal(ok.passed, true);
  assert.equal(bad.passed, false);
});

test('jadwal probe: top-up memenuhi minimum probe dan kontrol', () => {
  const rng = util.makeRng(7);
  const s = probes.createScheduler(cfg.schedule, rng);
  s.next(); s.next();
  let t; let guard = 0;
  while ((t = s.nextTopUp()) && guard++ < 50) { /* isi */ }
  assert.ok(s.counts.probe >= cfg.schedule.minProbes);
  assert.ok(s.counts.control >= cfg.schedule.minControls);
});

test('jeda: onset acak, jendela respons muat di dalam durasi', () => {
  const rng = util.makeRng(3);
  for (let i = 0; i < 200; i++) {
    const p = probes.planInterlude(cfg.interlude, cfg.probe, rng, 1);
    assert.ok(p.onsetMs >= cfg.interlude.onsetMinMs);
    assert.ok(p.onsetMs + p.windowMs <= p.durationMs + 1e-9);
  }
});

test('klasifikasi respons: tepat waktu = hit, di luar jendela = false alarm', () => {
  const plan = { onsetMs: 1000, windowMs: 1300, durationMs: 2500 };
  assert.deepEqual(probes.classify('probe', plan, [1400], 120), { hit: true, falseAlarm: false, rtMs: 400 });
  assert.equal(probes.classify('probe', plan, [500], 120).falseAlarm, true);
  assert.equal(probes.classify('probe', plan, [1050], 120).hit, false, 'terlalu cepat = tebakan');
  assert.equal(probes.classify('blank', plan, [1400], 120).falseAlarm, true);
  assert.deepEqual(probes.classify('control', plan, [], 120), { hit: false, falseAlarm: false, rtMs: null });
});

function recs(pShown, pSeen, cShown, cHit, fa) {
  const r = [];
  for (let i = 0; i < pShown; i++) r.push({ type: 'probe', hit: i < pSeen, falseAlarm: false });
  for (let i = 0; i < cShown; i++) r.push({ type: 'control', hit: i < cHit, falseAlarm: false });
  for (let i = 0; i < (fa || 0); i++) r.push({ type: 'blank', hit: false, falseAlarm: true });
  return r;
}

test('indeks kualitas: tiga hasil sesuai framework K10', () => {
  assert.equal(quality.summarize(recs(6, 0, 5, 5), cfg.quality).status, 'VALID');
  assert.equal(quality.summarize(recs(6, 4, 5, 5), cfg.quality).status, 'TIDAK VALID');
  assert.equal(quality.summarize(recs(6, 0, 5, 1), cfg.quality).status, 'MERAGUKAN');
  assert.equal(quality.summarize(recs(6, 1, 5, 5), cfg.quality).status, 'MERAGUKAN');
  assert.equal(quality.summarize(recs(6, 0, 5, 5, 3), cfg.quality).status, 'MERAGUKAN');
  assert.equal(quality.summarize(recs(6, 0, 5, 5), cfg.quality).index, 1);
  assert.equal(quality.worst(['VALID', 'TIDAK VALID', 'MERAGUKAN']), 'TIDAK VALID');
});

test('Ishihara: semua warna pelat ada di gamut sRGB', () => {
  ['protan', 'deutan', 'tritan'].forEach((type) => {
    const c = ish.CENTER[type], u = ish.lineDir(type);
    [-1, 1].forEach((side) => {
      [cfg.ishihara.Yrange[0], cfg.ishihara.Yrange[1]].forEach((Y) => {
        const t = side * (cfg.ishihara.delta + cfg.ishihara.jitter);
        assert.ok(ish.inGamut(ish.xyYToLinear(c[0] + t * u[0], c[1] + t * u[1], Y)), type + ' ' + side + ' ' + Y);
      });
    });
  });
});

test('Ishihara: figur dan latar ada di garis kebingungan yang sama', () => {
  const rng = util.makeRng(11);
  const p = ish.COPUNCTAL.protan, c = ish.CENTER.protan;
  const slope = (c[1] - p[1]) / (c[0] - p[0]);
  // titik pada garis memenuhi (y - p.y) = slope * (x - p.x)
  const u = ish.lineDir('protan');
  [-0.07, 0.07].forEach((t) => {
    const x = c[0] + t * u[0], y = c[1] + t * u[1];
    assert.ok(Math.abs((y - p[1]) - slope * (x - p[0])) < 1e-12);
  });
  const col = ish.dotColor('protan', true, rng, cfg.ishihara);
  assert.equal(col.length, 3);
});

test('Ishihara: set pelat 1 demo + 9 pelat, angka tidak berulang, skor benar', () => {
  const plates = ish.buildPlateSet(util.makeRng(5), cfg.ishihara);
  assert.equal(plates.length, 10);
  assert.equal(plates[0].type, 'demo');
  const nums = plates.slice(1).map((p) => p.number);
  assert.equal(new Set(nums).size, nums.length);
  const allRight = plates.map((p) => Object.assign({}, p, { answer: String(p.number) }));
  const s = ish.score(allRight, cfg.ishihara);
  assert.equal(s.rgCorrect, 6); assert.equal(s.tritanCorrect, 3);
  assert.equal(s.rgIndication, false); assert.equal(s.tritanIndication, false);
  const rgBlind = plates.map((p) => Object.assign({}, p, { answer: p.type === 'protan' || p.type === 'deutan' ? '' : String(p.number) }));
  assert.equal(ish.score(rgBlind, cfg.ishihara).rgIndication, true);
});

test('Ishihara: titik tidak saling tumpang tindih dan ada di dalam lingkaran', () => {
  const dots = ish.generateDots(util.makeRng(9), { attempts: 3000 });
  assert.ok(dots.length > 300);
  dots.forEach((d) => assert.ok(Math.hypot(d.x, d.y) + d.r <= 1 + 1e-9));
  for (let i = 0; i < 200; i++) for (let j = i + 1; j < 200; j++) {
    const a = dots[i], b = dots[j];
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r);
  }
});

test('Pelli-Robson: kontras dan skor', () => {
  assert.equal(pelli.logContrastAt(15, 0.15), 2.25);
  assert.ok(Math.abs(pelli.contrastAt(1, 0.15) - Math.pow(10, -0.15)) < 1e-12);
  assert.equal(pelli.countCorrect('CDH', 'HDZ'), 2);
  assert.equal(pelli.countCorrect('CDH', 'CCC'), 1);
  const all = Array.from({ length: 16 }, (_, i) => ({ index: i, correct: 3 }));
  assert.equal(pelli.score(all, cfg.pelli).logCS, 2.25);
  const some = [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 1].map((c, i) => ({ index: i, correct: c }));
  const sc = pelli.score(some, cfg.pelli);
  assert.equal(sc.lettersCorrect, 36);
  assert.equal(sc.logCS, 1.65);
  assert.equal(sc.logCSTriplet, 1.65);
  const trip = pelli.generateTriplets(16, cfg.pelli.letters, util.makeRng(2));
  trip.forEach((t) => assert.equal(new Set(t).size, 3));
});

test('Pelli-Robson: dithering menghasilkan rata-rata luminans yang tepat', () => {
  [0, 0.15, 1.05, 1.95, 2.25].forEach((lc) => {
    const C = Math.pow(10, -lc);
    const d = pelli.ditherLevels(235, C, ish.srgb8ToLin);
    const mean = (1 - d.pHi) * ish.srgb8ToLin(d.lo) + d.pHi * ish.srgb8ToLin(d.hi);
    const achieved = (d.bgLin - mean) / d.bgLin;
    assert.ok(Math.abs(achieved - C) / C < 0.01, 'logCS ' + lc + ': ' + achieved + ' vs ' + C);
  });
});

// ---------------- Pemantauan jarak kamera (opsional) ----------------
const dist = require('../js/core/distance');
const fd = require('../js/vision/face-detector');

test('jarak: rentang ideal ±10% dan rentang aman bintik buta', () => {
  assert.deepEqual(dist.idealRange(40, 0.10), { min: 36, max: 44 });
  const safe = dist.blindSpotSafeRange(40, 15.5, 2.25);
  assert.equal(safe.min, 34.7); assert.equal(safe.max, 47.1);
  assert.ok(safe.min < 36 && safe.max > 44, 'rentang ideal ada di dalam rentang aman probe');
});

test('jarak: estimasi berbanding terbalik dengan lebar wajah', () => {
  const e = dist.createEstimator(cfg.camera);
  assert.equal(e.update(0.3, 0).status, 'belum_dikunci');
  assert.ok(e.calibrate([0.30, 0.31, 0.29], 40));
  let r;
  for (let i = 0; i < 6; i++) r = e.update(0.30, 100 * i);
  assert.equal(r.distanceCm, 40); assert.equal(r.status, 'ideal');
  for (let i = 0; i < 6; i++) r = e.update(0.36, 1000 + 100 * i); // wajah 20% lebih besar = lebih dekat
  assert.equal(r.distanceCm, 33.3); assert.equal(r.status, 'dekat');
  for (let i = 0; i < 6; i++) r = e.update(0.25, 2000 + 100 * i);
  assert.equal(r.distanceCm, 48); assert.equal(r.status, 'jauh');
});

test('jarak: histeresis mencegah status berkedip di batas', () => {
  const e = dist.createEstimator(Object.assign({}, cfg.camera, { smoothFrames: 1 }));
  e.calibrate([0.3], 40);
  assert.equal(e.update(0.3 * 40 / 44.5, 0).status, 'jauh');   // 44,5 cm
  assert.equal(e.update(0.3 * 40 / 43.6, 100).status, 'jauh');  // masih di zona histeresis
  assert.equal(e.update(0.3 * 40 / 42.5, 200).status, 'ideal'); // jelas kembali ke dalam
});

test('jarak: wajah hilang setelah batas waktu', () => {
  const e = dist.createEstimator(cfg.camera);
  e.calibrate([0.3], 40);
  e.update(0.3, 0);
  assert.notEqual(e.update(null, 300).status, 'wajah_hilang');
  assert.equal(e.update(null, 1000).status, 'wajah_hilang');
});

test('jarak: ringkasan per blok', () => {
  const s = dist.summarize([
    { distanceCm: 40, status: 'ideal' }, { distanceCm: 33, status: 'dekat' }, { distanceCm: 32, status: 'dekat' },
    { distanceCm: 40, status: 'ideal' }, { distanceCm: null, status: 'wajah_hilang' }]);
  assert.equal(s.samples, 5); assert.equal(s.pctIdeal, 40); assert.equal(s.pctNear, 40); assert.equal(s.pctNoFace, 20);
  assert.equal(s.outOfRangeEvents, 1); assert.equal(s.minCm, 32); assert.equal(s.maxCm, 40);
});

test('detektor wajah: citra integral, kode LBP, dan tidak ada wajah di citra polos', () => {
  const w = 64, h = 48, g = new Uint8Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = (i % w) * 3;
  const ii = fd.integral(g, w, h);
  let sum = 0; for (let i = 0; i < g.length; i++) sum += g[i];
  assert.equal(ii[(h + 1) * (w + 1) - 1], sum);
  const code = fd.lbpCode(ii, w + 1, 0, 0, 0);
  assert.ok(code >= 0 && code <= 255);
  assert.equal(fd.detect(new Uint8Array(320 * 240).fill(128), 320, 240).length, 0);
  const merged = fd.group([{ x: 10, y: 10, w: 50, h: 50 }, { x: 12, y: 11, w: 52, h: 52 }, { x: 11, y: 9, w: 49, h: 49 }, { x: 200, y: 100, w: 40, h: 40 }], 3);
  assert.equal(merged.length, 1); assert.equal(merged[0].n, 3);
});
