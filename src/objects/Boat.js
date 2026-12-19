import * as THREE from 'three';
import { Materials } from '../utils/Materials.js';
import { merge, paint, place } from '../utils/GeometryUtils.js';

// Perahu jukung (perahu bercadik khas Bali) yang terayun mengikuti gelombang.
// Lambung = geometri parametrik buatan sendiri: penampang setengah lingkaran yang
// lebar dan dalamnya mengecil ke haluan/buritan, dengan ujung melengkung naik.

const LENGTH = 6.2;

const HULL_COLORS = [
  [0.0, 0xc1272d], // tepi atas merah
  [0.12, 0xf2c14e], // garis kuning
  [0.2, 0xf4f1de], // badan putih
  [0.42, 0x1d6fa3], // lunas biru
  [0.58, 0xf4f1de],
  [0.8, 0xf2c14e],
  [0.88, 0xc1272d],
];

function hullColor(v) {
  let color = HULL_COLORS[0][1];
  for (const [start, c] of HULL_COLORS) if (v >= start) color = c;
  return new THREE.Color(color);
}

function createHullGeometry(length = LENGTH, width = 0.95, depth = 0.55, segL = 32, segC = 24) {
  const positions = [];
  const colors = [];
  const uvs = [];
  for (let i = 0; i <= segL; i++) {
    const u = i / segL;
    const s = u * 2 - 1; // −1 buritan … +1 haluan
    const halfW = (width / 2) * Math.pow(Math.max(1 - s * s, 0), 0.55);
    const keel = depth * (1 - 0.6 * s ** 4);
    const sheer = 0.38 * s ** 4; // ujung melengkung naik
    for (let j = 0; j <= segC; j++) {
      const v = j / segC;
      const theta = Math.PI * v; // sisi kiri → lunas → sisi kanan
      positions.push(-Math.cos(theta) * halfW, -Math.sin(theta) * keel + sheer, s * (length / 2));
      const c = hullColor(v);
      colors.push(c.r, c.g, c.b);
      uvs.push(u, v);
    }
  }
  const indices = [];
  const row = segC + 1;
  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segC; j++) {
      const a = i * row + j;
      const b = a + row;
      indices.push(a, a + 1, b, a + 1, b + 1, b); // normal menghadap ke luar lambung
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Layar segitiga: tiga titik (bawah tiang, puncak, ujung belakang).
function createSailGeometry() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.7, 0.9, 0, 3.4, 0.5, 0, 0.9, -1.9], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 1, 0, 1], 2));
  geometry.computeVertexNormals();
  return geometry;
}

export const BOAT_INFO = {
  title: 'Perahu Jukung',
  description:
    'Perahu nelayan bercadik (katir) khas Bali dan Nusa Tenggara. Dua katir di kiri-kanan menjaga perahu tetap stabil di laut lepas.',
  technique:
    'Lambung dari BufferGeometry parametrik (penampang setengah lingkaran yang mengecil ke ujung). Ketinggian, pitch, dan roll dihitung tiap frame dari kembaran CPU fungsi gelombang shader laut di empat titik perahu.',
};

export class Boat {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'Perahu Jukung';
    this.group.userData.info = BOAT_INFO;
    this.group.userData.selectable = true;

    this.body = new THREE.Group(); // bagian yang terayun (group luar menyimpan posisi jangkar dan arah)
    this.body.name = 'Jukung:Badan';
    this.group.add(this.body);

    // DoubleSide: lambung terbuka di atas, jadi sisi dalamnya juga harus tergambar.
    const hull = new THREE.Mesh(createHullGeometry(), Materials.paintedDouble());
    hull.name = 'Jukung:Lambung';

    // Cadik: dua katir (pelampung bambu) dan dua batang lengkung penghubung, serta tiang layar.
    const bamboo = 0xb7a76a;
    const rig = [];
    for (const x of [-2.1, 2.1]) {
      const float = new THREE.CylinderGeometry(0.07, 0.07, 4.6, 8);
      float.rotateX(Math.PI / 2);
      rig.push(paint(place(float, { x, y: -0.3 }), bamboo)); // katir mengapung di permukaan air
    }
    for (const z of [-1.2, 1.2]) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-2.15, -0.26, z),
        new THREE.Vector3(0, 0.95, z),
        new THREE.Vector3(2.15, -0.26, z),
      );
      rig.push(paint(new THREE.TubeGeometry(curve, 16, 0.045, 6), bamboo));
    }
    rig.push(paint(place(new THREE.CylinderGeometry(0.04, 0.05, 3.2, 6), { y: 1.6, z: 0.9, rx: -0.05 }), 0x8a6a42));
    rig.push(paint(place(new THREE.CylinderGeometry(0.03, 0.03, 2.9, 6), { y: 0.9, z: -0.5, rx: Math.PI / 2 - 0.12 }), 0x8a6a42));
    // "mata" jukung di haluan
    for (const side of [-1, 1]) {
      const eye = new THREE.CylinderGeometry(0.09, 0.09, 0.02, 12);
      eye.rotateZ(Math.PI / 2);
      rig.push(paint(place(eye, { x: side * 0.25, y: 0.08, z: 2.55 }), 0xf4f1de));
      const pupil = new THREE.CylinderGeometry(0.045, 0.045, 0.03, 10);
      pupil.rotateZ(Math.PI / 2);
      rig.push(paint(place(pupil, { x: side * 0.262, y: 0.08, z: 2.57 }), 0x111111));
    }
    const rigMesh = new THREE.Mesh(merge(rig), Materials.bamboo());
    rigMesh.name = 'Jukung:Cadik';

    const sail = new THREE.Mesh(createSailGeometry(), Materials.cloth());
    sail.name = 'Jukung:Layar';

    for (const m of [hull, rigMesh, sail]) {
      m.castShadow = true;
      m.receiveShadow = true;
      this.body.add(m);
    }

    this.y = 0;
    this.pitch = 0;
    this.roll = 0;
    this.time = Math.random() * 10;
  }

  // Ayunan perahu: ketinggian dan kemiringan dari permukaan laut di 4 titik (haluan, buritan, katir).
  update(dt, ctx) {
    if (ctx.paused || !ctx.water || this.group.userData.dragging) return;
    this.time += dt;
    const p = this.group.position;
    const yaw = this.group.rotation.y;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const w = ctx.water;
    const bow = w.waveHeight(p.x + fx * 2.6, p.z + fz * 2.6);
    const stern = w.waveHeight(p.x - fx * 2.6, p.z - fz * 2.6);
    const port = w.waveHeight(p.x - fz * 2.1, p.z + fx * 2.1);
    const starboard = w.waveHeight(p.x + fz * 2.1, p.z - fx * 2.1);

    const k = 1 - Math.exp(-dt * 5); // penghalusan agar gerak tidak patah-patah
    this.y += ((bow + stern + port + starboard) / 4 + 0.32 - this.y) * k;
    this.pitch += (Math.atan2(bow - stern, 5.2) - this.pitch) * k;
    this.roll += (Math.atan2(starboard - port, 4.2) - this.roll) * k;

    this.body.position.y = this.y;
    // rotasi x negatif mengangkat haluan (+z); rotasi z positif mengangkat sisi +x
    this.body.rotation.set(-this.pitch, 0, this.roll + Math.sin(this.time * 0.7) * 0.015);
  }
}
