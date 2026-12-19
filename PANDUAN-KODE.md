# Panduan Kode Nusa Lentera

Panduan ini untuk mempelajari kode sebelum presentasi dan tanya jawab. Isinya: urutan membaca, alur program, tugas
setiap modul, rumus yang dipakai, dan pertanyaan yang mungkin diajukan dosen beserta jawabannya. Setiap rumus dan
jawaban menyebut berkasnya, jadi bagian kode yang dimaksud bisa langsung dibuka saat ditanya.

Ukuran kode: 13.151 baris JavaScript dan 604 baris GLSL dalam 83 berkas di `src/`. Komentar kode berbahasa Indonesia dan
menjelaskan alasan setiap keputusan, jadi baca juga komentar di awal setiap berkas.

## Daftar isi

1. [Cara mempelajari kode](#1-cara-mempelajari-kode)
2. [Alur program](#2-alur-program)
3. [Tugas setiap modul](#3-tugas-setiap-modul)
4. [Rumus yang dipakai](#4-rumus-yang-dipakai)
5. [Pertanyaan dan jawaban](#5-pertanyaan-dan-jawaban)
6. [Peta cepat: fitur → berkas](#6-peta-cepat-fitur--berkas)

## 1. Cara mempelajari kode

Urutan yang disarankan di rencana, beserta berkasnya:

| Urutan | Topik | Berkas yang dibaca |
|---|---|---|
| 1 | Loop dan kamera | `src/main.js`, `src/App.js` (`load`, `update`), `src/core/Loop.js`, `src/core/Renderer.js`, `src/core/CameraRig.js` |
| 2 | Transformasi dan scene graph | `src/objects/Windmill.js`, `src/objects/House.js`, `src/objects/Character.js`, `src/interaction/Transformer.js`, `src/ui/InfoPanel.js` |
| 3 | Pencahayaan dan Phong | `src/world/DayNight.js`, `src/objects/Gong.js`, `src/shaders/phong.vert`, `src/shaders/phong.frag`, `src/fx/LightPool.js` |
| 4 | Shader laut dan langit | `src/world/Water.js`, `src/shaders/water.vert`, `src/shaders/water.frag`, `src/world/Sky.js`, `src/shaders/sky.frag` |
| 5 | Partikel dan fisika | `src/fx/ParticlePool.js`, `src/fx/Rain.js`, `src/fx/Fireworks.js`, `src/physics/CharacterMotor.js`, `src/physics/Coconuts.js`, `src/physics/Solids.js` |
| 6 | Prosedural | `src/world/Terrain.js`, `src/world/Island.js`, `src/utils/Random.js`, `src/utils/Textures.js` |
| 7 | Mode Edukasi | `src/edu/Education.js`, `src/edu/SelectionHelpers.js`, `src/edu/Labels.js` |

Tips belajar:

- Jalankan `npm run dev`, buka console browser, lalu ketik `nusaLentera`. Objek ini adalah App yang sedang berjalan,
  jadi semua modul bisa diperiksa langsung. Contoh: `nusaLentera.dayNight.setHour(20)`,
  `nusaLentera.camera.position`, `nusaLentera.selection.current`.
- Semua angka penting (seed, kamera, jumlah partikel, batas resolusi, kecepatan waktu) ada di `src/config.js`.
- Panel **Peragaan bonus** memperagakan setiap fitur bonus dalam 14–21 detik. Ini cara tercepat untuk mengingat
  urutan kerja sebuah fitur.
- Untuk setiap fitur, alasan dan masalah yang pernah muncul tercatat di `docs/catatan-pengembangan.md`.

## 2. Alur program

### 2.1 Saat program dibuka

```text
index.html     layar pembuka langsung tampil (HTML dan CSS kecil, tanpa three.js)
   │
main.js        import('./App.js') secara dinamis → three.js dan App (±960 kB) dimuat di belakang layar pembuka
   │
new App()      membuat renderer, kamera, lampu, dan modul (setupRenderer, setupWorld, setupInteraction, setupUi)
   │
app.load()     1. ISLAND_STEPS (world/Island.js): daratan → desa → mercusuar dan kincir → pohon dan batu → …
   │              setiap langkah melaporkan progres ke StartScreen
   │           2. compileShaders(): renderer.compileAsync() menyiapkan semua program shader lebih dulu
   │           3. warmUp(): objek yang masih tersembunyi (api lentera, sorot, hujan, alat bantu Mode Edukasi)
   │              digambar sekali di balik layar pembuka supaya tidak tersendat saat pertama kali muncul
   │
loop jalan     pulau tampil hidup di belakang judul
   │
app.start()    saat tombol Mulai ditekan: tur pembuka, lalu Mode Jelajah
```

### 2.2 Setiap frame (`App.update(dt)`)

`renderer.setAnimationLoop` memanggil `Loop`, yang menghitung `dt` (paling besar 0,05 s) lalu memanggil
`App.update`. Urutannya:

| Langkah | Modul | Keterangan |
|---|---|---|
| 1 | `ctx.time += adt` | `adt = 0` saat P ditekan: dunia berhenti, kamera tetap bisa digerakkan |
| 2 | `AutoResolution`, `Weather` | Pixel ratio menyesuaikan FPS; angin, kabut, dan gelombang mendekati nilai panel |
| 3 | `DayNight` → `applyEnvironment` | Jam → arah matahari dan bulan, warna lampu, langit, kabut, faktor malam |
| 4 | `Island`, `Clouds`, `Birds` | Kincir, mercusuar, perahu, lentera, pohon, awan, burung |
| 5 | `KeeperControl` atau `Patrol` → `CharacterMotor` → `Character` | Arah gerak dari pemain atau patroli → fisika karakter → pose sendi |
| 6 | `Coconuts`, `sparks`, `splashes` | Fisika kelapa dan partikel CPU |
| 7 | `CameraRig` | Orbit, mengikuti Penjaga, tur, atau perpindahan mode |
| 8 | `Selection`, `InfoPanel`, HUD | Cincin sorotan, matriks objek terpilih, jam, FPS, progres |
| 9 | `Fireworks`, `LightPool`, `Water`, `Sky`, `Rain`, `Fireflies` | Efek yang bergantung pada posisi kamera final |
| 10 | `Minimap`, `Education` | Ikon minimap dan alat bantu Mode Edukasi |
| 11 | Render pass 1 | Kamera utama, layar penuh (shadow map dihitung di sini) |
| 12 | Render pass 2 | Alat bantu Mode Edukasi di atas gambar pass 1 (bila menyala) |
| 13 | Render pass 3 | Kamera ortografis minimap, dibatasi viewport dan scissor di pojok kanan bawah |

### 2.3 Alur data dan event

- **Masukan:** `core/Input.js` menyimpan tombol yang sedang ditekan (`down`) untuk gerak karakter dan menjalankan
  aksi sekali tekan yang didaftarkan `App.bindKeys()`. Klik dan ketuk diteruskan ke `App.onTap()` → `Picker`.
- **Objek bersama `ctx`:** `time`, `paused`, `night` (0 siang sampai 1 malam), dan `wind`. Dibaca banyak modul
  supaya tidak perlu saling memanggil.
- **Keadaan cahaya:** `DayNight.state` (arah dan warna matahari, bulan, ambient) dibagikan `App.applyEnvironment()`
  ke modul yang tidak membaca lampu scene, misalnya shader laut, langit, dan gong.
- **Misi:** `Quest.ignite()` memancarkan event `progress` setiap lentera menyala dan `complete` setelah delapan
  lentera. App menanganinya di `onQuestProgress()` dan `onQuestComplete()`: mercusuar menyala, spanduk ucapan tampil,
  lalu kembang api.
- **Pilihan objek:** `Picker` → `Selection` (cincin dan denyut) → `InfoPanel` (matriks) dan `Transformer` (gizmo).
  Saat gizmo menggeser objek, `App.onObjectMoved()` memperbarui posisi lampu, penghalang, dan cincin.
- **Pulau Baru:** `App.regenerate(seed)` membuang `Island` lama (geometri dan tekstur dibebaskan dengan
  `dispose()`) lalu membangun yang baru dari seed lain.

## 3. Tugas setiap modul

### `src/` (akar)

| Berkas | Tugas |
|---|---|
| `main.js` | Titik masuk. Memuat `App` secara dinamis dan menampilkan pesan di layar pembuka bila pemuatan atau pembuatan konteks WebGL gagal. Menyimpan App di `window.nusaLentera` untuk debugging. |
| `App.js` | Merangkai semua modul, mendaftarkan tombol, mengatur misi, pilihan objek, perayaan, dan loop per frame. |
| `config.js` | Konstanta: seed 2026, kamera (fov 55°, near 0,1, far 1000), jumlah partikel, batas resolusi, kecepatan waktu. |

### `src/core/`

| Berkas | Tugas | Konsep |
|---|---|---|
| `Renderer.js` | Membungkus `WebGLRenderer`: MSAA, warna sRGB, tone mapping ACES, shadow map PCF, pixel ratio paling tinggi 1,5. | Frame buffer, anti-aliasing |
| `Loop.js` | `setAnimationLoop` (requestAnimationFrame), `dt` dibatasi 0,05 s, pengukur FPS. | Loop animasi (Lecture 4) |
| `Input.js` | Keyboard (`KeyboardEvent.code`, posisi fisik tombol) dan pointer. Tombol diabaikan saat mengetik di panel. | Event keyboard dan mouse |
| `CameraRig.js` | Tiga mode kamera dengan `OrbitControls`, perpindahan halus antar-mode, kamera dijaga di atas tanah dan di luar bangunan. | `lookAt`, quaternion, slerp |
| `TourPath.js` | Dua kurva Catmull-Rom tertutup: posisi kamera dan titik yang dilihat, dengan kecepatan dalam m/s. | Kurva (RPS) |
| `AutoResolution.js` | Menurunkan pixel ratio 0,25 bila FPS di bawah 30 dan menaikkannya lagi bila stabil di atas 55. | Fill rate |
| `Layers.js` | Bitmask layer: objek dunia untuk semua kamera, ikon minimap hanya untuk kamera minimap. | Visibilitas per kamera |

### `src/world/`

| Berkas | Tugas | Konsep |
|---|---|---|
| `Terrain.js` | Medan 240 × 240 m (201 × 201 vertex) dari masker radial, profil tanh, fBm Perlin, bukit Gauss, dan dataran desa. Warna vertex dan tekstur detail. `heightAt(x, z)` menginterpolasi bilinear tinggi grid. | Prosedural |
| `Island.js` | Semua isi yang bergantung pada seed: medan, desa, mercusuar, kincir, lentera, perahu, vegetasi. Membangun langkah demi langkah dan membuang semuanya saat Pulau Baru. | Scene graph |
| `Water.js` | Laut `ShaderMaterial` pada grid polar (rapat di dekat pulau). `waveHeight(x, z)` menghitung gelombang yang sama di CPU untuk perahu, kelapa, dan kamera. | Vertex displacement |
| `Sky.js` | Bola besar yang dilihat dari dalam (`BackSide`), mengikuti posisi kamera, dengan shader gradasi, matahari, bulan, dan bintang. | Shader |
| `DayNight.js` | Jam 0–24 → arah matahari dan bulan, warna dan intensitas lampu, warna langit dan kabut, faktor malam. Tabel keyframe per jam diinterpolasi linear. | Pencahayaan |
| `Weather.js` | Angin, kabut, tinggi gelombang, awan, dan hujan mendekati nilai panel secara eksponensial. | Animasi parameter |

### `src/objects/`

| Berkas | Isi dan teknik |
|---|---|
| `House.js` | Rumah limasan: bebatur, umpak, saka, dinding gedek, dan atap `BufferGeometry` kustom (6 vertex, 18 indeks). Bagian ber-material sama digabung (6 mesh per rumah). |
| `Lighthouse.js` | Menara belang (tekstur), ruang lampu kaca, `SpotLight` berputar, dan kerucut sorot dengan shader aditif. |
| `Windmill.js` | Scene graph lima tingkat: kincir → menara → kepala (menghadap angin) → poros (berputar) → 4 bilah. |
| `Trees.js` | Kelapa (batang `TubeGeometry` sepanjang kurva Catmull-Rom), pohon rindang, semak. `InstancedMesh`, goyangan angin di vertex shader lewat `onBeforeCompile`. |
| `Rocks.js` | Icosahedron yang vertex-nya digeser noise lalu dipipihkan, `InstancedMesh`, flat shading. |
| `Boat.js` | Perahu jukung parametrik: lambung dari penampang setengah lingkaran, cadik, layar. Tinggi dan kemiringan dari gelombang di 4 titik. |
| `Lantern.js` | Lentera bambu: tiang, ruas bambu, kurungan, dan pelita digabung menjadi satu geometri berwarna vertex (Phong); delapan tiang digambar dengan satu `InstancedMesh`. Saat menyala: api, pendar sprite aditif, dan lampu dari `LightPool`; lentera membesar sesaat. |
| `Gong.js` | Gong `LatheGeometry` dari profil 2D, shader Phong sendiri, ayunan bandul teredam saat dipukul, bunyi gong. |
| `Character.js` | Penjaga Lentera hierarkis dengan pivot di sendi. Pose diam, jalan, lari, lompat, menyalakan, dan melempar dicampur dengan bobot. |
| `Patrol.js` | Penjaga berpatroli di jalan setapak saat tidak dikendalikan pemain. |
| `Birds.js` | Camar `InstancedMesh`; kepakan sayap di vertex shader dari atribut `aWing` dan fase per instance. |
| `Clouds.js` | Gugusan bola pipih dalam satu `InstancedMesh`, digeser angin, muncul lagi di sisi seberang. |
| `Coconut.js` | Geometri dan material kelapa. Geraknya diurus `physics/Coconuts.js`. |

### `src/physics/`

| Berkas | Tugas |
|---|---|
| `CharacterMotor.js` | Jalan 1,6 m/s, lari 5 m/s, lompat 4,2 m/s, gravitasi 9,81 m/s², menapak di tanah, tumbukan lingkaran 0,3 m dengan bangunan, pohon, batu, dan laut dalam. |
| `Coconuts.js` | Kelapa: gravitasi, hambatan udara, pantulan, gesekan, menggelinding, gaya apung. Sub-langkah paling lama 1/120 s. |
| `Solids.js` | Tumbukan bola dengan segitiga mesh yang benar-benar digambar (atap, tiang, perahu, batu). |
| `Obstacles.js` | Kotak pembatas berorientasi (OBB) bangunan di ruang lokal, untuk menghalangi karakter. |

### `src/fx/`

| Berkas | Tugas |
|---|---|
| `ParticlePool.js` | Kolam partikel CPU dalam satu `THREE.Points`: percikan, debu, cipratan, dan pecahan kembang api. Slot dipakai ulang (ring buffer). |
| `Rain.js` | 8.000 tetes (`InstancedBufferGeometry`) dan 900 cipratan, posisinya dihitung vertex shader. |
| `Fireflies.js` | 200 kunang-kunang; gerak dan kedip dihitung vertex shader, blending aditif. |
| `Fireworks.js` | Roket dan pecahan kembang api, kilatan yang menerangi pulau dan terpantul di laut. |
| `LightPool.js` | Lima `PointLight` tetap yang dipinjamkan ke lentera dan obor terdekat dari titik fokus kamera. |
| `SelectionRing.js`, `SelectionPulse.js` | Cincin sorotan yang menempel di tanah dan denyut skala objek yang baru dipilih. |

### `src/interaction/`

| Berkas | Tugas |
|---|---|
| `Picker.js` | Raycaster dari posisi klik, termasuk instance `InstancedMesh`. |
| `Selection.js` | Objek terpilih (Object3D atau satu instance) beserta umpan baliknya. |
| `Transformer.js` | `TransformControls`: `1` geser (sumbu dunia), `2` putar dan `3` skala (sumbu lokal). |
| `Quest.js` | Misi delapan lentera: lentera terdekat dalam 2,5 m menyala dengan E. |
| `KeeperControl.js` | WASD relatif terhadap arah pandang kamera, Shift berlari, Spasi melompat. |

### `src/edu/` (Mode Edukasi)

| Berkas | Tugas |
|---|---|
| `Education.js` | Menyalakan dan mematikan alat bantu, wireframe semua mesh, pass render kedua. |
| `SelectionHelpers.js` | Vektor normal (dengan matriks normal), OBB dan AABB, sumbu lokal objek terpilih. |
| `LightHelpers.js` | Helper setiap lampu dan frustum kamera bayangan matahari. |
| `Labels.js` | Label HTML yang diletakkan di titik 3D dengan proyeksi P·V·p. |
| `LineBatch.js` | Garis tebal (`LineSegments2`) karena `gl.lineWidth` di atas 1 diabaikan hampir semua GPU. |
| `UvChecker.js` | Mengganti tekstur dengan papan catur A1–H8 untuk memperlihatkan pemetaan UV. |
| `TourHelper.js` | Menggambar lintasan Mode Tur dan arah pandang di setiap stasiun. |

### `src/ui/`

| Berkas | Tugas |
|---|---|
| `Hud.js` | Jam, fase hari, mode kamera, FPS, progres lentera, statistik renderer, pesan, dan petunjuk. |
| `InfoPanel.js` | Info budaya, posisi–rotasi–skala, matriks M, V, P, P·V·M, dan perjalanan titik pivot sampai layar. |
| `Help.js` | Jendela Bantuan (`<dialog>`): tabel kontrol, tujuan misi, arti ikon. |
| `StartScreen.js` | Layar pembuka dan progres memuat. |
| `ControlPanel.js` | Panel Pengaturan (lil-gui). Hanya menghubungkan kontrol ke modul; tidak ada perhitungan grafika. |
| `Minimap.js` | Kamera ortografis dari atas, digambar dengan `setViewport` dan `setScissor`. |
| `TouchControls.js` | Joystick virtual dan tombol E, L, Lompat untuk layar sentuh. |
| `BonusDemo.js` | Peragaan satu klik untuk setiap fitur bonus. |
| `Benchmark.js` | Uji performa empat skenario dan tabel hasilnya. |
| `icons.js`, `styles.css` | Ikon SVG buatan sendiri dan tampilan semua UI. |

### `src/utils/`

| Berkas | Tugas |
|---|---|
| `Materials.js` | Material bersama (dibuat sekali): Standard, Phong, Lambert, Basic. |
| `Textures.js` | Tekstur prosedural di `<canvas>`: kayu, genteng, gedek, batu, belang, layar, lurik, kawung, noise air, detail tanah, papan catur UV. |
| `GeometryUtils.js` | Memanggang T·R·S ke vertex, mewarnai, dan menggabungkan geometri ber-material sama. |
| `Random.js` | PRNG mulberry32 dengan seed: seed sama → pulau sama. |
| `Sound.js` | Suara sintetis Web Audio: gong, desis lentera, roket, letupan, benturan, cipratan, hujan. |

### `src/shaders/`

| Berkas | Isi |
|---|---|
| `water.vert`, `water.frag` | Empat gelombang sinus; warna air menurut kedalaman, Fresnel, kilau matahari dan bulan, pantulan kembang api. |
| `sky.vert`, `sky.frag` | Gradasi zenit–horizon, pendar matahari, bulan, bintang hash yang berkedip. |
| `phong.vert`, `phong.frag` | Model Phong Lecture 7 dengan ka, kd, ks, α; matahari, bulan, dan dua lentera terdekat. |
| `rain.vert`, `rain.frag` | Posisi tetes dari benih acak, dibungkus `mod` ke kotak di depan kamera, goresan motion blur. |
| `splash.vert`, `splash.frag` | Cipratan hujan di permukaan pulau. |
| `fireflies.vert`, `fireflies.frag` | Gerak melayang dan kedip kunang-kunang. |
| `beam.vert`, `beam.frag` | Kerucut sorot mercusuar yang memudar ke ujung (blending aditif). |
| `localLight.glsl` | Potongan bersama untuk cahaya lentera di shader buatan sendiri. |

## 4. Rumus yang dipakai

### 4.1 Transformasi dan matriks

| Rumus | Arti | Berkas |
|---|---|---|
| `M = T · R · S` | Matriks model: skala, lalu rotasi, lalu translasi. Kolom 1–3 = sumbu lokal × skala, kolom 4 = posisi. | `ui/InfoPanel.js` |
| `M_bilah_dunia = M_kincir · M_menara · M_kepala · M_poros · M_bilah` | Scene graph: matriks dunia anak = matriks dunia induk × matriks lokal anak (`p′ = A·B·C·p`). | `objects/Windmill.js` |
| `M = T(p) · R(θ) · T(−p)` | Rotasi terhadap titik p. Di scene graph dicapai dengan meletakkan grup poros di titik p, lalu memutar grup itu. | `objects/Windmill.js`, `objects/Character.js` |
| `N = (M₃ₓ₃⁻¹)ᵀ` | Matriks normal, supaya normal tetap tegak lurus permukaan walau skalanya tidak seragam. | `shaders/phong.vert`, `edu/SelectionHelpers.js` |
| `clip = P · V · M · p` | Titik lokal ke clip space (sama dengan `gl_Position`). | `ui/InfoPanel.js` |
| `ndc = clip.xyz / clip.w` | Pembagian perspektif; di dalam kubus [−1, 1]³ berarti terlihat. | `ui/InfoPanel.js`, `edu/Labels.js` |
| `x = (ndc.x + 1)/2 · lebar`, `y = (1 − ndc.y)/2 · tinggi` | Transformasi viewport ke piksel (y layar ke bawah). | `edu/Labels.js` |
| `ndc.x = 2·px/lebar − 1`, `ndc.y = −(2·py/tinggi − 1)` | Kebalikannya untuk klik; sinar dibentuk dengan invers P dan V. | `interaction/Picker.js` |
| `V = (matriks dunia kamera)⁻¹` | Matriks view; `camera.matrixWorldInverse`. | `ui/InfoPanel.js` |

### 4.2 Kamera

| Rumus | Arti | Berkas |
|---|---|---|
| `PerspectiveCamera(55°, aspek, 0,1, 1000)` | Fov vertikal, aspek kanvas, bidang near dan far. | `config.js` |
| `OrthographicCamera(−h, h, h, −h)` | Minimap: proyeksi paralel, ukuran tidak bergantung jarak. | `ui/Minimap.js` |
| Catmull-Rom centripetal (α = 0,5) | Kurva melewati semua titik kontrol tanpa simpul; `getPointAt(s / panjang)` memberi kecepatan tetap dalam m/s. | `core/TourPath.js` |
| `s(t) = t²(3 − 2t)` (smoothstep) dan slerp quaternion | Perpindahan mode ±0,8 s: posisi linear plus busur ke atas, arah pandang slerp. | `core/CameraRig.js` |
| `r = f × (0, 1, 0) = (−f.z, 0, f.x)`, `arah = maju·f + kanan·r` | f = arah pandang kamera yang didatarkan. W menjauhi kamera, D ke kanan layar. | `interaction/KeeperControl.js` |

### 4.3 Cahaya dan material

| Rumus | Arti | Berkas |
|---|---|---|
| `θ = (jam − 6)/24 · 2π`, `arah = (cos θ, sin θ · cos τ, sin θ · sin τ)` | Lintasan matahari; τ = 0,35 rad (miring ke selatan). Terbit pukul 06.00 di timur, terbenam 18.00 di barat. | `world/DayNight.js` |
| `nilai = a + (b − a)·u` | Warna dan intensitas diinterpolasi linear di antara keyframe per jam. | `world/DayNight.js` |
| `I = ka·ia + Σ (kd (L·N) id + ks (R·V)^α is)`, `R = 2(L·N)N − L` | Model Phong per piksel pada gong. Logam: α besar (160), plastik: α kecil (8). | `shaders/phong.frag` |
| `H = normalize(L + V)`, `(N·H)^260` | Kilau Blinn-Phong pada laut: kecil dan tajam. | `shaders/water.frag` |
| `F = 0,02 + 0,98 (1 − N·V)⁵` | Fresnel (Schlick): makin miring pandangan, makin banyak langit terpantul. | `shaders/water.frag` |
| `kabut = 1 − e^(−(densitas · jarak)²)` | `FogExp2`; warnanya sama dengan horizon langit. | `world/DayNight.js` |
| Shadow map 2048², kamera ortografis, PCF, bias −0,0004 | Kedalaman dari arah matahari dibandingkan dengan kedalaman piksel. | `world/DayNight.js`, `core/Renderer.js` |
| Luminans `0,2126 R + 0,7152 G + 0,0722 B` | Kecerahan yang dirasakan mata, untuk menakar cahaya langit. | `world/DayNight.js` |

### 4.4 Laut, langit, tekstur

| Rumus | Arti | Berkas |
|---|---|---|
| `h(x, z, t) = Σ Aᵢ sin(kᵢ (Dᵢ · p) − ωᵢ t)`, `ωᵢ = √(g kᵢ)`, `k = 2π/L` | Empat gelombang; gelombang panjang merambat lebih cepat (laut dalam). | `shaders/water.vert`, `world/Water.js` |
| `r = R · (i/N)²` | Grid laut polar: cincin rapat di dekat pulau, renggang di kejauhan. | `world/Water.js` |
| `warna = mix(horizon, zenit, h^0,45)` | Gradasi langit menurut ketinggian arah pandang. | `shaders/sky.frag` |
| `sel = floor(130 d)`, bintang bila `hash(sel) > 0,972` | Bintang prosedural tanpa tekstur (2,8 % sel). | `shaders/sky.frag` |
| `uv′ = T · uv` (repeat, offset, rotasi) | Pemetaan tekstur dengan `RepeatWrapping`. | `utils/Textures.js`, `edu/UvChecker.js` |

### 4.5 Animasi

| Rumus | Arti | Berkas |
|---|---|---|
| `fase += (v · dt / panjang_langkah) · 2π` | Fase langkah sebanding jarak tempuh, jadi kaki tidak tergelincir. | `objects/Character.js` |
| `sudut_pinggul = ±A sin(fase)` | Ayunan kaki dan lengan; lutut menekuk saat kaki terayun ke depan. | `objects/Character.js` |
| `pose = Σ bobotᵢ · poseᵢ`, `bobot += (target − bobot)(1 − e^(−9 dt))` | Perpindahan halus antar-keadaan diam, jalan, lari, lompat. | `objects/Character.js` |
| `nilai += (tujuan − nilai)(1 − e^(−k dt))` | Penghalusan eksponensial, tidak bergantung FPS (cuaca, kamera, lampu). | `world/Weather.js` dan lainnya |
| `θ'' = −k θ − c θ'` | Ayunan gong sebagai bandul teredam. | `objects/Gong.js` |
| `s(t) = 1 + A sin(2π f t) e^(−t/τ)` | Denyut skala objek yang baru dipilih. | `fx/SelectionPulse.js` |
| `y += sin(ω t + fase) · aWing² · amplitudo` | Kepakan sayap camar di vertex shader. | `objects/Birds.js` |
| `geser = arah_angin · kuat · (condong + tiupan) · aSway` | Goyangan pohon; `aSway` 0 di pangkal, besar di pucuk. Tiupan = jumlah tiga sinus. | `objects/Trees.js` |
| `M_puff = T(pusat + offset) · S(skala)` | Matriks setiap gumpalan awan disusun ulang setiap frame. | `objects/Clouds.js` |

### 4.6 Fisika

| Rumus | Arti | Berkas |
|---|---|---|
| `v ← v + a dt`, lalu `p ← p + v dt` | Euler semi-implisit: kecepatan diperbarui dulu. Lebih stabil daripada Euler biasa. | `physics/`, `fx/ParticlePool.js` |
| `dt ≤ 0,05 s`; kelapa sub-langkah ≤ 1/120 s | Simulasi tidak melompat saat frame tersendat dan kelapa tidak menembus dinding. | `core/Loop.js`, `physics/Coconuts.js` |
| `h = v²/(2g) = 4,2²/(2 · 9,81) ≈ 0,9 m`, `t = 2v/g ≈ 0,86 s` | Tinggi dan lama lompatan. | `physics/CharacterMotor.js` |
| `p ← p + d·n`, `v ← v − (v·n) n` bila `v·n < 0` | Dorong keluar dari penghalang; sisa kecepatan meluncur sejajar dinding. | `physics/CharacterMotor.js` |
| `q` = titik terdekat pada segitiga; kena bila `‖p − q‖ < r` | Deteksi bola–segitiga; normal `(p − q)/‖p − q‖`. | `physics/Solids.js` |
| `v′ = v − (1 + e)(v·n) n`, `e = 0,4` | Pantulan dengan koefisien restitusi. | `physics/Coconuts.js` |
| `ω = (n × v) / r` | Kecepatan sudut saat menggelinding tanpa selip. | `physics/Coconuts.js` |
| `f = clamp((permukaan − bawah)/(2r), 0, 1)`, `a_apung = 2 g f` | Gaya apung (Archimedes, ρ_air/ρ_kelapa = 2): seimbang saat setengah tercelup. | `physics/Coconuts.js` |
| `v ← (v + g dt) · e^(−c dt)` | Partikel dengan gravitasi dan hambatan udara. | `fx/ParticlePool.js` |
| `v₀ = √(2 g Δh)` | Roket kembang api berhenti tepat di ketinggian ledak (½v₀² = gΔh). | `fx/Fireworks.js` |

### 4.7 Prosedural

| Rumus | Arti | Berkas |
|---|---|---|
| `fbm = Σ 0,5ⁱ · perlin(fᵢ x, fᵢ z) / Σ 0,5ⁱ`, `fᵢ = 2,1ⁱ / 32`, i = 0..3 | Noise fraktal empat oktaf untuk perbukitan: tiap oktaf frekuensinya ×2,1 dan amplitudonya ×0,5. | `world/Terrain.js` |
| Kedaratan `t` = jarak bertanda ke garis pantai / R₀; laut `e^t` menurun, darat `tanh` naik | Profil pulau; garis pantai = lingkaran yang jari-jarinya diganggu noise, digabung dengan tanjung (smooth max). | `world/Terrain.js` |
| `h(x, z)` bilinear dari empat titik grid | Tinggi tanah di sembarang titik untuk karakter, kamera, dan cincin. | `world/Terrain.js` |
| mulberry32 | PRNG 32-bit dengan seed: urutan angka sama untuk seed sama. | `utils/Random.js` |
| Value noise tileable (kisi dibungkus modulo, smoothstep) | Tekstur yang berulang tanpa sambungan. | `utils/Textures.js` |

### 4.8 Performa

| Aturan | Arti | Berkas |
|---|---|---|
| Pixel ratio ≤ 1,5 | Kanvas 2160 × 1230 di jendela 1440×820, bukan 2880 × 1640. | `config.js` |
| Dua jendela 2 s di bawah 30 FPS → pixel ratio −0,25 (≥ 0,75); 20 s di atas 55 FPS → +0,25 | Resolusi otomatis. Penurunan yang menambah FPS kurang dari 10 % dibatalkan. | `core/AutoResolution.js` |
| 5 `PointLight` tetap | Jumlah lampu yang berubah memaksa semua shader dikompilasi ulang (±0,5 s per program). | `fx/LightPool.js` |
| `InstancedMesh` | Puluhan pohon atau batu dalam satu draw call per varian. | `objects/Trees.js`, `objects/Rocks.js` |

## 5. Pertanyaan dan jawaban

Jawaban ditulis singkat supaya mudah diucapkan. Bila diminta menunjukkan kode, buka berkas yang disebut.

### Umum

**1. Kenapa memilih Three.js, bukan Unity atau WebGL murni?**
MacBook Pro 2020 (i5, RAM 8 GB, sisa disk ±21 GB) berat untuk Unity. Three.js berjalan di browser, ringan, dan bisa
dibuka di ponsel lewat tautan. Three.js tetap memakai WebGL 2, dan shader utama (laut, langit, Phong, hujan) saya
tulis sendiri dalam GLSL, jadi konsep pipeline WebGL dari kuliah tetap terlihat.

**2. Bagian mana yang dari Three.js dan mana yang dibuat sendiri?**
Dari Three.js: renderer WebGL, scene graph, kamera, material bawaan, Raycaster, `OrbitControls`,
`TransformControls`, dan lil-gui. Dibuat sendiri: semua model 3D (termasuk geometri kustom atap dan perahu), tekstur
`<canvas>`, tujuh pasang shader, siklus siang–malam, fisika, partikel, Mode Edukasi, misi, dan seluruh UI.

**3. Apa yang terjadi di setiap frame?**
`requestAnimationFrame` memanggil `App.update(dt)`: waktu dan cuaca, siklus hari, animasi objek, karakter dan fisika,
partikel, kamera, UI, lalu tiga pass render (kamera utama, alat bantu Mode Edukasi, minimap). Urutan lengkap ada di
bagian 2.2.

**4. Kenapa `dt` dibatasi 0,05 detik?**
Bila tab tidak aktif atau frame tersendat, `dt` bisa sangat besar dan benda melompat menembus dinding. Dengan batas
0,05 s simulasi melambat sebentar, tetapi tetap benar.

### Pipeline dan matriks

**5. Jelaskan perjalanan sebuah vertex sampai menjadi piksel.**
Vertex shader menghitung `gl_Position = P · V · M · p` (clip space). GPU memotong segitiga di luar frustum
(clipping), membagi dengan w (NDC), memetakan ke piksel (viewport), lalu rasterizer membentuk fragmen. Fragment shader
menghitung warna, lalu uji kedalaman dan blending. Langkahnya bisa ditunjukkan di Mode Edukasi: klik rumah, buka tab
P·V·M, dan lihat tabel "Titik pivot melewati pipeline" (`src/ui/InfoPanel.js`).

**6. Apa isi matriks model 4×4 di panel info?**
`M = T · R · S`. Kolom 1–3 adalah sumbu x, y, z lokal objek yang sudah dikalikan skala; kolom 4 adalah posisi; baris
terakhir `(0, 0, 0, 1)`. Three.js menyimpannya column-major, tetapi panel menampilkannya per baris seperti di buku.

**7. Kenapa urutannya T·R·S?**
Titik diskalakan dulu terhadap pivot, lalu diputar, lalu dipindahkan. Kalau translasi lebih dulu, rotasi akan memutar
objek mengelilingi titik pusat dunia, dan skala setelah rotasi bisa membuat objek miring (shear).

**8. Kenapa normal tidak dikalikan matriks model saja?**
Bila skala tidak seragam, normal yang dikalikan M tidak lagi tegak lurus permukaan. Yang benar matriks normal
`(M₃ₓ₃⁻¹)ᵀ`. Sudah diuji: rumah diskalakan (1; 2,5; 0,6), normal dengan matriks normal menyimpang paling besar
0,0002°, sedangkan dengan M saja sampai 60,9° (`src/edu/SelectionHelpers.js`, `src/shaders/phong.vert`).

**9. Apa itu NDC dan kenapa dibagi w?**
Setelah proyeksi perspektif, w sebanding dengan jarak titik dari kamera. Membagi x, y, z dengan w membuat benda jauh
tampak kecil dan memetakan isi frustum ke kubus [−1, 1]³. Titik di luar kubus tidak terlihat.

**10. Bedanya kamera perspektif dan ortografis di program ini?**
Kamera utama perspektif (fov 55°), jadi benda jauh mengecil. Minimap memakai kamera ortografis dari atas: proyeksi
paralel, ukuran tidak bergantung jarak, cocok untuk peta. Minimap digambar di pass kedua dengan `setViewport` dan
`setScissor` di pojok kanan bawah.

### Transformasi dan scene graph

**11. Bagaimana bilah kincir bisa berputar pada porosnya sendiri?**
Kincir disusun bertingkat: kincir → menara → kepala → poros → bilah. Grup poros diletakkan tepat di titik poros, jadi
memutar `axle.rotation.z` memutar semua bilah di sekitar titik itu. Ini sama dengan `M = T(p) · R(θ) · T(−p)`.
Kepala juga berputar pada sumbu y menghadap angin (`src/objects/Windmill.js`).

**12. Bagaimana karakter dianimasikan tanpa berkas animasi?**
Karakter adalah hierarki primitif dengan pivot di sendi: pinggul → badan → kepala, lengan di bahu, kaki di pinggul,
lutut di tengah kaki. Sudut sendi dihitung dari `sin(fase)`, dan fase bertambah sebanding jarak tempuh. Pose diam,
jalan, lari, dan lompat dicampur dengan bobot yang berubah halus (`src/objects/Character.js`).

**13. Bagaimana gizmo mengubah objek?**
`TransformControls` mengubah `position`, `quaternion`, dan `scale` objek. Three.js menyusun ulang matriks lokal
`M = T · R · S` dan matriks dunianya, lalu panel info membaca matriks itu 10 kali per detik. Karena penghalang
karakter dibaca dari matriks dunia, rumah yang dipindah atau diputar tetap menghalangi dengan benar.

### Kamera

**14. Bagaimana tiga mode kamera bekerja?**
Jelajah: `OrbitControls` bebas mengelilingi pulau. Penjaga: orbit yang titik pusatnya mengikuti bahu karakter.
Tur: kamera mengikuti kurva Catmull-Rom sambil melihat kurva titik fokus. Perpindahan mode berlangsung ±0,8 detik
dengan smoothstep dan slerp quaternion (`src/core/CameraRig.js`).

**15. Kenapa memakai kurva Catmull-Rom?**
Catmull-Rom melewati semua titik kontrol, jadi kamera pasti melewati setiap stasiun (desa, perahu, mercusuar,
kincir). Tipe centripetal mencegah simpul dan lekukan tajam. Kurva diparameterkan menurut panjang busur supaya
kecepatan kamera bisa diatur dalam m/s (`src/core/TourPath.js`).

**16. Bagaimana kamera tidak menembus tanah atau bangunan?**
Setiap frame tinggi kamera dibandingkan dengan `terrain.heightAt()` dan tinggi gelombang di bawahnya, lalu kamera
dinaikkan bila terlalu rendah. Di Mode Jelajah sudut kutub orbit dibatasi 1,5 rad, jadi kamera tidak bisa melihat dari
bawah tanah. Di Mode Penjaga lengan kamera dipendekkan bila ada
bangunan di antara karakter dan kamera.

### Pencahayaan dan material

**17. Jenis cahaya apa saja yang dipakai?**
Empat: HemisphereLight dan AmbientLight (cahaya sekitar), DirectionalLight (matahari dengan shadow map, dan bulan),
PointLight (lentera dan obor, berkedip), dan SpotLight (mercusuar, berputar). Setiap lampu bisa dimatikan satu per
satu di panel Cahaya untuk menunjukkan pengaruhnya.

**18. Bagaimana siklus siang–malam dihitung?**
Jam diubah menjadi sudut `θ = (jam − 6)/24 · 2π`. Matahari bergerak di lingkaran yang dimiringkan 0,35 rad ke
selatan, bulan di seberangnya. Warna dan intensitas lampu, langit, dan kabut diambil dari tabel keyframe per jam lalu
diinterpolasi linear (`src/world/DayNight.js`).

**19. Jelaskan shader Phong pada gong.**
`I = ka·ia + Σ (kd (L·N) id + ks (R·V)^α is)` dengan `R = 2(L·N)N − L`, dihitung per piksel di fragment shader. Sumber
cahayanya matahari, bulan, dan dua lentera terdekat, dikirim lewat uniform. ka, kd, ks, dan α bisa digeser di panel
Material Phong. Logam memakai α besar (kilap kecil dan tajam), plastik α kecil (kilap lebar). Uji: piksel kilap
perunggu 150, logam 58, plastik 125, dan ks = 0 menghilangkan kilap (`src/shaders/phong.frag`).

**20. Apa beda Phong shading, Gouraud shading, dan Blinn-Phong?**
Gouraud menghitung cahaya per vertex lalu menginterpolasi warnanya; Phong shading menginterpolasi normal dan menghitung
cahaya per piksel, jadi kilapnya halus. Blinn-Phong memakai vektor tengah `H = normalize(L + V)` sebagai ganti R;
dipakai pada kilau laut.

**21. Bagaimana bayangan dibuat?**
Shadow map: adegan digambar dulu dari arah matahari dengan kamera ortografis untuk menyimpan kedalaman (2048 × 2048).
Saat render utama, kedalaman setiap piksel dibandingkan dengan peta itu; bila lebih jauh, piksel berada di bayangan.
PCF menghaluskan tepinya dan bias mencegah "shadow acne". Frustum kamera bayangan bisa dilihat di Mode Edukasi.

**22. Kenapa hanya ada lima PointLight padahal lentera dan obornya lebih banyak?**
Three.js menghitung semua lampu di setiap piksel, dan mengubah jumlah lampu memaksa semua shader dikompilasi ulang
(±0,5 detik per program di Mac). Jadi jumlah lampu dibuat tetap lima, dan lampu dipinjamkan ke lentera yang paling
dekat dengan titik fokus kamera (`src/fx/LightPool.js`).

**23. Material apa saja yang dipakai?**
`MeshStandardMaterial` (PBR: roughness dan metalness) untuk kayu, batu, dan logam; `MeshPhongMaterial` untuk lentera;
`MeshLambertMaterial` untuk medan, awan, dan layar; `MeshBasicMaterial` untuk api; dan `ShaderMaterial` buatan sendiri
untuk laut, langit, gong, hujan, kunang-kunang, dan sorot (`src/utils/Materials.js`).

### Shader dan tekstur

**24. Apa yang dikerjakan vertex shader dan fragment shader laut?**
Vertex shader menaikkan setiap vertex dengan jumlah empat gelombang sinus. Fragment shader menghitung normal, warna
air menurut kedalaman, Fresnel, dan kilau matahari. Rumus gelombang yang sama dihitung di CPU, jadi perahu dan kelapa
naik-turun tepat mengikuti gelombang yang terlihat.

**25. Bagaimana bintang dibuat tanpa gambar?**
Arah pandang dibagi menjadi sel 3D. Fungsi hash memberi satu angka acak per sel, dan hanya sel dengan angka di atas
0,972 yang berisi bintang. Kedipnya dari `sin(waktu)` dengan fase acak.

**26. Bagaimana hujan 8.000 tetes tetap ringan?**
Semua tetes ada dalam satu `InstancedBufferGeometry` (satu draw call). Posisinya dihitung vertex shader dari benih
acak dan waktu, lalu dibungkus `mod` ke kotak di depan kamera. CPU hanya mengirim beberapa uniform. Biayanya 0,7–1,5
ms per frame.

**27. Apa contoh attribute, uniform, dan varying di proyek ini?**
Attribute (per vertex): `position`, `normal`, `aWing` (camar), `aSway` (pohon), `aSeed` (hujan). Uniform (sama untuk
satu draw call): `uTime`, `uSunDir`, `uKa`, `uShininess`. Varying (vertex → fragment): `vNormalW` dan posisi dunia di
shader Phong.

**28. Dari mana tekstur berasal?**
Semua digambar dengan kode di `<canvas>` (kayu, genteng, gedek, batu, belang mercusuar, lurik, kawung), lalu dijadikan
`CanvasTexture` dengan `RepeatWrapping`, ruang warna sRGB, dan anisotropi paling tinggi 4×. Mode Edukasi bisa mengganti semuanya
dengan papan catur A1–H8 untuk memperlihatkan pemetaan UV (`src/utils/Textures.js`).

### Fisika dan partikel

**29. Integrasi apa yang dipakai?**
Euler semi-implisit: kecepatan diperbarui dulu (`v ← v + a dt`), lalu posisi memakai kecepatan baru
(`p ← p + v dt`). Lebih stabil daripada Euler biasa dengan biaya yang sama.

**30. Bagaimana kelapa memantul di atap?**
Untuk setiap segitiga di dekat kelapa dicari titik terdekat `q`. Bila jaraknya kurang dari jari-jari, kelapa
didorong keluar sepanjang normal, komponen kecepatan tegak lurus dibalik dan dikali `e = 0,4`, dan sisanya diberi
gesekan sehingga kelapa menggelinding dengan `ω = (n × v)/r`. Uji 800 lemparan tidak ada yang menembus dinding
(`src/physics/Solids.js`, `src/physics/Coconuts.js`).

**31. Bagaimana kelapa mengapung?**
Bagian yang tercelup `f` (0–1) dihitung dari tinggi gelombang di bawah kelapa. Massa jenis kelapa dianggap setengah
air, jadi percepatan apung `2 g f` dan kelapa seimbang saat setengah tercelup. Hambatan air meredam gerakannya.

**32. Kapan partikel dihitung di CPU dan kapan di GPU?**
Partikel yang dipicu kejadian dan sedikit (percikan, debu, kembang api) dihitung di CPU dengan `ParticlePool`.
Partikel yang banyak dan geraknya seragam (hujan, cipratan, kunang-kunang) dihitung di vertex shader. Keduanya
digambar dalam satu draw call per jenis.

**33. Bagaimana kembang api meledak tepat di puncak?**
Roket diluncurkan dengan `v₀ = √(2 g Δh)`. Menurut kekekalan energi, lajunya habis tepat di ketinggian Δh, lalu
pecahannya disebar sebagai partikel dengan gravitasi dan hambatan udara.

### Prosedural dan performa

**34. Bagaimana pulau dibangkitkan?**
Tinggi tanah = profil pulau dari jarak ke garis pantai (laut menurun eksponensial, darat naik dengan tanh) + noise
fraktal empat oktaf + bukit Gauss + dataran desa. Garis pantai adalah lingkaran yang jari-jarinya diganggu noise.
Semua angka acak berasal dari PRNG mulberry32 dengan seed, jadi seed yang sama selalu menghasilkan pulau yang sama.
Pulau Baru memakai seed lain (`src/world/Terrain.js`).

**35. Kenapa memakai InstancedMesh?**
Satu `InstancedMesh` menggambar puluhan pohon atau batu dengan satu draw call; setiap instance hanya membawa matriks
4×4 sendiri. Tanpa itu setiap pohon butuh draw call sendiri dan CPU menjadi lambat.

**36. Berapa FPS-nya dan bagaimana menjaganya?**
Di MacBook ini dengan layar Retina (1440×820, pixel ratio 1,5) pengaturan bawaan 42–46 FPS; di resolusi proyektor
58–60 FPS. Penjaganya: pixel ratio dibatasi 1,5 dan turun otomatis bila FPS di bawah 30, Mode Hemat, `InstancedMesh`,
kolam lampu, dan geometri yang digabung. Tombol Uji performa mengukur empat skenario.

**37. Bagaimana program diuji?**
Dua puluh skenario uji fungsional (F01–F20) dari rencana, uji resolusi 1280×720 dan 1920×1080, uji sentuh dengan
emulasi ponsel, dan uji performa. Semua lolos; temuan tata letak sudah diperbaiki. Rinciannya di
`docs/hasil-uji.md`.

### Keaslian

**38. Apakah ada bagian yang diambil dari proyek jadi atau dibuat dengan AI?**
Jawab sesuai kenyataan. Tidak ada proyek jadi, model, gambar, atau suara yang diunduh; semuanya dibuat dengan kode di
repositori ini, dan pustakanya dicantumkan di README. Proyek ini disusun dengan bantuan asisten AI (Claude) yang
menulis draf kode dan dokumen; Anda menyetujui rencananya, meninjau hasil setiap tahap, dan menguji programnya.
Proses setiap tahap tercatat di `docs/catatan-pengembangan.md`. Pastikan Anda bisa menjelaskan bagian 2–4 panduan ini
dengan kata-kata sendiri, dan ikuti aturan dosen bila ada ketentuan tentang alat bantu AI.

## 6. Peta cepat: fitur → berkas

| Bila ditanya tentang… | Buka | Cari |
|---|---|---|
| Loop per frame | `src/App.js` | `update(dt)` |
| Matriks model, V, P, pipeline | `src/ui/InfoPanel.js` | `updatePipeline` |
| Atap limasan (vertex dan index buffer) | `src/objects/House.js` | `createLimasanRoofGeometry` |
| Scene graph kincir | `src/objects/Windmill.js` | `axle` |
| Pose karakter | `src/objects/Character.js` | `poseFor`, `animate` |
| Gizmo | `src/interaction/Transformer.js` | `TransformControls` |
| Klik objek | `src/interaction/Picker.js` | `setFromCamera` |
| Mode kamera dan tur | `src/core/CameraRig.js`, `src/core/TourPath.js` | `setMode`, `CatmullRomCurve3` |
| Minimap | `src/ui/Minimap.js` | `setScissor` |
| Siklus siang–malam | `src/world/DayNight.js` | `celestialDirection` |
| Phong | `src/shaders/phong.frag` | `phongTerm` |
| Laut | `src/shaders/water.vert`, `src/shaders/water.frag` | `uWaves`, `fresnel` |
| Langit dan bintang | `src/shaders/sky.frag` | `hash13` |
| Bayangan | `src/world/DayNight.js` | `shadow.camera` |
| Kolam lampu | `src/fx/LightPool.js` | `POOL_SIZE` |
| Hujan | `src/fx/Rain.js`, `src/shaders/rain.vert` | `mod(` |
| Partikel CPU | `src/fx/ParticlePool.js` | `update(dt)` |
| Kembang api | `src/fx/Fireworks.js` | `√(2·g·Δh)` di komentar awal |
| Fisika karakter | `src/physics/CharacterMotor.js` | `MOTOR` |
| Kelapa | `src/physics/Coconuts.js` | `restitution`, `buoyancy` |
| Medan prosedural | `src/world/Terrain.js` | `fbm` |
| Resolusi otomatis | `src/core/AutoResolution.js` | komentar "Aturannya" |
| Mode Edukasi | `src/edu/Education.js` | `EDU_TOOLS` |
