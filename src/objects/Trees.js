import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { merge, paint, place, shapeOf } from '../utils/GeometryUtils.js';

// Vegetasi: pohon kelapa, pohon rindang, dan semak.
// Setiap varian = satu geometri gabungan (batang, daun, buah) berwarna vertex yang digambar
// dengan InstancedMesh, jadi puluhan pohon hanya butuh satu draw call per varian.
// Goyangan angin dihitung di vertex shader (onBeforeCompile) dari atribut aSway:
// 0 di pangkal dan makin besar ke pucuk, sehingga pangkal diam dan pucuk bergoyang.

const perlin = new ImprovedNoise();

// Uniform angin yang dipakai bersama semua material vegetasi (dan dibaca kincir serta awan).
export const windUniforms = {
  uTime: { value: 0 },
  uWindDir: { value: new THREE.Vector2(1, 0) },
  uWindStrength: { value: 1 },
};

// Menambal shader bawaan: setelah <begin_vertex>, posisi lokal digeser searah angin.
// Arah angin ada di ruang dunia, jadi diubah ke ruang lokal instance dengan
// M⁻¹ = Mᵀ / s² (matriks instance = rotasi-Y × skala seragam).
function swayPatch(extraUniforms) {
  return (shader) => {
    Object.assign(shader.uniforms, windUniforms, extraUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aSway;
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uSwayAmp;
uniform float uLean;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  #ifdef USE_INSTANCING
    vec3 basePos = instanceMatrix[3].xyz;
  #else
    vec3 basePos = vec3(0.0);
  #endif
  float phase = dot(basePos.xz, vec2(0.13, 0.07));
  float gust = sin(uTime * 1.1 + phase) * 0.6 + sin(uTime * 2.3 + phase * 1.7) * 0.3 + sin(uTime * 4.7 + phase * 0.5) * 0.1;
  vec3 windWorld = vec3(uWindDir.x, 0.0, uWindDir.y) * uWindStrength * (uLean + gust * uSwayAmp) * aSway;
  #ifdef USE_INSTANCING
    mat3 im = mat3(instanceMatrix);
    transformed += transpose(im) * windWorld / dot(im[0], im[0]);
  #else
    transformed += windWorld;
  #endif
}`,
      );
  };
}

// Material Lambert berwarna vertex dengan goyangan angin, beserta material kedalaman
// untuk bayangan (customDepthMaterial) yang ditambal sama agar bayangan ikut bergoyang.
function createSwayMaterials(name, swayAmp, lean, options = {}) {
  const extra = { uSwayAmp: { value: swayAmp }, uLean: { value: lean } };
  const material = new THREE.MeshLambertMaterial({ name, vertexColors: true, ...options });
  material.onBeforeCompile = swayPatch(extra);
  const depthMaterial = new THREE.MeshDepthMaterial();
  depthMaterial.onBeforeCompile = swayPatch(extra);
  return { material, depthMaterial, uniforms: extra };
}

// Mengisi atribut aSway dari fungsi bobot per vertex.
function setSway(geometry, weight) {
  const pos = geometry.attributes.position;
  const data = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) data[i] = weight(pos.getX(i), pos.getY(i), pos.getZ(i));
  geometry.setAttribute('aSway', new THREE.BufferAttribute(data, 1));
  return geometry;
}

function strip(geometry) {
  geometry.deleteAttribute('uv');
  return geometry;
}

// Bola yang didistorsi noise. Vertex di posisi yang sama mendapat geseran yang sama,
// jadi permukaannya tidak sobek walaupun geometri non-indexed.
function lumpy(radius, detail, amount, seed, squashY = 1) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = perlin.noise(v.x * 1.3 + seed, v.y * 1.3 + seed * 0.7, v.z * 1.3 - seed);
    v.multiplyScalar(1 + amount * n);
    v.y *= squashY;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// Warna vertex dengan bayangan sederhana: bagian bawah lebih gelap (kesan oklusi ambien).
function paintShaded(geometry, color, minY, maxY, darken = 0.45) {
  const pos = geometry.attributes.position;
  const base = new THREE.Color(color);
  const c = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - minY) / (maxY - minY), 0, 1);
    c.copy(base).multiplyScalar(1 - darken + darken * t);
    c.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

// ---------------- Pohon kelapa ----------------

// Satu pelepah: tulang daun berbentuk parabola (naik lalu melengkung turun) dengan helaian
// di kiri-kanan yang dilipat ke bawah (bentuk V). Lebarnya berselang-seling lebar–sempit
// sehingga tepinya bergerigi seperti deretan anak daun.
function createFrond(top, azimuth, length, rng) {
  const n = 22;
  const dir = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth));
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const lift = rng.range(0.35, 0.55);
  const droop = rng.range(0.75, 1.0);
  const positions = [];
  const colors = [];
  const sway = [];
  const base = new THREE.Color(0x557d27);
  const tip = new THREE.Color(0x9fc656);
  const rib = new THREE.Color(0xb8ae64);
  const c = new THREE.Color();
  const center = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    center
      .copy(top)
      .addScaledVector(dir, length * t)
      .setY(top.y + length * (lift * t - droop * t * t));
    const w = 0.7 * Math.pow(Math.sin(Math.PI * t), 0.6) * (i % 2 ? 1 : 0.18);
    const fold = w * 0.55 + 0.04 * (i % 2); // ujung anak daun sedikit terkulai
    c.copy(base).lerp(tip, t);
    for (const s of [-1, 0, 1]) {
      p.copy(center).addScaledVector(side, s * w);
      if (s !== 0) p.y -= fold;
      positions.push(p.x, p.y, p.z);
      (s === 0 ? c.clone().lerp(rib, 0.5) : c).toArray(colors, colors.length);
      sway.push(1 + 0.7 * t); // ujung pelepah bergoyang paling jauh
    }
  }
  const indices = [];
  for (let i = 0; i < n; i++) {
    const a = i * 3;
    const b = a + 3;
    indices.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function createPalmGeometry(rng) {
  const height = rng.range(6.5, 8.5);
  const lean = rng.range(0.8, 2.2);
  const wiggle = rng.range(-0.35, 0.35);

  // Batang: kurva Catmull-Rom yang condong, lalu TubeGeometry yang dikecilkan ke atas.
  const points = [];
  for (let k = 0; k <= 4; k++) {
    const t = k / 4;
    points.push(new THREE.Vector3(lean * Math.pow(t, 1.6), -0.3 + (height + 0.3) * t, wiggle * Math.sin(t * Math.PI)));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const TS = 16;
  const RS = 7;
  const trunk = new THREE.TubeGeometry(curve, TS, 1, RS, false);
  const pos = trunk.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const sway = new Float32Array(pos.count);
  const light = new THREE.Color(0xa08a66);
  const dark = new THREE.Color(0x6f5b41);
  const center = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i <= TS; i++) {
    const t = i / TS;
    curve.getPointAt(t, center);
    const r = THREE.MathUtils.lerp(0.27, 0.15, t) + (i <= 1 ? 0.07 * (2 - i) : 0); // pangkal melebar
    const ringColor = i % 2 ? dark : light; // cincin bekas pelepah
    for (let j = 0; j <= RS; j++) {
      const k = i * (RS + 1) + j;
      p.fromBufferAttribute(pos, k).sub(center).multiplyScalar(r).add(center);
      pos.setXYZ(k, p.x, p.y, p.z);
      ringColor.toArray(colors, k * 3);
      sway[k] = t * t;
    }
  }
  trunk.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  trunk.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
  strip(trunk);
  const solid = shapeOf(trunk); // kelapa memantul di batang, tetapi menembus pelepah

  const top = curve.getPointAt(1);
  const parts = [trunk];

  // Bonggol pucuk dan pelepah
  const crown = paint(place(new THREE.SphereGeometry(0.3, 8, 6), { x: top.x, y: top.y, z: top.z }), 0x5d5a2c);
  parts.push(setSway(strip(crown), () => 1));
  const fronds = rng.int(8, 10);
  for (let k = 0; k < fronds; k++) {
    const azimuth = (k / fronds) * Math.PI * 2 + rng.range(-0.2, 0.2);
    parts.push(createFrond(top, azimuth, rng.range(3.0, 3.9), rng));
  }

  // Buah kelapa bergerombol di bawah pucuk
  const nuts = rng.int(3, 5);
  for (let k = 0; k < nuts; k++) {
    const a = (k / nuts) * Math.PI * 2 + rng.range(0, 0.6);
    const nut = place(new THREE.SphereGeometry(rng.range(0.14, 0.18), 8, 6), {
      x: top.x + Math.cos(a) * 0.26,
      y: top.y - 0.3 - rng.range(0, 0.12),
      z: top.z + Math.sin(a) * 0.26,
    });
    parts.push(setSway(strip(paint(nut, rng.chance(0.5) ? 0x6b7f2a : 0x7a5a30)), () => 1));
  }
  return { geometry: merge(parts), height, solid };
}

// ---------------- Pohon rindang dan semak ----------------

export function createBroadleafGeometry(rng) {
  const parts = [];
  const trunkH = rng.range(2.2, 2.9);
  const trunk = paintShaded(
    place(new THREE.CylinderGeometry(0.17, 0.27, trunkH + 0.4, 7), { y: (trunkH + 0.4) / 2 - 0.4 }),
    0x6b4f36,
    0,
    trunkH,
    0.25,
  );
  const solid = shapeOf(trunk);
  parts.push(setSway(strip(trunk), (x, y) => Math.max(y, 0) / 20));
  // dahan miring ke salah satu sisi
  const branch = paintShaded(
    place(new THREE.CylinderGeometry(0.07, 0.11, 1.4, 5), { x: 0.35, y: trunkH - 0.1, rz: -0.7 }),
    0x6b4f36,
    0,
    trunkH,
    0.2,
  );
  parts.push(setSway(strip(branch), (x, y) => Math.max(y, 0) / 20));

  const greens = [0x4e9637, 0x5ca540, 0x6ab14a, 0x4b8a35];
  const blobs = rng.int(3, 5);
  const top = trunkH + 2.6;
  for (let k = 0; k < blobs; k++) {
    const a = (k / blobs) * Math.PI * 2 + rng.range(0, 1);
    const r = rng.range(1.2, 1.8);
    const blob = place(lumpy(r, 1, 0.28, rng.range(0, 100), 0.85), {
      x: Math.cos(a) * rng.range(0.4, 1.0),
      y: trunkH + 1.0 + rng.range(0, 1.0),
      z: Math.sin(a) * rng.range(0.4, 1.0),
    });
    paintShaded(blob, rng.pick(greens), trunkH, top, 0.35);
    parts.push(setSway(strip(blob), (x, y) => (Math.max(y, 0) / top) ** 2));
  }
  return { geometry: merge(parts), height: top, solid };
}

export function createBushGeometry(rng, flowers = false) {
  const parts = [];
  const blobs = rng.int(2, 4);
  for (let k = 0; k < blobs; k++) {
    const a = (k / blobs) * Math.PI * 2 + rng.range(0, 1);
    const r = rng.range(0.5, 0.85);
    const blob = place(lumpy(r, 1, 0.3, rng.range(0, 100), 0.8), {
      x: Math.cos(a) * 0.45,
      y: r * 0.55,
      z: Math.sin(a) * 0.45,
    });
    paintShaded(blob, rng.pick([0x56953c, 0x4b8a35, 0x62a345]), 0, 1.4, 0.4);
    parts.push(setSway(strip(blob), (x, y) => Math.max(y, 0) * 0.15));
  }
  if (flowers) {
    // bunga kembang sepatu kecil di permukaan semak
    const color = rng.pick([0xe2384a, 0xf3b62b, 0xf4f0e8]);
    for (let k = 0; k < 7; k++) {
      const a = rng.range(0, Math.PI * 2);
      const e = rng.range(0.2, 1.1);
      const blossom = paint(
        place(new THREE.IcosahedronGeometry(0.09, 0), {
          x: Math.cos(a) * Math.cos(e) * 0.85,
          y: 0.45 + Math.sin(e) * 0.6,
          z: Math.sin(a) * Math.cos(e) * 0.85,
        }),
        color,
      );
      parts.push(setSway(strip(blossom), (x, y) => Math.max(y, 0) * 0.15));
    }
  }
  return { geometry: merge(parts), height: 1.4 };
}

// ---------------- InstancedMesh ----------------

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

// placements: [{x, y, z, rotation, scale, tint}] → InstancedMesh
export function buildInstances(geometry, materials, placements, name) {
  const mesh = new THREE.InstancedMesh(geometry, materials.material, placements.length);
  mesh.name = name;
  mesh.customDepthMaterial = materials.depthMaterial;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  placements.forEach((pl, i) => {
    _q.setFromAxisAngle(_up, pl.rotation);
    _m.compose(_p.set(pl.x, pl.y, pl.z), _q, _s.setScalar(pl.scale));
    mesh.setMatrixAt(i, _m);
    mesh.setColorAt(i, _c.setScalar(pl.tint ?? 1));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export const VEGETATION_MATERIALS = {
  palm: () => createSwayMaterials('DaunKelapa', 0.35, 0.12, { side: THREE.DoubleSide }),
  tree: () => createSwayMaterials('PohonRindang', 0.12, 0.04, { flatShading: true }),
  bush: () => createSwayMaterials('Semak', 0.05, 0.0, { flatShading: true }),
};

export const PALM_INFO = {
  title: 'Pohon Kelapa',
  description: 'Pohon kelapa yang tumbuh di pesisir dan desa. Buahnya bisa dilempar Penjaga Lentera (tombol L).',
  technique:
    'Batang = TubeGeometry mengikuti kurva Catmull-Rom yang dikecilkan ke atas. Pelepah = BufferGeometry parabola berbentuk V. Digambar dengan InstancedMesh; goyangan angin di vertex shader.',
};

export const TREE_INFO = {
  title: 'Pohon Rindang',
  description: 'Pohon berdaun lebat di daratan berumput dan lereng bukit, peneduh jalan menuju mercusuar.',
  technique:
    'Batang dan dahan = CylinderGeometry; tajuk = beberapa bola low-poly yang permukaannya digeser noise Perlin. Semua bagian digabung menjadi satu geometri berwarna vertex (flat shading), digambar dengan InstancedMesh; pucuk bergoyang di vertex shader.',
};

export const BUSH_INFO = {
  title: 'Semak',
  description: 'Semak perdu di sela pepohonan, sebagian berbunga kembang sepatu.',
  technique:
    'Gumpalan bola low-poly yang digeser noise Perlin, ditambah bunga Icosahedron kecil. Satu InstancedMesh per varian, warna per instance (setColorAt) untuk variasi.',
};
