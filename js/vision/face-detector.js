/* Deteksi wajah ringan di browser: kaskade MB-LBP (Multi-Block Local Binary Pattern), metode Viola-Jones.
 * Jalan murni di JavaScript tanpa pustaka luar, cukup cepat untuk 10 frame/detik pada gambar 320x240.
 * Hanya mengembalikan kotak wajah (angka). Piksel gambar tidak disimpan. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lbp-cascade-data'));
  else { root.K10 = root.K10 || {}; root.K10.faceDetector = factory(root.K10.lbpCascadeData); }
})(typeof self !== 'undefined' ? self : this, function (cascade) {
  'use strict';

  const WIN = cascade.width; // 24
  // Ratakan data kaskade ke array bertipe supaya evaluasi cepat.
  const stages = cascade.stages.map(function (s) {
    const n = s[1].length;
    const feat = new Int32Array(n), sub = new Int32Array(n * 8), leaf = new Float64Array(n * 2);
    s[1].forEach(function (w, i) {
      feat[i] = w[0];
      for (let k = 0; k < 8; k++) sub[i * 8 + k] = w[1][k] | 0;
      leaf[i * 2] = w[2][0]; leaf[i * 2 + 1] = w[2][1];
    });
    return { thr: s[0], n: n, feat: feat, sub: sub, leaf: leaf };
  });
  const feats = cascade.features;

  function toGray(rgba, w, h) {
    const g = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < g.length; i++, p += 4) {
      g[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    }
    return g;
  }

  // Citra integral berukuran (w+1) x (h+1)
  function integral(gray, w, h) {
    const W = w + 1, ii = new Int32Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += gray[y * w + x];
        ii[(y + 1) * W + x + 1] = ii[y * W + x + 1] + row;
      }
    }
    return ii;
  }

  // Perkecil citra dengan rata-rata area (pakai citra integral asli), hasilnya citra abu-abu baru.
  function areaResize(ii, w, h, sw, sh) {
    const W = w + 1, out = new Uint8Array(sw * sh);
    const fx = w / sw, fy = h / sh;
    for (let y = 0; y < sh; y++) {
      const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
      for (let x = 0; x < sw; x++) {
        const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
        const s = ii[y1 * W + x1] - ii[y0 * W + x1] - ii[y1 * W + x0] + ii[y0 * W + x0];
        out[y * sw + x] = s / ((x1 - x0) * (y1 - y0));
      }
    }
    return out;
  }

  // Offset 16 titik sudut (grid 4x4) tiap fitur, relatif terhadap pojok jendela, untuk lebar integral W.
  function featureOffsets(W) {
    const off = new Int32Array(feats.length * 16);
    feats.forEach(function (f, i) {
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        off[i * 16 + r * 4 + c] = (f[1] + r * f[3]) * W + f[0] + c * f[2];
      }
    });
    return off;
  }

  // Kode LBP 8-bit dari 3x3 blok (urutan bit sama dengan OpenCV).
  function lbpAt(ii, base, off, o) {
    const p0 = ii[base + off[o]], p1 = ii[base + off[o + 1]], p2 = ii[base + off[o + 2]], p3 = ii[base + off[o + 3]],
      p4 = ii[base + off[o + 4]], p5 = ii[base + off[o + 5]], p6 = ii[base + off[o + 6]], p7 = ii[base + off[o + 7]],
      p8 = ii[base + off[o + 8]], p9 = ii[base + off[o + 9]], p10 = ii[base + off[o + 10]], p11 = ii[base + off[o + 11]],
      p12 = ii[base + off[o + 12]], p13 = ii[base + off[o + 13]], p14 = ii[base + off[o + 14]], p15 = ii[base + off[o + 15]];
    const cv = p5 - p6 - p9 + p10;
    return ((p0 - p1 - p4 + p5) >= cv ? 128 : 0) | ((p1 - p2 - p5 + p6) >= cv ? 64 : 0) |
      ((p2 - p3 - p6 + p7) >= cv ? 32 : 0) | ((p6 - p7 - p10 + p11) >= cv ? 16 : 0) |
      ((p10 - p11 - p14 + p15) >= cv ? 8 : 0) | ((p9 - p10 - p13 + p14) >= cv ? 4 : 0) |
      ((p8 - p9 - p12 + p13) >= cv ? 2 : 0) | ((p4 - p5 - p8 + p9) >= cv ? 1 : 0);
  }

  function evalWindow(ii, base, off) {
    for (let s = 0; s < stages.length; s++) {
      const st = stages[s];
      let sum = 0;
      for (let i = 0; i < st.n; i++) {
        const code = lbpAt(ii, base, off, st.feat[i] * 16);
        const bit = st.sub[i * 8 + (code >> 5)] & (1 << (code & 31));
        sum += bit ? st.leaf[i * 2] : st.leaf[i * 2 + 1];
      }
      if (sum < st.thr) return false;
    }
    return true;
  }

  // Versi sederhana untuk uji: kode LBP satu fitur di posisi (x, y).
  function lbpCode(ii, W, x, y, fi) { return lbpAt(ii, y * W + x, featureOffsets(W), fi * 16); }

  /** Semua jendela yang lolos kaskade, dalam koordinat citra asli. */
  function detectRaw(gray, w, h, o) {
    const opts = o || {};
    const sf = opts.scaleFactor || 1.06;
    let minSize = opts.minSize || 40, maxSize = Math.min(opts.maxSize || 1e9, w, h);
    const roi = opts.roi || null; // {x,y,w,h} pencarian dibatasi (pelacakan)
    const ii0 = integral(gray, w, h);
    const hits = [];
    for (let s = minSize / WIN; WIN * s <= maxSize; s *= sf) {
      const sw = Math.floor(w / s), sh = Math.floor(h / s);
      if (sw < WIN || sh < WIN) break;
      const small = areaResize(ii0, w, h, sw, sh);
      const ii = integral(small, sw, sh), W = sw + 1, off = featureOffsets(W);
      const step = s < 2 ? 2 : 1;
      let x0 = 0, y0 = 0, x1 = sw - WIN, y1 = sh - WIN;
      if (roi) {
        x0 = Math.max(0, Math.floor(roi.x / s)); y0 = Math.max(0, Math.floor(roi.y / s));
        x1 = Math.min(sw - WIN, Math.ceil((roi.x + roi.w) / s) - WIN);
        y1 = Math.min(sh - WIN, Math.ceil((roi.y + roi.h) / s) - WIN);
      }
      for (let y = y0; y <= y1; y += step) {
        for (let x = x0; x <= x1; x += step) {
          if (evalWindow(ii, y * W + x, off)) hits.push({ x: x * s, y: y * s, w: WIN * s, h: WIN * s });
        }
      }
    }
    return hits;
  }

  /** Gabungkan kotak yang mirip (seperti groupRectangles OpenCV). Kelompok dengan anggota < minNeighbors dibuang. */
  function group(rects, minNeighbors, eps) {
    const e = eps === undefined ? 0.2 : eps;
    const labels = new Array(rects.length).fill(-1);
    let nl = 0;
    function similar(a, b) {
      const d = e * (Math.min(a.w, b.w) + Math.min(a.h, b.h)) * 0.5;
      return Math.abs(a.x - b.x) <= d && Math.abs(a.y - b.y) <= d &&
        Math.abs(a.x + a.w - b.x - b.w) <= d && Math.abs(a.y + a.h - b.y - b.h) <= d;
    }
    for (let i = 0; i < rects.length; i++) {
      if (labels[i] >= 0) continue;
      labels[i] = nl;
      const queue = [i];
      while (queue.length) {
        const k = queue.pop();
        for (let j = 0; j < rects.length; j++) {
          if (labels[j] < 0 && similar(rects[k], rects[j])) { labels[j] = nl; queue.push(j); }
        }
      }
      nl++;
    }
    const acc = [];
    for (let l = 0; l < nl; l++) acc.push({ x: 0, y: 0, w: 0, h: 0, n: 0 });
    rects.forEach(function (r, i) { const a = acc[labels[i]]; a.x += r.x; a.y += r.y; a.w += r.w; a.h += r.h; a.n++; });
    const out = acc.filter(function (a) { return a.n >= minNeighbors; }).map(function (a) {
      return { x: a.x / a.n, y: a.y / a.n, w: a.w / a.n, h: a.h / a.n, n: a.n };
    });
    // buang kotak kecil yang berada di dalam kotak lain yang lebih kuat
    return out.filter(function (a) {
      return !out.some(function (b) {
        return b !== a && b.n >= a.n && a.x >= b.x - 0.1 * b.w && a.y >= b.y - 0.1 * b.h &&
          a.x + a.w <= b.x + 1.1 * b.w && a.y + a.h <= b.y + 1.1 * b.h;
      });
    }).sort(function (a, b) { return b.w * b.n - a.w * a.n; });
  }

  function detect(gray, w, h, opts) {
    const o = opts || {};
    return group(detectRaw(gray, w, h, o), o.minNeighbors || 3);
  }

  return { toGray: toGray, integral: integral, areaResize: areaResize, lbpCode: lbpCode, detectRaw: detectRaw, group: group, detect: detect, WIN: WIN };
});
