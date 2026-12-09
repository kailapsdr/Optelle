"""Uji end-to-end dengan pengamat simulasi (opsional, butuh Python + Playwright + Chrome).

Jalankan dari folder project:
    python tests/e2e_simulasi.py

Skenario:
  1. Mata sebelah ditutup, penglihatan normal  -> kedua mata VALID, skor warna penuh, logCS sekitar 1,65
  2. Mata sebelah dibuka (uji kelayakan)       -> kedua mata TIDAK VALID
  3. Mata sebelah ditutup, defisiensi merah-hijau -> indikasi merah-hijau, tetap VALID
  4. User tidak memperhatikan (tidak pernah klik) -> tidak VALID (pemetaan gagal / meragukan)
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / "index.html").as_uri()
SIM = (ROOT / "tests" / "sim-observer.js").read_text(encoding="utf-8")
SHOTS = ROOT / "docs" / "tangkapan_layar"


def run(browser_ctx, name, sim_cfg, eyes="both", tests="both", condition="tertutup", shots=False):
    page = browser_ctx.new_page()
    page.add_init_script("window.__SIM_CFG = " + json.dumps(sim_cfg) + ";")
    page.add_init_script(SIM)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(URL + "?fast=0.3&seed=42")
    page.wait_for_function("window.K10 && window.K10.ready")
    page.click("#screen-home .hero [data-go=setup]")
    page.fill("input[name=participant]", name)
    page.check(f"input[name=condition][value={condition}]", force=True)
    page.check(f"input[name=eyes][value={eyes}]", force=True)
    page.check(f"input[name=tests][value={tests}]", force=True)
    page.uncheck("input[name=fullscreen]", force=True)
    if shots:
        page.screenshot(path=str(SHOTS / "01_beranda.png"), full_page=True)
    page.click("button[type=submit]")
    if shots:
        page.wait_for_selector("#screen-test:not([hidden])")
        page.wait_for_function("document.getElementById('panel') && !document.getElementById('panel').hidden", timeout=120000)
        page.screenshot(path=str(SHOTS / "03_pelat_ishihara.png"))
    page.wait_for_function("window.__SIM_DONE", timeout=300000, polling=500)
    session = page.evaluate("window.__SIM_DONE")
    log = page.evaluate("window.__SIM_LOG")
    if shots:
        page.screenshot(path=str(SHOTS / "05_hasil.png"), full_page=True)
    page.close()
    return session, log, errors


def summary(session):
    out = {}
    for eye, r in session["results"].items():
        out[eye] = {
            "status": r["status"],
            "pemetaan": (r["mapping"]["status"], r["mapping"]["xDeg"], r["mapping"]["yDeg"], r["mapping"]["widthDeg"], r["mapping"]["estDistanceCm"]),
        }
        if r.get("ishihara"):
            sc, q = r["ishihara"]["score"], r["ishihara"]["quality"]
            out[eye]["ishihara"] = (f"RG {sc['rgCorrect']}/{sc['rgTotal']} T {sc['tritanCorrect']}/{sc['tritanTotal']} demo={sc['demoCorrect']}",
                                    f"probe {q['probesSeen']}/{q['probesShown']} kontrol {q['controlsHit']}/{q['controlsShown']} FA {q['falseAlarms']}", q["status"])
        if r.get("pelli"):
            sc, q = r["pelli"]["score"], r["pelli"]["quality"]
            out[eye]["pelli"] = (f"logCS {sc['logCS']}", f"probe {q['probesSeen']}/{q['probesShown']} kontrol {q['controlsHit']}/{q['controlsShown']} FA {q['falseAlarms']}", q["status"])
    return out


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    failures = []
    with sync_playwright() as p:
        kw = {}
        for exe in ["/usr/bin/google-chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe"]:
            if pathlib.Path(exe).exists():
                kw["executable_path"] = exe
                break
        browser = p.chromium.launch(**kw)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})

        def check(cond, msg):
            print(("  OK   " if cond else "  GAGAL ") + msg)
            if not cond:
                failures.append(msg)

        print("Skenario 1: mata sebelah ditutup, normal")
        s, log, err = run(ctx, "SIM-tutup", {"eyeOpen": False}, shots=True)
        print(json.dumps(summary(s), indent=1))
        check(not err, "tanpa error JavaScript " + str(err[:3]))
        for eye in ("right", "left"):
            r = s["results"][eye]
            check(r["status"] == "VALID", f"{eye}: status VALID")
            check(r["mapping"]["status"] == "berhasil", f"{eye}: pemetaan berhasil")
            check(abs(r["mapping"]["xDeg"] - 15.5) < 1.0, f"{eye}: lokasi bintik buta ~15,5 derajat ({r['mapping']['xDeg']})")
            check(abs(r["mapping"]["estDistanceCm"] - 40) < 4, f"{eye}: estimasi jarak ~40 cm ({r['mapping']['estDistanceCm']})")
            check(r["ishihara"]["score"]["rgCorrect"] == 6 and r["ishihara"]["score"]["tritanCorrect"] == 3, f"{eye}: skor warna penuh")
            check(abs(r["pelli"]["score"]["logCS"] - 1.65) < 0.11, f"{eye}: logCS ~1,65 ({r['pelli']['score']['logCS']})")
            check(r["ishihara"]["quality"]["probesShown"] >= 5 and r["pelli"]["quality"]["probesShown"] >= 5, f"{eye}: minimal 5 probe per tes")

        print("Skenario 2: mata sebelah dibuka (uji kelayakan)")
        s, log, err = run(ctx, "SIM-buka", {"eyeOpen": True}, condition="dibuka")
        print(json.dumps(summary(s), indent=1))
        check(not err, "tanpa error JavaScript")
        for eye in ("right", "left"):
            r = s["results"][eye]
            check(r["status"] == "TIDAK VALID", f"{eye}: status TIDAK VALID")
            check(r["ishihara"]["quality"]["status"] == "TIDAK VALID", f"{eye}: blok Ishihara TIDAK VALID")
            check(r["pelli"]["quality"]["status"] == "TIDAK VALID", f"{eye}: blok Pelli-Robson TIDAK VALID")

        print("Skenario 3: defisiensi merah-hijau, mata sebelah ditutup, hanya mata kanan dan Ishihara")
        s, log, err = run(ctx, "SIM-rg", {"rgDefect": True}, eyes="right", tests="ishihara")
        print(json.dumps(summary(s), indent=1))
        r = s["results"]["right"]
        check(r["ishihara"]["score"]["rgIndication"] is True, "indikasi merah-hijau terdeteksi")
        check(r["ishihara"]["score"]["tritanIndication"] is False, "tidak ada indikasi biru-kuning")
        check(r["status"] == "VALID", "status tetap VALID")

        print("Skenario 4: user tidak memperhatikan, hanya mata kiri dan Pelli-Robson")
        s, log, err = run(ctx, "SIM-lalai", {"inattentive": True}, eyes="left", tests="pelli")
        print(json.dumps(summary(s), indent=1))
        r = s["results"]["left"]
        check(r["status"] != "VALID", f"status bukan VALID ({r['status']})")
        check(r["pelli"]["quality"]["controlsHit"] == 0, "kontrol tidak pernah diklik")

        print("Halaman riwayat dan ringkasan uji kelayakan")
        page = ctx.new_page()
        page.goto(URL)
        page.wait_for_function("window.K10 && window.K10.ready")
        page.click("[data-go=history]")
        page.wait_for_selector("#screen-history:not([hidden])")
        page.screenshot(path=str(SHOTS / "06_riwayat.png"), full_page=True)
        feas = page.evaluate("K10.results.feasibility(K10.results.store.list())")
        print(json.dumps({k: feas[k] for k in feas if k != "groups"}, indent=1))
        check(feas["sensitivityStrict"] == 100.0, "sensitivitas 100% pada simulasi")
        csv = page.evaluate("K10.results.toCsv(K10.results.store.list())")
        check(csv.count("\n") >= 8, "CSV berisi baris per mata per tes")
        (SHOTS / "contoh_ekspor.csv").write_text(csv, encoding="utf-8")
        browser.close()

    print("\nSELESAI:", "semua lolos" if not failures else f"{len(failures)} gagal")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
