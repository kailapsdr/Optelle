"""Uji end-to-end pemantauan jarak kamera memakai webcam palsu Chrome (input video nyata, bukan nilai dummy).

Butuh: Python + Playwright + Chrome, dan sebuah video wajah format .y4m (konversi: ffmpeg -i rekaman.mp4 -pix_fmt yuv420p -r 10 video.y4m) yang mengikuti
jadwal jarak di bawah (rekam sendiri: duduk 40 cm, lalu maju ke ~32 cm, kembali, mundur ke ~50 cm).

    python tests/e2e_kamera.py path/ke/video_wajah.y4m

Jadwal video yang diharapkan (detik: jarak):
    0-12: 40 cm (ideal) | 14-19: 32 cm (terlalu dekat) | 21-26: 40 cm | 28-33: 50 cm (terlalu jauh) | 35-45: 40 cm

Skenario:
  1. Kalibrasi + kunci jarak, lalu pantau 40 detik: status harus ideal -> dekat -> ideal -> jauh -> ideal.
  2. Sesi tes lengkap (mode cepat) dengan kamera: indikator tampil di layar tes, ringkasan jarak tersimpan,
     kamera mati saat sesi selesai.
  3. Izin kamera ditolak: aplikasi memberi pesan dan tetap bisa jalan tanpa kamera.
"""
import json
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / "index.html").as_uri()
SIM = (ROOT / "tests" / "sim-observer.js").read_text(encoding="utf-8")
SHOTS = ROOT / "docs" / "tangkapan_layar"
EXPECT = [(2, 11, "ideal", 40), (15.5, 18.5, "dekat", 32), (22.5, 25.5, "ideal", 40), (29.5, 32.5, "jauh", 50)]


def chrome_kw(video, fake_ui=True):
    args = ["--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={video}"]
    if fake_ui:
        args.append("--use-fake-ui-for-media-stream")
    kw = {"args": args}
    for exe in ["/usr/bin/google-chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe"]:
        if pathlib.Path(exe).exists():
            kw["executable_path"] = exe
            break
    return kw


def main(video):
    failures = []

    def check(cond, msg):
        print(("  OK   " if cond else "  GAGAL ") + msg)
        if not cond:
            failures.append(msg)

    SHOTS.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        # ---------- Skenario 1: pemantauan kontinu ----------
        print("Skenario 1: kalibrasi kamera dan pemantauan kontinu")
        b = p.chromium.launch(**chrome_kw(video))
        page = b.new_page(viewport={"width": 1440, "height": 900})
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(URL)
        page.wait_for_function("window.K10 && K10.ready")
        page.click("#screen-home .hero [data-go=setup]")
        page.uncheck("input[name=fullscreen]", force=True)
        page.click("button[type=submit]")
        page.wait_for_selector("#screen-calib:not([hidden])")
        page.evaluate("""() => { window.__CAM = []; K10.bus.on('camera:update', s => {
            if (s.state === 'aktif' && !window.__T0) window.__T0 = performance.now();
            window.__CAM.push({t: (performance.now() - (window.__T0 || performance.now())) / 1000, d: s.distanceCm, st: s.status, face: !!s.face, ms: s.detectMs}); }); }""")
        page.click("#cam-start")
        page.wait_for_function("K10.camera.snapshot().state === 'aktif'", timeout=15000)
        page.wait_for_function("K10.camera.snapshot().face", timeout=15000)
        page.click("#cam-lock")
        page.wait_for_function("K10.camera.isCalibrated()", timeout=10000)
        time.sleep(1)
        # (pratinjau kamera tidak dipotret supaya wajah tidak tersimpan di folder docs)
        page.wait_for_function("window.__CAM.length && window.__CAM[window.__CAM.length-1].t > 34", timeout=60000, polling=500)
        series = page.evaluate("window.__CAM")
        check(not errs, "tanpa error JavaScript " + str(errs[:2]))
        fps = len([s for s in series if 5 <= s["t"] <= 15]) / 10
        check(fps >= 7, f"laju pengukuran {fps:.1f} per detik (>= 7)")
        ms = [s["ms"] for s in series if s["ms"]]
        print(f"  info waktu deteksi rata-rata {sum(ms)/len(ms):.1f} ms per frame")
        for t0, t1, st, d in EXPECT:
            seg = [s for s in series if t0 <= s["t"] <= t1 and s["d"]]
            stat = [s["st"] for s in seg]
            frac = stat.count(st) / max(1, len(stat))
            mean = sum(s["d"] for s in seg) / max(1, len(seg))
            check(frac >= 0.8, f"{t0:>4}-{t1:<4}s status '{st}' {frac*100:.0f}% sampel, rata-rata {mean:.1f} cm (target {d} cm)")
            check(abs(mean - d) / d < 0.08, f"{t0:>4}-{t1:<4}s jarak rata-rata {mean:.1f} cm dalam 8% dari {d} cm")
        # tangkapan layar indikator saat terlalu dekat diambil di skenario 2
        b.close()

        # ---------- Skenario 2: sesi lengkap dengan kamera ----------
        print("Skenario 2: sesi lengkap (mode cepat) dengan kamera")
        b = p.chromium.launch(**chrome_kw(video))
        page = b.new_page(viewport={"width": 1440, "height": 900})
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.add_init_script("window.__SIM_CFG = " + json.dumps({"useCamera": True}) + ";")
        page.add_init_script(SIM)
        page.goto(URL + "?fast=0.3&seed=5")
        page.wait_for_function("window.K10 && K10.ready")
        page.click("#screen-home .hero [data-go=setup]")
        page.uncheck("input[name=fullscreen]", force=True)
        page.check("input[name=eyes][value=right]", force=True)
        page.click("button[type=submit]")
        page.wait_for_selector("#screen-test:not([hidden])", timeout=60000)
        page.wait_for_function("!document.getElementById('dist-indicator').hidden", timeout=20000)
        check(True, "indikator jarak tampil di layar tes")
        shot = False
        t_end = time.time() + 240
        while time.time() < t_end:
            if page.evaluate("!!window.__SIM_DONE"):
                break
            if not shot and page.evaluate("!document.getElementById('dist-warning').hidden && document.getElementById('dist-warning').className.includes('dekat')"):
                page.screenshot(path=str(SHOTS / "08_peringatan_terlalu_dekat.png"))
                shot = True
            time.sleep(0.25)
        s = page.evaluate("window.__SIM_DONE")
        check(bool(s), "sesi selesai")
        check(shot, "peringatan 'terlalu dekat' muncul di layar tes")
        r = s["results"]["right"]
        for blk in ("mapping", "ishihara", "pelli"):
            c = r[blk].get("camera")
            check(bool(c) and c["samples"] > 10, f"{blk}: ringkasan jarak kamera tersimpan ({c and c['samples']} sampel, ideal {c and c['pctIdeal']}%)")
        check(r["status"] == "VALID", "verifikasi bintik buta tetap jalan (status VALID)")
        check(page.evaluate("K10.camera.snapshot().state") == "mati", "kamera dimatikan saat sesi selesai")
        check(page.evaluate("document.getElementById('dist-indicator').hidden"), "indikator hilang setelah sesi selesai")
        page.screenshot(path=str(SHOTS / "09_hasil_dengan_kamera.png"), full_page=True)
        csv = page.evaluate("K10.results.toCsv([window.__SIM_DONE])")
        check("kamera_pct_ideal" in csv.splitlines()[0], "kolom kamera ada di CSV")
        check(not errs, "tanpa error JavaScript " + str(errs[:2]))
        b.close()

        # ---------- Skenario 3: izin ditolak ----------
        print("Skenario 3: izin kamera ditolak")
        b = p.chromium.launch(**chrome_kw(video, fake_ui=False))
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.goto(URL)
        page.wait_for_function("window.K10 && K10.ready")
        page.click("#screen-home .hero [data-go=setup]")
        page.evaluate("() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); }")
        page.uncheck("input[name=fullscreen]", force=True)
        page.click("button[type=submit]")
        page.wait_for_selector("#screen-calib:not([hidden])")
        page.click("#cam-start")
        page.wait_for_function("K10.camera.snapshot().state === 'ditolak'", timeout=10000)
        msg = page.inner_text("#cam-status")
        check("ditolak" in msg and "tanpa kamera" in msg, "pesan izin ditolak tampil: " + msg[:60])
        check(not page.is_disabled("#calib-next"), "tetap bisa lanjut tanpa kamera")
        b.close()

    print("\nSELESAI:", "semua lolos" if not failures else f"{len(failures)} gagal")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    main(sys.argv[1])
