# Nusa Lentera

**Eksplorasi desa pesisir Nusantara 3D interaktif dengan siklus siang–malam.**

Final Project mata kuliah Grafika Komputer (D), Departemen Teknik Informatika ITS.
Disusun oleh **Faizal Aldy Armiriawan** (NRP 5025231266).

**Coba langsung di browser: <https://fazdy.github.io/nusa-lentera/>** (desktop atau ponsel, tanpa instalasi)

[![Nusa Lentera pada pagi hari](docs/screenshot/02-pagi.jpg)](https://fazdy.github.io/nusa-lentera/)

Senja hampir tiba di sebuah pulau kecil. Pengguna menjelajahi desa pesisir dengan rumah limasan, mercusuar, kincir
angin, dan perahu jukung, lalu berperan sebagai **Penjaga Lentera** yang menyalakan delapan lentera desa. Setelah
semuanya menyala, mercusuar kembali bersinar dan kembang api dimulai. Semua objek, tekstur, dan suara dibuat dengan
kode sendiri; tidak ada model, gambar, atau berkas audio yang diunduh.

Dibangun dengan [three.js](https://threejs.org/) r187 (WebGL 2) dan [Vite](https://vite.dev/) 8.

## Daftar isi

- [Fitur](#fitur)
- [Menjalankan](#menjalankan)
- [Kontrol](#kontrol)
- [Pemenuhan ketentuan Final Project](#pemenuhan-ketentuan-final-project)
- [Pemetaan materi kuliah](#pemetaan-materi-kuliah)
- [Struktur kode](#struktur-kode)
- [Pengujian](#pengujian)
- [Galeri](#galeri)
- [Dokumen lain](#dokumen-lain)
- [Kredit dan referensi](#kredit-dan-referensi)
- [Lisensi](#lisensi)

## Fitur

**Dunia**

- Pulau prosedural dari noise fraktal (fBm Perlin) dengan masker radial, tanjung, bukit, dan dataran desa. Tombol
  **Pulau Baru** membangkitkan pulau lain dari seed acak dalam 0,12–0,22 detik.
- Laut dengan shader buatan sendiri: empat gelombang sinus di vertex shader, Fresnel (Schlick), dan kilau matahari
  Blinn-Phong. Perahu dan kelapa mengikuti gelombang yang sama lewat perhitungan kembar di CPU.
- Langit shader: gradasi zenit–horizon, matahari, bulan, dan bintang prosedural yang berkedip.
- Siklus siang–malam 24 jam (satu hari = 24 menit). Jam menentukan arah matahari dan bulan, warna dan intensitas
  empat jenis lampu, warna langit, kabut, dan bayangan.
- Cuaca: angin, kabut, tinggi gelombang, awan, dan hujan 8.000 tetes yang dihitung di GPU.

**Objek (16 aset buatan sendiri)**

Pulau, laut, langit, empat rumah limasan dengan atap `BufferGeometry` kustom (vertex dan index buffer), mercusuar
dengan sorot berputar, kincir angin bertingkat (scene graph lima tingkat), pohon kelapa dari kurva Catmull-Rom, pohon
rindang dan semak, batu, perahu jukung parametrik, delapan lentera bambu, gong perunggu (`LatheGeometry`), karakter
Penjaga Lentera hierarkis, burung camar, awan, dan kelapa.

**Interaksi**

- Tiga mode kamera: **Jelajah** (orbit bebas), **Penjaga** (orang ketiga), dan **Tur** (lintasan Catmull-Rom).
- Klik objek untuk melihat info budaya, posisi, rotasi, skala, dan **matriks model 4×4**. Gizmo geser, putar, dan
  skala langsung mengubah matriks itu.
- Misi lentera: berjalan, berlari, melompat, dan menyalakan lentera dengan percikan partikel.
- Lempar kelapa yang memantul di atap, tanah, dan bangunan, lalu mengapung di laut.
- Minimap kamera ortografis, HUD, panel Pengaturan, bantuan, dan kontrol sentuh (joystick dan tombol aksi).

**Mode Edukasi (tombol `G`)**

Wireframe, vektor normal, kotak pembatas OBB dan AABB, sumbu dan grid dunia, helper lampu, frustum bayangan, statistik
renderer, tekstur UV papan catur, lintasan tur, serta matriks M, V, P, dan P·V·M dengan perjalanan titik pivot dari
ruang dunia sampai piksel layar.

**Performa**

Resolusi otomatis (pixel ratio turun bila FPS di bawah 30), Mode Hemat, `InstancedMesh` untuk vegetasi, kolam lampu
untuk lentera, dan tombol **Uji performa** yang mengukur empat skenario dalam ±45 detik.

## Menjalankan

**Tanpa instalasi:** buka <https://fazdy.github.io/nusa-lentera/> di browser dengan WebGL 2.

**Di komputer sendiri:** butuh [Node.js](https://nodejs.org/) 20.19 atau 22.12 ke atas, dan browser dengan WebGL 2
(Chrome, Edge, Safari, atau Firefox terbaru).

```bash
npm install
npm run dev
```

Buka alamat yang ditampilkan, biasanya `http://localhost:5173`.

Versi produksi (dipakai untuk presentasi karena paling ringan):

```bash
npm run build
npm run preview
```

Buka `http://localhost:4173`. Setelah `npm install`, program berjalan tanpa internet karena tidak memakai CDN.

Mencoba di ponsel atau tablet yang terhubung ke Wi-Fi yang sama:

```bash
npm run dev -- --host
```

Buka alamat "Network" yang ditampilkan Vite di browser ponsel.

## Kontrol

| Keyboard dan mouse | Layar sentuh | Fungsi |
|---|---|---|
| Seret tombol kiri | Seret satu jari | Memutar kamera |
| Scroll | Cubit dua jari | Zoom |
| Seret tombol kanan | Geser dua jari | Menggeser kamera (Mode Jelajah) |
| `C` | Ketuk "Kamera" | Ganti mode: Jelajah → Penjaga → Tur |
| `Esc` | Ketuk layar | Keluar dari tur, atau membatalkan pilihan objek |
| Klik objek | Ketuk objek | Info, posisi, rotasi, skala, dan matriks 4×4 |
| `1` `2` `3` | Tombol di panel info | Gizmo geser, putar, skala pada objek terpilih |
| `W` `A` `S` `D` atau panah | Joystick | Berjalan (Mode Penjaga) |
| `Shift` | Joystick sampai tepi | Berlari |
| `Spasi` | Tombol Lompat | Melompat |
| `E` | Tombol E | Menyalakan lentera terdekat (kurang dari 2,5 m) |
| `L` | Tombol L | Melempar kelapa ke arah pandangan |
| `,` `.` | Pengaturan › Waktu | Mundur atau maju satu jam |
| `N` | Pengaturan › Waktu | Menjeda jam |
| `P` | Pengaturan › Waktu | Menjeda semua animasi |
| `R` | Pengaturan › Cuaca | Menurunkan atau menghentikan hujan |
| `M` | Pengaturan › Kamera | Menampilkan atau menyembunyikan minimap |
| `G` | Pengaturan › Edukasi | Mode Edukasi |
| `H` | Tombol Bantuan | Bantuan |

**Misi:** masuk Mode Penjaga dengan `C`, cari delapan lentera lewat titik abu-abu di minimap, dekati, lalu tekan `E`.

Panel **Pengaturan** di kanan atas mengatur waktu, kamera, setiap lampu, cuaca, material Phong gong, Mode Edukasi,
peragaan fitur bonus, performa, suara, dan seed pulau.

## Pemenuhan ketentuan Final Project

| Ketentuan | Implementasi | Berkas utama |
|---|---|---|
| Objek 3D | 16 aset dimodelkan dengan kode | `src/objects/`, `src/world/` |
| Transformasi | Gizmo translasi, rotasi, skala dengan matriks 4×4; bilah kincir, sorot mercusuar, karakter, awan, perahu | `src/interaction/Transformer.js`, `src/ui/InfoPanel.js`, `src/objects/Windmill.js` |
| Kamera dan navigasi | Kamera perspektif tiga mode, kamera ortografis minimap | `src/core/CameraRig.js`, `src/core/TourPath.js`, `src/ui/Minimap.js` |
| Material dan tekstur | Standard (PBR), Phong, Lambert, Basic, dan `ShaderMaterial`; tekstur prosedural kayu, genteng, gedek, batu, belang mercusuar, lurik, kawung | `src/utils/Materials.js`, `src/utils/Textures.js` |
| Pencahayaan (4 jenis) | Hemisphere dan Ambient, Directional (matahari dengan shadow map, bulan), Point (lentera), Spot (mercusuar) | `src/world/DayNight.js`, `src/fx/LightPool.js`, `src/objects/Lighthouse.js` |
| Animasi | Karakter (diam, jalan, lari, lompat, menyalakan, melempar), kincir, mercusuar, perahu, burung, awan, pohon, laut, siklus hari, tur kamera | `src/objects/Character.js` dan objek lain |
| Interaksi (4 jenis) | Keyboard, mouse, layar sentuh, panel GUI | `src/core/Input.js`, `src/ui/TouchControls.js`, `src/ui/ControlPanel.js` |
| UI informatif | HUD (jam, fase hari, mode kamera, FPS, progres misi), panel info, minimap, petunjuk kontekstual | `src/ui/` |
| Bantuan | Layar pembuka, jendela Bantuan (`H`), petunjuk seperti "Tekan E untuk menyalakan lentera" | `src/ui/StartScreen.js`, `src/ui/Help.js` |
| Bonus: Shader programming | Laut, langit, Phong gong, hujan, kunang-kunang, sorot mercusuar | `src/shaders/` |
| Bonus: Particle system | Hujan dan cipratan (GPU), kunang-kunang (GPU), percikan, kembang api, debu (CPU) | `src/fx/` |
| Bonus: Physics simulation | Kelapa: gravitasi, hambatan udara, tumbukan bola–segitiga, restitusi, gesekan, gaya apung; lompatan karakter | `src/physics/` |
| Bonus: Procedural modeling | Medan pulau, sebaran vegetasi dan batu, batang kelapa, batu, perahu, tekstur | `src/world/Terrain.js`, `src/world/Island.js` |

Setiap bonus bisa diperagakan dengan satu klik di panel **Peragaan bonus**.

## Pemetaan materi kuliah

| Materi | Penerapan | Berkas |
|---|---|---|
| Lecture 2: sistem grafika dan WebGL | Shader GLSL sendiri, kamera perspektif dan ortografis, vektor normal | `src/shaders/`, `src/edu/SelectionHelpers.js` |
| Lecture 3: bangun primitif | `Points` (partikel), `LineSegments` (garis bantu), segitiga (semua mesh), wireframe | `src/fx/`, `src/edu/` |
| Lecture 4: transformasi linear | Gizmo T, R, S; rotasi terhadap poros; scene graph `p′ = A·B·C·p`; loop `requestAnimationFrame` | `src/interaction/Transformer.js`, `src/objects/Windmill.js`, `src/core/Loop.js` |
| Lecture 5: menggambar 3D | Atap limasan: 6 vertex dan 18 indeks (`drawElements`) | `src/objects/House.js` |
| Lecture 6: matriks Model, View, Projection | `PerspectiveCamera`, `lookAt`, panel matriks M, V, P, P·V·M | `src/ui/InfoPanel.js` |
| Lecture 7: pencahayaan | Phong `I = ka·ia + Σ (kd (L·N) id + ks (R·V)^α is)` buatan sendiri dengan slider | `src/shaders/phong.frag`, `src/objects/Gong.js` |
| Lecture 9: Hands On | Istilah pipeline (buffer, mesh, viewport, framebuffer) dan pencarian bug: console bersih, statistik renderer (draw call, segitiga, program shader) di Mode Edukasi | `src/ui/Hud.js`, `src/edu/Education.js` |
| Topik RPS lain | Texture mapping, blending aditif, quaternion, hierarki, clipping (near/far), kurva Catmull-Rom | Lihat `PANDUAN-KODE.md` |

## Struktur kode

```text
FP-Nusa-Lentera/
├── index.html            layar pembuka (tampil sebelum three.js selesai dimuat)
├── vite.config.js        base path relatif untuk GitHub Pages
├── public/favicon.svg
├── docs/                 catatan pengembangan, hasil uji, potongan kode untuk slide, screenshot
└── src/
    ├── main.js           titik masuk: memuat App secara dinamis
    ├── App.js            merangkai semua modul dan menjalankan loop per frame
    ├── config.js         konstanta (seed, kamera, partikel, resolusi, waktu)
    ├── core/             Renderer, Loop, Input, CameraRig, TourPath, AutoResolution, Layers
    ├── world/            Terrain, Island, Water, Sky, DayNight, Weather
    ├── objects/          House, Lighthouse, Windmill, Trees, Rocks, Boat, Lantern, Gong, Character,
    │                     Patrol, Birds, Clouds, Coconut
    ├── physics/          CharacterMotor, Coconuts, Solids, Obstacles
    ├── fx/               ParticlePool, Rain, Fireflies, Fireworks, LightPool, SelectionRing, SelectionPulse
    ├── interaction/      Picker, Selection, Transformer, Quest, KeeperControl
    ├── edu/              Mode Edukasi: Education, SelectionHelpers, LightHelpers, Labels, LineBatch, UvChecker,
    │                     TourHelper
    ├── ui/               Hud, InfoPanel, Help, StartScreen, ControlPanel, Minimap, TouchControls, BonusDemo,
    │                     Benchmark, styles.css
    ├── utils/            Materials, Textures, GeometryUtils, Random, Sound
    └── shaders/          water, sky, phong, rain, splash, fireflies, beam (.vert dan .frag)
```

Penjelasan setiap modul, alur data, rumus, dan daftar pertanyaan tanya jawab ada di [PANDUAN-KODE.md](PANDUAN-KODE.md).

## Pengujian

Dua puluh skenario uji fungsional di Chromium 156 dan Chrome 159 lolos semua; uji sentuh dilakukan dengan emulasi
ponsel. Situs GitHub Pages juga sudah dicoba di Safari dan ponsel sungguhan, dan berjalan lancar.

Pada resolusi proyektor 1280×720 dan 1920×1080 (devicePixelRatio 1), keempat skenario uji performa berjalan
58–60 FPS. Di layar Retina MacBook 1440×820 dengan pixel ratio 1,5, pengaturan bawaan berjalan 42–46 FPS.

Perangkat uji: MacBook Pro 2020 (Intel Core i5, Intel Iris Plus Graphics 645, RAM 8 GB). Tabel lengkap ada di
[docs/hasil-uji.md](docs/hasil-uji.md).

## Galeri

| | |
|---|---|
| ![Senja](docs/screenshot/04-senja.jpg) | ![Malam dengan lentera menyala](docs/screenshot/08-malam.jpg) |
| Senja | Malam, lentera menyala |
| ![Hujan](docs/screenshot/05-hujan.jpg) | ![Kembang api](docs/screenshot/07-kembang-api.jpg) |
| Hujan dan kabut | Kembang api setelah misi selesai |
| ![Gizmo dan matriks model](docs/screenshot/09-gizmo-matriks.jpg) | ![Mode Edukasi](docs/screenshot/10-mode-edukasi.jpg) |
| Gizmo dan matriks model 4×4 | Mode Edukasi |
| ![Gong dengan shader Phong](docs/screenshot/11-gong-phong.jpg) | ![Penjaga Lentera menyalakan lentera](docs/screenshot/13-menyalakan-lentera.jpg) |
| Shader Phong pada gong | Penjaga Lentera menyalakan lentera |

## Dokumen lain

| Dokumen | Isi |
|---|---|
| [PANDUAN-KODE.md](PANDUAN-KODE.md) | Penjelasan modul, alur data, rumus, dan bahan tanya jawab |
| [docs/catatan-pengembangan.md](docs/catatan-pengembangan.md) | Keputusan teknis, hasil uji, masalah, dan solusinya per tahap |
| [docs/hasil-uji.md](docs/hasil-uji.md) | Uji fungsional F01–F20, performa, resolusi, dan perbaikan |
| [docs/potongan-kode-shader.md](docs/potongan-kode-shader.md) | Potongan kode shader, partikel, dan fisika untuk slide |
| [docs/kuesioner-sus.md](docs/kuesioner-sus.md) | Kuesioner kegunaan (System Usability Scale) |
| [docs/panduan-git.md](docs/panduan-git.md) | Langkah git, GitHub, dan GitHub Pages |

## Kredit dan referensi

**Pustaka**

- [three.js](https://github.com/mrdoob/three.js) r187 (lisensi MIT), termasuk addons `OrbitControls`,
  `TransformControls`, `lil-gui`, `stats.js`, `ImprovedNoise`, `BufferGeometryUtils`, dan `LineSegments2`.
- [Vite](https://github.com/vitejs/vite) 8 (lisensi MIT) sebagai dev server dan alat build.

**Aset**

Semua model 3D, tekstur (digambar di `<canvas>`), shader, dan efek suara (Web Audio API) dibuat sendiri dengan kode
di repositori ini. Huruf memakai font bawaan sistem operasi.

**Referensi**

- Materi kuliah Grafika Komputer (D): Lecture 1–7, Lecture 9 (Hands On), dan ketentuan Final Project.
- E. Angel dan D. Shreiner, *Interactive Computer Graphics: A Top-Down Approach with WebGL*.
- J. Dirksen, *Learn Three.js*.
- Dokumentasi three.js: <https://threejs.org/docs/>.

## Lisensi

Kode program ini memakai lisensi MIT. Lihat [LICENSE](LICENSE).
