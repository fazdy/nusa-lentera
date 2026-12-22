# Potongan Kode untuk Slide

Bahan untuk slide 8 (matriks MVP), 10 (pencahayaan dan shader Phong), dan 13–16 (fitur bonus). Semua potongan diambil
dari kode program. Tanda `…` berarti ada baris yang dilewati supaya muat di slide. Nama berkas dan fungsi ditulis di
baris pertama setiap potongan, jadi potongan mudah dicari bila dosen meminta melihat kode lengkapnya.

Setiap bagian punya tombol di panel **Peragaan bonus** (kanan atas). Satu peragaan berlangsung 14–22 detik.

| Bagian | Tombol peragaan | Lama |
|---|---|---|
| 1–3. Laut dan langit | Shader: laut dan langit | 21 s |
| 4. Phong | Shader: Phong pada gong | 18 s |
| 5. Hujan | Partikel: hujan | 16 s |
| 6. Partikel di CPU | Partikel: kembang api | 15 s |
| 7. Tumbukan | Fisika: kelapa ke atap | 14 s |
| 8. Gaya apung | Fisika: kelapa ke laut | 15 s |
| 9. Medan prosedural | Prosedural: pulau baru | 14 s |
| 10. Matriks normal dan MVP | Tombol `G` (Mode Edukasi), lalu klik sebuah rumah | – |

Kunang-kunang (15 s) dan misi 8 lentera (22 s) juga punya tombol sendiri.

## 1. Laut: gelombang di vertex shader

```glsl
// src/shaders/water.vert
float h = 0.0;
for (int i = 0; i < 4; i++) {
  vec4 w = uWaves[i];                 // arah (x, z), amplitudo A, bilangan gelombang k
  float omega = sqrt(9.81 * w.w);
  h += w.z * sin(w.w * dot(w.xy, worldPos.xz) - omega * uTime);
}
worldPos.y += h * uWaveScale * atten; // atten: gelombang mengecil di air dangkal
```

- Rumus: `h(x, z, t) = Σ Aᵢ · sin(kᵢ (Dᵢ · p) − ωᵢ t)`, dengan `ωᵢ = √(g · kᵢ)`.
- Akibat `ω = √(g·k)`, gelombang panjang merambat lebih cepat daripada gelombang pendek, seperti di laut dalam.
- Rumus yang sama dihitung di CPU (`Water.waveHeight`). Karena itu perahu dan kelapa naik-turun tepat mengikuti
  gelombang yang terlihat.

## 2. Laut: Fresnel dan kilau matahari di fragment shader

```glsl
// src/shaders/water.frag
float NdotV = clamp(dot(N, V), 0.0, 1.0);
float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
…
vec3 color = mix(body * light, skyColor, fresnel);

vec3 Hs = normalize(uSunDir + V);
color += uSunColor * pow(max(dot(N, Hs), 0.0), 260.0) * 2.5 * step(0.0, uSunDir.y);
```

- Fresnel (pendekatan Schlick): dilihat tegak lurus, air memantulkan 2 % cahaya dan warna airnya terlihat. Makin miring
  arah pandang, makin banyak langit yang terpantul.
- Kilau memakai Blinn-Phong: `H = normalize(L + V)`, intensitas `(N · H)^260`. Pangkat besar membuat kilau kecil dan
  tajam.

## 3. Langit: gradasi dan bintang prosedural

```glsl
// src/shaders/sky.frag
vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.45));
…
vec3 p = d * 130.0;                          // d: arah pandang piksel ini
vec3 cell = floor(p);
float rnd = hash13(cell);
vec3 offset = (hash33(cell) - 0.5) * 0.6;
float dist = length(fract(p) - 0.5 - offset);
float star = smoothstep(0.14, 0.0, dist) * step(0.972, rnd);
```

- Langit tidak memakai gambar. Warnanya campuran warna horizon dan zenit menurut ketinggian arah pandang `h`.
- Arah pandang dibagi menjadi sel 3D. Fungsi hash memberi satu angka acak per sel, dan hanya 2,8 % sel yang berisi
  bintang (`rnd` di atas 0,972). Kedipnya berasal dari `sin(uTime · …)` dengan fase acak.

## 4. Gong: model Phong buatan sendiri

```glsl
// src/shaders/phong.frag
vec3 phongTerm(vec3 N, vec3 V, vec3 L, vec3 I) {
  vec3 id = I * INV_PI;
  vec3 is = I;
  float NdotL = max(dot(N, L), 0.0);
  vec3 R = reflect(-L, N); // R = 2(L·N)N − L
  float RdotV = max(dot(R, V), 0.0);
  float specular = NdotL > 0.0 ? pow(RdotV, uShininess) : 0.0;
  return uKd * NdotL * id * uColor + uKs * specular * is;
}
…
vec3 color = uKa * uAmbientLight * uColor; // komponen ambient
color += phongTerm(N, V, uSunDir, uSunColor);
```

- Rumus Lecture 7: `I = ka·ia + Σ (kd (L·N) id + ks (R·V)^α is)`. Jumlahnya meliputi matahari, bulan, dan dua lentera
  terdekat.
- Perhitungan dilakukan per piksel (Phong shading), bukan per vertex (Gouraud shading).
- `ka`, `kd`, `ks`, dan `α` bisa digeser langsung di panel **Material Phong (gong)**.

Vertex shader-nya memakai matriks MVP dan matriks normal (bahan slide 8):

```glsl
// src/shaders/phong.vert
vec4 worldPos = modelMatrix * vec4(position, 1.0);
…
mat3 normalMatrixW = transpose(inverse(mat3(modelMatrix)));
vNormalW = normalize(normalMatrixW * normal);

vec4 mvPosition = viewMatrix * worldPos;
gl_Position = projectionMatrix * mvPosition;
```

- Urutannya Model, View, lalu Projection.
- Normal memakai `(M⁻¹)ᵀ` supaya tetap tegak lurus permukaan walaupun gong diskalakan tidak seragam dengan gizmo.

## 5. Hujan: 8.000 tetes dihitung di vertex shader

```glsl
// src/shaders/rain.vert
float k = 0.8 + 0.4 * aSeed.w; // tetes besar jatuh lebih cepat
vec3 p = aSeed.xyz * uBox + vec3(uShift.x, uShift.y * k, uShift.z);
p = uCenter + mod(p - uCenter + 0.5 * uBox, uBox) - 0.5 * uBox;
vec3 tail = p - vec3(uVelocity.x, uVelocity.y * k, uVelocity.z) * uExposure;
```

- CPU hanya mengirim beberapa uniform per frame. Posisi 8.000 tetes dihitung GPU dari benih acaknya, dalam satu draw
  call.
- `mod` membungkus posisi ke kotak 38 × 22 × 38 m di depan kamera: tetes yang keluar dari satu sisi muncul lagi di sisi
  seberangnya.
- Goresan tetes adalah motion blur: panjang = kecepatan × lama bukaan rana.
- Biaya terukur: 1,5 ms per frame pada siang hari dan 0,7 ms pada malam hari (1440×820, pixel ratio 1,5).

## 6. Partikel di CPU: kembang api dan percikan

```js
// src/fx/ParticlePool.js, update(dt)
const damp = Math.exp(-this.drag[i] * dt);
V[k] *= damp;
V[k + 1] = (V[k + 1] - G * this.gravity[i] * dt) * damp;
V[k + 2] *= damp;
P[k] += V[k] * dt;
P[k + 1] += V[k + 1] * dt;
P[k + 2] += V[k + 2] * dt;
```

- Setiap partikel punya posisi, kecepatan, umur, gravitasi, dan hambatan udara. Integrasinya Euler semi-implisit:
  kecepatan diperbarui lebih dulu, lalu posisi.
- Roket kembang api diluncurkan dengan `v₀ = √(2·g·Δh)`, jadi meledak tepat di puncak lintasannya.
- Cara CPU dipakai untuk partikel yang dipicu kejadian. Hujan memakai GPU karena jumlahnya ribuan dan geraknya seragam.

## 7. Tumbukan kelapa dengan bangunan dan tanah

```js
// src/physics/Coconuts.js, respond(c, n, h, surface)
const vn = v.dot(n);
const impact = Math.max(0, -vn);
if (vn < 0) {
  const e = impact < STICK ? 0 : COCONUT.restitution;
  v.addScaledVector(n, -(1 + e) * vn); // v′ = v − (1 + e)(v·n)n
}
…
c.w.crossVectors(n, _vt).divideScalar(R);
```

- Deteksi (`src/physics/Solids.js`): dicari titik terdekat `q` pada segitiga mesh. Bola menyentuh benda bila
  `|p − q| < r`. Normalnya `(p − q)/|p − q|` dan kedalamannya `r − |p − q|`.
- Respons: komponen kecepatan yang tegak lurus permukaan dibalik dan dikalikan `e = 0,4`. Kelapa lalu menggelinding
  dengan `ω = (n × v)/r`.
- Uji 800 lemparan acak berkecepatan 8–25 m/s ke empat rumah dan mercusuar: tidak ada kelapa yang menembus dinding.

## 8. Gaya apung

```js
// src/physics/Coconuts.js, step(c, h, solids, dt)
const surface = W ? W.waveHeight(p.x, p.z) : 0;
const bottom = p.y - R;
const f = THREE.MathUtils.clamp((surface - bottom) / (2 * R), 0, 1);
…
v.y += COCONUT.buoyancy * GRAVITY * f * h;
v.multiplyScalar(Math.exp(-COCONUT.waterDrag * f * h));
```

- Prinsip Archimedes yang disederhanakan: gaya apung sebanding dengan bagian yang tercelup `f` (0 sampai 1).
- Massa jenis kelapa dianggap setengah massa jenis air, jadi percepatan apungnya `2·g·f`. Kelapa seimbang saat `f = 0,5`,
  yaitu setengah tenggelam.

## 9. Medan prosedural

```js
// src/world/Terrain.js, fbm(x, z)
for (let o = 0; o < 4; o++) {
  sum += amp * perlin.noise(x * freq, z * freq, this.noiseZ + o * 31.7);
  norm += amp;
  amp *= 0.5;
  freq *= 2.1;
}
return sum / norm;
```

- Noise fraktal (fBm): empat lapis noise Perlin. Setiap lapis lebih rapat (frekuensi × 2,1) dan lebih lemah
  (amplitudo × 0,5).
- `noiseZ` berasal dari seed. Seed yang sama selalu menghasilkan pulau yang sama, dan seed lain menghasilkan pulau baru
  dalam sekitar 0,1 detik.

## 10. Matriks normal dan pipeline MVP (Mode Edukasi)

```js
// src/edu/SelectionHelpers.js, drawNormals()
_normalMatrix.getNormalMatrix(matrix); // (M₃ₓ₃⁻¹)ᵀ
for (let i = 0; i < position.count; i += stride) {
  _p.fromBufferAttribute(position, i).applyMatrix4(matrix);
  _n.fromBufferAttribute(normal, i).applyMatrix3(_normalMatrix).normalize();
  …
}
```

- Titik dibawa dengan matriks model M, sedangkan normal dengan matriks normal N = (M₃ₓ₃⁻¹)ᵀ. Bila objek diskalakan tak
  seragam, M membuat normal miring sehingga tidak lagi tegak lurus permukaan.
- Uji: rumah diskalakan (1; 2,5; 0,6). Normal yang digambar dengan N menyimpang paling besar 0,0002° dari normal muka
  sebenarnya (1.494 vertex diperiksa). Normal yang hanya dikalikan M menyimpang sampai 60,9°.

```js
// src/ui/InfoPanel.js, updatePipeline()
_world.set(0, 0, 0, 1).applyMatrix4(m);
_view.copy(_world).applyMatrix4(camera.matrixWorldInverse);
_clip.copy(_view).applyMatrix4(camera.projectionMatrix);
const w = _clip.w;
const ndc = [_clip.x / w, _clip.y / w, _clip.z / w];
const screen = [((ndc[0] + 1) / 2) * width, ((1 - ndc[1]) / 2) * height];
```

- Perhitungan yang sama dengan vertex shader (`gl_Position = P·V·M·p`), lalu pembagian dengan w dan transformasi
  viewport yang dikerjakan GPU. `camera.matrixWorldInverse` adalah V dan `camera.projectionMatrix` adalah P.
- Panel info menampilkan keempat matriks (tab M, V, P, P·V·M) dan setiap langkah titik pivot objek terpilih.
- Uji: penanda HTML yang diletakkan di koordinat "Layar" dari panel jatuh tepat di pangkal sumbu lokal yang digambar GPU.
