# Hasil Uji Nusa Lentera (Tahap 13)

Pengujian menurut rencana Bagian 9, dijalankan pada 19 Desember 2026 dengan build produksi (`npm run build`, lalu
`npm run preview` di port 4173). Kolom **Chrome (Anda)** dan **Safari (Anda)** sengaja dikosongkan untuk uji ulang
Anda (rencana Tahap 13 langkah 2).

## Lingkungan uji

| Lingkungan | Keterangan |
|---|---|
| Perangkat | MacBook Pro 2020, Intel Core i5, Intel Iris Plus 645, RAM 8 GB, macOS 15 (Darwin 24.6) |
| Browser bawaan aplikasi Claude | Chromium 156, ANGLE Metal. Ukuran layar diemulasikan 1280×720 kecuali disebut lain. |
| Chrome 159 headless | Google Chrome terpasang, mode headless dengan GPU sungguhan (Intel Iris Plus 645, ANGLE Metal), devicePixelRatio 1. Dipakai untuk uji resolusi, uji sentuh (emulasi ponsel), dan screenshot PPT. Charger terpasang (baterai 92 %). |
| Cara menguji | Klik, tombol, seret, scroll, dan sentuhan dikirim sebagai masukan sungguhan ke halaman. Keadaan program dibaca dari `window.nusaLentera` (objek App). Tombol yang harus ditahan (WASD, Shift) dikirim sebagai `KeyboardEvent` buatan karena alat uji tidak bisa menahan tombol. |

## 1. Uji fungsional (Bagian 9.1)

| ID | Skenario | Hasil yang diharapkan | Hasil di browser bawaan / Chrome 159 | Status | Chrome (Anda) | Safari (Anda) |
|---|---|---|---|---|---|---|
| F01 | Membuka program | Layar pembuka dalam 5 detik, console tanpa error | Build: teks pertama tampil 312 ms, "Nusa Lentera siap dalam 879 ms". Server dev (`npm run dev`): siap dalam 1.074 ms. Console hanya berisi pesan info, di Chromium 156 maupun Chrome 159. | Lolos | | |
| F02 | Tombol H | Bantuan muncul dan hilang | H membuka jendela Bantuan, H lagi menutupnya. Keyboard kembali normal. | Lolos | | |
| F03 | Seret dan scroll | Orbit dan zoom tanpa menembus tanah | Seret memutar kamera. Sudut polar tertahan di 0–1,5 rad, jarak zoom paling dekat 3 m. Saat kamera diputar rendah di lereng tercuram, jarak kamera ke tanah paling kecil 1,32 m (tidak pernah di bawah tanah). | Lolos | | |
| F04 | Tombol C | Jelajah → Penjaga → Tur → Jelajah | Urutan mode benar dan label HUD ikut berganti. Mode Tur menampilkan keterangan stasiun. | Lolos | | |
| F05 | Klik rumah | Sorotan, panel info, dan matriks tampil | Klik atap Rumah Limasan 1: cincin emas, panel info, dan "Matriks model 4×4 (lokal → dunia)" tampil. | Lolos | | |
| F06 | Gizmo 1/2/3 | Objek bergeser, berputar, atau berskala; matriks berubah | Seret panah merah: x 5,88 → 10,20. Seret cincin hijau: rotasi −104,9° → 44,7°. Seret pegangan skala: y 1 → 2,06. Matriks berubah setiap kali, dan tombol Reset mengembalikan semuanya. | Lolos | | |
| F07 | WASD, Shift, Spasi | Berjalan, berlari, dan melompat dengan animasi | W: 1,52 m/s, keadaan "jalan". Shift+W: 4,69 m/s, keadaan "lari". D dan panah juga bekerja. Spasi: karakter naik 0,84 m dengan keadaan "lompat". | Lolos | | |
| F08 | Laut dalam dan rumah | Karakter tertahan | Lari ke dinding rumah: tertahan 76 frame dan meluncur di sepanjang dinding (masuk paling dalam 0,07 m). Lari ke laut: berhenti di kedalaman 0,55 m. | Lolos | | |
| F09 | Tombol E dekat lentera | Lentera menyala dengan partikel, progres bertambah | Muncul petunjuk "Tekan E untuk menyalakan lentera". E menyalakan lentera setelah animasi obor ±0,5 detik, HUD menjadi 1/8, dan percikan mencapai 64 partikel. | Lolos | | |
| F10 | Delapan lentera | Mercusuar menyala, kembang api, pesan sukses | Lentera 2–8 dinyalakan dengan E sungguhan. Mercusuar menyala, kembang api muncul (60 partikel aktif), kartu "Delapan lentera menyala!" tampil, dan kamera terbang ke mercusuar. | Lolos | | |
| F11 | Tombol L | Kelapa memantul dan mengapung | Kelapa yang jatuh ke laut mengapung naik-turun (y −0,32 … +0,3 m). Di darat kelapa memantul (kecepatan −4,52 → 3,06 m/s), lalu diam. | Lolos | | |
| F12 | Slider jam, N, koma, titik | Matahari, bayangan, dan langit berubah | N menjeda jam. Titik maju 1 jam, koma mundur 1 jam. Pukul 11.22 bayangan pendek, pukul 16.22 bayangan panjang. Slider jam ke 07.11 mengubah langit menjadi pagi. | Lolos | | |
| F13 | Lampu dinyalakan dan dimatikan satu per satu | Efek setiap lampu terlihat | Kecerahan rata-rata layar, siang: semua lampu 158,1; matahari mati 109,1 (bayangan hilang); hemisphere mati 142,4. Malam: semua lampu 32; bulan mati 14,3; lentera mati 31,1 (genangan cahaya hilang); mercusuar mati 30,9. | Lolos | | |
| F14 | Tombol R | Hujan dan kabut menebal | Intensitas hujan 0 → 0,83 setelah 1 detik, lalu 1; kepadatan kabut 0,0026 → 0,0068, HUD "Siang · hujan". R lagi mengembalikan cuaca cerah. | Lolos | | |
| F15 | Tombol G | Wireframe, normal, dan helper tampil | Wireframe, vektor normal, kotak pembatas, sumbu dan grid, helper lampu, frustum bayangan, statistik renderer (163–190 draw call tergantung sudut pandang, ±583 ribu segitiga), dan matriks MVP tampil. | Lolos | | |
| F16 | Phong ka/kd/ks/α | Gong terlihat seperti logam atau plastik | Piksel kilap (kecerahan > 220) di area gong: Perunggu 150, Logam mengilap 58 (kilap kecil dan tajam), Plastik 125 (kilap lebar dan redup). ks 0 menghilangkan kilap (0 piksel), ks 0,96 memperbesarnya (1.743 piksel). | Lolos | | |
| F17 | Tombol M | Minimap muncul dan hilang, ikon Penjaga bergerak | M menyembunyikan dan menampilkan minimap. Setelah berlari 14,8 m, ikon Penjaga berada di posisi karakter (−9,8; −11,7). | Lolos | | |
| F18 | Mengubah ukuran jendela | Tidak terdistorsi, UI menyesuaikan | Pada 1280×720, 1024×768, 768×1024, dan 375×812, rasio aspek kamera sama dengan rasio kanvas. Di ponsel, layar pembuka menampilkan petunjuk sentuh dan panel Pengaturan mulai terlipat. | Lolos | | |
| F19 | Tablet atau ponsel | Orbit dan cubit zoom bekerja | Chrome 159 dengan emulasi ponsel 390×844 (5 titik sentuh). Geser satu jari 170 px memutar kamera 1,26 rad. Cubit membesar: jarak 126 → 35 m; cubit mengecil: 35 → 186 m. Geser dua jari menggeser target kamera. Joystick setengah: berjalan; joystick ke tepi: berlari. Tombol Lompat dan Lempar bekerja. Ketuk layar keluar dari tur. | Lolos (emulasi) | Ponsel sungguhan: berjalan lancar | |
| F20 | Tombol P | Animasi berhenti dan berjalan lagi | Selama 2 detik dijeda, waktu animasi, kincir, jam, karakter, dan camar tidak berubah, dan HUD menampilkan "Animasi dijeda". P lagi menjalankan semuanya kembali (waktu bertambah 2,0 detik dalam 2 detik). | Lolos | | |

Ringkasan: 20 dari 20 skenario lolos di browser bawaan dan Chrome 159. F19 diukur dengan emulasi sentuh, lalu
program dicoba di ponsel sungguhan lewat kode QR dan berjalan lancar (laporan Faizal, 23 Desember 2026).

## 2. Uji performa (Bagian 9.2)

Tabel yang diminta rencana diisi dari tombol **Pengaturan › Performa › Uji performa (±45 detik)** di Chrome dan
Safari, di MacBook ini dengan charger terpasang dan resolusi layar bawaan. Draw call dan segitiga sudah terukur
(nilainya hampir sama di semua browser):

| Skenario | FPS Chrome | FPS Safari | Draw call | Segitiga |
|---|---|---|---|---|
| Siang, pengaturan bawaan | | | 178 | ±584.000 |
| Malam, 8 lentera menyala | | | 131 | ±435.800 |
| Malam dan hujan | | | 132 | ±451.800 |
| Mode Hemat (siang) | | | 75 | ±237.100 |

Pengukuran pembanding yang sudah ada:

| Browser dan kondisi | Siang | Malam 8 lentera | Malam hujan | Mode Hemat |
|---|---|---|---|---|
| Chromium 156 (browser bawaan), 1440×820, devicePixelRatio 2 (pixel ratio 1,5), baterai 24 % tanpa charger (Tahap 12) | 42,2 | 46,0 | 44,9 | 60,0 |
| Chrome 159 headless, 1280×720, devicePixelRatio 1, charger | 60,0 | 60,0 | 60,0 | 60,0 |
| Chrome 159 headless, 1920×1080, devicePixelRatio 1, charger | 58,4 | 60,0 | 59,2 | 60,0 |

- Kondisinya berbeda, jadi angka ini bukan pengganti tabel 9.2. Pengukuran Tahap 12 memakai kanvas 2160 × 1230 (2,7
  juta piksel) tanpa charger. Chrome headless menggambar 1280 × 720 (0,9 juta piksel) dan 1920 × 1080 (2,1 juta
  piksel) dengan charger. FPS 60 adalah batas layar, jadi sisa kemampuannya tidak terlihat.
- Mode Edukasi, yang paling berat, berjalan 33,3 FPS di 1280×720 dan 25,6 FPS di 1920×1080 pada 3 detik pertama.
- Pelajaran dari pengukuran: selama Chrome headless mengukur, dua tab browser bawaan yang masih menjalankan Nusa Lentera
  menurunkan FPS dari 60 menjadi 18. Saat mengisi tabel, tutup tab lain yang menjalankan program ini.

## 3. Uji kompatibilitas dan resolusi (Bagian 9.3)

| Lingkungan | Resolusi | Hasil |
|---|---|---|
| Chrome 159 | 1280×720, devicePixelRatio 1 (proyektor) | Layar pembuka muat tanpa digulir. Panel Pengaturan dengan grup Cahaya atau Edukasi terbuka berhenti 8 px di atas minimap, dan isinya digulir. Bantuan muat (16–704 px). Panel info Mode Edukasi (733 px isi dalam 520 px) bisa digulir. Jendela hasil Uji performa muat. Console bersih. |
| Chrome 159 | 1920×1080, devicePixelRatio 1 (proyektor) | Semua panel muat tanpa digulir. Bantuan 74–1006 px, panel info Mode Edukasi 656 px. Console bersih. |
| Chrome 159, emulasi ponsel tegak | 390×844, devicePixelRatio 2 | `pointer: coarse` aktif, petunjuk sentuh tampil, panel Pengaturan terlipat. Di Mode Penjaga joystick, tombol E/L/Lompat, dan minimap tidak saling menutupi. 60 FPS. |
| Chrome 159, emulasi ponsel mendatar | 844×390, devicePixelRatio 2 | Rasio aspek benar, tidak ada elemen di luar layar, joystick dan tombol tetap terjangkau. |
| Chromium 156 (browser bawaan) | 1280×720, 1024×768, 768×1024, 375×812 | Lihat F18. |
| Safari | — | Dibuka dari GitHub Pages, berjalan lancar (laporan Faizal, 23 Desember 2026). FPS dan F01–F20 per skenario belum dicatat. |
| Firefox (opsional) | resolusi bawaan | Belum diuji. |
| Ponsel sungguhan | — | Dibuka dengan memindai kode QR ke GitHub Pages, berjalan lancar (laporan Faizal, 23 Desember 2026). Tipe ponsel dan FPS belum dicatat. |
| Proyektor sungguhan | — | Belum diuji. Hasil 1280×720 dan 1920×1080 di atas adalah simulasinya. |

## 4. Temuan dan perbaikan

| Kode | Temuan | Penyebab | Perbaikan | Uji ulang |
|---|---|---|---|---|
| B1 | Di 1280×720, panel Pengaturan dengan grup Cahaya terbuka menutupi bingkai atas minimap (bawah panel 541 px, atas minimap 531 px). | `makeRoom` hanya melipat grup lain. Bila satu grup saja sudah tidak muat, tidak ada yang membatasi tinggi panel (lil-gui hanya membatasi 100 % tinggi layar). | `Minimap.js` menulis tinggi pojok minimap ke variabel CSS `--minimap-space`. Panel dibatasi `max-height: calc(100% - var(--minimap-space))` dan isinya digulir. Di ponsel batasnya tetap 100 %. | Cahaya dan Edukasi: bawah panel 523 px, atas minimap 531 px. Minimap disembunyikan (M): panel memanjang sampai 591 px tanpa gulir. 1920×1080: tidak berubah. |
| B2 | Di layar 720 px, isi panel info Mode Edukasi (733 px) lebih tinggi daripada panelnya (520 px). Panel bisa digulir, tetapi macOS menyembunyikan bilah gulir, sehingga tombol gizmo di bawah tidak terlihat. | Bilah gulir overlay macOS. | Bilah gulir tipis 6 px yang selalu tampil untuk panel info, isi Bantuan, dan jendela Uji performa (warnanya sama dengan bilah gulir panel Pengaturan). | Bilah gulir terlihat. Menggulir 200 px menampilkan tombol Geser/Putar/Skala. |
| B3 | Jendela desktop yang dipersempit sampai seukuran ponsel saat panel terbuka membuat panel menutupi HUD dan minimap. Ponsel yang baru membuka program tidak mengalaminya. | Panel hanya dilipat saat program dimulai. | Panel juga dilipat ketika lebar layar melewati batas ponsel (`matchMedia(...).addEventListener('change')`). | 1280 → 400 px: panel terlipat menjadi judul saja (118 × 36 px). |
| B4 (kosmetik) | Label lampu 3D tembus samar di belakang chip statistik Mode Edukasi. | Latar chip sama dengan chip HUD lain (84 % pekat). | Latar chip statistik memakai warna panel yang lebih pekat (92 %). | Label tidak terbaca lagi di belakang chip. |

Bukan bug program: alat uji mengirim tombol kosong untuk nama "period" dan "comma" (karakter "." dan "," bekerja), dan
dua seretan yang dimulai di atas chip "H Bantuan" tidak memutar kamera, seperti seharusnya.

## 5. Screenshot untuk PPT

Semua berukuran 1920×1080 (kecuali ponsel), lengkap dengan HUD, di `docs/screenshot/`:

| Berkas | Isi | Saran slide |
|---|---|---|
| `01-layar-pembuka.jpg` | Layar pembuka dengan judul, kontrol, dan tombol Mulai | Judul atau demo |
| `02-pagi.jpg`, `03-siang.jpg`, `04-senja.jpg` | Pulau pukul 07.00, 12.00, dan 17.45 | Galeri (slide 17), pencahayaan |
| `05-hujan.jpg` | Hujan dan kabut | Galeri, partikel |
| `06-mode-tur.jpg` | Mode Tur dengan keterangan stasiun | Kamera |
| `07-kembang-api.jpg` | Kembang api setelah 8 lentera menyala | Misi, partikel |
| `08-malam.jpg` | Desa malam hari dengan lentera dan jendela menyala | Galeri, PointLight |
| `09-gizmo-matriks.jpg` | Rumah terpilih, gizmo Geser, dan matriks model 4×4 | Transformasi |
| `10-mode-edukasi.jpg` | Mode Edukasi: wireframe, normal, OBB/AABB, pipeline MVP | Galeri, Mode Edukasi |
| `11-gong-phong.jpg` | Gong dari dekat dengan slider ka/kd/ks/α | Shader Phong |
| `12-penjaga-dekat-lentera.jpg`, `13-menyalakan-lentera.jpg` | Penjaga Lentera senja hari sebelum dan sesudah menekan E | Interaksi, misi |
| `14-bantuan.jpg` | Jendela Bantuan | UI |
| `15-uji-performa.jpg` | Hasil Uji performa di 1920×1080 | Evaluasi (slide 19) |
| `16-ponsel-jelajah.jpg`, `17-ponsel-penjaga.jpg` | Tampilan ponsel: Mode Jelajah, serta joystick dan tombol sentuh | Kompatibilitas |

## 6. Uji ulang oleh Anda

1. Jalankan `npm run build`, lalu `npm run preview`, dan buka `http://localhost:4173` di Chrome, lalu di Safari.
2. Telusuri F01–F20 dengan kolom "Langkah" di rencana Bagian 9.1, lalu isi kolom Chrome (Anda) dan Safari (Anda)
   dengan "Lolos" atau catatan singkat.
3. Untuk tabel performa: pasang charger, tunggu laptop dingin, tutup tab lain yang menjalankan program ini, maksimalkan
   jendela browser, lalu jalankan Pengaturan › Performa › Uji performa. Tombol "Salin tabel" menyalin hasilnya.
4. Bila sempat: coba ponsel sungguhan (`npm run dev -- --host`) dan dengarkan suaranya (gong, hujan, kembang api,
   benturan kelapa).
5. Kuesioner SUS (opsional) ada di `docs/kuesioner-sus.md`.
