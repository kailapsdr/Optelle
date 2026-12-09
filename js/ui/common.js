/* Fondasi UI: bus kejadian, input respons (SPASI / ketuk layar), kanvas stimulus, pergantian layar. */
(function (K10) {
  'use strict';

  // ---------- Bus kejadian (dipakai antar modul dan oleh uji otomatis) ----------
  const listeners = {};
  K10.bus = {
    on: function (evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
    off: function (evt, fn) { listeners[evt] = (listeners[evt] || []).filter(function (f) { return f !== fn; }); },
    emit: function (evt, data) { (listeners[evt] || []).slice().forEach(function (fn) { try { fn(data); } catch (e) { console.error(e); } }); }
  };

  // ---------- Input respons ----------
  let handler = null;
  const input = {
    capture: function (fn) {
      handler = fn;
      document.getElementById('tapzone').classList.add('active');
    },
    release: function () {
      handler = null;
      document.getElementById('tapzone').classList.remove('active');
    },
    press: function () { if (handler) { handler(performance.now()); return true; } return false; }
  };
  K10.input = input;

  document.addEventListener('keydown', function (e) {
    if (e.code === 'Space' || e.key === ' ') {
      if (handler) { e.preventDefault(); if (!e.repeat) input.press(); }
    }
  });
  document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('tapzone').addEventListener('pointerdown', function (e) {
      e.preventDefault(); input.press();
    });
  });

  // ---------- Layar ----------
  const ui = {};
  // Langkah di rel prosedur untuk tiap layar
  const RAIL = { 'screen-home': 'protokol', 'screen-calib': 'kalibrasi', 'screen-instruct': 'pemeriksaan', 'screen-test': 'pemeriksaan', 'screen-results': 'hasil', 'screen-history': 'hasil' };
  const ORDER = ['protokol', 'kalibrasi', 'pemeriksaan', 'hasil'];
  ui.show = function (id) {
    document.querySelectorAll('.screen').forEach(function (s) { s.hidden = s.id !== id; });
    document.body.dataset.screen = id;
    document.body.classList.toggle('testing', id === 'screen-test');
    const step = RAIL[id], k = ORDER.indexOf(step);
    document.querySelectorAll('#rail [data-step]').forEach(function (li) {
      const j = ORDER.indexOf(li.dataset.step);
      li.classList.toggle('active', j === k);
      li.classList.toggle('done', id !== 'screen-history' && j < k);
    });
    if (id === 'screen-home' || id === 'screen-history') ui.railDetail('');
    ui._step = { 'screen-setup': 'Persiapan', 'screen-home': '', 'screen-calib': 'Kalibrasi', 'screen-instruct': 'Pemeriksaan', 'screen-test': 'Pemeriksaan', 'screen-results': 'Hasil', 'screen-history': 'Riwayat' }[id];
    ui._topbar();
    if (id !== 'screen-test') window.scrollTo(0, 0);
    K10.bus.emit('screen', { id: id });
  };
  ui.railDetail = function (text) { ui._detail = text || ''; ui._topbar(); };
  ui._topbar = function () {
    const t = document.getElementById('topbar-step');
    if (!t) return;
    const step = ui._step || '';
    t.textContent = step && step === 'Pemeriksaan' && ui._detail ? step + ' ' + ui._detail.toLowerCase() : step;
  };

  // Label prosedur di pojok kiri atas bidang uji
  ui.procedure = function (eyeText, stepText, theme) {
    document.body.dataset.theme = theme || '';
    const el = document.getElementById('procedure');
    if (el) el.innerHTML = eyeText ? '<b>' + ui.escape(eyeText) + '</b>' + ui.escape(stepText || '') : '';
  };

  // Kemajuan sebagai deret tanda: hitam = selesai, merah = sekarang.
  // Kemajuan: garis tipis di dasar layar dan satu baris teks kecil.
  ui.progress = function (label, i, n) {
    const el = document.getElementById('progress');
    if (!el) return;
    if (!label) { el.innerHTML = ''; return; }
    el.innerHTML = '<span class="pg-label">' + ui.escape(label) + (n ? ' ' + i + ' dari ' + n : '') + '</span>' +
      (n ? '<span class="pg-bar"><i style="width:' + Math.round((i - 1) / n * 100) + '%"></i></span>' : '');
  };

  /**
   * Gauge jarak: angka besar, status, dan skala dengan pita ideal dan jarum.
   * o: { value, refCm, tol, status, state, sub }
   */
  ui.gauge = function (el, o) {
    if (!el._g) {
      el.innerHTML = '<div class="gauge"><div class="g-top"><div class="g-val"></div><div class="g-state"></div></div>' +
        '<div class="g-scale"><div class="g-ticks"></div><div class="g-band"></div><div class="g-needle"></div></div><div class="g-labels"></div></div>';
      el._g = { root: el.firstChild, val: el.querySelector('.g-val'), state: el.querySelector('.g-state'),
        band: el.querySelector('.g-band'), needle: el.querySelector('.g-needle'), labels: el.querySelector('.g-labels'), key: '' };
    }
    const g = el._g, ref = o.refCm || 40, tol = o.tol || 0.1;
    const min = ref * 0.6, max = ref * 1.4;
    const pos = function (v) { return (Math.min(max, Math.max(min, v)) - min) / (max - min) * 100; };
    const key = ref + '/' + tol;
    if (g.key !== key) {
      g.key = key;
      g.band.style.left = pos(ref * (1 - tol)) + '%';
      g.band.style.width = (pos(ref * (1 + tol)) - pos(ref * (1 - tol))) + '%';
      g.labels.innerHTML = [min, ref * (1 - tol), ref, ref * (1 + tol), max].map(function (v) {
        return '<span style="left:' + pos(v) + '%">' + Math.round(v) + '</span>';
      }).join('');
    }
    g.root.className = 'gauge ' + (o.status || 'belum');
    const has = o.value !== null && o.value !== undefined;
    g.val.innerHTML = has ? Number(o.value).toFixed(1).replace('.', ',') + '<small>cm</small>' : '–<small>cm</small>';
    g.needle.classList.toggle('off', !has);
    if (has) g.needle.style.left = pos(o.value) + '%';
    g.state.innerHTML = ui.escape(o.state || '') + (o.sub ? '<small>' + ui.escape(o.sub) + '</small>' : '');
  };

  /** Penanda kejadian: satu tanda per probe atau kontrol. */
  ui.markers = function (events, type) {
    return '<span class="markers ' + (type === 'probe' ? 'probe' : 'ctrl') + '">' + events.filter(function (e) { return e.type === type; }).map(function (e) {
      return '<i class="' + (e.hit ? (type === 'probe' ? 'seen' : 'hit') : '') + '" title="' + (e.hit ? (type === 'probe' ? 'terlihat' : 'diklik') : (type === 'probe' ? 'tidak terlihat' : 'terlewat')) + '"></i>';
    }).join('') + '</span>';
  };

  // Layar instruksi generik. Resolve saat tombol diklik atau Enter ditekan.
  ui.instruct = function (o) {
    return new Promise(function (resolve) {
      const el = document.getElementById('screen-instruct');
      el.querySelector('.instruct-step').textContent = o.step || '';
      el.querySelector('h2').textContent = o.title;
      el.querySelector('.instruct-body').innerHTML = o.html;
      if (K10.illus) K10.illus.instruct(o.theme);
      ui.timeline(o.theme);
      const btn = document.getElementById('instruct-next');
      btn.textContent = o.button || 'Lanjut';
      const alt = document.getElementById('instruct-alt');
      alt.hidden = !o.altButton;
      alt.textContent = o.altButton || '';
      ui.show('screen-instruct');
      function done(v) {
        btn.onclick = null; alt.onclick = null;
        document.removeEventListener('keydown', onKey);
        resolve(v);
      }
      function onKey(e) { if (e.key === 'Enter') { e.preventDefault(); done('next'); } }
      btn.onclick = function () { done('next'); };
      alt.onclick = function () { done('alt'); };
      setTimeout(function () { document.addEventListener('keydown', onKey); btn.focus(); }, 150);
      K10.bus.emit('instruct', { title: o.title });
    });
  };

  // Panel jawaban (keypad). null = sembunyikan. side: 'left' | 'right'.
  ui.panel = function (node, side) {
    const p = document.getElementById('panel');
    p.innerHTML = '';
    if (!node) { p.hidden = true; return; }
    p.appendChild(node);
    p.className = 'panel panel-' + (side || 'right');
    p.hidden = false;
  };
  ui.el = function (tag, attrs, children) {
    const e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  };

  // Linimasa sesi: semua tahap per mata, yang sedang berjalan disorot dengan warna tesnya.
  const STAGE_OF = { eye: 'prep', 'eye-open': 'prep', map: 'map', check: 'map', ishihara: 'ishihara', pelli: 'pelli' };
  const STAGE_TXT = { prep: 'Persiapan', map: 'Bintik buta', ishihara: 'Ishihara', pelli: 'Pelli-Robson' };
  ui.setPlan = function (eyes, tests) { ui._plan = { eyes: eyes, stages: ['prep', 'map'].concat(tests) }; ui._eyeIdx = 0; };
  ui.setPlanEye = function (i) { ui._eyeIdx = i; };
  ui.timeline = function (theme) {
    const el = document.getElementById('instruct-timeline');
    if (!el) return;
    const p = ui._plan;
    if (!p || !STAGE_OF[theme]) { el.innerHTML = ''; return; }
    const cur = p.stages.indexOf(STAGE_OF[theme]);
    el.innerHTML = p.eyes.map(function (eye, ei) {
      const now = ei === ui._eyeIdx;
      return '<div class="tl-eye' + (now ? ' now' : '') + '"><b>Mata ' + (eye === 'right' ? 'kanan' : 'kiri') + '</b>' +
        p.stages.map(function (st, si) {
          const state = ei < ui._eyeIdx || (now && si < cur) ? 'done' : now && si === cur ? 'now' : '';
          return (si ? '<span class="tl-sep"></span>' : '') + '<span class="tl-step s-' + st + ' ' + state + '"><i></i>' + STAGE_TXT[st] + '</span>';
        }).join('') + '</div>';
    }).join('');
  };

  ui.hud = function (text) { document.getElementById('hud').textContent = text || ''; };
  ui.toast = function (text, ms) {
    const t = document.getElementById('toast');
    t.textContent = text; t.hidden = false;
    clearTimeout(ui._toastTimer);
    ui._toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2500);
  };
  ui.escape = function (s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  // Elemen .reveal muncul perlahan saat masuk layar. Elemen bersaudara muncul berurutan.
  ui.initReveal = function () {
    const els = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!('IntersectionObserver' in window) || reduce) { document.body.classList.add('no-reveal'); return; }
    els.forEach(function (el) {
      const sibs = Array.prototype.filter.call(el.parentNode.children, function (c) { return c.classList.contains('reveal'); });
      el.style.transitionDelay = (sibs.indexOf(el) * 90) + 'ms';
    });
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    els.forEach(function (el) { io.observe(el); });
  };
  K10.ui = ui;

  // ---------- Kanvas stimulus ----------
  const stage = {};
  stage.init = function () {
    stage.canvas = document.getElementById('stage');
    stage.ctx = stage.canvas.getContext('2d');
    stage.resize();
    window.addEventListener('resize', function () { stage.resize(); stage.resized = true; });
  };
  stage.resize = function () {
    const dpr = window.devicePixelRatio || 1;
    stage.dpr = dpr;
    stage.w = window.innerWidth; stage.h = window.innerHeight;
    stage.canvas.width = Math.round(stage.w * dpr);
    stage.canvas.height = Math.round(stage.h * dpr);
    stage.canvas.style.width = stage.w + 'px';
    stage.canvas.style.height = stage.h + 'px';
    stage.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  stage.clear = function () {
    const c = stage.ctx;
    c.fillStyle = K10.config.testBackground;
    c.fillRect(0, 0, stage.w, stage.h);
  };
  stage.fixation = function (x, y, sizePx) {
    const c = stage.ctx, s = sizePx || 16;
    c.strokeStyle = '#000'; c.lineWidth = 3;
    c.beginPath();
    c.moveTo(x - s / 2, y); c.lineTo(x + s / 2, y);
    c.moveTo(x, y - s / 2); c.lineTo(x, y + s / 2);
    c.stroke();
  };
  stage.dot = function (x, y, diameterPx, color) {
    const c = stage.ctx;
    c.fillStyle = color; c.beginPath();
    c.arc(x, y, diameterPx / 2, 0, Math.PI * 2); c.fill();
  };
  stage.image = function (img, x, y) {
    // img adalah kanvas offscreen berukuran piksel perangkat; gambar dengan ukuran CSS.
    // Posisi dibulatkan ke piksel perangkat supaya pola dithering tidak ikut dihaluskan.
    const d = stage.dpr;
    const px = Math.round((x - img.cssW / 2) * d) / d, py = Math.round((y - img.cssH / 2) * d) / d;
    stage.ctx.imageSmoothingEnabled = false;
    stage.ctx.drawImage(img, px, py, img.width / d, img.height / d);
  };
  K10.stage = stage;

  // rAF loop: step(now) mengembalikan undefined untuk lanjut, nilai lain untuk selesai.
  K10.animate = function (step) {
    return new Promise(function (resolve) {
      function frame(now) {
        const r = step(now);
        if (r === undefined) requestAnimationFrame(frame); else resolve(r);
      }
      requestAnimationFrame(frame);
    });
  };
  K10.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
})(window.K10 = window.K10 || {});
