# K10 · Tes Buta Warna dan Sensitivitas Kontras dengan Verifikasi Bintik Buta

Prototipe aplikasi web untuk tes penglihatan mandiri satu mata. Aplikasi menjalankan tes buta warna metode Ishihara dan tes sensitivitas kontras metode Pelli-Robson. Selama kedua tes berjalan, aplikasi memunculkan probe di lokasi bintik buta mata yang diuji. Kalau user melihat probe itu, berarti mata sebelahnya terbuka, pandangannya bergeser, atau jaraknya berubah, dan aplikasi menandai hasil tes sebagai tidak valid.

Dasar ilmiahnya: SLR K10, *Validity of Self-Administered Dyschromatopsia and Contrast Sensitivity Tests for Occlusion Verification* (Tabel 9, enam prinsip desain).

Aplikasi berjalan offline di browser, tanpa internet dan tanpa instalasi. Verifikasi bintik buta tidak butuh kamera. Kamera hanya dipakai kalau user menyalakan fitur **pantau jarak** yang opsional.

## Cara menjalankan

1. Buka folder `K10_Aplikasi` di VS Code.
2. Klik dua kali `index.html`, atau klik kanan lalu pilih **Open with Live Server** kalau ekstensi Live Server terpasang.
3. Pakai Chrome atau Edge di laptop/PC. Layar ponsel biasanya terlalu sempit, kecuali dalam mode landscape.

Data tersimpan di browser (localStorage). Unduh CSV/JSON dari halaman **Riwayat** sebelum ganti browser atau menghapus data browser.

### Opsi URL

| Opsi | Fungsi |
|---|---|
| `index.html?fast=0.3` | Mempercepat semua waktu (demo atau uji otomatis). Jangan dipakai untuk pengambilan data. |
| `index.html?seed=42` | Urutan acak bisa diulang persis. |

## Alur aplikasi

1. **Kalibrasi layar.** User menyamakan kotak di layar dengan kartu KTP/ATM (85,6 mm), atau mengukur garis dengan penggaris. Lalu user mengisi jarak mata ke layar (bawaan 40 cm). Aplikasi menghitung x = d × tan 15,5° dan mengecek apakah layar cukup lebar.
2. **Pemetaan bintik buta.** User menatap tanda +, lalu titik hitam bergerak pelan. User menekan SPASI saat titik hilang. Ada 4 sapuan horizontal (keluar dan masuk) dan 2 sapuan vertikal. Pusat bintik buta dihitung dari rata-rata tepi dalam dan tepi luar, jadi waktu reaksi user tidak menggeser hasilnya. Setelah itu aplikasi mengecek hasilnya dengan 3 probe dan 3 titik kontrol. Kalau gagal, pemetaan diulang (maksimal 2 kali).
3. **Tes Ishihara.** 1 pelat demo, 3 pelat protan, 3 pelat deutan, 3 pelat tritan. User mengetik angka atau memilih "Tidak terlihat angka".
4. **Tes Pelli-Robson.** Maksimal 16 triplet huruf Sloan. Kontras turun 0,15 log unit tiap triplet, dari 0,00 sampai 2,25 logCS. Tes berhenti saat user hanya benar 1 huruf atau kurang dalam satu triplet.
5. **Jeda fiksasi.** Setelah tiap jawaban, tanda + muncul 2–3 detik. Di dalamnya ada satu kejadian acak: probe di bintik buta, titik kontrol di lapang pandang normal, atau kosong. Probe dan kontrol identik (ukuran 1°, warna, durasi 200 ms), hanya lokasinya yang beda.
6. **Indeks kualitas data dan hasil.** Hasilnya ditampilkan per mata.

| Respons user | Status |
|---|---|
| Probe tidak diklik, kontrol diklik | **VALID** |
| Probe diklik ≥ 25% | **TIDAK VALID** (mata sebelah terbuka, pandangan bergeser, atau jarak berubah) |
| Probe diklik sekali, kontrol diklik < 75%, atau klik tanpa stimulus > 2 kali | **MERAGUKAN** |
| Bintik buta tidak ditemukan sama sekali | **TIDAK VALID** |

Indeks kualitas = (1 − laju probe terlihat) × laju kontrol diklik.

## Pemantauan jarak dengan kamera (opsional)

Fitur ini ada di layar kalibrasi, di kartu **Pantau jarak dengan kamera**. Bawaannya mati.

1. Klik **Nyalakan kamera**, lalu izinkan akses kamera di browser.
2. Duduk tepat di jarak yang diisi (misalnya 40 cm), hadapkan wajah ke layar, lalu klik **Kunci jarak**.
3. Selama tes, pojok kanan atas menampilkan jarak dan statusnya. Kalau user keluar dari rentang, banner peringatan muncul di atas layar:
   - **Jarak ideal** (hijau): dalam ±10% dari jarak kalibrasi, yaitu 36–44 cm untuk 40 cm.
   - **Terlalu dekat** (merah): minta user mundur sedikit.
   - **Terlalu jauh** (kuning): minta user maju sedikit.
   - **Wajah tidak terlihat** (abu-abu): wajah keluar dari bingkai kamera.

**Cara kerjanya.** Aplikasi mengambil 10 frame per detik, memperkecilnya ke 320 piksel, lalu mencari wajah dengan kaskade MB-LBP (metode Viola-Jones, data `lbpcascade_frontalface` dari OpenCV). Detektornya ditulis sendiri dalam JavaScript murni, tanpa pustaka luar dan tanpa internet. Lebar wajah di gambar berbanding terbalik dengan jarak, jadi jarak = k / lebar wajah. Nilai k dikunci saat user duduk di jarak kalibrasi. Hasilnya dihaluskan dengan median 5 pengukuran, dan ada histeresis 2% supaya status tidak berkedip di batas. Setelah wajah ditemukan, pencarian dibatasi di sekitar wajah, jadi satu deteksi butuh sekitar 10–15 ms.

**Kenapa ±10%.** Probe dipasang untuk jarak kalibrasi. Dengan setengah lebar bintik buta 2,75° dan jari-jari probe 0,5°, probe untuk 40 cm masih jatuh di bintik buta pada sekitar 34,7–47,1 cm. Rentang ±10% (36–44 cm) ada di dalam rentang aman itu.

**Kunci ulang per mata.** Saat blok satu mata dimulai, mata sebelah sudah ditutup tangan, dan ini sedikit mengubah kotak wajah yang terdeteksi. Karena itu aplikasi mengunci ulang referensi selama sekitar 1,5 detik, sambil user menatap tanda + di jarak kalibrasi.

**Privasi.** Frame diproses di memori lalu dibuang. Tidak ada foto atau video yang direkam, disimpan, atau dikirim. Yang disimpan hanya angka: jarak rata-rata, minimum, maksimum, dan persentase waktu di tiap status per blok tes. Kamera otomatis mati saat sesi selesai, saat user kembali ke beranda, atau saat halaman ditutup.

**Kalau kamera tidak tersedia** (izin ditolak, kamera tidak ada atau dipakai aplikasi lain, browser tidak mendukung), aplikasi menampilkan pesan dan tes tetap berjalan tanpa kamera. Kalau browser menolak kamera saat `index.html` dibuka langsung dari folder, jalankan lewat **Live Server** di VS Code (alamat `http://127.0.0.1`).

**Catatan untuk paper.** Kebaruan SLR K10 adalah verifikasi *tanpa kamera* (prinsip 6). Kamera di sini hanya alat bantu menjaga jarak dan tidak mengubah status VALID/TIDAK VALID. Untuk uji kelayakan probe bintik buta, jalankan sesi tanpa kamera supaya hasilnya murni dari probe. Data kamera bisa dipakai sebagai pembanding: apakah probe menandai perubahan jarak yang juga tercatat oleh kamera.

## Uji kelayakan (dua kondisi)

Tekan **Mulai** di beranda, lalu pilih kondisi di halaman Atur pemeriksaan:

- **Pemakaian biasa**: mata sebelah ditutup. Harapannya status VALID.
- **Uji kelayakan**: mata sebelah sengaja dibuka. Harapannya status TIDAK VALID.

Halaman **Riwayat** menghitung otomatis:

- **Sensitivitas**: persentase mata dengan kondisi dibuka yang ditandai TIDAK VALID.
- **Spesifisitas**: persentase mata dengan kondisi ditutup yang dinyatakan VALID.

Tombol **Unduh semua (CSV)** mengeluarkan satu baris per mata per tes, siap diolah di Excel.

## Struktur folder dan pembagian peran

```
K10_Aplikasi/
├── index.html               semua layar aplikasi
├── css/style.css            tampilan
├── css/fonts.css            Gelasio dan Fira Sans disematkan (offline)
├── fonts/                   lisensi font (OFL)
├── js/
│   ├── core/                logika murni, bisa diuji di Node
│   │   ├── config.js        semua parameter (Peran 1)
│   │   ├── util.js
│   │   ├── geometry.js      derajat ↔ mm ↔ piksel, x = d·tan 15,5° (Peran 4)
│   │   ├── mapping.js       ringkasan sapuan bintik buta (Peran 4)
│   │   ├── probes.js        jadwal probe acak, klasifikasi respons (Peran 4)
│   │   ├── quality.js       indeks kualitas data (Peran 4)
│   │   ├── ishihara.js      warna garis kebingungan, susunan titik, skor (Peran 2)
│   │   ├── pelli.js         triplet, kontras, dithering, skor logCS (Peran 3)
│   │   └── distance.js      jarak dari lebar wajah, status ideal/dekat/jauh, ringkasan
│   ├── vision/
│   │   ├── face-detector.js deteksi wajah MB-LBP murni JavaScript
│   │   └── lbp-cascade-data.js data kaskade (dibuat dari XML OpenCV)
│   ├── ui/
│   │   ├── common.js        bus kejadian, input SPASI/ketuk, kanvas
│   │   ├── camera.js        kamera, pemantauan jarak, indikator dan peringatan
│   │   ├── calibration.js   layar kalibrasi (Peran 4)
│   │   ├── blindspot.js     pemetaan, validasi, jeda probe (Peran 4)
│   │   ├── ishihara-test.js tes warna (Peran 2)
│   │   ├── pelli-test.js    tes kontras (Peran 3)
│   │   ├── results.js       simpan, hasil, riwayat, ekspor (Peran 5)
│   │   └── illustrations.js ilustrasi beranda dan instruksi
│   └── app.js               alur sesi (Peran 1)
├── tests/
│   ├── unit.test.js         23 uji unit logika inti
│   ├── sim-observer.js      pengamat simulasi untuk uji otomatis
│   ├── e2e_simulasi.py      uji end-to-end 4 skenario (tanpa kamera)
│   └── e2e_kamera.py        uji end-to-end kamera dengan webcam palsu Chrome
├── tools/konversi_kaskade.py  XML kaskade OpenCV -> JavaScript
└── docs/
    ├── simulasi_dikromat.png   bukti pelat: angka hilang pada simulasi buta warna
    └── tangkapan_layar/
```

## Menjalankan uji

```bash
# Uji unit (butuh Node.js 18+)
node --test tests/unit.test.js

# Uji end-to-end (opsional, butuh Python + Playwright + Chrome)
pip install playwright
python tests/e2e_simulasi.py
```

Uji kamera memakai webcam palsu Chrome, jadi frame video sungguhan masuk ke getUserMedia dan detektor wajah. Rekam video wajahmu sendiri (duduk 40 cm, maju ke sekitar 32 cm, kembali, mundur ke sekitar 50 cm, mengikuti jadwal di kepala file), ubah ke `.y4m`, lalu jalankan:

```bash
ffmpeg -i rekaman.mp4 -pix_fmt yuv420p -r 10 tests/video_wajah.y4m
python tests/e2e_kamera.py tests/video_wajah.y4m
```

Uji end-to-end tanpa kamera memakai pengamat simulasi dengan bintik buta di 15,5°. Ada empat skenario: mata sebelah ditutup (VALID), dibuka (TIDAK VALID), defisiensi merah-hijau (indikasi muncul, status tetap VALID), dan user tidak memperhatikan (bukan VALID).

## Identitas visual

Warna diambil dari dunia pemeriksaan itu sendiri, jadi tiap warna punya arti:

| Warna | Kode | Dipakai untuk |
|---|---|---|
| Spruce (tinta) | `#13302F` | teks, tombol utama, blok gelap di halaman hasil |
| Hijau zaitun | `#7F9A5C` / `#E3EBD6` | semua yang berkaitan dengan Ishihara |
| Mustard | `#E3AE34` / `#F7ECCA` | semua yang berkaitan dengan Pelli-Robson dan jarak duduk |
| Koral | `#E5482F` / `#FBE4DC` | probe, bintik buta, alarm, status tidak valid |
| Toska | `#2C7A73` / `#D8EBE7` | kamera, status valid, bagian pengaturan |

- **Tipografi:** judul memakai serif editorial Gelasio. Antarmuka dan angka memakai Fira Sans. Keduanya berlisensi SIL OFL dan disematkan di `css/fonts.css`, jadi tetap termuat offline.
- **Ilustrasi fungsional:** pelat di beranda dan layar instruksi digambar dengan generator pelat aplikasi sendiri. Ilustrasi jarak di kalibrasi ikut berubah sesuai angka jarak. Tiap layar instruksi punya gambar yang menunjukkan apa yang harus dilakukan: mata mana yang ditutup, kapan menekan spasi, dan seperti apa tesnya.
- **Halaman hasil:** tiap tes punya tile berwarna sendiri dengan visual kecil. Ada deret lingkaran untuk tiap pelat Ishihara, skala 16 tingkat kontras dengan penanda skor, dan sumbu 0–20° dengan lokasi bintik buta yang terukur. Kualitas data tampil sebagai penanda per probe dan kontrol.
- **Saat tes:** bidang uji tetap abu `#EBEBEB` dan jadi fokus. Di sekelilingnya hanya ada label mata, garis kemajuan yang warnanya mengikuti tes, dan indikator jarak kamera.

## Keputusan teknis

- **Pelat dibuat sendiri.** Pelat asli Ishihara berhak cipta. Warna angka dan latar diambil dari satu garis kebingungan (confusion line) di diagram CIE xy, ke arah titik kopunktal protan (0,747; 0,253), deutan (1,40; −0,40), atau tritan (0,171; 0,0). Luminans tiap titik diacak supaya angka tidak terbaca dari terang-gelap. Gambar `docs/simulasi_dikromat.png` menunjukkan angka hilang pada simulasi buta warna.
- **Pelat tritan ditambahkan.** SLR mencatat bahwa defek warna didapat sering tritan, sedangkan Ishihara hanya untuk merah-hijau.
- **Kontras rendah memakai dithering.** Layar 8-bit tidak punya cukup tingkat abu-abu untuk kontras di bawah sekitar 1%. Tiap piksel huruf memilih acak antara dua level abu-abu terdekat supaya rata-rata luminansnya tepat.
- **Probe hanya muncul saat user menatap +.** Saat membaca pelat atau huruf, mata bergerak (SLR, bagian Limitations). Karena itu probe ditaruh di jeda fiksasi, dan pelat/huruf diletakkan berpusat di titik fiksasi.
- **Titik fiksasi digeser ke sisi nasal** supaya bintik buta muat di sisi temporal layar.

## Batasan

- Warna dan kontras mengasumsikan layar mendekati sRGB dan kecerahan normal. Tanpa kalibrasi layar, skor warna dan kontras hanya ilustrasi tugas pembawa, bukan diagnosis.
- Huruf memakai Arial tebal sebagai pengganti huruf Sloan.
- Probe tunggal hanya mengecek satu titik di lapang pandang mata sebelah. Oklusi sebagian bisa lolos.
- Defek lapang pandang nasal mata sebelah (misalnya glaukoma) bisa membuat oklusi gagal tidak terdeteksi.
- Pemantauan jarak kamera bergantung pada cahaya dan posisi wajah. Kacamata tebal, wajah miring, atau cahaya dari belakang bisa membuat wajah tidak terdeteksi. Jarak absolutnya hanya seakurat jarak yang diukur user saat mengunci.
- Ambang status (25%, 75%, 2 klik) masih bawaan dan perlu disetel setelah uji kelayakan, lewat `js/core/config.js`.
