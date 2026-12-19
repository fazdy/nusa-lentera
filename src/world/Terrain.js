import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { Random } from '../utils/Random.js';
import { groundDetailTexture } from '../utils/Textures.js';

// Medan pulau prosedural (bonus Procedural Modeling).
//
// Ketinggian h(x, z) dibangun dari beberapa komponen:
//   1. "Kedaratan" t: jarak bertanda ke garis pantai, dinormalkan dengan R0.
//      Garis pantai = lingkaran yang jari-jarinya diganggu noise (masker radial),
//      digabung (smooth max) dengan kapsul tanjung tempat mercusuar.
//   2. Profil dasar: dasar laut menurun eksponensial (t < 0), daratan naik dengan tanh (t > 0).
//   3. Noise fraktal (fBm, 4 oktaf ImprovedNoise/Perlin) untuk perbukitan kecil.
//   4. Bukit Gauss untuk kincir angin dan tonjolan batu di ujung tanjung.
//   5. Dataran desa yang diratakan agar rumah berdiri datar.
// Seed menentukan irisan noise dan arah desa, bukit, serta tanjung.

const SIZE = 240; // lebar area medan (m)
const SEGMENTS = 200; // segmen per sisi → 201 × 201 vertex
const R0 = 62; // jari-jari dasar pulau (m)
const SEA_FLOOR = -8; // kedalaman dasar laut terjauh (m)
const UV_TILE = 6; // satu ulangan tekstur detail per 6 m
// Rentang ketinggian yang dikodekan ke tekstur 8-bit untuk shader laut.
export const HEIGHT_TEX_MIN = -10;
export const HEIGHT_TEX_RANGE = 12;

const perlin = new ImprovedNoise();

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Maksimum yang dihaluskan (polinomial): menyatukan dua bentuk tanpa sudut tajam.
function smoothMax(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

// Parameter proyeksi titik P pada segmen AB: 0 di A, 1 di B.
function segmentParam(px, pz, a, b) {
  const abx = b.x - a.x;
  const abz = b.y - a.y;
  return clamp(((px - a.x) * abx + (pz - a.y) * abz) / (abx * abx + abz * abz), 0, 1);
}

// Jarak titik P ke segmen AB.
function segmentDistance(px, pz, a, b) {
  const s = segmentParam(px, pz, a, b);
  return Math.hypot(px - (a.x + (b.x - a.x) * s), pz - (a.y + (b.y - a.y) * s));
}

function polar(angle, radius) {
  return new THREE.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius);
}

// Palet warna vertex (sRGB). THREE.Color mengubahnya ke ruang linear.
const PALETTE = {
  deep: new THREE.Color(0x2d5a63),
  wetSand: new THREE.Color(0xb7a27a),
  sand: new THREE.Color(0xe6d39f),
  dryGrass: new THREE.Color(0xb3b06a),
  grass: new THREE.Color(0x71a141),
  lush: new THREE.Color(0x4c8733),
  dirt: new THREE.Color(0x9c7852),
  rock: new THREE.Color(0x978b7a),
};

export class Terrain {
  constructor(seed) {
    this.seed = seed;
    this.size = SIZE;
    this.segments = SEGMENTS;
    this.n = SEGMENTS + 1;
    this.cell = SIZE / SEGMENTS;
    this.half = SIZE / 2;

    this.layout(seed);
    this.heights = new Float32Array(this.n * this.n);
    this.fillHeights();
    this.landBounds = this.computeLandBounds();
    this.findLandmarks();
    this.buildPaths();
    this.computePathDistanceGrid();
    this.mesh = this.buildMesh();
    this.heightTexture = this.buildHeightTexture();
    this.groundTexture = this.buildGroundTexture();
  }

  // ---------- 1. Tata letak dari seed ----------
  layout(seed) {
    const rng = new Random(seed);
    this.noiseZ = rng.range(0, 200); // irisan noise 3D yang dipakai seed ini
    this.villageAngle = rng.range(0, Math.PI * 2);
    this.capeAngle = this.villageAngle + rng.sign() * rng.range(1.75, 2.25);
    this.hillAngle = this.villageAngle + Math.PI + rng.range(-0.45, 0.45);

    this.villageCenter = polar(this.villageAngle, 0.3 * R0);
    this.hillTop = polar(this.hillAngle, 0.42 * R0);
    this.capeBase = polar(this.capeAngle, 0.5 * R0);
    this.capeTip = polar(this.capeAngle, 1.3 * R0);

    // Tinggi dataran desa = tinggi mentah di pusat desa, minimal 2,4 m di atas laut.
    this.villageHeight = Math.max(this.rawHeight(this.villageCenter.x, this.villageCenter.y), 2.4);
  }

  // ---------- 2. Fungsi ketinggian ----------
  coastRadius(theta) {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    // noise diambil pada lingkaran sehingga periodik (tidak ada sambungan di 0/2π)
    const n1 = perlin.noise(c * 1.2 + 5.3, s * 1.2 + 1.7, this.noiseZ);
    const n2 = perlin.noise(c * 2.6 + 9.1, s * 2.6 + 4.4, this.noiseZ + 13.7);
    return R0 * (1 + 0.22 * n1 + 0.08 * n2);
  }

  // Jarak bertanda ke pantai (positif = darat), dinormalkan dengan R0.
  inland(x, z) {
    const r = Math.hypot(x, z);
    const tRadial = (this.coastRadius(Math.atan2(z, x)) - r) / R0;
    const s = segmentParam(x, z, this.capeBase, this.capeTip);
    const d = segmentDistance(x, z, this.capeBase, this.capeTip);
    const tCape = (lerp(15, 8, s) - d) / R0; // kapsul yang meruncing ke ujung
    return smoothMax(tRadial, tCape, 0.08);
  }

  // fBm: jumlah 4 oktaf noise, frekuensi ×2,1 dan amplitudo ×0,5 tiap oktaf.
  fbm(x, z) {
    let sum = 0;
    let amp = 1;
    let freq = 1 / 32;
    let norm = 0;
    for (let o = 0; o < 4; o++) {
      sum += amp * perlin.noise(x * freq, z * freq, this.noiseZ + o * 31.7);
      norm += amp;
      amp *= 0.5;
      freq *= 2.1;
    }
    return sum / norm;
  }

  // Ketinggian tanpa perataan desa.
  rawHeight(x, z) {
    const t = this.inland(x, z);
    // Profil dasar: kemiringan kedua sisi sama di t = 0 (11,2), jadi pantai mulus.
    let h = t < 0 ? SEA_FLOOR * (1 - Math.exp(1.4 * t)) : 2.8 * Math.tanh(4 * t);

    const land = smoothstep(0.04, 0.25, t);
    if (land > 0) {
      h += land * this.fbm(x, z) * 2.6;
      const dHill = (x - this.hillTop.x) ** 2 + (z - this.hillTop.y) ** 2;
      h += land * 12.5 * Math.exp(-dHill / (2 * 15 * 15)); // bukit Gauss, σ = 15 m
    }
    const dCape = (x - this.capeTip.x) ** 2 + (z - this.capeTip.y) ** 2;
    h += smoothstep(-0.05, 0.06, t) * 3.8 * Math.exp(-dCape / (2 * 6.5 * 6.5)); // tonjolan tanjung
    return h;
  }

  // Ketinggian akhir: dataran desa diratakan dengan transisi halus 14–30 m.
  computeHeight(x, z) {
    const h = this.rawHeight(x, z);
    const dv = Math.hypot(x - this.villageCenter.x, z - this.villageCenter.y);
    if (dv >= 30) return h;
    return lerp(h, this.villageHeight, 1 - smoothstep(14, 30, dv));
  }

  fillHeights() {
    const { n, cell, half, heights } = this;
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        heights[iz * n + ix] = this.computeHeight(-half + ix * cell, -half + iz * cell);
      }
    }
  }

  // Kotak pembatas daratan (ketinggian > 0): dipakai minimap dan tur kamera.
  computeLandBounds() {
    const { n, cell, half, heights } = this;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        if (heights[iz * n + ix] <= 0) continue;
        const x = -half + ix * cell;
        const z = -half + iz * cell;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
    return {
      minX, maxX, minZ, maxZ,
      center: new THREE.Vector2((minX + maxX) / 2, (minZ + maxZ) / 2),
      size: Math.max(maxX - minX, maxZ - minZ),
    };
  }

  // ---------- 3. Kueri cepat untuk fisika, karakter, dan penempatan ----------

  // Interpolasi pada segitiga grid yang sama dengan mesh, jadi hasilnya tepat di permukaan.
  heightAt(x, z) {
    const fx = (x + this.half) / this.cell;
    const fz = (z + this.half) / this.cell;
    if (fx < 0 || fz < 0 || fx >= this.segments || fz >= this.segments) return SEA_FLOOR;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const { n, heights: H } = this;
    const ha = H[iz * n + ix];
    const hb = H[iz * n + ix + 1];
    const hc = H[(iz + 1) * n + ix];
    const hd = H[(iz + 1) * n + ix + 1];
    if (tx + tz <= 1) return ha + (hb - ha) * tx + (hc - ha) * tz;
    return hd + (hc - hd) * (1 - tx) + (hb - hd) * (1 - tz);
  }

  // Normal permukaan dari beda hingga (central difference): n ∝ (−∂h/∂x, 1, −∂h/∂z).
  normalAt(x, z, target = new THREE.Vector3()) {
    const e = 0.6;
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return target.set(-hx, 2 * e, -hz).normalize();
  }

  // ---------- 4. Titik penting dan jalan setapak ----------
  findLandmarks() {
    const forward = new THREE.Vector2(Math.cos(this.villageAngle), Math.sin(this.villageAngle));
    const vc = this.villageCenter;

    // Berjalan dari pusat desa ke arah laut: garis pantai lalu perairan sedalam ±1,6 m.
    let coastDist = 0;
    for (let d = 0; d < 140; d += 0.5) {
      if (this.heightAt(vc.x + forward.x * d, vc.y + forward.y * d) < 0) {
        coastDist = d;
        break;
      }
    }
    let boatDist = coastDist + 8;
    for (let d = coastDist; d < coastDist + 60; d += 0.5) {
      if (this.heightAt(vc.x + forward.x * d, vc.y + forward.y * d) < -1.6) {
        boatDist = d + 2;
        break;
      }
    }

    const at = (p, yOffset = 0) => new THREE.Vector3(p.x, this.heightAt(p.x, p.y) + yOffset, p.y);
    const coast = new THREE.Vector2(vc.x + forward.x * coastDist, vc.y + forward.y * coastDist);
    const boat = new THREE.Vector2(vc.x + forward.x * boatDist, vc.y + forward.y * boatDist);

    this.landmarks = {
      village: at(vc),
      villageForward: forward, // arah dari desa ke pantai
      coast: at(coast),
      boat: new THREE.Vector3(boat.x, 0, boat.y),
      windmill: at(this.highestNear(this.hillTop, 8)),
      lighthouse: at(this.highestNear(this.capeTip, 5)),
    };
  }

  // Mencari titik tertinggi di sekitar pusat (pencarian grid kasar).
  highestNear(center, radius) {
    let best = center.clone();
    let bestH = -Infinity;
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (dx * dx + dz * dz > radius * radius) continue;
        const h = this.heightAt(center.x + dx, center.y + dz);
        if (h > bestH) {
          bestH = h;
          best = new THREE.Vector2(center.x + dx, center.y + dz);
        }
      }
    }
    return best;
  }

  // Jalan setapak: kurva Bezier kuadrat dari pusat desa ke pantai, bukit, dan tanjung.
  buildPaths() {
    const L = this.landmarks;
    const vc = this.villageCenter;
    const v2 = (v) => new THREE.Vector2(v.x, v.z);
    const side = new THREE.Vector2(-L.villageForward.y, L.villageForward.x);
    const toHill = v2(L.windmill);
    const hillMid = vc.clone().lerp(toHill, 0.5).addScaledVector(side, 7);

    const curves = {
      pantai: [vc, vc.clone().lerp(v2(L.coast), 0.5).addScaledVector(side, -3), v2(L.coast)],
      bukit: [vc, hillMid, toHill],
      tanjung: [vc, this.capeBase, v2(L.lighthouse)],
    };

    this.paths = {};
    for (const [name, [p0, p1, p2]] of Object.entries(curves)) {
      const curve = new THREE.QuadraticBezierCurve(p0, p1, p2);
      const length = curve.getLength();
      this.paths[name] = curve.getSpacedPoints(Math.max(2, Math.ceil(length / 1.5)));
    }
  }

  // Jarak tepat ke jalan terdekat (dipakai saat menyebar pohon dan batu).
  distanceToPaths(x, z) {
    let best = Infinity;
    for (const points of Object.values(this.paths)) {
      for (let i = 0; i < points.length - 1; i++) {
        best = Math.min(best, segmentDistance(x, z, points[i], points[i + 1]));
      }
    }
    return best;
  }

  // Jarak ke jalan untuk setiap vertex grid dengan metode "cap": tiap segmen jalan
  // hanya memperbarui vertex di kotak sekitarnya, jauh lebih cepat daripada
  // menghitung semua segmen untuk 40 ribu vertex.
  computePathDistanceGrid() {
    const { n, cell, half } = this;
    const dist = new Float32Array(n * n).fill(Infinity);
    const reach = 2.5;
    const toIndex = (v) => (v + half) / cell;
    for (const points of Object.values(this.paths)) {
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        const ix0 = Math.max(0, Math.floor(toIndex(Math.min(a.x, b.x) - reach)));
        const ix1 = Math.min(n - 1, Math.ceil(toIndex(Math.max(a.x, b.x) + reach)));
        const iz0 = Math.max(0, Math.floor(toIndex(Math.min(a.y, b.y) - reach)));
        const iz1 = Math.min(n - 1, Math.ceil(toIndex(Math.max(a.y, b.y) + reach)));
        for (let iz = iz0; iz <= iz1; iz++) {
          for (let ix = ix0; ix <= ix1; ix++) {
            const d = segmentDistance(-half + ix * cell, -half + iz * cell, a, b);
            const k = iz * n + ix;
            if (d < dist[k]) dist[k] = d;
          }
        }
      }
    }
    this.pathDistance = dist;
  }

  // ---------- 5. Mesh, warna vertex, dan tekstur ketinggian ----------
  buildMesh() {
    const { n, segments, cell, half, heights } = this;
    const positions = new Float32Array(n * n * 3);
    const uvs = new Float32Array(n * n * 2);
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const i = iz * n + ix;
        const x = -half + ix * cell;
        const z = -half + iz * cell;
        positions.set([x, heights[i], z], i * 3);
        uvs.set([x / UV_TILE, z / UV_TILE], i * 2);
      }
    }

    // Index buffer: tiap sel grid = 2 segitiga yang berbagi vertex (seperti drawElements).
    // Urutan (a, c, b) dan (b, c, d) berlawanan jarum jam bila dilihat dari atas → normal ke atas.
    const indices = new Uint16Array(segments * segments * 6);
    let k = 0;
    for (let iz = 0; iz < segments; iz++) {
      for (let ix = 0; ix < segments; ix++) {
        const a = iz * n + ix;
        const b = a + 1;
        const c = a + n;
        const d = c + 1;
        indices[k++] = a;
        indices[k++] = c;
        indices[k++] = b;
        indices[k++] = b;
        indices[k++] = c;
        indices[k++] = d;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    geometry.setAttribute('color', new THREE.BufferAttribute(this.computeColors(geometry), 3));

    const material = new THREE.MeshLambertMaterial({
      vertexColors: true,
      map: groundDetailTexture(),
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Pulau';
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  // Warna per vertex berdasarkan ketinggian, kemiringan, noise, dan jalan setapak.
  computeColors(geometry) {
    const pos = geometry.attributes.position;
    const nor = geometry.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const tmp = new THREE.Color();
    const vc = this.villageCenter;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const h = pos.getY(i);
      const z = pos.getZ(i);
      const ny = nor.getY(i); // 1 = datar, makin kecil makin curam
      const n1 = perlin.noise(x * 0.07, z * 0.07, this.noiseZ + 50);
      const n2 = perlin.noise(x * 0.21, z * 0.21, this.noiseZ + 80);

      if (h < 0.15) {
        // dasar laut: pasir basah memudar ke biru kehijauan di perairan dalam
        c.copy(PALETTE.wetSand).lerp(PALETTE.deep, smoothstep(-0.2, -6, h));
      } else {
        // rumput dengan bercak hijau tua dan rumput kering
        tmp.copy(PALETTE.grass).lerp(PALETTE.lush, smoothstep(-0.2, 0.4, n1));
        tmp.lerp(PALETTE.dryGrass, smoothstep(0.15, 0.55, n2) * 0.6);
        // pasir pantai → rumput, batasnya digoyang noise agar tidak lurus
        c.copy(PALETTE.sand).lerp(tmp, smoothstep(1.1, 1.9, h + n2 * 0.7));
      }

      // lereng curam (> ±37°) menjadi batu; batasnya diberi noise agar tidak membentuk elips rapi
      c.lerp(PALETTE.rock, (1 - smoothstep(0.66, 0.8, ny + n2 * 0.06)) * 0.85);

      if (h > 0.4) {
        const path = 1 - smoothstep(0.9, 1.9, this.pathDistance[i] + n2 * 0.4);
        const square = 1 - smoothstep(6.5, 8.5, Math.hypot(x - vc.x, z - vc.y) + n2);
        c.lerp(PALETTE.dirt, Math.max(path, square) * 0.88);
      }

      // sedikit dicerahkan untuk mengimbangi tekstur detail (rata-rata ±0,9)
      colors[i * 3] = c.r * 1.08;
      colors[i * 3 + 1] = c.g * 1.08;
      colors[i * 3 + 2] = c.b * 1.08;
    }
    return colors;
  }

  // Tekstur 8-bit berisi ketinggian medan, dibaca shader laut untuk kedalaman air.
  buildHeightTexture() {
    const data = new Uint8Array(this.n * this.n);
    for (let i = 0; i < data.length; i++) {
      const v = (this.heights[i] - HEIGHT_TEX_MIN) / HEIGHT_TEX_RANGE;
      data[i] = Math.round(clamp(v, 0, 1) * 255);
    }
    const texture = new THREE.DataTexture(data, this.n, this.n, THREE.RedFormat, THREE.UnsignedByteType);
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.unpackAlignment = 1; // lebar 201 byte bukan kelipatan 4
    texture.needsUpdate = true;
    return texture;
  }

  // Ketinggian medan apa adanya (float 32-bit) untuk vertex shader cipratan hujan. Shader membacanya per vertex
  // grid dengan texelFetch, jadi tidak memerlukan penyaringan tekstur.
  buildGroundTexture() {
    const texture = new THREE.DataTexture(this.heights, this.n, this.n, THREE.RedFormat, THREE.FloatType);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    return texture;
  }

  // Info untuk shader: (setengah ukuran, ukuran sel, jumlah vertex per sisi).
  get heightInfo() {
    return new THREE.Vector4(this.half, this.cell, this.n, 0);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.heightTexture.dispose();
    this.groundTexture.dispose();
  }
}
