import * as THREE from 'three';
import { Materials } from '../utils/Materials.js';
import { PartList, box, place } from '../utils/GeometryUtils.js';

// Rumah Limasan: rumah tradisional Jawa beratap limas dengan bubungan pendek.
// Hierarki: Group rumah → bebatur & umpak (batu) → saka/tiang (kayu) → dinding (gedek) → atap.
// Bagian yang memakai material sama digabung menjadi satu mesh (6 mesh per rumah).

// Atap limasan sebagai BufferGeometry kustom, seperti latihan limas di Lecture 5:
// 6 vertex (4 sudut tritisan + 2 ujung bubungan) dan index buffer berisi 18 indeks (6 segitiga).
export function createLimasanRoofGeometry(width, depth, height, ridgeLength) {
  const w = width / 2;
  const d = depth / 2;
  const l = ridgeLength / 2;
  // prettier-ignore
  const positions = new Float32Array([
    -w, 0, -d, // 0 belakang kiri
     w, 0, -d, // 1 belakang kanan
     w, 0,  d, // 2 depan kanan
    -w, 0,  d, // 3 depan kiri
    -l, height, 0, // 4 bubungan kiri
     l, height, 0, // 5 bubungan kanan
  ]);
  // Urutan berlawanan jarum jam dilihat dari luar → normal menghadap keluar.
  // prettier-ignore
  const indices = [
    3, 2, 5,  3, 5, 4, // bidang depan (trapesium = 2 segitiga)
    1, 0, 4,  1, 4, 5, // bidang belakang (trapesium)
    2, 1, 5,           // bidang kanan (segitiga)
    0, 3, 4,           // bidang kiri (segitiga)
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

// Versi untuk dirender: diubah ke non-indexed (18 vertex) supaya setiap bidang punya normal datar
// dan UV sendiri. Ini memperlihatkan beda drawElements (indexed) dan drawArrays (non-indexed).
// UV dihitung per bidang: u sejajar tritisan, v naik mengikuti kemiringan atap.
export function roofRenderGeometry(indexed, tile = 1.6) {
  const geometry = indexed.toNonIndexed();
  geometry.computeVertexNormals(); // pada non-indexed, normal = normal bidang (flat)
  const pos = geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const t = new THREE.Vector3();
  const bt = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(b, a).cross(c.sub(a)).normalize();
    t.crossVectors(up, n).normalize(); // horizontal, sejajar tepi atap
    bt.crossVectors(n, t).normalize(); // naik mengikuti kemiringan
    for (let k = 0; k < 3; k++) {
      a.fromBufferAttribute(pos, i + k);
      uv[(i + k) * 2] = a.dot(t) / tile;
      uv[(i + k) * 2 + 1] = a.dot(bt) / tile;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

export const HOUSE_INFO = {
  title: 'Rumah Limasan',
  description:
    'Rumah tradisional Jawa beratap limas dengan bubungan pendek. Berdiri di atas umpak batu, ditopang saka (tiang kayu), berdinding gedek (anyaman bambu), dan memiliki teras di depan.',
  technique:
    'Hierarki Group: bebatur → umpak → saka → dinding → atap. Atap adalah BufferGeometry kustom: 6 vertex dan index buffer 18 indeks (drawElements), lalu toNonIndexed() agar setiap bidang punya normal datar dan UV sendiri. Tekstur kayu, gedek, genteng, dan batu dibuat prosedural dengan CanvasTexture.',
};

export function createHouse({ width = 6.4, depth = 5.4, wallHeight = 2.5 } = {}) {
  const parts = new PartList();
  const stone = Materials.stone();
  const wood = Materials.wood();
  const darkWood = Materials.darkWood();
  const wall = Materials.wall();
  const roof = Materials.roof();
  const glow = Materials.window();

  const plinthH = 0.45; // tinggi bebatur
  const verandaD = 1.4; // kedalaman teras depan
  const wallD = depth - verandaD - 0.3;
  const wallW = width - 0.5;
  const wallZ = -(verandaD - 0.3) / 2; // ruang berdinding bergeser ke belakang
  const frontZ = wallZ + wallD / 2; // muka dinding depan
  const eaveY = plinthH + wallHeight;

  // 1. Bebatur dan anak tangga (batu). Bebatur menjorok 0,8 m ke dalam tanah
  //    supaya tidak ada celah bila permukaan tanah sedikit miring.
  const sink = 0.8;
  parts.add(stone, place(box(width + 0.6, plinthH + sink, depth + 0.6, 1.2), { y: (plinthH - sink) / 2 }));
  parts.add(stone, place(box(1.6, 0.15, 0.45, 1.2), { y: 0.075, z: depth / 2 + 0.52 }));
  parts.add(stone, place(box(1.6, 0.3, 0.3, 1.2), { y: 0.15, z: depth / 2 + 0.38 }));

  // 2. Umpak (alas tiang berbentuk limas terpancung) dan saka (tiang)
  const postH = wallHeight - 0.2;
  const xs = [-width / 2 + 0.2, -width / 6, width / 6, width / 2 - 0.2];
  const postSpots = [];
  for (const x of xs) postSpots.push([x, depth / 2 - 0.2]); // deret depan (teras)
  postSpots.push([-width / 2 + 0.2, -depth / 2 + 0.2], [width / 2 - 0.2, -depth / 2 + 0.2]);
  for (const [x, z] of postSpots) {
    parts.add(stone, place(new THREE.CylinderGeometry(0.15, 0.24, 0.2, 4), { x, y: plinthH + 0.1, z, ry: Math.PI / 4 }));
    parts.add(wood, place(new THREE.CylinderGeometry(0.09, 0.1, postH, 8), { x, y: plinthH + 0.2 + postH / 2, z }));
  }

  // 3. Dinding gedek
  parts.add(wall, place(box(wallW, wallHeight, wallD, 1.0), { y: plinthH + wallHeight / 2, z: wallZ }));

  // 4. Balok keliling (blandar) di bawah atap
  const beamY = eaveY - 0.08;
  parts.add(wood, place(box(width, 0.16, 0.16, 1), { y: beamY, z: depth / 2 - 0.2 }));
  parts.add(wood, place(box(width, 0.16, 0.16, 1), { y: beamY, z: -depth / 2 + 0.2 }));
  parts.add(wood, place(box(0.16, 0.16, depth, 1), { x: width / 2 - 0.2, y: beamY }));
  parts.add(wood, place(box(0.16, 0.16, depth, 1), { x: -width / 2 + 0.2, y: beamY }));

  // 5. Pintu dan kusennya
  parts.add(darkWood, place(box(0.95, 1.9, 0.06, 1), { y: plinthH + 0.95, z: frontZ + 0.03 }));
  parts.add(wood, place(box(1.15, 0.12, 0.1, 1), { y: plinthH + 1.96, z: frontZ + 0.04 }));
  parts.add(wood, place(box(0.1, 1.95, 0.1, 1), { x: -0.53, y: plinthH + 0.97, z: frontZ + 0.04 }));
  parts.add(wood, place(box(0.1, 1.95, 0.1, 1), { x: 0.53, y: plinthH + 0.97, z: frontZ + 0.04 }));

  // 6. Jendela (menyala saat malam) dengan kusen, di depan dan kedua sisi
  const winY = plinthH + 1.45;
  const windows = [
    { x: -1.75, z: frontZ + 0.03, ry: 0 },
    { x: 1.75, z: frontZ + 0.03, ry: 0 },
    { x: wallW / 2 + 0.03, z: wallZ, ry: Math.PI / 2 },
    { x: -wallW / 2 - 0.03, z: wallZ, ry: Math.PI / 2 },
  ];
  for (const w of windows) {
    parts.add(glow, place(box(0.8, 0.7, 0.05, 1), { x: w.x, y: winY, z: w.z, ry: w.ry }));
    parts.add(wood, place(box(0.96, 0.1, 0.09, 1), { x: w.x, y: winY + 0.4, z: w.z, ry: w.ry }));
    parts.add(wood, place(box(0.96, 0.1, 0.09, 1), { x: w.x, y: winY - 0.4, z: w.z, ry: w.ry }));
    parts.add(wood, place(box(0.06, 0.7, 0.09, 1), { x: w.x, y: winY, z: w.z, ry: w.ry })); // ruji tengah
  }

  // 7. Atap limasan (kemiringan ±33°) dan wuwungan (penutup bubungan)
  const roofW = width + 1.4;
  const roofD = depth + 1.1;
  const roofH = (roofD / 2) * Math.tan(THREE.MathUtils.degToRad(33));
  const ridge = roofW - roofD; // kemiringan keempat bidang sama → panjang bubungan = W − D
  const roofIndexed = createLimasanRoofGeometry(roofW, roofD, roofH, ridge);
  parts.add(roof, place(roofRenderGeometry(roofIndexed), { y: eaveY - 0.05 }));
  parts.add(roof, place(box(ridge + 0.4, 0.16, 0.24, 1.6), { y: eaveY - 0.05 + roofH + 0.04 }));

  const group = parts.build({ name: 'RumahLimasan' });
  group.name = 'Rumah Limasan';
  // Kaca jendela berada di dalam dinding, jadi tidak perlu ikut digambar ke shadow map.
  for (const mesh of group.children) if (mesh.material === glow) mesh.castShadow = false;
  group.userData.info = HOUSE_INFO;
  group.userData.selectable = true;
  group.userData.roofStats = {
    vertexIndexed: roofIndexed.attributes.position.count,
    indexCount: roofIndexed.index.count,
    vertexNonIndexed: roofIndexed.index.count,
  };
  // Penghalang untuk karakter: kotak berorientasi (setengah lebar dan setengah dalam).
  group.userData.collider = { type: 'box', hx: width / 2 + 0.35, hz: depth / 2 + 0.35 };
  roofIndexed.dispose();
  return group;
}
