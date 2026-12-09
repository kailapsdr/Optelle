/* Parameter aplikasi. Semua angka yang perlu disetel saat uji kelayakan ada di sini.
 * Dasar angka: SLR K10 (Tabel 9, enam prinsip desain) dan rujukannya. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.K10 = root.K10 || {}; root.K10.config = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return {
    // Bintik buta kira-kira 15,5 derajat temporal dari fovea (Rohrschneider 2004),
    // pusat vertikalnya sedikit di bawah garis horizontal.
    blindSpot: { eccDeg: 15.5, vertDeg: -1.5 },

    // Kalibrasi layar
    calibration: {
      cardWidthMm: 85.6, cardHeightMm: 53.98, // kartu ukuran ISO/IEC 7810 ID-1 (KTP, kartu ATM)
      rulerLinePx: 400,
      defaultDistanceCm: 40, // jarak yang dipakai banyak studi warna/kontras (SLR: 40 cm)
      minDistanceCm: 25, maxDistanceCm: 80,
      // Selisih jarak estimasi (dari bintik buta) vs jarak isian yang dianggap perlu diperingatkan
      distanceWarnRatio: 0.2
    },

    // Probe dan titik kontrol harus identik, hanya beda lokasi (prinsip 4).
    probe: {
      diameterDeg: 1.0,
      color: '#111111',
      durationMs: 200,
      responseWindowMs: 1300,
      minRtMs: 120 // respons lebih cepat dari ini dianggap tebakan
    },
    // Lokasi titik kontrol, relatif terhadap pusat bintik buta (derajat).
    // dx positif = menjauhi titik fiksasi (arah temporal), dy positif = ke atas.
    controlOffsetsDeg: [
      { dx: -6, dy: 0 },
      { dx: 0, dy: 8 },
      { dx: 0, dy: -8 }
    ],

    // Jeda fiksasi di antara item tes. Probe hanya muncul di sini (saat user menatap +).
    interlude: { minMs: 2000, maxMs: 3000, onsetMinMs: 700 },

    // Jadwal acak: kantong berisi jenis kejadian, diambil acak lalu diisi ulang (prinsip 2).
    schedule: {
      bag: ['probe', 'probe', 'control', 'control', 'blank'],
      minProbes: 5,
      minControls: 4
    },

    // Pemetaan bintik buta per user (prinsip 1)
    mapping: {
      sweepSpeedDegPerSec: 2.5,
      innerStartDeg: 8,
      outerStartDeg: 22,
      vertRangeDeg: 7,
      minRtMs: 250,
      pauseMs: 800,
      validProbes: 3,
      validControls: 3,
      maxAttempts: 2,
      // batas wajar hasil pemetaan
      minCenterDeg: 10, maxCenterDeg: 21,
      minWidthDeg: 1, maxWidthDeg: 12,
      minHeightDeg: 1, maxHeightDeg: 14
    },

    // Aturan indeks kualitas data (prinsip 6). Setel ulang setelah uji kelayakan.
    quality: {
      invalidProbeRate: 0.25,  // >= 25% probe terlihat -> TIDAK VALID
      minControlHitRate: 0.75, // < 75% kontrol diklik -> MERAGUKAN
      maxFalseAlarms: 2        // > 2 jeda dengan klik tanpa stimulus -> MERAGUKAN
    },

    ishihara: {
      plateDiameterDeg: 10,
      demoNumber: 12,
      numbers: [2, 3, 5, 6, 7, 8, 9, 15, 16, 26, 29, 42, 45, 57, 73, 74],
      perType: { protan: 3, deutan: 3, tritan: 3 },
      delta: 0.06,    // jarak kromatisitas figur vs latar di sepanjang garis kebingungan (xy)
      jitter: 0.012,
      Yrange: [0.18, 0.30], // derau luminans supaya angka tidak bisa dibaca dari terang-gelap
      rgNormalMin: 5,  // dari 6 pelat merah-hijau
      tritanNormalMin: 2 // dari 3 pelat biru-kuning
    },

    pelli: {
      letters: 'CDHKNORSVZ', // huruf Sloan
      letterDeg: 2.8,         // ukuran huruf Pelli-Robson asli (~2,8 derajat)
      triplets: 16,
      stepLog: 0.15,
      backgroundSrgb: 235,
      normalMinLogCS: 1.65,
      reducedBelowLogCS: 1.5
    },

    // Pemantauan jarak dengan kamera (OPSIONAL, bawaan mati). Kamera hanya mengukur lebar wajah;
    // tidak ada gambar atau video yang direkam atau disimpan.
    camera: {
      frameWidth: 320,      // frame diperkecil ke lebar ini sebelum deteksi
      intervalMs: 100,      // ~10 pengukuran per detik
      // Toleransi ±10% dari jarak kalibrasi. Dasar: probe yang dipasang untuk 40 cm masih jatuh
      // di bintik buta (setengah lebar 2,75° - jari-jari probe 0,5°) pada sekitar 34,7-47 cm,
      // jadi ±10% (36-44 cm) aman di dalam rentang itu.
      tolerance: 0.10,
      hysteresis: 0.02,     // cegah status berkedip di batas rentang
      smoothFrames: 5,      // median 5 pengukuran terakhir
      faceLostMs: 800,      // wajah dianggap hilang setelah 0,8 detik tidak terdeteksi
      lockMs: 1500,         // lama pengambilan sampel saat mengunci jarak
      minLockSamples: 6,
      minFaceFrac: 0.12,    // wajah minimal 12% lebar frame
      fullSearchEvery: 15,  // pencarian penuh tiap 15 frame, selebihnya pelacakan di sekitar wajah
      trackMargin: 0.6,
      trackScale: [0.65, 1.5],
      blindSpotMarginDeg: 2.25
    },

    testBackground: '#ebebeb'
  };
});
