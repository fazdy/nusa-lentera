import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Utilitas geometri: menempatkan, mewarnai, dan menggabungkan geometri.
// Menggabungkan banyak bagian ber-material sama menjadi satu mesh mengurangi draw call.

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

// Menerapkan transformasi T·R·S langsung ke vertex geometri (dipanggang/"baked").
export function place(geometry, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
  return geometry.applyMatrix4(_m);
}

// Memberi satu warna ke semua vertex (atribut color, ruang linear).
export function paint(geometry, color) {
  const c = new THREE.Color(color);
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

// UV kotak sesuai ukuran sisi dalam meter, agar tekstur tidak meregang.
// Urutan sisi BoxGeometry: +x, −x, +y, −y, +z, −z (masing-masing 4 vertex).
export function boxUV(geometry, width, height, depth, tile = 1) {
  const dims = [
    [depth, height],
    [depth, height],
    [width, depth],
    [width, depth],
    [width, height],
    [width, height],
  ];
  const uv = geometry.attributes.uv;
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
    }
  }
  return geometry;
}

// Kotak dengan UV berskala ukuran.
export function box(width, height, depth, tile = 1) {
  return boxUV(new THREE.BoxGeometry(width, height, depth), width, height, depth, tile);
}

// Menggabungkan geometri menjadi satu. Bila ada yang non-indexed, semuanya dijadikan non-indexed,
// dan hanya atribut yang dimiliki semua geometri yang dipertahankan.
export function merge(geometries) {
  const anyNonIndexed = geometries.some((g) => !g.index);
  const list = geometries.map((g) => (anyNonIndexed && g.index ? g.toNonIndexed() : g));
  const shared = Object.keys(list[0].attributes).filter((name) => list.every((g) => g.attributes[name]));
  for (const g of list) {
    for (const name of Object.keys(g.attributes)) {
      if (!shared.includes(name)) g.deleteAttribute(name);
    }
  }
  const merged = mergeGeometries(list, false);
  for (const g of geometries) g.dispose();
  return merged;
}

// Salinan bentuk saja (posisi dan indeks) untuk tumbukan fisika, diambil sebelum geometri digabung.
export function shapeOf(geometry) {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', geometry.attributes.position.clone());
  if (geometry.index) shape.setIndex(geometry.index.clone());
  return shape;
}

// Membuat mesh dari kumpulan bagian yang dikelompokkan per material.
// parts: Map(material → [geometri]) → Group berisi satu mesh per material.
export function meshesFromParts(parts, { castShadow = true, receiveShadow = true, name = '' } = {}) {
  const group = new THREE.Group();
  for (const [material, geometries] of parts) {
    if (!geometries.length) continue;
    const mesh = new THREE.Mesh(merge(geometries), material);
    mesh.name = `${name}:${material.name}`;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    group.add(mesh);
  }
  return group;
}

// Pembantu untuk mengumpulkan bagian per material.
export class PartList {
  constructor() {
    this.map = new Map();
  }

  add(material, geometry) {
    if (!this.map.has(material)) this.map.set(material, []);
    this.map.get(material).push(geometry);
    return geometry;
  }

  build(options) {
    return meshesFromParts(this.map, options);
  }
}
