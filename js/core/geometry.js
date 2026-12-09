/* Geometri layar: konversi derajat <-> mm <-> piksel dan tata letak per mata.
 * Prinsip 5: jarak lateral fiksasi-probe x = d * tan(15,5 derajat). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util'));
  else { root.K10 = root.K10 || {}; root.K10.geometry = factory(root.K10.util); }
})(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  const RAD = Math.PI / 180;

  function degToMm(deg, distMm) { return distMm * Math.tan(deg * RAD); }
  function mmToDeg(mm, distMm) { return Math.atan(mm / distMm) / RAD; }
  function blindSpotOffsetMm(distMm, eccDeg) { return degToMm(eccDeg === undefined ? 15.5 : eccDeg, distMm); }
  function estimateDistanceMm(offsetMm, eccDeg) {
    return offsetMm / Math.tan((eccDeg === undefined ? 15.5 : eccDeg) * RAD);
  }

  // Mata kanan diuji: bintik butanya di lapang temporal = kanan dari titik fiksasi di layar.
  function eyeSign(eye) { return eye === 'right' ? 1 : -1; }

  /**
   * Tata letak satu blok tes untuk satu mata.
   * Titik fiksasi digeser ke sisi nasal supaya ada ruang untuk bintik buta di sisi temporal.
   */
  function computeLayout(o) {
    const sign = eyeSign(o.eye);
    const ecc = o.eccDeg === undefined ? 15.5 : o.eccDeg;
    const vert = o.vertDeg === undefined ? -1.5 : o.vertDeg;
    const margin = o.marginPx || 0;
    const plateR = o.plateRadiusPx || 0;
    const bsPx = blindSpotOffsetMm(o.distMm, ecc) * o.pxPerMm;

    let fixX = o.widthPx / 2 - sign * bsPx / 2;
    const minX = plateR + margin;
    const maxX = o.widthPx - plateR - margin;
    fixX = minX <= maxX ? util.clamp(fixX, minX, maxX) : o.widthPx / 2;
    const fixY = o.heightPx / 2;

    const roomPx = sign > 0 ? o.widthPx - fixX - margin : fixX - margin;
    const maxEccDeg = mmToDeg(Math.max(roomPx, 0) / o.pxPerMm, o.distMm);

    const layout = {
      eye: o.eye, sign: sign, fixX: fixX, fixY: fixY, bsPx: bsPx,
      pxPerMm: o.pxPerMm, distMm: o.distMm, maxEccDeg: maxEccDeg,
      widthPx: o.widthPx, heightPx: o.heightPx
    };
    layout.predictedBs = toScreen(layout, ecc, vert);
    layout.fits = maxEccDeg >= ecc + 4.5; // perlu ruang untuk sapuan tepi luar bintik buta
    return layout;
  }

  // (xDeg, yDeg) relatif titik fiksasi. xDeg positif = arah temporal mata yang diuji, yDeg positif = atas.
  function toScreen(layout, xDeg, yDeg) {
    return {
      x: layout.fixX + layout.sign * degToMm(xDeg, layout.distMm) * layout.pxPerMm,
      y: layout.fixY - degToMm(yDeg, layout.distMm) * layout.pxPerMm
    };
  }

  function fromScreen(layout, x, y) {
    return {
      xDeg: mmToDeg(layout.sign * (x - layout.fixX) / layout.pxPerMm, layout.distMm),
      yDeg: mmToDeg(-(y - layout.fixY) / layout.pxPerMm, layout.distMm)
    };
  }

  function degSizeToPx(deg, layout) { return degToMm(deg, layout.distMm) * layout.pxPerMm; }

  function inScreen(layout, p, padPx) {
    const pad = padPx || 0;
    return p.x >= pad && p.y >= pad && p.x <= layout.widthPx - pad && p.y <= layout.heightPx - pad;
  }

  return {
    degToMm: degToMm, mmToDeg: mmToDeg, blindSpotOffsetMm: blindSpotOffsetMm,
    estimateDistanceMm: estimateDistanceMm, eyeSign: eyeSign, computeLayout: computeLayout,
    toScreen: toScreen, fromScreen: fromScreen, degSizeToPx: degSizeToPx, inScreen: inScreen
  };
});
