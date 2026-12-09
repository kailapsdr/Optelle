"""Mengubah kaskade LBP OpenCV (XML) menjadi file JavaScript yang bisa dimuat offline.

Sumber: lbpcascade_frontalface_opencv.xml (OpenCV, lisensi BSD; ikut terpasang di scikit-image).
Jalankan: python tools/konversi_kaskade.py <path_xml> js/vision/lbp-cascade-data.js
"""
import json
import sys
import xml.etree.ElementTree as ET


def main(src, dst):
    root = ET.parse(src).getroot().find("cascade")
    width = int(root.find("width").text)
    height = int(root.find("height").text)
    stages = []
    for st in root.find("stages"):
        weak = []
        for wc in st.find("weakClassifiers"):
            nodes = [int(v) for v in wc.find("internalNodes").text.split()]
            leaves = [float(v) for v in wc.find("leafValues").text.split()]
            # format: left right featureIdx subset[8]
            weak.append([nodes[2], nodes[3:11], [round(leaves[0], 7), round(leaves[1], 7)]])
        stages.append([round(float(st.find("stageThreshold").text), 7), weak])
    feats = [[int(v) for v in f.find("rect").text.split()] for f in root.find("features")]
    data = {"width": width, "height": height, "stages": stages, "features": feats}
    with open(dst, "w", encoding="utf-8") as fh:
        fh.write("/* Data kaskade deteksi wajah MB-LBP (lbpcascade_frontalface, OpenCV, lisensi BSD).\n"
                 " * Dibuat otomatis oleh tools/konversi_kaskade.py. Jangan diedit manual. */\n")
        fh.write("(function (root, data) {\n"
                 "  if (typeof module === 'object' && module.exports) module.exports = data;\n"
                 "  else { root.K10 = root.K10 || {}; root.K10.lbpCascadeData = data; }\n"
                 "})(typeof self !== 'undefined' ? self : this, ")
        fh.write(json.dumps(data, separators=(",", ":")))
        fh.write(");\n")
    print(f"{len(stages)} tahap, {sum(len(s[1]) for s in stages)} pengklasifikasi lemah, {len(feats)} fitur")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
