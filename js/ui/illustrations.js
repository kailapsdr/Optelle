/* Ilustrasi fungsional: menjelaskan apa yang harus dilakukan user di tiap tahap.
 * Pelat di beranda dan instruksi digambar dengan generator pelat aplikasi sendiri. */
(function (K10) {
  'use strict';

  function plateCanvas(plate, radius) {
    const c = K10.ishiharaTest.renderPlate(plate, radius);
    c.style.width = c.style.height = (radius * 2) + 'px';
    return c;
  }
  function replaceWithPlate(id, plate, radius) {
    const old = document.getElementById(id);
    if (!old) return;
    const c = plateCanvas(plate, radius);
    c.id = old.id; c.className = old.className;
    old.replaceWith(c);
  }

  const SVG = {
    eye: function (otherCovered) {
      return '<svg viewBox="0 0 340 240" role="img" aria-label="Satu mata dibuka, mata lain ' + (otherCovered ? 'ditutup telapak tangan' : 'tetap terbuka') + '">' +
        '<g class="il-eye"><ellipse cx="100" cy="108" rx="58" ry="34" class="il-sclera"/><circle cx="100" cy="108" r="22" class="il-iris"/><circle cx="100" cy="108" r="9" class="il-pupil"/><circle cx="107" cy="101" r="4" fill="#fff"/></g>' +
        (otherCovered
          ? '<g><ellipse cx="240" cy="108" rx="58" ry="34" class="il-sclera"/><path d="M186 154 C180 110 186 70 204 56 C214 48 222 60 222 74 L224 44 C226 30 244 30 246 44 L248 40 C250 26 268 26 270 40 L272 50 C274 38 292 38 292 54 L292 150 C292 176 270 190 240 190 C210 190 190 176 186 154 Z" class="il-hand"/></g>'
          : '<g class="il-eye"><ellipse cx="240" cy="108" rx="58" ry="34" class="il-sclera"/><circle cx="240" cy="108" r="22" class="il-iris"/><circle cx="240" cy="108" r="9" class="il-pupil"/><circle cx="247" cy="101" r="4" fill="#fff"/></g>') +
        '<text x="100" y="214" text-anchor="middle" class="il-cap">diuji</text>' +
        '<text x="240" y="214" text-anchor="middle" class="il-cap">' + (otherCovered ? 'ditutup' : 'tetap terbuka') + '</text></svg>';
    },
    map: function () {
      return '<svg viewBox="0 0 340 220" role="img" aria-label="Titik bergerak menuju bintik buta">' +
        '<path d="M30 110h28M44 96v28" class="il-fix"/>' +
        '<ellipse cx="252" cy="118" rx="44" ry="60" class="il-blind"/>' +
        '<circle cx="120" cy="110" r="9" class="il-dot" opacity=".25"/><circle cx="160" cy="110" r="9" class="il-dot" opacity=".5"/><circle cx="200" cy="110" r="9" class="il-dot"/>' +
        '<path d="M214 110 h22" class="il-arrow"/><path d="M230 104 l8 6 l-8 6" class="il-arrow"/>' +
        '</svg>';
    },
    check: function () {
      return '<svg viewBox="0 0 340 220" role="img" aria-label="Probe di bintik buta dan titik kontrol">' +
        '<path d="M30 110h28M44 96v28" class="il-fix"/>' +
        '<ellipse cx="252" cy="118" rx="44" ry="60" class="il-blind"/>' +
        '<circle cx="252" cy="118" r="10" class="il-probe"/><circle cx="252" cy="118" r="20" class="il-ring"/>' +
        '<circle cx="160" cy="118" r="10" class="il-ctrl"/>' +
        '</svg>';
    },
    pelli: function () {
      const rows = [['C', 'H', 'N', '#111'], ['R', 'Z', 'V', '#6f6f6f'], ['K', 'D', 'S', '#b5b5b5'], ['O', 'H', 'R', '#d8d3c3']];
      let h = '<svg viewBox="0 0 300 300" role="img" aria-label="Huruf yang makin pudar"><rect x="20" y="20" width="260" height="260" rx="14" fill="#fff"/>';
      rows.forEach(function (r, i) {
        for (let k = 0; k < 3; k++) h += '<text x="' + (80 + k * 70) + '" y="' + (84 + i * 58) + '" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="40" fill="' + r[3] + '">' + r[k] + '</text>';
      });
      return h + '</svg>';
    }
  };

  /** Isi panel ilustrasi di layar instruksi sesuai tahap. */
  // Baris di bawah ilustrasi: tombol atau aksi yang harus dilakukan pada tahap ini
  const FOOT = {
    map: '<span class="keycap">Spasi</span><span>saat titik <b>hilang</b></span>',
    check: '<span class="keycap">Spasi</span><span>kalau titik <b>terlihat</b></span>',
    ishihara: '<span>Ketik angka yang terlihat, lalu <b>Kirim</b></span>',
    pelli: '<span>Pilih huruf yang terlihat, lalu <b>Kirim</b></span>'
  };
  function instruct(theme) {
    const box = document.getElementById('instruct-art');
    if (!box) return;
    const t = theme || 'eye';
    box.className = 'instruct-art t-' + t;
    box.innerHTML = '';
    const art = document.createElement('div');
    art.className = 'art-main';
    if (t === 'ishihara') art.appendChild(plateCanvas({ type: 'demo', number: 12, seed: 314 }, 120));
    else art.innerHTML = t === 'eye-open' ? SVG.eye(false) : (SVG[t] || SVG.eye)(true);
    box.appendChild(art);
    if (FOOT[t]) {
      const f = document.createElement('div');
      f.className = 'art-foot';
      f.innerHTML = FOOT[t];
      box.appendChild(f);
    }
  }

  K10.bus.on('ready', function () {
    replaceWithPlate('art-plate', { type: 'protan', number: 74, seed: 77 }, 134);
    replaceWithPlate('art-plate-2', { type: 'tritan', number: 6, seed: 51 }, 60);
  });

  K10.illus = { instruct: instruct, plateCanvas: plateCanvas };
})(window.K10);
