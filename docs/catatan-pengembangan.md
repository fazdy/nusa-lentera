# Catatan Pengembangan Nusa Lentera

Catatan teknis per tahap: keputusan, hasil uji, dan masalah yang ditemukan beserta solusinya.
Catatan ini menjadi bahan README, PANDUAN-KODE, dan slide "Tantangan dan Solusi".

## Lingkungan uji

- MacBook Pro 2020: Intel Core i5, Intel Iris Plus 645, RAM 8 GB.
- Chrome dengan ANGLE (Metal), WebGL 2, device pixel ratio 2.
- three.js r187 (paket `three` 0.187.0), Vite 8.4.3, Node 26.
- Cara mengukur waktu render: loop dihentikan, lalu `render()` diikuti `gl.readPixels()` (memaksa GPU selesai)
  diulang 36 kali; yang dicatat waktu tercepat. FPS di panel pratinjau tidak dipakai karena panel yang tidak
  fokus membatasi `requestAnimationFrame` sekitar 30 fps.

## Tahap 0–1: proyek dan kerangka

- Panel pratinjau tidak menjalankan Vite lewat `npm --prefix … run dev`, jadi `.claude/launch.json` memanggil
  `node FP-Nusa-Lentera/node_modules/vite/bin/vite.js` secara langsung.
- API r187: `THREE.Clock` usang sejak r183 dan diganti `THREE.Timer`. `PCFSoftShadowMap` sudah dihapus,
  jadi dipakai `PCFShadowMap` dengan `shadow.radius` untuk tepi bayangan yang lembut.

## Tahap 2: pulau, laut, dan langit

- Laut awalnya menghitung noise per piksel (hash) dan memakan sekitar 5 ms. Diganti tekstur noise prosedural
  256² (gradien di kanal RG, buih di kanal B) yang cukup dibaca 2 kali per piksel.
- Di three.js, kabut diterapkan setelah tone mapping dan konversi sRGB, jadi piksel yang tertutup kabut penuh
  tampil persis dengan warna hex kabut. Karena itu kubah langit memakai `toneMapped: false`; cakrawala dan
  kabut tampil dengan warna yang sama.
- Bercak gelap di bukit ternyata warna batu di lereng curam (±47°) yang membelakangi matahari. Ambang batu
  dinaikkan dan diberi noise.

## Tahap 3–4: aset, material, dan tekstur

- 16 aset dimodelkan dengan kode: pulau, laut, langit, rumah limasan (×4), mercusuar, kincir, kelapa,
  pohon rindang dan semak, batu, perahu jukung, lentera (×8), gong, karakter, burung camar, awan, dan
  buah kelapa (mesh siap; fisikanya di tahap interaksi).
- Atap limasan: `BufferGeometry` kustom dengan 6 vertex dan 18 indeks, lalu diubah ke non-indexed
  (18 vertex) agar setiap bidang punya normal datar dan UV sendiri.
- Draw call: 173, lalu turun ke 151 (bagian karakter digabung per sendi, kaca jendela tidak ikut shadow map),
  lalu ke 130–140 (8 tiang lentera digambar dengan satu `InstancedMesh`, hitbox tak terlihat untuk klik).
- **Lampu adalah biaya terbesar.** Lampu berintensitas 0 tetap dihitung di setiap piksel: 9 PointLight
  menambah sekitar 3 ms pada 1 juta piksel. Mengubah jumlah lampu yang terlihat memaksa semua material
  dikompilasi ulang: 13 program baru butuh 6,96 detik di ANGLE Metal (cache shader masih kosong), sedangkan
  varian yang sudah ada di cache hanya 20–40 ms.
  Solusi: `LightPool` berisi 5 PointLight tetap yang dipinjamkan ke lentera atau obor yang menyala dan paling
  dekat dengan fokus kamera, dengan bobot yang dihaluskan agar tidak meloncat. SpotLight mercusuar selalu
  `visible` (intensitas 0 saat padam). Jumlah lampu tidak pernah berubah, jadi tidak ada kompilasi ulang.
- `ShaderMaterial` tidak menyertakan chunk `<common>`, jadi konstanta seperti `RECIPROCAL_PI` tidak tersedia.
  Shader Phong gong mendefinisikan `INV_PI` sendiri.
- Shader Phong gong: difus memakai `id = I/π` (setara BRDF Lambert three.js), spekular memakai `is = I`, dan
  peluruhan cahaya titik sama dengan three.js (`1/d²` dikali batas jarak yang halus).
- Waktu render seluruh scene pada siang hari (895×1135 piksel, pixel ratio 1,5): sekitar 14 ms.
- "Pulau Baru": 144–194 ms per pulau. Jumlah geometri dan tekstur di GPU kembali ke angka awal setelah
  empat kali pembuatan ulang (tidak ada kebocoran memori).
- Pohon dan awan bergoyang/bergerak di vertex shader (`onBeforeCompile`); bayangan ikut bergoyang karena
  `customDepthMaterial` ditambal dengan kode yang sama.

## Tahap 5: cahaya, bayangan, dan siklus siang–malam

- Modul `DayNight` (`world/DayNight.js`): jam 0–24 menentukan arah matahari dan bulan, lalu warna langit,
  kabut, dan keempat jenis cahaya diambil dari tabel 15 keyframe yang diinterpolasi linear.
- Lintasan matahari: lingkaran besar yang dimiringkan 20° ke selatan (+z), sesuai posisi matahari
  bulan Desember di Jawa (±7° LS). Bulan hampir purnama, berseberangan dengan matahari, miring ke utara.
- Jenis cahaya: Hemisphere dan Ambient (cahaya sekitar), Directional matahari (shadow map 2048, PCF),
  Directional bulan (tanpa bayangan), Point (lentera dan obor lewat `LightPool`), Spot (mercusuar).
- Faktor malam = 1 − smoothstep(sin elevasi, −0,2, 0,06), yaitu 0 saat matahari di atas 3,4° dan 1 saat
  di bawah −11,5°. Faktor ini menyalakan jendela (emissive), bintang, pendar lentera, sorot mercusuar,
  obor Penjaga (ambang 0,45 untuk menyala dan 0,35 untuk padam, agar tidak berkedip), dan menyembunyikan camar.
- Saat matahari padam, shadow map tidak digambar ulang (`shadow.autoUpdate = false`). Draw call malam 89,
  siang 138.
- Sakelar lampu di panel mengubah intensitas menjadi 0, bukan `visible = false`. Setelah sakelar dimainkan,
  jumlah program shader tetap 29 dan dua frame selesai dalam 45 ms (tidak tersendat).
- Waktu render (895×1135 piksel, pixel ratio 1,5): siang 11,9 ms, senja 13,7 ms, malam dengan 8 lentera
  dan mercusuar menyala 10,4 ms.
- Kontrol waktu: `N` menjeda waktu, `,` dan `.` mundur atau maju 1 jam, `P` menjeda semua animasi (objek
  menerima dt = 0, kamera tetap bisa digerakkan). Panel Waktu berisi jam, kecepatan (jam permainan per
  menit nyata, bawaan 1), dan tombol pintas Pagi, Siang, Senja, Malam.
- Sapuan jam 0–24 dengan langkah 0,01 jam: tidak ada lompatan nilai, NaN, atau matahari yang menyala
  di bawah cakrawala.
- Sorot mercusuar sempat tampak putih pekat karena sisi depan dan belakang kerucut sama-sama dijumlahkan
  (blending aditif). Intensitasnya diturunkan menjadi 0,05 + 0,2 × faktor malam.
- Alat uji browser mengirim tombol titik dan koma dengan `event.code` kosong. `Input` kini menurunkan
  kode dari `event.key` bila `code` kosong (juga berguna untuk keyboard virtual).
- `OrbitControls` dengan `maxPolarAngle` 1,5 rad membuat kamera selalu menunduk minimal 4°, jadi benda
  langit di atas ±23° tidak masuk bingkai. Bulan tampak jelas pukul 17.30–19.00; setelah itu yang
  terlihat adalah kilau bulan di laut.
- "Pulau Baru" dengan siklus baru: geometri 78 → 78, tekstur 15 → 15, dan program shader tetap 30
  setelah enam kali pembuatan ulang.

## Tahap 6: animasi

- Penjaga Lentera kini bergerak sungguhan. `CharacterMotor` (`physics/`) mengurus percepatan horizontal,
  gravitasi 9,81 m/s², lompatan (4,2 m/s, puncak ±0,9 m), dan menapak di permukaan pulau dengan integrasi
  Euler semi-implisit (v diperbarui dulu, lalu p). Pengendalinya cukup mengisi arah gerak: `Patrol`
  selama Mode Jelajah, nanti tombol WASD di Mode Penjaga (Tahap 7).
- Patroli (`objects/Patrol.js`): menyusuri ketiga jalan setapak dari alun-alun, singgah 2–3,5 detik di
  setiap lentera sambil menghadapnya, lalu pulang. Rute dibangun dari titik jalan (`Terrain.paths`) yang
  sudah dijauhkan dari rumah, pohon, dan batu. Perjalanan pulang pertama selalu berlari dan berisi satu
  lompatan; sebelumnya pada seed 123 ketiga undian gagal (peluang 6 %) sehingga animasi lari tidak muncul.
- Telapak kaki sempat melayang 7–11 cm saat kedua kaki terbuka karena naik-turun pinggul dibuat tetap.
  Kini saat diam dan berjalan, tinggi pinggul dihitung dengan kinematika maju (sudut paha dan lutut →
  tinggi telapak), lalu pinggul diturunkan sampai telapak terendah menyentuh tanah. Rata-rata jarak
  telapak ke tanah −0,4 cm; simpangan ±5 cm hanya di lereng, karena tanah di bawah telapak tidak sama
  tinggi dengan tanah di bawah badan.
- Naik-turun badan saat berlari dibalik agar sesuai lari sungguhan: terendah saat kaki tumpu tepat di
  bawah badan, tertinggi saat kedua kaki terbuka dan badan melayang.
- Panjang satu siklus langkah: jalan 1,7 m, lari 3,0 m (dicampur sesuai bobot lari). Fase langkah
  bertambah sebanding jarak tempuh, jadi kaki tidak tergelincir.
- Pendaratan: lutut menekuk dan badan merunduk ±0,35 detik; pinggul turun dari 0,92 m ke 0,77 m lalu
  tegak lagi. Uji lompatan: 0,8 detik di udara, puncak 0,76 m di atas tanah setempat (jalan menurun).
- Saat diam, Penjaga bernapas (dada naik-turun) dan sesekali menoleh.
- Denyut objek terpilih (`fx/SelectionPulse.js`): s(t) = 1 + 0,08 · sin(2π · 2,4 · t) · e^(−t/0,4)
  selama 1,25 detik. Diuji pada rumah: simpangan +6,2 % dan −3,6 %, lalu skala kembali tepat 1.
  Denyut sengaja singkat (bukan terus-menerus) agar tidak bertabrakan dengan gizmo skala di Tahap 8.
- Uji jeda `P`: kincir, sorot mercusuar, perahu, burung, awan, kedip lentera, goyang pohon, ayunan gong,
  laut, kelip bintang, Penjaga, dan jam semuanya beku selama dijeda lalu berjalan lagi.
- Jebakan saat menguji: `import()` dari console memuat salinan modul yang terpisah, karena aplikasi
  memakai URL ber-`?t=` setelah pembaruan HMR. Nilai yang dipakai shader dibaca lewat
  `renderer.properties.get(material).uniforms`.
- Pulau Baru: rute patroli dibangun ulang (170–182 titik, 8 persinggahan, 1–3 lompatan) dan Penjaga
  mulai dari titik awal pulau baru; geometri 75 → 75, tekstur 14 → 14.

## Tahap 7: kamera, tur, dan minimap

- Tiga mode kamera (`core/CameraRig.js`), berganti dengan `C`, dropdown GUI, atau `Esc`/klik untuk keluar
  dari tur. Label mode dan petunjuk tombol tampil di kiri atas (`ui/Hud.js`).
  - Jelajah: OrbitControls dengan damping 0,08; zoom 3–300 m; sudut kutub maksimum 1,5 rad (86°); geser
    sejajar tanah; titik pusat dibatasi 140 m dari pusat pulau (`maxTargetRadius`) dan selalu di atas tanah.
  - Penjaga: titik pusat orbit mengikuti Penjaga setinggi bahu (1,45 m); zoom 2,5–14 m; sudut kutub
    0,35–1,85 rad, jadi kamera boleh sedikit mendongak untuk melihat bulan. Patroli mati selama mode ini.
  - Tur: kurva Catmull-Rom sentripetal tertutup melewati tujuh stasiun (pandangan luas, desa, perahu,
    mercusuar, ujung tanjung, kincir, sisi belakang). Tur pembuka berjalan satu putaran lalu berakhir di
    pandangan luas Mode Jelajah.
- WASD relatif terhadap arah kamera: maju W searah kamera (kesejajaran 1,000), D tegak lurus ke kanan.
  Shift berlari (5,0 m/s), Spasi melompat. Saat `P` aktif Penjaga tidak bisa melompat.
- Perpindahan mode 0,8 s + min(0,6 s, jarak/220): posisi diinterpolasi linear ditambah busur ke atas
  min(18 m, 0,12 · jarak), arah pandang di-slerp dengan quaternion, easing smoothstep 3x² − 2x³.
  Pengukuran awal dengan titik pusat yang diinterpolasi linear dan easing kubik: putaran 19° dalam satu
  frame (Penjaga → Tur). Sekarang, pada 59–60 fps: Jelajah → Penjaga 1,09 s, paling banyak 1,6 m dan 3,1°
  per frame; Penjaga → Tur 0,9 s, 0,65 m dan 4,2° per frame. Keluar dari tur biasanya tanpa perpindahan
  karena kamera sudah di tempatnya, jadi kontrol langsung aktif.
- Kamera tidak menembus tanah: tinggi tanah diambil maksimum dari lima titik (tengah dan ±0,6 m), jarak
  minimum Jelajah 1,0 m, Penjaga 0,45 m, tur 2,5 m, perpindahan 0,8 m. Uji: kamera ditaruh di balik puncak
  bukit (15,7 m) dengan sudut kutub 1,49 → tertahan 1,22 m di atas tanah; titik pusat 5 m di dalam bukit
  terangkat ke permukaan.
- Kamera Penjaga tidak masuk ke bangunan (`physics/Obstacles.js`): setiap rumah, mercusuar, kincir, dan gong
  punya kotak pembatas dalam ruang lokalnya (OBB). Segmen titik pusat → kamera diubah ke ruang lokal lalu
  diuji dengan `Ray.intersectBox`. Panjang lengan pilihan pengguna (`armLength`) dipisah dari panjang aktual
  (`armCurrent`): memendek seketika bila terhalang, memanjang kembali secara eksponensial (laju 5/s).
  Uji: Penjaga 1,2 m di depan rumah, kamera di belakangnya → lengan 1,28 m, kamera di luar dinding; Penjaga
  berjalan menjauh → lengan kembali 5,54 m dalam ±3 detik.
- Dua masalah yang ditemukan saat menguji orbit Penjaga:
  - Jarak orbit menyusut dari 5,54 ke 3,2 m setiap kali kamera ditahan tanah. Penyebabnya, OrbitControls
    membaca posisi kamera yang sudah dinaikkan. Kini jarak dikembalikan ke `armLength` sebelum
    OrbitControls bekerja.
  - Versi pertama penghindar bangunan membuat lengan tersangkut di 2,5 m (jarak minimum OrbitControls).
    Ini diperbaiki dengan memisahkan `armLength` dan `armCurrent`.
- Lintasan tur (`core/TourPath.js`): parameterisasi panjang busur (`getPointAt`), jadi kecepatan bisa diatur
  dalam m/s: 6 m/s di stasiun dan naik halus (smoothstep sepanjang 26 m) sampai 17 m/s di antaranya. Satu
  putaran 610–629 m dan 46–47 detik. Titik fokus memakai kurva kedua dengan parameter t yang sama, lalu
  dihaluskan eksponensial.
  - Kincir dipotret dari sisi arah angin agar baling-baling terlihat penuh, bukan dari samping.
  - Pada seed 2026 lintasan sempat menembus tajuk kelapa. Sekarang 127 penghalang (bangunan dan setiap
    pohon) diperiksa, dan kekurangan tinggi disebar ke sekitarnya dengan jendela kosinus 30 m.
  - Uji 7 seed: kamera tur paling rendah 4,29 m di atas tanah dan 2,84 m di atas tajuk pohon; pengangkatan
    terbesar 9,9 m (seed 33).
- `P` menjeda tur (tur memakai waktu animasi), sedangkan perpindahan dan orbit tetap memakai waktu nyata.
- Minimap (`ui/Minimap.js`): OrthographicCamera 60 m di atas pusat pulau dengan utara di atas
  (`camera.up = (0, 0, −1)`). Lebar area mengikuti kotak pembatas daratan + 10 m (setengah lebar 76–79 m
  untuk seed yang diuji). Ukuran kotak 24 % sisi terpendek layar, dibatasi 140–230 px. Digambar sebagai
  pass kedua dengan `setViewport`/`setScissor`/`setScissorTest`.
  - Ikon hanya di layer MAP_ICON: kerucut pandang kamera utama (selebar FOV horizontal), panah Penjaga,
    dan titik lentera (kuning menyala, abu-abu padam).
  - Titik lentera adalah satu `THREE.Points` dengan shader sendiri: lingkaran dari `gl_PointCoord`, ukuran
    tetap dalam piksel layar.
  - Langit, awan, burung, karakter, lentera, gong, sorot mercusuar, serta dinding dan lantai rumah ada di
    layer MAIN_ONLY. Dengan itu draw call pass minimap turun dari 73 ke 38.
- Lampu tetap terlihat oleh kedua kamera. Seandainya jumlah lampu berbeda per kamera, setiap material
  berganti program shader dua kali per frame.
  - Shadow map hanya diperbarui sebelum render utama (`shadowMap.autoUpdate = false`, `needsUpdate = true`).
    Tanpa ini, pass minimap menghitung bayangan lagi, dan `WebGLShadowMap` mematikan scissor test sehingga
    clear minimap menghapus seluruh kanvas.
  - `renderer.info.autoReset = false` dengan `info.reset()` sekali per frame, jadi statistik menghitung
    kedua pass.
- Biaya minimap (25 render tersinkron dengan `readPixels`, waktu minimum):
  - Siang pandangan luas: 18,7 → 21,8 ms (137 → 175 draw call).
  - Malam Mode Penjaga: 12,1 → 15,2 ms (34 → 72 draw call).
  - Jadi sekitar 3 ms per frame. Dalam pemakaian biasa aplikasi tetap 59–60 fps. `M` menyembunyikan minimap.
- Pulau Baru di setiap mode:
  - Penjaga mulai lagi di titik awal pulau baru dengan kamera 5,54 m di belakangnya.
  - Tur dilanjutkan dari titik terdekat lintasan baru.
  - Kamera Jelajah tidak dipindah ke pose baru; hanya penahan tanah yang menggesernya bila perlu (2,66 m
    pada seed 98765).
  - Geometri 79 → 77, tekstur 14 → 14, program shader 31 → 31 (bertambah satu dari tahap 6 karena shader
    titik lentera).
- Ukuran layar: bingkai minimap tepat menempel pada viewport-nya di 597×757 (143 px) dan 768×1024 (184 px).
  Lebar pesan HUD dibatasi `clamp(200px, 100vw − 300px, 440px)` agar tidak tertutup panel GUI di layar sempit.
- Build produksi (`npm run build`, lalu `vite preview`): 57 modul, JS 760 kB (gzip 202 kB); console bersih,
  tur pembuka, `C`, dan minimap berjalan sama seperti di server dev.

## Tahap 8: interaksi pengguna

- Masukan (`core/Input.js`): keyboard memakai `KeyboardEvent.code` (posisi fisik tombol), dengan cadangan dari
  `event.key` untuk keyboard virtual dan event tanpa `code`. Aksi sekali tekan didaftarkan per kode tombol;
  tombol gerak dibaca dari himpunan tombol yang sedang ditekan. Tombol diabaikan selama fokus ada di kolom
  ketik panel GUI (diuji: mengetik `1`, `,`, `c` di kolom angka tidak memicu gizmo, jam, atau mode kamera).
  - Pointer: tekan-lepas dianggap tap bila tombol kiri, geseran < 6 px, dan < 500 ms. Seretan kamera, dua
    jari, dan tekanan pada pegangan gizmo bukan tap.
  - Urutan listener `pointerdown` di kanvas: OrbitControls → Input (App) → TransformControls. App sempat
    keluar dari tur, dan pegangan gizmo menandai tekanan itu "terpakai" lewat event `mouseDown`.
- Memilih objek (`interaction/Picker.js`): Raycaster dengan layer WORLD + MAIN_ONLY, karena lentera, gong,
  karakter, dan dinding rumah hanya ada di layer 2. Target yang `visible = false` disaring dulu (Raycaster
  tidak memeriksa `visible`). Sorot mercusuar diberi `userData.noPick`.
  - InstancedMesh (kelapa, pohon, semak, batu, burung, kelapa lempar) menghasilkan `instanceId`. Objek lain
    naik ke induk yang punya `userData.info`. Burung dan kelapa lempar bergerak, jadi bounding sphere-nya
    dihitung ulang sebelum memilih (`userData.dynamicBounds`).
  - Tanah tidak dimasukkan ke Raycaster (mesh 80 ribu segitiga). Sebagai gantinya, sinar dijalankan di atas
    heightfield (langkah max(0,25 m, 1 % jarak), lalu 14 kali bisection). Objek di balik bukit tidak terpilih.
- Umpan balik pilihan: cincin emas mengikuti permukaan tanah atau air (`fx/SelectionRing.js`, 4 baris × 72
  segmen, tepi gelap agar tetap terlihat di pasir terang), denyut skala 1,25 detik (Tahap 7), dan panel info
  (`ui/InfoPanel.js`).
  - Panel berisi judul, deskripsi, "Teknik grafika", status objek (misalnya kecepatan Penjaga, status lentera,
    jumlah vertex atap), posisi–rotasi–skala, dan matriks model 4×4.
  - Panel diperbarui 10 kali per detik, dan DOM hanya ditulis bila teksnya berubah.
  - Rotasi ditampilkan sebagai sudut Euler berurutan Y → X → Z. Dengan urutan XYZ, rumah yang hanya diputar
    sekitar sumbu y terbaca (−180°, −15,1°, −180°); dengan YXZ terbaca (0°, −90°, 0°).
- Gizmo (`interaction/Transformer.js`): `TransformControls` dengan tombol `1` geser (ruang dunia), `2` putar,
  `3` skala (ruang lokal). Tombol yang sama sekali lagi melepas gizmo. Hanya objek ber-`userData.selectable`
  (rumah, mercusuar, kincir, gong, lentera, perahu) yang bisa ditransformasi; instance hanya ditampilkan
  matriksnya.
  - OrbitControls dimatikan selama gizmo diseret (event `dragging-changed`), dan matriks di panel ikut berubah.
  - Batas: skala 0,25–4, posisi x/z ±115 m, y −8 sampai 40 m. Tombol Reset mengembalikan pose awal.
  - Setelah seretan selesai, lintasan tur dibangun ulang (18 ms) dan patroli membaca posisi lentera baru.
  - Uji dengan seretan mouse sungguhan pada gong: geser +3,468 m hanya di sumbu x, kamera bergeser 0,0000;
    putar −90° → 2,06°; skala y 1,941. Reset mengembalikan (−2,18; 3,14; 17,36), −90°, skala 1.
- Misi lentera (`interaction/Quest.js`): `E` di Mode Penjaga menyalakan lentera padam terdekat dalam jarak
  mendatar 2,5 m. Penjaga menghadap lentera dan mengangkat obor (aksi `nyalakan`, 0,95 detik). Sumbu
  tersulut 0,3 detik kemudian, disertai percikan 64 partikel, bunyi, chip progres "Lentera n/8", dan pesan
  singkat. Petunjuk "Tekan E untuk menyalakan lentera" muncul di tengah bawah saat dekat lentera padam.
  - Setelah 8/8: mercusuar menyala (sorot berputar) dan pesan besar "Delapan lentera menyala!" tampil.
    Kembang api ditambahkan di Tahap 10.
  - Tombol GUI "Nyalakan 8 lentera" dan "Padamkan lentera" juga lewat `Quest`, jadi progres, percikan, dan
    event misi selesai tetap berlaku. "Padamkan" memulai misi dari awal dan mematikan mercusuar.
- Partikel (`fx/ParticlePool.js`): kolam CPU dalam satu `THREE.Points` dengan `ShaderMaterial`. Setiap
  partikel punya posisi, kecepatan, umur, warna awal–akhir, dan ukuran.
  - Integrasi Euler semi-implisit: v ← (v + g·dt)·e^(−k·dt), lalu p ← p + v·dt.
  - Ukuran titik mengikuti jarak: `gl_PointSize = ukuran · H / (2 tan(fov/2)) / jarak`, dengan H tinggi
    drawing buffer dalam piksel.
  - Dua kolam: percikan api (blending aditif) dan cipratan/debu (blending normal). Kolam kosong
    disembunyikan, jadi tidak menambah draw call.
- Lempar kelapa (`physics/Coconuts.js`): `L` di Mode Penjaga. Kelapa muncul di tangan kiri Penjaga pada
  detik 0,32 animasi `lempar`, ke arah pandang kamera.
  - Sudut lempar = sudut dongak kamera + 0,5 rad, dibatasi 9°–60°. Kelajuan 11 m/s ditambah kecepatan
    Penjaga, dengan putaran balik (backspin).
  - Fisika dengan langkah tetap 1/120 s: gravitasi, hambatan udara kuadratik, pantulan dengan koefisien
    restitusi 0,4, menggelinding (ω = n × v / R), gesekan statis sampai diam, gaya apung dan redaman air.
  - Satu InstancedMesh berisi paling banyak 12 kelapa; yang tertua diganti. Kelapa hilang setelah 120 detik.
  - Saat jatuh ke air muncul cipratan dan bunyi plung; saat menghantam tanah muncul debu dan bunyi buk.
  - Uji lempar 11 m/s pada 0,6 rad dari pantai: puncak 1,78 m di atas titik lepas (tanpa hambatan 1,97 m),
    masuk air setelah 1,57 detik pada jarak 12,7 m, lalu mengapung dengan selisih ±0,02 m dari permukaan
    gelombang.
  - Uji jatuh dari 3 m: rasio pantulan 0,41, 0,42, 0,35, lalu diam 0,17 m di atas tanah (= jari-jari).
- Tumbukan Penjaga (`physics/CharacterMotor.js`): Penjaga dianggap lingkaran berjari-jari 0,3 m.
  - Batang pohon dan batu: 70 lingkaran tetap (`island.staticColliders`, jari-jari 0,35/0,4/0,9 × skala).
  - Objek desa dibaca dari `matrixWorld` setiap frame, jadi objek yang dipindah gizmo tetap menghalangi.
    Rumah dan gong dianggap kotak berarah (OBB 2D); lentera, mercusuar, dan kincir dianggap lingkaran.
  - Penetrasi didorong keluar lewat sumbu penetrasi terkecil, dan kecepatan ke arah dinding dihapus.
  - Laut dalam: langkah yang membuat tanah di bawah kaki < −0,55 m dibatalkan per sumbu. Bila Penjaga sudah
    terlanjur di laut dalam, ia tetap boleh bergerak ke tempat yang lebih dangkal.
  - Patroli melewati titik rute bila jaraknya tidak berkurang 0,1 m selama 1,5 detik.
  - Uji: patroli 10 menit tanpa satu pun frame terhalang; berlari ke laut berhenti di tanah −0,549 m;
    berjalan ke rumah berhenti tepat di tepi kotak + 0,3 m; berjalan ke pohon kelapa berhenti di 0,610 m
    (= r pohon + 0,3 m).
- Kontrol sentuh: OrbitControls menangani satu jari (memutar) dan dua jari (cubit untuk zoom, geser di Mode
  Jelajah). Ketuk objek memilihnya, seperti klik.
  - Mode Penjaga di perangkat sentuh (`(pointer: coarse)` atau kanvas pernah disentuh) menampilkan joystick
    di kiri bawah dan tombol E, L, Lompat di atas minimap (`ui/TouchControls.js`).
  - Joystick: simpangan < 0,15 diabaikan; 0,15–0,85 berjalan dengan kelajuan 35–100 %; > 0,85 berlari.
  - Event pointer joystick dihentikan (`stopPropagation`), karena OrbitControls mendengarkan `pointermove`
    di `document`. Tanpa itu, jari di joystick ikut terbaca sebagai jari pemutar kamera.
  - Chip mode kamera di HUD bisa diklik atau diketuk (sama dengan `C`).
  - Layar sempit (≤ 540 px): panel GUI mulai dalam keadaan terlipat. Chip HUD turun ke bawah judul GUI,
    petunjuk naik ke atas tombol sentuh, dan panel info naik di atas joystick.
  - Uji di emulasi 375×812 dengan PointerEvent bertipe `touch`: satu jari memutar −28°; cubit dua kali
    lebih lebar → jarak 5,54 → 2,77 m; joystick setengah → 1,08 m/s, penuh → 5,0 m/s searah pandangan
    (kesejajaran 0,996). Saat joystick dan kamera dipakai bersamaan, OrbitControls hanya melacak jari kamera.
- Masalah yang ditemukan dan solusinya:
  - Spasi menekan tombol GUI yang sedang fokus. Setelah tombol "Nyalakan 8 lentera" diklik, Spasi untuk
    melompat ikut menyalakan semua lentera. Penyebabnya, lil-gui menghentikan propagasi keydown/keyup dari
    elemennya, jadi Input tidak menerima tombol itu, sedangkan browser mengklik tombol saat Spasi dilepas.
    Kini Input mendengarkan pada fase capture dan melepas fokus tombol atau kotak centang GUI bila tombol
    permainan ditekan.
  - Zoom di Mode Penjaga (roda mouse dan cubit) hilang pada frame berikutnya. Ini bug dari Tahap 7:
    OrbitControls menerapkan zoom langsung di dalam event, di antara dua frame, lalu `restoreArm()`
    mengembalikan jarak ke `armLength` lama. Kini perubahan di dalam event dikenali dari event `change`
    di luar `update()` rig. Zoom dihitung sebagai rasio jarak sekarang terhadap jarak akhir frame
    sebelumnya, setelah jarak itu dibatasi 2,5–14 m.
    - Uji cubit ×2: 5,54 → 2,77 m. Tiga takik roda mouse: ×0,857.
    - Memutar kamera tidak mengubah panjang lengan.
    - Saat lengan terdesak dinding rumah menjadi 1,28 m, memutar maupun zoom tidak merusak panjang pilihan
      5,54 m, dan lengan kembali 5,54 m setelah Penjaga menjauh. Zoom masuk diabaikan selama lengan masih
      di bawah 2,5 m.
  - Cincin pilihan versi pertama hampir tak terlihat di pasir terang. Kini warnanya emas pekat dengan tepi
    gelap.
  - Penjaga yang terhalang dinding tidak berbalik menghadap arah tombol. Kini saat terhalang ia menghadap
    arah tombol, bukan arah kecepatan yang tersisa.
  - Pesan besar misi selesai tertutup panel GUI. Kini pesan dipusatkan di area kiri panel GUI.
  - `Character.dispose()` akan membuang geometri kelapa yang dipakai bersama. Kini geometri bersama dilewati.
- Kinerja: pandangan desa pada sore hari (597×757) 32,7 fps. CPU `update` median 5,0 ms; render tersinkron
  25–27 ms, 169 draw call, 582 ribu segitiga. Jadi pandangan ini dibatasi GPU, dan beban itu sudah ada
  sebelum Tahap 8. Tahap 8 hanya menambah satu draw call cincin saat ada objek terpilih.
  - Mode Penjaga di desa dengan 3 kelapa (1024×768): CPU `update` median 3,9 ms (p90 4,5 ms).
    `nearestUnlit` 0,8 µs per panggilan.
- Uji kontrol tabel 7.5 dengan tombol dan mouse sungguhan (1024×768):
  - `Esc` keluar dari tur. Scroll: zoom 43,2 → 33,2 m. Seret kiri: putar −71,7° tanpa memilih objek.
  - Seret kanan (event sintetis): titik pusat bergeser 5,58 m sejajar tanah.
  - Klik rumah → panel info; `1` → gizmo Geser; `Esc` → pilihan batal.
  - Mode Penjaga: `C`; W 1,6 m/s; Shift+W 5,0 m/s; panah; Spasi (3 tekan → 3 lompatan, puncak 0,83 m).
  - Aksi: `E` (1/8); `L`; `M`; `N` (jam berhenti); `.`/`,` (±1 jam); `P` (waktu animasi berhenti).
  - `R` (hujan), `G` (Edukasi), dan `H` (bantuan) dikerjakan di Tahap 10, 11, dan 9.
- Build produksi: 68 modul, JS 831 kB (gzip 222 kB), CSS 5,9 kB; console bersih.

## Tahap 9: UI, HUD, dan bantuan

- Layar pembuka (`index.html`, `ui/StartScreen.js`): judul, cerita singkat, ringkasan kontrol, bilah progres,
  tombol Mulai dan Bantuan. Markup dan CSS-nya statis di `index.html`, sedangkan `App.js` beserta three.js
  diimpor secara dinamis. Jadi layar pembuka tampil tanpa menunggu 850 kB JavaScript.
  - Waktu tampil pertama (first contentful paint) di server dev: 1.720 ms → 200–280 ms; build produksi 152 ms.
  - `App.load()` membangun dunia dalam delapan langkah dan memberi browser kesempatan menggambar di antaranya,
    jadi bilah progres mengikuti pekerjaan yang benar-benar selesai. Bobot setiap langkah diambil dari waktu
    terukur (ms): WebGL 65, daratan 246, desa 45, mercusuar dan kincir 18, vegetasi 48, laut dan langit 72,
    Penjaga dan misi 69, panel 18, shader 726, frame pertama 266.
  - Shader dikompilasi dengan `renderer.compileAsync()`. Jumlah program yang siap dibaca dari
    `program.isReady()` (`KHR_parallel_shader_compile`) dan ditulis di layar, misalnya "Menyiapkan shader
    11/36". Sisanya (6 varian shadow map) terkompilasi di frame pertama, sebelum tombol Mulai aktif.
  - Pulau siap dalam ±1,45 detik (pemuatan pertama versi ini 3,9 detik). Rincian setiap langkah ada di
    `nusaLentera.loadTimes`.
  - Setelah siap, pulau tampil hidup di belakang judul dengan kamera di titik awal tur. Pulau digeser ke area
    yang tidak tertutup kartu dengan proyeksi tidak simetris (`camera.setViewOffset`), lalu kembali ke tengah
    dalam 1,6 detik setelah Mulai ditekan. Tur berangkat dari kecepatan nol (dipercepat 2,5 detik).
  - Bila WebGL 2 tidak tersedia atau modul gagal dimuat, layar yang sama menampilkan pesan yang bisa dipahami.
    Diuji dengan mematikan `getContext` di sebuah iframe.
- HUD (`ui/Hud.js`): nama aplikasi, jam dan ikon fase hari (berubah menjadi ikon jeda saat `N` atau `P`), mode
  kamera, FPS (memerah di bawah 30), delapan kotak progres lentera, pesan singkat, petunjuk, dan tombol Bantuan.
  - DOM hanya ditulis bila teksnya berubah. Biaya `updateHud` sekitar 1 µs per frame.
  - Pesan fase hari: saat Senja dan Malam tiba selama masih ada lentera padam. Fase harus bertahan 0,6 detik
    dulu, jadi menggeser slider jam tidak memunculkan pesan beruntun.
  - Selama tur, petunjuk menyebut tempat yang sedang dilihat (`TourPath.placeAt`), misalnya "Mercusuar".
- Bantuan (`ui/Help.js`, `H`): elemen `<dialog>` dengan `showModal()`, jadi selalu paling atas, elemen di
  belakangnya tidak bisa diklik, dan fokus kembali ke tempat semula. Ditutup dengan `H`, `Esc`, tombol Tutup,
  atau klik di luar kotak.
  - `Input.setModal()` memblokir tombol permainan selama bantuan atau layar pembuka tampil. Jam dan tur juga
    ditahan, sedangkan ombak, angin, dan kincir tetap bergerak.
  - Isi: tabel kontrol (keyboard, sentuh, fungsi), tujuan misi, dan arti ikon. Muat di 1024×768 tanpa
    menggulir. Di ponsel kolom keyboard hilang dan langkah misi menyebut gerakan sentuh.
- Panel Pengaturan (`ui/ControlPanel.js`, lil-gui): Waktu, Kamera, Cahaya, Cuaca, Material Phong (gong),
  Edukasi, Performa, Pulau, dan Reset. Hanya grup Waktu yang terbuka saat mulai.
  - Cuaca (`world/Weather.js`): prasetel Cerah, Berangin, Berkabut, atau "Atur sendiri" untuk angin, kabut,
    gelombang, dan awan. Nilai bergerak halus ke tujuannya. Hujan ditambahkan di Tahap 10.
  - Material Phong: ka, kd, ks, α, dan warna gong, dengan prasetel Perunggu, Logam mengilap, dan Plastik.
    Tombol "Lihat gong dari dekat" menerbangkan kamera ke depan gong.
  - Edukasi (`edu/Education.js`): wireframe, serta sumbu dunia dan grid 10 m.
  - Performa: resolusi (0,75–1,5 piksel per piksel CSS), bayangan matahari, grafik FPS, draw call, segitiga.
  - Reset: pengaturan awal, posisi semua objek, atau misi. Tombol "Pengaturan awal" memakai `controller.reset()`
    untuk setiap kontrol yang didaftarkan lewat `setting()`.
- Gaya tampilan (`ui/styles.css`): font sistem, satu warna panel gelap semitransparan, aksen emas lentera.
  Rasio kontras dihitung untuk kasus terburuk, yaitu latar putih di balik panel (batas WCAG AA 4,5). Teks
  layar pembuka diukur dari tangkapan layar: paling rendah 5,1 (cerita, di tepi gradasi).

  | Panel | Teks | Teks redup | Emas | Merah (FPS rendah) |
  |---|---|---|---|---|
  | HUD (opasitas 0,84) | 11,2 | 6,9 | 8,2 | 6,1 |
  | Info, petunjuk, Pengaturan (0,92) | 14,6 | 9,0 | 10,7 | 8,0 |
  | Bantuan (0,96) | 16,3 | 10,0 | 12,0 | 8,9 |

- Masalah yang ditemukan dan solusinya:
  - Pesan "Delapan lentera menyala!" berada di tengah layar dan menutupi mercusuar persis saat lampunya menyala.
    Kini pesan tampil di atas petunjuk, di bagian bawah layar.
  - Sumbu dari `THREE.AxesHelper` hampir tidak terlihat, karena garis WebGL selalu setebal 1 piksel. Diganti
    panah dari tabung dan kerucut dengan warna yang sama seperti gizmo.
  - Hitungan segitiga turun dari 584.130 menjadi 2.236 saat wireframe, karena renderer mencatatnya sebagai garis.
    Kini dihitung dari jumlah garis dibagi tiga (584.130, sama dengan mode biasa).
  - Slider jam menampilkan jam desimal (16,75) sedangkan HUD menulis 16.45. Kini label slider memakai format HUD.
  - Label tombol memakai huruf berbeda di hasil build. Penyebabnya `font: 600 0.86em/1.5 inherit` tidak valid:
    server dev mengabaikan baris itu saja, sedangkan peminify CSS menggabungkannya dengan `font-family` di
    bawahnya sehingga keduanya gugur. Kini ditulis sebagai properti terpisah.
  - Ponsel mendatar (740×360): tombol Mulai berada di luar layar dan panel Pengaturan menutupi tombol aksi.
    Kini kartu judul diringkas dan panel mulai terlipat bila tinggi layar ≤ 480 px.
  - Ponsel tegak (375×812): chip HUD memakan empat baris. Kini tiga baris, karena label tombol keyboard
    disembunyikan di layar sentuh.
- Uji dengan mouse dan tombol sungguhan:
  - Mulai dengan klik dan `Enter`. `C` dan `N` di layar pembuka diabaikan; `C`, `M`, dan `P` selama bantuan
    terbuka juga diabaikan. Menutup bantuan dengan `Esc` tidak mengakhiri tur.
  - Pengaturan awal: 15 kontrol yang diubah kembali ke nilai semula. Posisi semua objek: rumah yang digeser
    gizmo 17,6 m kembali tepat ke (−3,30; 3,12; 29,91). Ulangi misi: 8 → 0 lentera dan mercusuar padam.
  - Pulau Baru: pengaturan gong dan wireframe tetap berlaku. Membangun seed 2026 lagi menghasilkan sidik (hash)
    vertex, matriks instance, dan pose objek yang identik. Setelah enam kali membangun pulau, jumlah geometri
    (66–69), tekstur (15), dan program shader (38) tidak bertambah.
  - Sakelar lampu, eksposur, dan wireframe tidak menambah program shader, jadi tidak ada jeda kompilasi.
  - Tata letak diperiksa di 1440×820, 1280×800, 1024×768, 820×640, 600×700, 740×360, dan 375×812.
- Kinerja (1440×820, seluruh pulau terlihat, render tersinkron): rasio 1,5 → 36,7 ms; 1,25 → 31,9 ms;
  1,0 → 27,6 ms. Minimap ±2 ms. Wireframe 77–80 ms, karena 1,75 juta garis; tidak dipakai saat mengukur FPS.
- Build produksi: 75 modul; layar pembuka JS 4,4 kB dan CSS 13,6 kB; aplikasi 850 kB (gzip 229 kB).

## Tahap 10: fitur bonus

- Hujan (`fx/Rain.js`, `shaders/rain.vert` dan `splash.vert`): 8.000 tetes dan 900 cipratan, masing-masing satu draw
  call. Posisinya dihitung di vertex shader dari benih acak; CPU hanya mengirim beberapa uniform per frame.
  - Tetes dibungkus (`mod`) ke kotak 38 × 22 × 38 m di depan kamera dan posisinya tetap terhadap dunia, jadi hujan
    tidak ikut terseret saat kamera bergerak. Goresannya adalah motion blur: kecepatan × bukaan rana 1/20 detik.
  - Goresan yang lebih sempit dari 1,4 piksel ditebalkan tetapi dibuat lebih transparan. Tanpa itu hujan di kejauhan
    berkedip.
  - Cipratan membaca ketinggian medan dari tekstur R32F (`Terrain.groundTexture`) dengan `texelFetch`. Riak di laut
    digambar shader laut (`uRain`).
  - Cuaca (`world/Weather.js`): prasetel Hujan menambah angin, kabut, gelombang, dan awan mendung, meredupkan matahari,
    serta menggelapkan tanah basah. `R` menyimpan cuaca sebelumnya dan mengembalikannya saat hujan reda.
- Kunang-kunang (`fx/Fireflies.js`): 200 titik aditif. Dua pertiganya berkelompok tujuh-tujuh di pohon dan semak dengan
  kedip hampir serempak, sisanya di sepanjang jalan. Muncul mulai senja, hilang saat hujan, dan menyingkir bila Penjaga
  mendekat. Jumlahnya tepat 200 di seed 7, 42, 99, 12345, dan 2026, dan tidak ada yang di laut atau di dalam bangunan.
- Kembang api (`fx/Fireworks.js`): dimulai 1,1 detik setelah lentera kedelapan menyala. Di Mode Penjaga kamera terbang ke
  seberang mercusuar dan jam dipercepat ke 19.30 bila langit masih terang.
  - Roket diluncurkan dengan v₀ = √(2·g·Δh). Pola ledakan: bola, cincin, dan dahan. Cahayanya menerangi pulau dan
    terpantul di laut. Bunyinya terlambat sesuai jarak dibagi 343 m/s.
- Fisika kelapa (`physics/Solids.js` dan `physics/Coconuts.js`): kelapa memantul di bangunan, perahu, batu, gong, serta
  batang pohon, dan menembus daun.
  - Yang diuji adalah segitiga mesh yang digambar: bola pembatas, jarak ke bidang, lalu titik terdekat pada segitiga.
    Segitiga baru dihitung ke koordinat dunia bila ada kelapa di dekatnya.
  - Tanah dan bangunan memakai satu fungsi respons yang sama (`respond`). Benturan di bawah 0,8 m/s tidak dipantulkan,
    supaya kelapa tidak bergetar saat akan berhenti.
  - Sub-langkah juga dibatasi jaraknya, paling jauh setengah jari-jari kelapa, supaya kelapa cepat tidak melompati
    dinding tipis.
  - Benda yang bergerak memberi kecepatan permukaannya ke kelapa, jadi bilah kincir bisa memukul kelapa.
  - Kelapa saling bertumbukan. Kelapa yang diam dibangunkan bila ada objek yang dipindah gizmo.
  - Gong berbunyi dan berayun bila terkena lemparan (berdiri 3 m di depannya, lalu tekan `L`).
- Peragaan bonus (`ui/BonusDemo.js`): sembilan tombol di panel. Setiap peragaan mengatur jam, cuaca, dan kamera serta
  menulis keterangan tekniknya di kiri atas. Setelah selesai, cuaca, material gong, dan pulau kembali seperti semula;
  jam dan posisi kamera dibiarkan supaya pengguna bisa melanjutkan dari sana.
  - Langkahnya dihitung di loop animasi, bukan `setTimeout`, jadi ikut berhenti saat `P` atau Bantuan. Memulai
    peragaan lain membatalkan yang sedang berjalan.
  - Titik pandang dicari dari medan, bangunan, dan pohon, bukan ditulis tetap. Diperiksa di lima seed.
  - Peragaan pulau baru mengembalikan seed semula beserta lentera yang sudah dinyalakan pemain.
- Potongan kode untuk slide ada di `docs/potongan-kode-shader.md`. Setiap baris dicocokkan dengan berkas sumbernya
  memakai skrip; ulangi pencocokan itu bila kode shader atau fisika diubah.

- Masalah yang ditemukan dan solusinya:
  - Kemunculan pertama efek tersendat: frame pertama kunang-kunang 114 ms dan hujan 24 ms. Penyebabnya pemakaian
    pertama program shader menunggu driver. Kini semua efek digambar sekali di balik layar pembuka (`App.warmUp`,
    ±80 ms), dan frame pertamanya menjadi 2 ms dan 8 ms.
  - Browser mencabut konteks WebGL saat skrip uji menggambar lebih dari seribu frame tanpa jeda. Layar menjadi putih tanpa
    penjelasan, lalu browser menolak WebGL selama beberapa menit. Skrip ujinya diperbaiki. Programnya kini menampilkan
    pesan saat konteks hilang dan pulih sendiri bila konteks kembali. Diuji dengan `WEBGL_lose_context`: pulau,
    bayangan, tekstur, dan minimap kembali utuh.
  - Cipratan pertama terlihat seperti bulatan berbaris. Kini cincin tipis dengan lima butir kecil.
  - Siang saat hujan terlalu gelap. Peredupan matahari dikurangi dari 82 % ke 75 % dan cahaya langit dinaikkan 90 %.
  - Warna emas dan merah kembang api tampak putih karena blending aditif. Warna awalnya dibuat lebih pekat.
  - Pesan "Senja tiba" menimpa keterangan peragaan. Kini pesan itu tidak muncul selama peragaan.
  - Panel menutupi minimap bila dua grup panjang terbuka. Kini grup lain dilipat bila panel tidak muat di atas minimap.
  - Kamera Jelajah tidak bisa menengadah, jadi bintang hampir tidak terlihat. `flyTo` kini punya pilihan `lookUp`.
- Uji fisika:
  - 800 lemparan acak berkecepatan 8–25 m/s ke empat rumah dan mercusuar, sepertiganya dengan frame 50 ms: tidak ada
    kelapa yang menembus dinding.
  - Energi kelapa tidak pernah bertambah di darat. Di laut bertambah sedikit karena gaya apung.
  - Lemparan ke batang kelapa, pohon, dan tiang lentera: 18 dari 18 kena untuk masing-masing. Bilah kincir memukul
    kelapa 9 dari 12 kali, paling keras 10,8 m/s.
  - Batu: kelapa yang dijatuhkan dari atas mengenai 28 dari 28 batu. Dari 302 lemparan mendatar, 301 mengenai batu dan
    satu menyentuh tanah lebih dulu. Tidak ada yang berakhir di dalam batu.
  - Kelapa yang jatuh ke perahu tetap di dalam perahu selama 8 detik. Kelapa di teras jatuh ke tanah setelah rumahnya
    digeser.
  - Biaya 12 kelapa yang bergerak di atap: 0,3 ms per frame.
- Uji fungsional dari rencana: F10 (kedelapan lentera menyala, lalu mercusuar, pesan, dan kembang api), F11 (`L`: kelapa
  terbang, memantul, lalu diam di tanah atau mengapung di laut), dan F14 (`R`: hujan turun dan kabut menebal) lulus.
- Uji lain:
  - Hujan tidak ikut menjadi wireframe dan tidak tampil di minimap. `P` membekukan tetes di udara. Selama Bantuan
    terbuka jam berhenti, sedangkan hujan tetap turun.
  - Pengaturan awal mengembalikan hujan, suara, dan wireframe. Pulau Baru saat hujan dan kembang api tidak menimbulkan
    galat.
  - Setelah enam kali Pulau Baru jumlah geometri (137) dan tekstur (17) tetap.
  - Tata letak peragaan diperiksa di 1440×820, 740×360, dan 375×812. Di layar sempit panel melipat sendiri.
- Kinerja (1440×820, rasio 1,5, seluruh pulau terlihat, render tersinkron). Cerah dan hujan diukur bergantian, masing-masing
  dua kali 40 frame, lalu dirata-ratakan:

  | Kondisi | Cerah | Hujan | Selisih | Draw call cerah / hujan |
  |---|---|---|---|---|
  | 16.00 | 28,3 ms | 29,8 ms | 1,5 ms | 178 / 180 |
  | 21.00 | 24,4 ms | 25,1 ms | 0,7 ms | 114 / 115 |

  Kembang api penuh: rata-rata 19,1 ms per frame selama 823 frame, tidak ada yang di atas 70 ms.
- Suhu laptop sangat berpengaruh. Setelah pengujian panjang, macOS membatasi CPU sampai 30 %
  (`pmset -g therm`, nilai `CPU_Speed_Limit`) dan pandangan yang sama naik menjadi 45–48 ms.
- Build produksi: 87 modul; layar pembuka JS 4,5 kB dan CSS 13,6 kB; aplikasi 895 kB (gzip 245 kB). Kesembilan
  peragaan dijalankan di build ini: 14,2–22,3 detik, tanpa galat.

## Tahap 11: Mode Edukasi

- `G`, atau sakelar Pengaturan › Edukasi › Mode Edukasi (G), menyalakan wireframe, vektor normal, kotak pembatas,
  sumbu dan grid, helper lampu, frustum bayangan, statistik renderer, dan matriks MVP. Bila ada alat yang menyala, `G`
  mematikan semuanya. Setiap alat juga punya sakelar sendiri di grup Edukasi.
  - Tekstur UV papan catur dan lintasan tur tidak ikut `G` karena mengganti rupa pulau dan memenuhi layar. Keduanya
    dinyalakan dari panel.
- Garis tebal (`edu/LineBatch.js`): WebGL hanya menjamin garis setebal 1 piksel, dan garis setipis itu hampir hilang di
  proyektor. LineSegments2 (addon three.js) menggambar setiap ruas sebagai dua segitiga yang dilebarkan di vertex
  shader. Semua ruas dalam satu LineBatch digambar dengan satu draw call (instancing). Buffernya dialokasikan sekali,
  lalu setiap frame hanya bagian yang terpakai yang dikirim ulang (`addUpdateRange`).
- Alat bantu ada di scene sendiri dan digambar sebagai pass kedua, setelah pulau dan tanpa menghapus buffer kedalaman.
  Garisnya tetap tertutup bukit di depannya. Alat bantu tidak tampil di minimap, tidak ikut menjadi wireframe, dan
  tidak terhitung dalam statistik pulau; draw call-nya ditampilkan terpisah ("Alat bantu +n").
- Objek terpilih (`edu/SelectionHelpers.js`), baik Group (rumah, gong, lentera, mercusuar, kincir, perahu, Penjaga)
  maupun satu instance InstancedMesh (pohon kelapa, pohon rindang, semak, batu, burung camar, buah kelapa):
  - Vektor normal setiap vertex, ditransformasi dengan matriks normal (M₃ₓ₃⁻¹)ᵀ. Paling banyak 24.000 normal; objek
    yang lebih besar hanya digambar setiap vertex ke-n. Panjangnya 4,5 % diagonal objek (0,05–0,55 m). Warnanya gelap
    di permukaan dan terang di ujung, jadi arahnya terbaca.
  - OBB biru muda (kotak di ruang lokal, ikut berputar), AABB kuning (sejajar sumbu dunia, dari 8 sudut OBB), dan sumbu
    lokal dari pivot: kolom 1–3 matriks model.
  - Semuanya dihitung ulang hanya bila salah satu matriks berubah: gizmo, animasi Penjaga, bilah kincir, camar, atau
    buah kelapa yang terbang.
- Lampu (`edu/LightHelpers.js`): DirectionalLightHelper matahari dan bulan, HemisphereLight sebagai oktahedron dua warna
  (langit di atas, tanah di bawah), PointLightHelper dan lingkaran jangkauan untuk lampu lentera atau obor yang sedang
  dipakai, dan SpotLightHelper mercusuar. Lampu yang padam digambar abu-abu.
  - HemisphereLight tidak punya posisi; helpernya diletakkan 18 m di atas tengah pulau.
  - Frustum bayangan: CameraHelper pada salinan kamera ortografis shadow map matahari (190 × 190 m, near 1, far 400).
    Hanya benda di dalam kotak ini yang bisa berbayang.
- Label (`edu/Labels.js`): titik 3D dibawa ke layar dengan V, P, pembagian w, lalu konversi ke piksel. Label yang
  menimpa label sebelumnya disembunyikan; label lampu didahulukan dari label stasiun tur.
- Statistik di HUD (kiri atas, sebaris dengan chip Lentera bila layar cukup lebar): draw call, segitiga, garis, dan
  titik per frame, serta program, geometri, dan tekstur di memori GPU. Dengan wireframe, setiap segitiga di pandangan
  utama digambar sebagai tiga garis.
- Panel info: tab M, V, P, dan P·V·M, serta perjalanan titik pivot dari dunia, kamera, clip, NDC, sampai piksel layar.
  Di bawahnya jumlah mesh, vertex, dan segitiga objek, jumlah normal yang digambar, serta ukuran OBB dan AABB.
- Tekstur UV (`edu/UvChecker.js`, `uvCheckerTexture()`): papan catur 8 × 8 berlabel A1–H8. Merah bertambah searah u dan
  hijau searah v. Kesebelas material bertekstur mendapat salinan dengan repeat, offset, dan wrapping yang sama, jadi
  ulangan tekstur terlihat langsung. Shader tidak dikompilasi ulang karena material tetap punya `map`.
- Lintasan tur (`edu/TourHelper.js`): 640 titik kurva Catmull-Rom kamera, sudah termasuk pengangkatan di atas rintangan,
  dan garis dari setiap stasiun ke titik yang dilihat kamera. Dibangun ulang bila lintasannya berubah.
- Wireframe hanya berlaku di pandangan utama. Minimap dan shadow map tetap digambar dari segitiga penuh:
  - Minimap: `Education.setSolid` mematikan wireframe sebentar selama pass minimap.
  - Shadow map: three.js menyalin `material.wireframe` ke depth material, jadi hook `onBeforeShadow` di setiap mesh
    mengembalikannya ke segitiga tepat sebelum mesh digambar ke shadow map.
- Program shader: 46 setelah layar pembuka. Tiga di antaranya khusus alat bantu: garis tebal, garis tebal transparan
  untuk grid, dan panah sumbu. Ketiganya disiapkan di layar pembuka (`compileAsync` pada scene alat bantu) dan digambar
  sekali di `App.warmUp`, jadi jumlah program tidak bertambah saat alat dinyalakan.
- Potongan kode matriks normal dan pipeline MVP untuk slide 8 ditambahkan ke `docs/potongan-kode-shader.md` (bagian 10).
  Kedua belas potongan di berkas itu cocok dengan kode sumbernya.

- Masalah yang ditemukan dan solusinya:
  - `VertexNormalsHelper`, helper lampu, `CameraHelper`, dan `GridHelper` bawaan three.js menggambar garis 1 piksel.
    Garisnya kini disalin ke LineBatch, dan grid 10 m juga dibuat dari garis tebal.
  - Wireframe ikut mengubah minimap dan shadow map menjadi garis, dan bayangannya hanya berupa jaring tipis. Kini
    keduanya padat. Diuji bergantian dengan dan tanpa perbaikan: 66 dari 66 gambar shadow map berupa garis menjadi 0;
    garis per frame turun dari 1,74 juta ke 0,70 juta; render tersinkron turun dari 51,5–51,9 ms ke 36,8–37,3 ms.
  - Chip statistik tertutup panel info. Kini chip sebaris dengan chip Lentera (di bawahnya bila layar sempit) dan panel
    info menyisakan tempat. Di ponsel tegak chip disembunyikan selama panel info terbuka.
  - Pesan singkat tertutup panel info. Kini pesan tampil di atas panel, dan di layar selebar 900 px atau lebih bergeser
    ke kanan panel.
  - Label saling menimpa bila beberapa lampu atau stasiun tur berdekatan di layar. Kini label yang bertabrakan dengan
    label sebelumnya disembunyikan.
- Uji fungsional dari rencana: F15 (`G` atau panel: wireframe, normal, dan helper tampil) lulus.
- Uji lain:
  - Skala tak seragam (1; 2,5; 0,6) pada rumah: normal yang digambar menyimpang paling besar 0,0002° dari normal muka
    sebenarnya (1.494 vertex diperiksa). Normal yang hanya dikalikan M menyimpang sampai 60,9°.
  - AABB rumah berukuran 7,82 × 6,70 m: diputar 30° menjadi 10,13 × 9,71 m (rumus: 10,12 × 9,71), 45° menjadi
    10,27 × 10,27 m, dan 90° menjadi 6,70 × 7,82 m. OBB tetap 7,82 × 6,70 m.
  - MVP: penanda HTML di koordinat "Layar" dari panel jatuh tepat di pangkal sumbu lokal yang digambar GPU.
  - Tekstur UV: sebelas dari sebelas material kembali ke tekstur aslinya; jumlah tekstur di GPU 17 → 18 → 17.
  - Pulau Baru dengan semua alat menyala (seed 4242): helper mercusuar dan hemisphere pindah ke pulau baru, 74 mesh
    menjadi wireframe, papan catur terpasang di semua material bertekstur, lintasan tur dibangun ulang, tanpa galat.
  - Pengaturan awal mematikan semua alat, label, dan chip statistik, serta mengembalikan wireframe dan tekstur. Satu-
    satunya material wireframe yang tersisa adalah bidang bantu gizmo milik three.js.
  - Malam hari dengan tiga lentera menyala: lampu lentera tampil dengan PointLightHelper dan lingkaran jangkauan 10 m.
  - Tata letak diperiksa di 1024×768, 597×757, 740×360, dan 375×812.
- Kinerja: build produksi, panel pratinjau terlihat, 597×757 dengan rasio piksel 1,5, pandangan desa pukul 16.00, CPU
  tidak dibatasi (`CPU_Speed_Limit` 100). Setiap kondisi diukur tiga putaran:

  | Kondisi | Render tersinkron | FPS |
  |---|---|---|
  | Semua alat mati | 22,5–22,9 ms | 60 |
  | Semua alat kecuali wireframe, rumah terpilih | 24,8–25,2 ms | 58,7–60 |
  | Mode Edukasi (`G`), rumah terpilih | 39,5–39,8 ms | 30,9–31,4 |
  | Wireframe saja | 37,1–37,3 ms | 32,3–32,9 |

  - Render tersinkron: loop dihentikan, lalu setiap frame diakhiri `readPixels` supaya CPU menunggu GPU selesai;
    median 24 frame. Angkanya lebih besar daripada waktu frame sebenarnya karena CPU dan GPU tidak bekerja bersamaan.
  - FPS: rata-rata selang `requestAnimationFrame` selama 90 frame dengan loop berjalan.
  - Kerja JavaScript alat bantu dengan semua alat menyala: 0,14 ms (pembaruan) dan 0,18 ms (pass kedua) per frame.
  - Dari tambahan ±14,5 ms akibat wireframe, medan (80 ribu segitiga) menyumbang ±5 ms dan laut ±1,6 ms; sisanya
    tersebar di pohon, semak, awan, dan bangunan.
- Pengukuran pertama dilakukan saat panel pratinjau tersembunyi. Browser memperlambat `requestAnimationFrame` di
  panel yang tersembunyi dan hasilnya tidak stabil (semua alat mati: 25,0–33,2 ms), jadi angka itu tidak dipakai.
- Build produksi: 96 modul; layar pembuka JS 4,5 kB dan CSS 15,7 kB; aplikasi 944 kB (gzip 261 kB). Tanpa galat.

## Tahap 12: Optimasi

- Pengukuran awal: build produksi, jendela 1440×820 dengan panel pratinjau terlihat, devicePixelRatio 2 sehingga pixel
  ratio 1,5 (kanvas 2160 × 1230, MSAA 4×), baterai 74 % tanpa charger, CPU tidak dibatasi (`CPU_Speed_Limit` 100).
  Kamera berputar satu kali mengelilingi pulau dalam 8 detik dari pandangan awal Mode Jelajah:

  | Kondisi | FPS | Draw call | Segitiga |
  |---|---|---|---|
  | Siang 12.00, pengaturan bawaan | 47,7 | 178 | 584.013 |
  | Malam 20.30, 8 lentera dan mercusuar menyala | 52,1 | 131 | 435.789 |
  | Malam dan hujan | 48,7 | 132 | 451.797 |
  | Siang tanpa bayangan matahari | 50,4 | 113 | – |
  | Siang tanpa minimap | 50,2 | 140 | – |
  | Siang, pixel ratio 1,25 | 60 (batas layar) | – | – |
  | Siang, pixel ratio 1, tanpa bayangan dan minimap | 60 | 75 | 237.111 |

  - Beban terbesar adalah jumlah piksel. Pixel ratio 1,25 (69 % piksel) sudah mencapai batas 60 FPS, sedangkan mematikan
    bayangan atau minimap masing-masing hanya menambah ±2,5 FPS. Selisih antarputaran ±2 FPS.
  - Shadow map 1024 hanya menambah ±2 FPS (48,1 FPS, dibanding 45,8–46,5 FPS dengan 2048 pada putaran berurutan),
    padahal tepi bayangannya dua kali lebih kasar. Ukuran 2048 dipertahankan.
  - Kandidat dari catatan Tahap 11 yang tidak dikerjakan: shadow map berkala (bayangan mati sama sekali pun hanya +2,5
    FPS), LOD pohon dan penggabungan rumah (segitiga bukan penghambat utama), serta minimap ke render target (±2,5 FPS,
    tetapi ikon dan Penjaga tetap harus digambar setiap frame).
- Resolusi otomatis (`core/AutoResolution.js`, konstanta di `CONFIG.autoResolution`), sakelar "Resolusi otomatis" di
  panel Performa, menyala bawaan:
  - FPS dirata-ratakan per 2 detik waktu nyata (`performance.now`, bukan dt yang dibatasi Loop). Frame lebih dari 0,25
    detik (Pulau Baru, tab disembunyikan) membatalkan rata-rata itu.
  - Dua rata-rata berturut-turut di bawah 30 FPS → pixel ratio turun 0,25, paling rendah 0,75. Setelah setiap perubahan
    ada jeda 3 detik sebelum mengukur lagi.
  - Rata-rata pertama setelah turun menguji hasilnya. Bila FPS naik kurang dari 10 %, bebannya bukan pada jumlah piksel
    (melainkan di CPU atau jumlah verteks). Penurunan dibatalkan dan resolusi tidak diturunkan di bawah nilai itu sampai
    FPS kembali ≥ 33.
  - FPS ≥ 55 selama 20 detik → naik 0,25, paling tinggi 1,5 (1 di Mode Hemat) dan tidak melebihi devicePixelRatio. Bila
    resolusi harus turun lagi dalam 30 detik setelah naik, waktu tunggu kenaikan digandakan (paling lama 320 detik).
  - Menggeser "Resolusi" sendiri mematikan resolusi otomatis: pilihan pengguna didahulukan. "Pengaturan awal"
    menyalakannya lagi.
  - Pesannya ("Rata-rata 25 FPS, di bawah 30: resolusi otomatis turun ke 1.25×.") memakai pilihan `polite` di
    `Hud.toast`: pesan menunggu sampai pesan lain selesai tampil, jadi petunjuk Mode Edukasi tidak tertimpa.
- Mode Hemat (`App.setSaver`, konstanta di `CONFIG.saver`), sakelar paling atas di panel Performa: pixel ratio 1,
  bayangan matahari dan minimap mati, tetes dan cipratan hujan separuh (4.000 dan 450 dari 8.000 dan 900). Resolusi
  otomatis tetap bekerja dengan batas atas 1. Chip FPS di HUD mendapat label "Hemat". Saat Mode Hemat dimatikan,
  bayangan, minimap, dan resolusi kembali seperti sebelumnya, kecuali yang sudah dinyalakan atau dinaikkan sendiri oleh
  pengguna.
- Uji performa (`ui/Benchmark.js`): tombol "Uji performa (±45 detik)" di panel Performa menjalankan keempat skenario
  rencana Bagian 9.2 untuk mengisi tabel Chrome dan Safari.
  - Setiap skenario: 2 detik penyesuaian, lalu 8 detik pengukuran sambil kamera berputar satu kali mengelilingi pulau
    dari pandangan awal Mode Jelajah. Lentera dinyalakan langsung (bukan lewat misi, jadi tanpa kembang api) dan cuaca
    langsung ke nilai akhirnya.
  - Dicatat per skenario: FPS = (frame − 1) / waktu antara frame pertama dan terakhir; frame 95 % (95 % selang
    antarframe tidak lebih lama dari angka ini); rata-rata draw call dan segitiga per frame; pixel ratio dan ukuran
    kanvas. Judul tabel memuat browser, GPU, ukuran jendela, devicePixelRatio, seed, dan tanggal.
  - Selama uji: pengaturan Performa bawaan, resolusi otomatis dan alat Mode Edukasi mati, jam berhenti, panel
    disembunyikan, kamera tidak bisa diputar atau diklik, dan hanya Esc yang berlaku (membatalkan). Bila tab sempat
    disembunyikan (selang > 0,5 detik), skenario itu diukur ulang.
  - Semua keadaan dikembalikan sesudahnya: jam, cuaca, lentera, mercusuar, Mode Hemat, resolusi, bayangan, minimap, alat
    Mode Edukasi, dan pose kamera.
  - Hasil tampil di jendela seperti Bantuan. "Salin tabel" menyalin tabel Markdown ke clipboard, dan tabelnya juga
    dicetak ke console (`console.table`).
- Panel Performa kini berisi: Mode Hemat, Resolusi (piksel/px), Resolusi otomatis, Ukuran kanvas, Bayangan matahari,
  Grafik FPS, Draw call per frame, Segitiga per frame, dan Uji performa.
- Pulau Baru dan `dispose()`:
  - 11 kali Pulau Baru (10 seed berbeda, lalu kembali ke seed 2026): geometri di GPU tetap 143 dan program 46. Tekstur
    17 → 16 karena tekstur tanah untuk cipratan hujan baru diunggah saat hujan turun; begitu hujan, kembali 17.
  - Memori JavaScript: `WeakRef` ke pulau pertama, medannya, dan mercusuarnya kosong setelah garbage collection, jadi
    tidak ada yang masih menahan pulau lama.
  - Membangun pulau 68–129 ms, ditambah frame berikutnya 56–92 ms untuk mengunggah geometri baru dan shader gong (tanpa
    pembatasan CPU).
  - Lintasan tur dibangun ulang setelah seretan gizmo selesai dalam 4,2–6,2 ms (build produksi, CPU tidak dibatasi; di
    Tahap 8 tercatat 18 ms tanpa keterangan kondisinya). Karena hanya sekali per seretan, tidak ditunda.

- Masalah yang ditemukan dan solusinya:
  - Setelah Pulau Baru, saat mercusuar pertama kali menyala (puncak perayaan misi), satu frame berlangsung 81,5 ms
    (biasanya ±26 ms). Material sorot ikut dibuang bersama pulau lama, jadi program shadernya hilang. `compileAsync`
    saja tidak menolong (masih 82,2 ms): di Mac, ANGLE baru menyiapkan pipeline Metal saat objek pertama kali digambar.
    Kerucut sorot dan materialnya kini dipakai bersama antarpulau (`userData.shared`, seperti api lentera), jadi tidak
    pernah dibuang. Frame terburuk selama perayaan setelah Pulau Baru turun ke 37,4 ms.
  - Resolusi otomatis bisa menurunkan resolusi tanpa manfaat bila bebannya tidak pada jumlah piksel. Pada percobaan
    pertama dengan Mode Edukasi, penurunan 1,25 → 1 hanya menaikkan FPS dari 28,3 ke ±29, dan resolusi tetap turun
    sampai 0,75. Kini penurunan yang menambah FPS kurang dari 10 % dibatalkan. Diuji dengan beban CPU buatan 40 ms per
    frame: 22,7 FPS pada 1,5 dan 22,8 FPS pada 1,25, jadi penurunan dibatalkan dan resolusi kembali ke 1,5 tanpa turun
    lagi. Setelah beban dilepas (41 FPS), batas bawahnya ikut dilepas.
  - Batas bawah itu semula baru dilepas pada FPS ≥ 55, padahal pengaturan bawaan berjalan ±47 FPS. Akibatnya beban berat
    yang datang kemudian tidak bisa lagi menurunkan resolusi. Kini dilepas pada FPS ≥ 33.
  - Pesan resolusi otomatis menimpa petunjuk Mode Edukasi yang baru tampil. Kini pesan itu menunggu giliran.
  - Browser bawaan aplikasi tercatat sebagai "Chrome 156". Kini "Chromium 156 (browser bawaan aplikasi)", dan nama GPU
    diringkas menjadi "Intel(R) Iris(TM) Plus Graphics 645 (ANGLE Metal)".
- Uji fungsi:
  - Mode Hemat: kanvas 2160 × 1230 → 1440 × 820, 175 → 72 draw call, FPS 44 → 60, label "Hemat" tampil. Saat dimatikan
    semuanya kembali.
  - Bayangan yang dinyalakan pengguna selama Mode Hemat tetap menyala. Resolusi 1,25 yang dipilih sebelum Mode Hemat
    kembali menjadi 1,25.
  - Menggeser resolusi ke 1,25 mematikan resolusi otomatis. "Pengaturan awal" mengembalikan pixel ratio 1,5, resolusi
    otomatis, bayangan, dan minimap, serta mematikan Mode Hemat.
  - Mode Edukasi di 1440×820 (beban nyata): 22,4 FPS pada pixel ratio 1,5, lalu turun otomatis menjadi 25,1 FPS pada
    1,25, 28,2 pada 1, dan 32,4 pada 0,75. Setiap langkah menambah 12–15 %, jadi tidak ada yang dibatalkan. Setelah Mode
    Edukasi dimatikan, resolusi naik lagi 0,75 → 1 → 1,25 → 1,5 (pada 60, 60, dan 57 FPS), lalu tetap di 1,5 dengan 47
    FPS.
  - Uji performa: dua putaran penuh, ditambah satu putaran yang dibatalkan dengan Esc di skenario 2. Tombol C diabaikan
    selama uji. Sesudahnya semua keadaan sama seperti sebelum uji, kecuali jam yang terus berjalan. Esc menutup jendela
    hasil dan tombol keyboard kembali normal. "Salin tabel" berhasil.
  - Misi selesai setelah Pulau Baru: mercusuar menyala dan kerucut sorot tergambar di setiap frame (30 dari 30).
  - Bantuan (H), minimap (M), dan hujan tetap berfungsi. Di layar 375×812, chip "60 FPS Hemat" muat dalam satu baris.
- Hasil tombol Uji performa di browser bawaan aplikasi (Chromium 156), 1440×820, devicePixelRatio 2, baterai 24 % tanpa
  charger, CPU tidak dibatasi, Low Power Mode mati:

  | Skenario | FPS | Frame 95 % | Draw call | Segitiga | Resolusi |
  |---|---|---|---|---|---|
  | Siang, pengaturan bawaan | 42,2 | 26,5 ms | 178 | 584.016 | 1,5× (2160 × 1230) |
  | Malam, 8 lentera menyala | 46,0 | 24,1 ms | 131 | 435.790 | 1,5× (2160 × 1230) |
  | Malam dan hujan | 44,9 | 24,1 ms | 132 | 451.817 | 1,5× (2160 × 1230) |
  | Mode Hemat (siang) | 60,0 | 17,6 ms | 75 | 237.118 | 1× (1440 × 820) |

  - Putaran 9 menit sebelumnya: 42,5 / 45,1 / 44,5 / 60,0 FPS. Hasil Tahap 12 (minimal 30 FPS pada pengaturan bawaan)
    tercapai di semua skenario.
  - Angkanya ±5 FPS lebih rendah daripada pengukuran awal (47,7 / 52,1 / 48,7), yang diambil sebelum satu jam pengujian
    terus-menerus. Kemungkinan karena laptop memanas, tetapi penyebab pastinya belum diperiksa. Karena itu tabel 9.2
    sebaiknya diisi saat laptop dingin dan charger terpasang, seperti tertulis di rencana.
- Build produksi: 98 modul; layar pembuka JS 4,5 kB dan CSS 17,0 kB; aplikasi 958,5 kB (gzip 265,7 kB). Tanpa galat.

## Tahap 13: Pengujian dan perbaikan

- Tabel lengkap F01–F20, uji performa, uji resolusi, temuan, dan daftar screenshot ada di `docs/hasil-uji.md`.
  Hasilnya: 20 dari 20 skenario lolos. F19 baru diuji dengan emulasi sentuh.
- Lingkungan: build produksi (`npm run preview`, port 4173) di browser bawaan aplikasi (Chromium 156, layar diemulasikan
  1280×720) dan di Chrome 159 headless. Chrome headless memakai GPU sungguhan (Intel Iris Plus 645, ANGLE Metal) pada
  devicePixelRatio 1, sehingga cocok untuk menyimulasikan proyektor 1280×720 dan 1920×1080, emulasi ponsel, dan
  screenshot PPT. Masukan dikirim sebagai klik, tombol, seretan, dan sentuhan sungguhan lewat Chrome DevTools Protocol
  dengan klien kecil tanpa paket tambahan (di luar folder proyek).
- Server dev (`npm run dev`): siap dalam 1.074 ms, console hanya berisi pesan Vite dan info.
- Uji performa Chrome 159 dengan charger, devicePixelRatio 1: 60,0 / 60,0 / 60,0 / 60,0 FPS di 1280×720 dan 58,4 / 60,0
  / 59,2 / 60,0 di 1920×1080 (siang, malam 8 lentera, malam hujan, Mode Hemat). Tabel 9.2 (Chrome dan Safari pada
  resolusi layar bawaan) tetap diisi pengguna.
- Masalah yang ditemukan dan solusinya:
  - Di 1280×720, panel Pengaturan dengan grup Cahaya terbuka menutupi bingkai atas minimap (bawah panel 541 px, atas
    minimap 531 px). `makeRoom` hanya bisa melipat grup lain, dan tinggi panel dari lil-gui hanya dibatasi 100 % layar.
    `Minimap.js` kini menulis tinggi pojoknya ke variabel CSS `--minimap-space` (ukuran minimap + 16 px tepi + 8 px
    celah, atau 0 bila disembunyikan), dan `.lil-gui.root.autoPlace` dibatasi `calc(100% - var(--minimap-space))`
    sehingga isi panel digulir. Di layar ponsel batasnya tetap 100 % karena ruang di atas minimap terlalu sempit.
    `makeRoom` memakai ukuran yang sama (`minimap.space`). Setelah diperbaiki: bawah panel 523 px, atas minimap 531 px.
  - Di layar 720 px, isi panel info Mode Edukasi (733 px) lebih tinggi daripada panelnya (520 px). Panel bisa digulir,
    tetapi bilah gulir macOS tersembunyi sehingga tombol gizmo di bawah tidak terlihat. Panel info, isi Bantuan, dan
    jendela Uji performa kini punya bilah gulir tipis 6 px yang selalu tampil.
  - Jendela desktop yang dipersempit sampai seukuran ponsel membiarkan panel tetap terbuka menutupi HUD dan minimap.
    Panel kini juga dilipat saat lebar layar melewati batas ponsel (`matchMedia` dengan event `change`).
  - Label lampu 3D tembus samar di belakang chip statistik Mode Edukasi. Latar chip itu kini memakai `--panel-strong`.
  - Pengukuran FPS di Chrome headless sempat hanya 18 FPS karena dua tab browser bawaan masih menjalankan Nusa Lentera
    dan berbagi GPU. Setelah kedua tab ditutup: 60 FPS. Saat mengisi tabel 9.2, tutup tab lain yang menjalankan program.
  - Bukan bug program: alat klik browser bawaan mengirim tombol kosong untuk nama "period" dan "comma" (karakter "." dan
    "," bekerja), dan tidak bisa menahan tombol, sehingga WASD dan Shift diuji dengan `KeyboardEvent` buatan.
- Screenshot PPT: 17 berkas JPEG di `docs/screenshot/` (4,6 MB), 1920×1080 lengkap dengan HUD, ditambah dua tampilan
  ponsel 780×1688. Waktu diatur dengan `dayNight.setHour()` dan kamera diarahkan dengan OrbitControls sebelum memotret.
  Pesan HUD ditunggu sampai hilang.
- Kuesioner SUS opsional (10 pernyataan berbahasa Indonesia, cara menghitung skor, dan tabel rekap) ada di
  `docs/kuesioner-sus.md`.
- Build produksi: 98 modul; layar pembuka JS 4,5 kB dan CSS 17,6 kB; aplikasi 958,8 kB (gzip 265,8 kB). Tanpa galat.

## Tahap 14: Dokumentasi dan GitHub

- `README.md`: deskripsi, fitur, cara menjalankan (dev, build dan preview, LAN untuk ponsel), tabel kontrol keyboard dan
  sentuh (sama dengan jendela Bantuan), pemenuhan ketentuan Final Project, pemetaan Lecture 2–9, struktur folder,
  ringkasan uji, galeri delapan screenshot, kredit pustaka (three.js dan addons yang dipakai, Vite; keduanya MIT),
  pernyataan bahwa semua aset dibuat dengan kode, referensi, dan identitas penyusun. Gambar utama: `02-pagi.jpg`.
- `LICENSE`: MIT atas nama Faizal Aldy Armiriawan, sesuai `license` di `package.json`.
- `PANDUAN-KODE.md`: urutan belajar sesuai rencana, alur program (saat dibuka dan per frame), alur data dan event,
  tugas setiap berkas di 10 folder `src/`, 55 rumus dan aturan dalam delapan kelompok dengan berkasnya, 38 pertanyaan tanya jawab
  dengan jawaban singkat, dan peta cepat fitur → berkas → kata yang dicari.
- Komentar kode (rencana butir 2): setiap berkas sudah diawali komentar berbahasa Indonesia yang menjelaskan tugas,
  rumus, dan alasan keputusannya sejak Tahap 1, jadi tidak ada komentar yang ditambahkan.
- `docs/panduan-git.md`: identitas git, membuat repositori publik kosong, `git init -b main`, commit (satu commit atau
  lima commit per bagian), push dengan GitHub CLI atau personal access token, GitHub Pages, cara memperbarui, dan
  tabel masalah yang mungkin muncul. Tidak ada perintah git yang dijalankan (K8); folder proyek belum menjadi
  repositori.
- `.github/workflows/deploy-pages.yml`: Node.js 22, `npm ci`, `npm run build`, lalu `dist` diterbitkan dengan
  `upload-pages-artifact` dan `deploy-pages`. `package-lock.json` sudah berisi binding Linux (rolldown dan
  lightningcss), jadi `npm ci` di runner Ubuntu tidak perlu mengubah lockfile. YAML diperiksa dengan parser Ruby.
- Pemeriksaan dokumen terhadap kode:
  - Setiap nama fungsi, konstanta, dan uniform yang disebut panduan dicari di berkasnya (`celestialDirection`,
    `phongTerm`, `hash13`, `uWaves`, `updatePipeline`, `createLimasanRoofGeometry`, `EDU_TOOLS`, `aWing`, `aSeed`,
    dan lainnya). Semua ditemukan.
  - Angka dicocokkan dengan kode dan `docs/hasil-uji.md`: prasetel Phong (α 60, 160, 8), batas orbit 1,5 rad, fBm
    (frekuensi awal 1/32), lama peragaan bonus 14–21 detik, Pulau Baru 0,12–0,22 detik, uji normal 0,0002° dan 60,9°.
    Tujuh klaim yang semula keliru atau kurang tepat dibetulkan sebelum selesai.
  - Tabel Markdown diperiksa jumlah kolomnya; satu rumus berisi `|p − q|` memecah tabel dan diganti `‖p − q‖`. Semua
    tautan lokal dan gambar menunjuk ke berkas yang ada.
  - Tidak ada alamat email atau path lokal komputer di berkas yang akan diunggah. Ukuran yang diunggah ±5,6 MB.
- Build produksi: sama dengan Tahap 13 (aplikasi 958,75 kB, gzip 265,75 kB), tanpa galat.

## Tahap 15: Naskah demo

- Atas permintaan pengguna (20 Desember 2026), demo tidak direkam. Yang disiapkan hanya naskah narasi demo langsung,
  paling lama 10 menit: `docs/naskah-demo.md`. Storyboard video 3–5 menit di rencana Bagian 10 diperluas menjadi 12
  adegan, 9 menit 15 detik, dengan cadangan ±45 detik.
- Urutan: pembuka, Bantuan, tur pembuka, Mode Jelajah dan gizmo, waktu dan cahaya, hujan, Mode Penjaga, misi selesai
  dan kembang api, Phong gong, Mode Edukasi, pulau prosedural, penutup. Adegan yang bergantung pada letak kamera
  memakai tombol **Peragaan bonus**, jadi kamera, jam, dan cuaca selalu sama setiap kali demo.
- Dicocokkan dengan kode: label tombol panel, nama tempat yang tampil selama tur (hanya stasiun lambat), tur pembuka
  46–47 detik, lama peragaan (hujan 16 detik dan reda sendiri, misi 22 detik, Phong 18 detik dan gong dipukul di akhir,
  pulau 14 detik), klik gong = berbunyi dan terpilih, `L` hanya di Mode Penjaga, `Esc` keluar dari tur.
- Hitungan durasi: 794 kata narasi (NRP dihitung 10 kata), ±6,6 menit pada 2 kata per detik. Adegan pembuka semula
  25 detik untuk 56 kata, jadi dijadikan 30 detik; narasi Mode Edukasi dipangkas dari 101 menjadi 89 kata.
- Pelengkap: versi singkat 2 menit untuk slide demo (slide 18 di PPT akhir), kartu contekan satu baris per adegan, dan tabel penanganan masalah.

## Tahap 16: PPT dan naskah presentasi

- Luaran: `Presentasi-Nusa-Lentera.pptx` (22 slide, 16:9, catatan pembicara di setiap slide) dan
  `naskah-presentasi.md`. Keduanya disimpan di folder `Grafkom/`, di luar repositori, sama seperti `naskah-demo.md`.
- Urutan mengikuti format presentasi dosen (judul dan anggota, latar belakang, analisis kebutuhan, desain sistem,
  implementasi, hasil, evaluasi, kesimpulan, referensi). Tiga bagian yang diminta ditonjolkan: persyaratan minimum
  (slide 5 ringkasan, slide 6 tabel tujuh unsur, slide 7–11 penerapannya), kompleksitas proyek (slide 12, grafik
  batas minimal dibanding yang dicapai), dan bonus nilai (slide 13–16, satu slide per bonus). Demo langsung 2 menit di
  slide 18 memakai versi singkat `naskah-demo.md`.
- Desain: tema "Nusa Lentera" (navy malam, teal laut, aksen amber lentera), judul Cambria dan isi Calibri (keduanya
  ada di Office), tiga layout (judul, konten terang, konten gelap), tujuh section, dan grafik asli PowerPoint untuk
  kompleksitas dan FPS supaya angkanya bisa diubah langsung. Dibuat dengan pptxgenjs di folder sementara (tidak masuk
  `package.json`).
- Gambar: screenshot `docs/screenshot/` dipotong sesuai tempatnya. Gambar tambahan diambil dari situs GitHub Pages
  (termuat tanpa galat): empat pulau seed 2026, 7, 4242, 31337 dan peragaan fisika kelapa (atap dan laut). Kode QR ke
  situs dibuat dengan CoreImage bawaan macOS dan sudah dibaca ulang isinya.
- Pemeriksaan:
  - Berkas lolos validasi skema, dibuka di PowerPoint, diekspor ke PDF, lalu setiap slide diperiksa sebagai gambar.
    Yang dibetulkan: judul rata kiri, label "viewport" yang bertabrakan dengan kotak NDC, teks modul yang terlipat,
    gambar kartu kamera yang terlalu pendek, potongan gambar yang masih memuat HUD atau tombol Bantuan.
  - Isi dicocokkan dengan kode: LatheGeometry hanya dipakai gong; MeshPhongMaterial dipakai anyaman bambu; debu dan
    cipratan muncul saat kelapa jatuh; 10 objek beranimasi (karakter, kincir, mercusuar, perahu, burung, awan, pohon,
    laut, lentera, gong); tombol kendali sama dengan jendela Bantuan; nomor tanya jawab sama dengan `PANDUAN-KODE.md`.
  - Durasi: 14 menit 10 detik untuk 1.241 kata, paling cepat 1,9 kata per detik (slide 10). Cadangan ±50 detik.
- Referensi di slide 21 ada tujuh (daftar rencana tanpa glMatrix, karena tidak dipakai). README hanya menyebut empat.
- Rujukan nomor slide lama di `docs/hasil-uji.md` dan `docs/potongan-kode-shader.md` disesuaikan dengan PPT akhir.
- Versi kedua (atas permintaan pengguna, 20 Desember 2026): `Presentasi-Nusa-Lentera-Rencana.pptx` (20 slide) dan
  `naskah-presentasi-rencana.md`, mengikuti tabel rencana Bagian 11 slide demi slide, termasuk durasinya (total 14:00,
  1.105 kata). Isi yang diminta rencana Tahap 16 butir 2 dan belum ada di versi 22 slide: kebutuhan fungsional dan
  non-fungsional dipisah (dengan tabel perbandingan platform Bagian 3.2), diagram arsitektur modul, pohon scene graph dari
  program yang berjalan, screenshot UI berlabel, potongan kode pendek (indeks atap, `phong.vert`, `phong.frag`), delapan
  tekstur kanvas yang diambil langsung dari program, tabel F01–F20, dan daftar kompatibilitas. Video cadangan di slide 15
  diganti `npm run preview` karena Tahap 15 tidak merekam video.
- Koreksi pada versi 22 slide: slide 10 menyebut Phong untuk "anyaman bambu", padahal gedek (anyaman) memakai
  MeshStandardMaterial. MeshPhongMaterial (`Materials.bamboo`) dipakai tiang lentera dan cadik perahu. Slide dan naskahnya
  sudah dibetulkan.
- Versi final (23 Desember 2026): `Presentasi-Nusa-Lentera_final.pptx` dan `.pdf` (20 slide) serta
  `naskah-presentasi_final.md` (12:25), direvisi dari versi 20 slide. Ditambahkan slide 14 "Pemenuhan ketentuan" (7 unsur
  minimum, 6 syarat kompleksitas, 4 bonus). Hasil uji Safari dan ponsel sungguhan dari Faizal dimasukkan ke slide 16–18,
  dan saran "uji di ponsel dan Safari" diganti "ringankan Mode Edukasi" (26–33 FPS, `docs/hasil-uji.md` bagian 2).
  Slide "Demo langsung" dihapus: PPT ditutup dengan tanya jawab di slide 20, lalu demo lengkap berjalan terpisah di Chrome.
  `naskah-demo.md` dilengkapi menjadi 15 adegan (9:20); tambahannya tekstur UV, shader laut dan langit, fisika kelapa, dan
  sakelar lampu point dan spot di malam hari.

## Catatan untuk tahap berikutnya

- Uji ulang Anda (`docs/hasil-uji.md` bagian 6): isi kolom Chrome dan Safari untuk F01–F20, lalu tabel 9.2 dari
  tombol Pengaturan › Performa › Uji performa dengan charger terpasang, laptop dingin, jendela dimaksimalkan, dan tanpa
  tab lain yang menjalankan program ini. "Salin tabel" menghasilkan tabel Markdown untuk grafik slide Evaluasi. Safari bisa
  hanya menyebut GPU sebagai "Apple GPU".
- Safari dan ponsel sungguhan sudah dicoba lewat kode QR dan berjalan lancar (23 Desember 2026). Belum diuji:
  proyektor sungguhan, dan suara dengan telinga (gong, hujan, kembang api, benturan kelapa).
- Git dan GitHub sudah dikerjakan: repositori `fazdy/nusa-lentera`, situs `https://fazdy.github.io/nusa-lentera/`.
  README sudah memuat tautan situs, dan baris `docs/naskah-demo.md` dihapus karena berkasnya di luar repositori
  (23 Desember 2026).
- Tanya jawab: pelajari `PANDUAN-KODE.md` bagian 2–5 dan coba jelaskan setiap jawaban dengan kata-kata sendiri sambil
  membuka berkas yang disebut.
- Presentasi: latih `naskah-presentasi_final.md` dua kali dengan stopwatch memakai Presenter View, termasuk perpindahan ke
  Chrome setelah slide 20. Bila hasil Uji performa Anda berbeda, ubah angka grafik slide 17 (klik kanan grafik ›
  Edit Data) dan kalimat slide 17–18.
- Demo: latih `naskah-demo.md` dua kali dengan stopwatch. Bila video demonstrasi tetap diminta sebagai luaran,
  naskah yang sama bisa dipakai untuk merekam sendiri (`Cmd + Shift + 5`), dan rekaman disimpan di luar repositori.
- Pulau Baru masih menahan layar 0,12–0,22 detik (membangun pulau ditambah frame berikutnya). Bila terasa mengganggu,
  pembuatannya bisa dibagi ke beberapa frame.
- Nama dan NRP tertulis di `p.start-author` (`index.html`), `author` (`package.json`), `README.md`, dan `LICENSE`,
  serta slide 1 dan 20 PPT versi final. Bila ada yang berubah, ubah semuanya.
