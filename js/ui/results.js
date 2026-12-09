/* Modul data, hasil, dan uji kelayakan (Peran 5): simpan sesi, halaman hasil, riwayat, ekspor CSV/JSON. */
(function (K10) {
  'use strict';
  const util = K10.util, Q = K10.quality, esc = function (s) { return K10.ui.escape(s); };
  const KEY = 'k10_sessions';
  const EYE_ID = { right: 'Kanan', left: 'Kiri' };
  const COND = { tertutup: 'Mata sebelah ditutup', dibuka: 'Uji kelayakan: mata sebelah dibuka' };

  // ---------- Penyimpanan lokal (offline) ----------
  const store = {
    list: function () {
      try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return store._mem || []; }
    },
    save: function (session) {
      const all = store.list().filter(function (s) { return s.id !== session.id; });
      all.push(session);
      try { localStorage.setItem(KEY, JSON.stringify(all)); return true; }
      catch (e) { store._mem = all; return false; }
    },
    get: function (id) { return store.list().find(function (s) { return s.id === id; }) || null; },
    clear: function () { try { localStorage.removeItem(KEY); } catch (e) { /* abaikan */ } store._mem = []; }
  };

  // ---------- Status per mata ----------
  function mappingStatus(m) {
    if (!m) return null;
    if (m.status === 'berhasil') return { status: Q.STATUS.VALID, reason: null };
    if (m.status === 'gagal_validasi') return { status: Q.STATUS.DOUBT, reason: 'Hasil pemetaan bintik buta tidak lolos cek ulang.' };
    return { status: Q.STATUS.INVALID, reason: 'Bintik buta tidak ditemukan karena titik tidak pernah dilaporkan hilang. Kemungkinan mata sebelah terbuka, atau user tidak merespons.' };
  }

  function finalizeEye(r) {
    const blocks = [r.ishihara, r.pelli].filter(Boolean);
    const all = [];
    blocks.forEach(function (b) { all.push.apply(all, b.events); });
    const pooled = Q.summarize(all, K10.config.quality);
    const ms = mappingStatus(r.mapping);
    const statuses = blocks.map(function (b) { return b.quality.status; });
    if (ms) statuses.push(ms.status);
    r.status = Q.worst(statuses);
    r.pooled = pooled;
    r.statusReasons = (ms && ms.reason ? [ms.reason] : []).concat(
      blocks.length ? [] : ['Tidak ada blok tes.']);
    return r;
  }

  // ---------- CSV ----------
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function rowsForSession(s) {
    const rows = [];
    Object.keys(s.results || {}).forEach(function (eye) {
      const r = s.results[eye];
      const m = r.mapping || {};
      [['ishihara', r.ishihara], ['pelli-robson', r.pelli]].forEach(function (pair) {
        const b = pair[1];
        if (!b) return;
        const q = b.quality;
        rows.push({
          sesi: s.id, tanggal: s.createdAt, peserta: s.participant, kondisi: s.condition, mata: eye, tes: pair[0],
          jarak_input_cm: s.calibration.distanceCm, px_per_mm: util.round(s.calibration.pxPerMm, 3),
          pemetaan_status: m.status, pemetaan_percobaan: m.attempts, bintik_buta_x_deg: m.xDeg, bintik_buta_y_deg: m.yDeg,
          bintik_buta_lebar_deg: m.widthDeg, jarak_estimasi_cm: m.estDistanceCm,
          probe_tampil: q.probesShown, probe_terlihat: q.probesSeen, kontrol_tampil: q.controlsShown, kontrol_diklik: q.controlsHit,
          kosong: q.blanks, false_alarm: q.falseAlarms, laju_probe_terlihat: q.probeSeenRate, laju_kontrol_diklik: q.controlHitRate,
          indeks_kualitas: q.index, status_blok: q.status, status_mata: r.status,
          skor_merah_hijau: pair[0] === 'ishihara' ? b.score.rgCorrect + '/' + b.score.rgTotal : '',
          skor_biru_kuning: pair[0] === 'ishihara' ? b.score.tritanCorrect + '/' + b.score.tritanTotal : '',
          pelat_demo_benar: pair[0] === 'ishihara' ? b.score.demoCorrect : '',
          logCS: pair[0] === 'pelli-robson' ? b.score.logCS : '',
          huruf_benar: pair[0] === 'pelli-robson' ? b.score.lettersCorrect : '',
          kamera_dipakai: !!(s.camera && s.camera.used),
          kamera_jarak_rata_cm: b.camera ? b.camera.meanCm : '',
          kamera_jarak_min_cm: b.camera ? b.camera.minCm : '',
          kamera_jarak_maks_cm: b.camera ? b.camera.maxCm : '',
          kamera_pct_ideal: b.camera ? b.camera.pctIdeal : '',
          kamera_pct_terlalu_dekat: b.camera ? b.camera.pctNear : '',
          kamera_pct_terlalu_jauh: b.camera ? b.camera.pctFar : '',
          kamera_pct_wajah_hilang: b.camera ? b.camera.pctNoFace : '',
          kamera_kejadian_keluar_rentang: b.camera ? b.camera.outOfRangeEvents : ''
        });
      });
    });
    return rows;
  }
  function toCsv(sessions) {
    const rows = [];
    sessions.forEach(function (s) { rows.push.apply(rows, rowsForSession(s)); });
    if (!rows.length) return '';
    const cols = Object.keys(rows[0]);
    return [cols.join(',')].concat(rows.map(function (r) { return cols.map(function (c) { return csvCell(r[c]); }).join(','); })).join('\n');
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type: type || 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- Ringkasan uji kelayakan ----------
  function feasibility(sessions) {
    const g = { tertutup: { n: 0, valid: 0, doubt: 0, invalid: 0, ps: 0, pSeen: 0 }, dibuka: { n: 0, valid: 0, doubt: 0, invalid: 0, ps: 0, pSeen: 0 } };
    sessions.forEach(function (s) {
      const k = g[s.condition];
      if (!k) return;
      Object.keys(s.results || {}).forEach(function (eye) {
        const r = s.results[eye];
        k.n++;
        if (r.status === Q.STATUS.VALID) k.valid++;
        else if (r.status === Q.STATUS.INVALID) k.invalid++;
        else k.doubt++;
        if (r.pooled) { k.ps += r.pooled.probesShown; k.pSeen += r.pooled.probesSeen; }
      });
    });
    function pct(a, b) { return b ? Math.round(a / b * 1000) / 10 : null; }
    return {
      groups: g,
      // sensitivitas: mata sebelah dibuka -> sistem menandai tidak valid
      sensitivityStrict: pct(g.dibuka.invalid, g.dibuka.n),
      sensitivityLenient: pct(g.dibuka.invalid + g.dibuka.doubt, g.dibuka.n),
      // spesifisitas: mata sebelah ditutup -> sistem menyatakan valid
      specificityStrict: pct(g.tertutup.valid, g.tertutup.n),
      specificityLenient: pct(g.tertutup.valid + g.tertutup.doubt, g.tertutup.n),
      probeSeenClosed: pct(g.tertutup.pSeen, g.tertutup.ps),
      probeSeenOpen: pct(g.dibuka.pSeen, g.dibuka.ps)
    };
  }

  // ---------- Tampilan: laporan dengan tile berwarna dan visual kecil per tes ----------
  function dec(x, n) { return x === null || x === undefined ? '–' : Number(x).toFixed(n === undefined ? 1 : n).replace('.', ','); }
  const STATUS_TXT = { 'VALID': 'Valid', 'MERAGUKAN': 'Meragukan', 'TIDAK VALID': 'Tidak valid', 'DATA KURANG': 'Data kurang' };
  function statusCls(st) { return st === Q.STATUS.VALID ? 'ok' : st === Q.STATUS.INVALID ? 'bad' : 'warn'; }
  function pill(st, small) { return '<span class="pill ' + statusCls(st) + (small ? ' small' : '') + '">' + esc(STATUS_TXT[st] || st) + '</span>'; }
  function row(k, v) { return '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>'; }
  function fmtDate(iso) { return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }); }

  function why(r) {
    if (r.status === Q.STATUS.VALID) return 'Probe di bintik buta tidak terlihat dan titik kontrol diklik. Mata sebelah tertutup dan pandangan stabil.';
    if (r.statusReasons.length) return r.statusReasons[0];
    const blocks = [r.ishihara, r.pelli].filter(Boolean);
    for (let i = 0; i < blocks.length; i++) if (blocks[i].quality.status !== Q.STATUS.VALID) return blocks[i].quality.reasons[0];
    return '';
  }

  // Tiap pelat satu lingkaran: terisi = terbaca benar
  function platesViz(plates) {
    const cls = { demo: 'demo', protan: 'rg', deutan: 'rg', tritan: 'tri' };
    return '<div class="plates">' + plates.map(function (p) {
      return '<i class="' + cls[p.type] + (p.correct ? '' : ' miss') + '" title="' + esc(TYPE_ID[p.type] + ', angka ' + p.number + (p.correct ? ', benar' : ', salah')) + '"></i>';
    }).join('') + '</div><p class="plates-leg">Abu-abu demo, hijau merah-hijau, biru biru-kuning. Lingkaran kosong berarti salah.</p>';
  }
  // Skala 16 tingkat kontras Pelli-Robson dengan penanda skor dan batas normal
  function contrastViz(logCS, cfgP) {
    const max = 2.25;
    let h = '<div class="cs-scale">';
    for (let i = 0; i < 16; i++) {
      const C = Math.pow(10, -i * 0.15), v = Math.round(235 * (1 - C) + 20 * C);
      h += '<i style="background:rgb(' + v + ',' + v + ',' + v + ')"></i>';
    }
    h += '<span class="cs-norm" style="left:' + (cfgP.normalMinLogCS / max * 100) + '%"></span>';
    h += '<span class="cs-mark" style="left:' + (Math.min(logCS, max) / max * 100) + '%"></span></div>';
    return h + '<div class="cs-leg"><span>0,00</span><span>normal ≥ ' + dec(cfgP.normalMinLogCS, 2) + '</span><span>2,25</span></div>';
  }
  // Sumbu 0–20° dengan tanda + dan lokasi bintik buta yang terukur
  function blindViz(m) {
    const x = function (deg) { return 14 + deg / 20 * 272; };
    const cx = x(m.xDeg), rx = Math.max(6, (m.widthDeg || 5.5) / 20 * 272 / 2);
    return '<svg class="bs-mini" viewBox="0 0 300 64"><path d="M8 26h12M14 20v12" stroke="#13302f" stroke-width="2.5"/>' +
      '<ellipse cx="' + cx + '" cy="28" rx="' + rx + '" ry="18" fill="#fff" stroke="#13302f" stroke-width="1.3" stroke-dasharray="3 3"/>' +
      '<circle cx="' + cx + '" cy="28" r="4" fill="#e5482f"/>' +
      '<path d="M14 56h272" stroke="#82938f"/><path d="M14 52v8M150 52v8M286 52v8" stroke="#82938f"/></svg>';
  }

  function qualityRow(title, b) {
    const q = b.quality;
    return '<div class="q-row"><span>' + title + '</span>' +
      '<span class="q-cell">' + K10.ui.markers(b.events, 'probe') + 'probe terlihat ' + q.probesSeen + ' dari ' + q.probesShown + '</span>' +
      '<span class="q-cell">' + K10.ui.markers(b.events, 'control') + 'kontrol diklik ' + q.controlsHit + ' dari ' + q.controlsShown + '</span>' +
      pill(q.status, true) + '</div>';
  }
  function camLine(c) {
    if (!c) return '';
    return '<p class="cam-line">Jarak kamera rata-rata ' + dec(c.meanCm) + ' cm, di rentang ideal ' + dec(c.pctIdeal, 0) + '% waktu, keluar rentang ' + c.outOfRangeEvents + ' kali.</p>';
  }
  function table(head, rows) {
    return '<table class="detail"><thead><tr>' + head.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (x) { return '<td>' + esc(x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
  }
  const TYPE_ID = { demo: 'demo', protan: 'merah-hijau, protan', deutan: 'merah-hijau, deutan', tritan: 'biru-kuning, tritan' };
  const MAP_LABEL = { berhasil: 'Ditemukan', gagal_validasi: 'Ditemukan, gagal cek ulang', tidak_ditemukan: 'Tidak ditemukan' };

  function eyeSection(s, eye) {
    const r = s.results[eye], m = r.mapping;
    let h = '<section class="eye"><div class="eye-head"><h2>Mata ' + EYE_ID[eye].toLowerCase() + '</h2>' + pill(r.status) + '</div>';
    h += '<p class="eye-why">' + esc(why(r)) + '</p>';
    if (s.condition === 'dibuka') {
      const detected = r.status !== Q.STATUS.VALID;
      h += '<p class="eye-why ' + (detected ? '' : 'bad') + '">Uji kelayakan dengan mata sebelah dibuka: ' + (detected ? 'sistem berhasil menandai tes ini.' : 'sistem tidak menandai tes ini.') + '</p>';
    }
    h += '<div class="tiles">';
    if (r.ishihara) {
      const sc = r.ishihara.score;
      h += '<div class="tile t-color"><span class="tile-k">Buta warna, Ishihara</span>' +
        '<div class="tile-num"><b>' + sc.rgCorrect + '/' + sc.rgTotal + '</b><span>merah-hijau<br>biru-kuning ' + sc.tritanCorrect + '/' + sc.tritanTotal + '</span></div>' +
        platesViz(r.ishihara.plates) +
        '<p class="tile-v">' + esc(sc.demoCorrect === false ? sc.notes[0] : (sc.rgIndication || sc.tritanIndication ? sc.notes.filter(function (n) { return n.indexOf('Ada indikasi') === 0; }).join(' ') + ' Perlu pemeriksaan klinis.' : 'Tidak ada indikasi defisiensi warna.')) + '</p></div>';
    }
    if (r.pelli) {
      const sc = r.pelli.score;
      h += '<div class="tile t-contrast"><span class="tile-k">Sensitivitas kontras, Pelli-Robson</span>' +
        '<div class="tile-num"><b>' + dec(sc.logCS, 2) + '</b><span>logCS</span></div>' +
        contrastViz(sc.logCS, K10.config.pelli) +
        '<p class="tile-v">' + esc(sc.note) + '</p></div>';
    }
    h += '<div class="tile t-blind"><span class="tile-k">Bintik buta</span>' +
      '<div class="tile-num"><b>' + dec(m.xDeg) + '°</b><span>dari tanda +</span></div>' + blindViz(m) +
      '<p class="tile-v' + (m.distanceWarning ? ' warn' : '') + '">' + (m.distanceWarning
        ? 'Jarak duduk tampaknya ' + dec(m.estDistanceCm, 0) + ' cm, bukan ' + s.calibration.distanceCm + ' cm.'
        : esc(MAP_LABEL[m.status]) + (m.attempts > 1 ? ' setelah ' + m.attempts + ' percobaan' : ' pada percobaan pertama') + '.') + '</p></div>';
    h += '</div>';

    h += '<div class="quality-strip">' + (r.ishihara ? qualityRow('Selama tes warna', r.ishihara) : '') + (r.pelli ? qualityRow('Selama tes kontras', r.pelli) : '') +
      camLine(r.ishihara && r.ishihara.camera || r.pelli && r.pelli.camera) + '</div>';

    h += '<details class="more"><summary>Rincian teknis</summary><div class="details-grid">';
    h += '<div class="detail-block"><h4>Pemetaan bintik buta</h4><dl class="ledger">' +
      row('Hasil', esc(MAP_LABEL[m.status]) + ', ' + m.attempts + ' percobaan') +
      row('Lokasi', dec(m.xDeg) + '° horizontal, ' + dec(m.yDeg) + '° vertikal') +
      row('Lebar terukur', m.widthDeg ? dec(m.widthDeg) + '°' : '–') +
      row('Jarak menurut bintik buta', m.estDistanceCm ? dec(m.estDistanceCm) + ' cm' : '–') + '</dl></div>';
    [['Tes Ishihara', r.ishihara], ['Tes Pelli-Robson', r.pelli]].forEach(function (x) {
      const b = x[1]; if (!b) return;
      const q = b.quality;
      h += '<div class="detail-block"><h4>' + x[0] + '</h4><dl class="ledger">' +
        row('Klik tanpa stimulus', q.falseAlarms) + row('Indeks kualitas', q.index === null ? '–' : dec(q.index, 2)) +
        (b.camera ? row('Jarak kamera', dec(b.camera.minCm) + '–' + dec(b.camera.maxCm) + ' cm') + row('Terlalu dekat / jauh', dec(b.camera.pctNear, 0) + '% / ' + dec(b.camera.pctFar, 0) + '%') : '') +
        '</dl></div>';
    });
    h += '</div>';
    if (r.ishihara) h += '<h4 class="t-head">Jawaban Ishihara</h4>' + table(['#', 'Jenis', 'Angka', 'Jawaban', 'Benar'], r.ishihara.plates.map(function (p) {
      return [p.index + 1, TYPE_ID[p.type], p.number, p.answer === '' ? 'tidak terlihat' : p.answer, p.correct ? 'ya' : 'tidak'];
    }));
    if (r.pelli) h += '<h4 class="t-head">Jawaban Pelli-Robson</h4>' + table(['#', 'logCS', 'Huruf', 'Jawaban', 'Benar'], r.pelli.triplets.map(function (t) {
      return [t.index + 1, dec(t.logCS, 2), t.letters, t.answer || 'tidak terlihat', t.correct + ' dari 3'];
    }));
    h += '</details></section>';
    return h;
  }

  function renderResults(s) {
    const meta = document.getElementById('results-meta');
    if (meta) meta.innerHTML = [s.participant, s.condition === 'dibuka' ? 'Mata sebelah dibuka' : 'Mata sebelah ditutup', fmtDate(s.createdAt),
      'Jarak ' + s.calibration.distanceCm + ' cm', s.camera && s.camera.used ? 'Kamera dipakai' : 'Tanpa kamera'].map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('');
    const el = document.getElementById('results-body');
    let h = Object.keys(s.results).map(function (eye) { return eyeSection(s, eye); }).join('');
    h += '<p class="report-note">Skor di aplikasi ini bukan diagnosis. ID sesi ' + esc(s.id) + '.</p>';
    el.innerHTML = h;
    document.getElementById('res-json').onclick = function () { download(s.id + '.json', JSON.stringify(s, null, 2), 'application/json'); };
    document.getElementById('res-csv').onclick = function () { download(s.id + '.csv', toCsv([s]), 'text/csv'); };
    K10.ui.show('screen-results');
  }

  function renderHistory() {
    const sessions = store.list().slice().reverse();
    const f = feasibility(sessions);
    const el = document.getElementById('history-body');
    function pct(x) { return x === null ? '–' : dec(x, x % 1 ? 1 : 0); }
    let h = '';
    if (!sessions.length) {
      h = '<div class="empty"><div><h2>Belum ada sesi</h2><p>Setiap pemeriksaan yang selesai tersimpan di browser ini, lengkap dengan status valid tiap mata. ' +
        'Setelah ada sesi dengan mata sebelah ditutup dan dibuka, sensitivitas dan spesifisitas dihitung di sini.</p>' +
        '<button type="button" class="btn btn-primary" id="empty-start">Mulai pemeriksaan</button></div>' +
        '<svg viewBox="0 0 260 150" aria-hidden="true"><rect x="10" y="10" width="240" height="130" rx="16" fill="#e3ebd6"/>' +
        '<path d="M40 75h22M51 64v22" stroke="#13302f" stroke-width="3"/><ellipse cx="196" cy="78" rx="26" ry="36" fill="#fbe4dc" stroke="#13302f" stroke-dasharray="4 4" stroke-width="1.3"/>' +
        '<circle cx="196" cy="78" r="7" fill="#e5482f"/><circle cx="132" cy="78" r="7" fill="none" stroke="#13302f" stroke-width="2"/></svg></div>';
    } else {
      h += '<div class="stats">' +
        '<div class="stat s-teal"><h3>Sensitivitas</h3><div class="tile-num"><b>' + pct(f.sensitivityStrict) + '</b><span>%</span></div>' +
        '<div class="bar"><i style="width:' + (f.sensitivityStrict || 0) + '%"></i></div>' +
        '<p>Dari ' + f.groups.dibuka.n + ' mata yang diuji dengan mata sebelah dibuka, berapa yang ditandai tidak valid.</p></div>' +
        '<div class="stat s-sage"><h3>Spesifisitas</h3><div class="tile-num"><b>' + pct(f.specificityStrict) + '</b><span>%</span></div>' +
        '<div class="bar"><i style="width:' + (f.specificityStrict || 0) + '%"></i></div>' +
        '<p>Dari ' + f.groups.tertutup.n + ' mata yang diuji dengan mata sebelah ditutup, berapa yang dinyatakan valid.</p></div></div>';
      h += '<div class="box"><h2>' + sessions.length + ' sesi</h2><table class="detail"><thead><tr><th>Waktu</th><th>Peserta</th><th>Kondisi</th><th>Hasil per mata</th><th></th></tr></thead><tbody>' +
        sessions.map(function (s) {
          return '<tr><td>' + esc(fmtDate(s.createdAt)) + '</td><td>' + esc(s.participant) + '</td><td>' +
            esc(s.condition === 'dibuka' ? 'Dibuka' : 'Ditutup') + '</td><td>' +
            Object.keys(s.results).map(function (e) { return EYE_ID[e] + ' ' + pill(s.results[e].status, true); }).join('&ensp;') +
            '</td><td><button class="btn btn-ghost" data-open="' + esc(s.id) + '">Buka</button></td></tr>';
        }).join('') + '</tbody></table>' +
        '<details class="more"><summary>Rincian uji kelayakan</summary>' +
        table(['Kondisi', 'Mata diuji', 'Valid', 'Meragukan', 'Tidak valid', 'Probe terlihat'], ['tertutup', 'dibuka'].map(function (k) {
          const g = f.groups[k];
          return [COND[k], g.n, g.valid, g.doubt, g.invalid, g.ps ? g.pSeen + ' dari ' + g.ps : '–'];
        })) +
        '<p class="report-note">Bila status meragukan ikut dihitung: sensitivitas ' + pct(f.sensitivityLenient) + '%, spesifisitas ' + pct(f.specificityLenient) + '%.</p></details></div>';
    }
    el.innerHTML = h;
    el.querySelectorAll('[data-open]').forEach(function (b) {
      b.onclick = function () { const s = store.get(b.dataset.open); if (s) renderResults(s); };
    });
    const es = document.getElementById('empty-start');
    if (es) es.onclick = function () { K10.ui.show('screen-setup'); };
    document.getElementById('hist-csv').onclick = function () { download('k10_semua_sesi.csv', toCsv(store.list()), 'text/csv'); };
    document.getElementById('hist-json').onclick = function () { download('k10_semua_sesi.json', JSON.stringify(store.list(), null, 2), 'application/json'); };
    document.getElementById('hist-clear').onclick = function () {
      if (window.confirm('Hapus semua sesi yang tersimpan di browser ini?')) { store.clear(); renderHistory(); }
    };
    K10.ui.show('screen-history');
  }

  K10.results = {
    store: store, finalizeEye: finalizeEye, toCsv: toCsv, feasibility: feasibility,
    renderResults: renderResults, renderHistory: renderHistory, download: download
  };
})(window.K10);
