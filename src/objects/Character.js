import * as THREE from 'three';
import { Materials } from '../utils/Materials.js';
import { PartList, paint, place } from '../utils/GeometryUtils.js';
import { lurikTexture, kawungTexture, bambooWeaveTexture } from '../utils/Textures.js';
import { createCoconutMesh } from './Coconut.js';

// Karakter Penjaga Lentera: model hierarkis dari primitif (Capsule, Sphere, Cone, Box).
//
//   Penjaga Lentera (akar, di telapak kaki; posisi dan arah hadap diatur pengendali)
//   └── Pinggul (naik-turun saat melangkah)
//       ├── Badan ── Kepala (+ caping)
//       │        ├── Bahu kiri ── Siku kiri ── tangan
//       │        └── Bahu kanan ── Siku kanan ── tangan + obor
//       ├── Paha kiri ── Lutut kiri ── kaki
//       └── Paha kanan ── Lutut kanan ── kaki
//
// Setiap sendi adalah Group (titik pivot). Memutar sendi memutar seluruh anggota di bawahnya,
// karena matriks dunia anak = matriks dunia induk × matriks lokal anak.
// Karakter menghadap +z; sisi kirinya +x. Rotasi x negatif mengayunkan lengan ke depan.

const HIP_HEIGHT = 0.92;

// Ukuran kaki untuk kinematika maju (sama dengan geometri di bawah):
const HIP_JOINT_Y = -0.02; // sendi paha di bawah titik pinggul
const THIGH = 0.42; // sendi paha → sendi lutut
const SHIN = 0.465; // sendi lutut → telapak sepatu (0,43 + setengah tebal sepatu)
const FOOT_Z = 0.05; // titik tengah telapak sedikit di depan pergelangan

// Panjang satu siklus langkah (dua langkah) dalam meter.
const WALK_STRIDE = 1.7;
const RUN_STRIDE = 3.0;

// Tinggi telapak kaki terhadap titik pinggul, dari sudut paha a dan sudut lutut b (rotasi sumbu x).
// Kinematika maju pada bidang y–z: lutut = paha·(−cos a, −sin a); telapak = lutut + putaran (a + b).
function footHeight(a, b) {
  const c = a + b;
  return HIP_JOINT_Y - THIGH * Math.cos(a) - SHIN * Math.cos(c) - FOOT_Z * Math.sin(c);
}

const POSE_KEYS = ['hipL', 'hipR', 'kneeL', 'kneeR', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'torso', 'twist', 'bob', 'breathe', 'look'];

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// Aksi sesaat (Tahap 8) yang ditumpangkan di atas pose gerak. Setiap aksi punya keyframe sudut sendi
// [waktu (s), nilai] yang diinterpolasi dengan smoothstep, dan bobot yang naik di awal dan turun di akhir:
//   sudut akhir = (1 − w)·sudut pose gerak + w·sudut aksi.
//   nyalakan: obor di tangan kanan diangkat ke arah lentera (ditahan sebentar, lalu turun).
//   lempar:   lemparan kelapa lewat atas kepala dengan tangan kiri: ancang-ancang ke belakang,
//             ayunan cepat ke depan (kelapa lepas di RELEASE), lalu gerak lanjut (follow-through).
const ACTIONS = {
  nyalakan: {
    duration: 0.95,
    fadeIn: 0.28,
    fadeOut: 0.3,
    keys: {
      shoulderR: [[0, -1.35]],
      elbowR: [[0, -0.35]],
      torso: [[0, 0.06]],
    },
  },
  lempar: {
    duration: 0.85,
    fadeIn: 0.12,
    fadeOut: 0.3,
    keys: {
      shoulderL: [[0, -2.2], [0.2, -3.4], [0.3, -2.4], [0.4, -1.0], [0.55, -0.7]],
      elbowL: [[0, -1.0], [0.2, -1.6], [0.3, -0.6], [0.4, -0.15], [0.55, -0.2]],
      torso: [[0, 0], [0.2, -0.06], [0.36, 0.2], [0.55, 0.24]],
      twist: [[0, 0.1], [0.2, 0.35], [0.38, -0.3], [0.55, -0.25]],
    },
  },
};
export const THROW_RELEASE = 0.32; // detik setelah aksi lempar dimulai, kelapa lepas dari tangan

function sampleKeys(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0));
    }
  }
  return keys[keys.length - 1][1];
}

const SKIN = 0xb27b52;
const HAIR = 0x1d1a18;
const PANTS = 0x2e2b36;
const SHOE = 0x1d1a18;
const STICK = 0x5a3d26;
const WICK = 0x3a2a1c;

function joint(name, x, y, z) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  return g;
}

function scaledUV(geometry, su, sv) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geometry;
}

// Bagian ber-material sama dalam satu sendi digabung menjadi satu mesh agar draw call sedikit.
// Bagian polos memakai satu material berwarna vertex (kulit, rambut, celana, sepatu, obor).
// parts: [material, geometri, transformasi, warna?]
function attach(jointGroup, parts) {
  const list = new PartList();
  for (const [material, geometry, transform, color] of parts) {
    const g = place(geometry, transform);
    if (color !== undefined) paint(g, color);
    list.add(material, g);
  }
  jointGroup.add(list.build({ name: jointGroup.name }));
}

export const CHARACTER_INFO = {
  title: 'Penjaga Lentera',
  description: 'Tokoh yang Anda kendalikan di Mode Penjaga. Tugasnya menyalakan 8 lentera desa menjelang malam.',
  technique:
    'Model hierarkis: setiap sendi adalah Group pivot. Animasi diam, jalan, lari, dan lompat dihitung dengan sin(fase) × amplitudo lalu dicampur (blend) agar transisinya halus. Tinggi pinggul dihitung dengan kinematika maju agar telapak kaki selalu menapak; lompatan memakai integrasi Euler dengan gravitasi 9,81 m/s².',
};

export class Character {
  constructor() {
    const painted = Materials.painted();
    const shirt = new THREE.MeshStandardMaterial({ name: 'BajuLurik', map: lurikTexture(), roughness: 0.85 });
    const sarong = new THREE.MeshStandardMaterial({ name: 'SarungKawung', map: kawungTexture(), roughness: 0.85, side: THREE.DoubleSide });
    const hatMat = new THREE.MeshStandardMaterial({
      name: 'Caping',
      map: bambooWeaveTexture(),
      color: 0xe8c98a,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    this.materials = [shirt, sarong, hatMat];

    this.group = new THREE.Group();
    this.group.name = 'Penjaga Lentera';
    this.group.userData.info = CHARACTER_INFO;

    // Pinggul: sarung dan ikat pinggang
    this.hips = joint('Pinggul', 0, HIP_HEIGHT, 0);
    this.group.add(this.hips);
    attach(this.hips, [
      [sarong, scaledUV(new THREE.CylinderGeometry(0.21, 0.26, 0.36, 14, 1, true), 3, 1), { y: -0.1 }],
      [painted, new THREE.CylinderGeometry(0.2, 0.21, 0.12, 12), { y: 0.02 }, PANTS],
    ]);

    // Badan
    this.torso = joint('Badan', 0, 0, 0);
    this.hips.add(this.torso);
    attach(this.torso, [[shirt, scaledUV(new THREE.CapsuleGeometry(0.2, 0.3, 4, 12), 2, 1), { y: 0.34, sx: 1.12, sz: 0.78 }]]);

    // Kepala: leher, kepala, rambut, mata, dan caping
    this.head = joint('Kepala', 0, 0.66, 0);
    this.torso.add(this.head);
    attach(this.head, [
      [painted, new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8), { y: 0.03 }, SKIN],
      [painted, new THREE.SphereGeometry(0.15, 16, 12), { y: 0.17 }, SKIN],
      [painted, new THREE.SphereGeometry(0.152, 14, 8, 0, Math.PI * 2, 0, 1.3), { y: 0.18, rx: -0.25 }, HAIR],
      [painted, new THREE.SphereGeometry(0.018, 8, 6), { x: -0.052, y: 0.19, z: 0.137 }, HAIR],
      [painted, new THREE.SphereGeometry(0.018, 8, 6), { x: 0.052, y: 0.19, z: 0.137 }, HAIR],
      [hatMat, scaledUV(new THREE.ConeGeometry(0.36, 0.17, 20, 1, true), 8, 1.5), { y: 0.36 }],
    ]);

    // Lengan: Bahu → lengan atas → Siku → lengan bawah dan tangan
    const arm = (side) => {
      const shoulder = joint(side > 0 ? 'Bahu kiri' : 'Bahu kanan', 0.27 * side, 0.56, 0);
      attach(shoulder, [[shirt, scaledUV(new THREE.CapsuleGeometry(0.058, 0.18, 4, 8), 1, 0.5), { y: -0.14 }]]);
      const elbow = joint(side > 0 ? 'Siku kiri' : 'Siku kanan', 0, -0.3, 0);
      attach(elbow, [
        [painted, new THREE.CapsuleGeometry(0.05, 0.17, 4, 8), { y: -0.12 }, SKIN],
        [painted, new THREE.SphereGeometry(0.06, 10, 8), { y: -0.27 }, SKIN],
      ]);
      shoulder.add(elbow);
      this.torso.add(shoulder);
      return { shoulder, elbow };
    };
    const left = arm(1);
    const right = arm(-1);
    this.shoulderL = left.shoulder;
    this.elbowL = left.elbow;
    this.shoulderR = right.shoulder;
    this.elbowR = right.elbow;

    // Obor di tangan kanan: batangnya searah +z lengan bawah, jadi tegak saat siku ditekuk ±90°.
    this.torch = joint('Obor', 0, -0.27, 0.02);
    this.elbowR.add(this.torch);
    attach(this.torch, [
      [painted, new THREE.CylinderGeometry(0.022, 0.028, 0.6, 6), { z: 0.12, rx: Math.PI / 2 }, STICK],
      [painted, new THREE.CylinderGeometry(0.045, 0.035, 0.1, 8), { z: 0.42, rx: Math.PI / 2 }, WICK],
    ]);
    this.torchFlame = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 8), Materials.flame());
    this.torchFlame.name = 'Obor:Api';
    this.torchFlame.position.set(0, 0, 0.53);
    this.torchFlame.rotation.x = Math.PI / 2;
    this.torchFlame.visible = false;
    this.torch.add(this.torchFlame);
    // Titik asal cahaya obor; PointLight-nya dipinjam dari LightPool seperti lentera.
    this.torchTip = new THREE.Object3D();
    this.torchTip.position.set(0, 0, 0.6);
    this.torch.add(this.torchTip);

    // Kelapa di tangan kiri (tampil saat ancang-ancang melempar) dan titik genggam tangan kiri.
    this.handL = new THREE.Object3D();
    this.handL.name = 'Tangan kiri';
    this.handL.position.set(0, -0.3, 0.04);
    this.elbowL.add(this.handL);
    this.heldCoconut = createCoconutMesh();
    this.heldCoconut.name = 'Kelapa (di tangan)';
    this.heldCoconut.visible = false;
    this.handL.add(this.heldCoconut);
    this.lightSource = { position: new THREE.Vector3(), color: new THREE.Color(0xffa64d), intensity: 0, distance: 10 };

    // Kaki: Paha → paha atas → Lutut → betis dan telapak
    const leg = (side) => {
      const hip = joint(side > 0 ? 'Paha kiri' : 'Paha kanan', 0.1 * side, -0.02, 0);
      attach(hip, [[painted, new THREE.CapsuleGeometry(0.075, 0.27, 4, 8), { y: -0.2 }, PANTS]]);
      const knee = joint(side > 0 ? 'Lutut kiri' : 'Lutut kanan', 0, -0.42, 0);
      attach(knee, [
        [painted, new THREE.CapsuleGeometry(0.063, 0.29, 4, 8), { y: -0.2 }, SKIN],
        [painted, new THREE.BoxGeometry(0.11, 0.07, 0.24), { y: -0.43, z: 0.05 }, SHOE],
      ]);
      hip.add(knee);
      this.hips.add(hip);
      return { hip, knee };
    };
    const legL = leg(1);
    const legR = leg(-1);
    this.hipL = legL.hip;
    this.kneeL = legL.knee;
    this.hipR = legR.hip;
    this.kneeR = legR.knee;

    // Status animasi
    this.state = 'diam';
    this.weights = { diam: 1, jalan: 0, lari: 0, lompat: 0 };
    this.phase = 0; // fase langkah (rad)
    this.time = 0;
    this.landing = 0; // 1 → 0 sesaat setelah mendarat (lutut menekuk menahan benturan)
    this.torchAmount = 0;
    this.torchLit = false;
    this.pose = Object.fromEntries(POSE_KEYS.map((k) => [k, 0]));
    this.action = null; // { name, t }
  }

  // Memulai aksi sesaat ('nyalakan' atau 'lempar'). Aksi yang sedang berjalan diganti.
  act(name) {
    this.action = { name, t: 0 };
    if (name === 'lempar') this.heldCoconut.visible = true;
  }

  get busy() {
    return this.action !== null;
  }

  // Kelapa dilepas dari tangan (dipanggil pelempar tepat saat THROW_RELEASE).
  releaseCoconut(target = new THREE.Vector3()) {
    this.heldCoconut.visible = false;
    return this.handL.getWorldPosition(target);
  }

  setTorch(lit) {
    this.torchLit = lit;
  }

  // Dipanggil pengendali pada frame karakter mendarat.
  land() {
    this.landing = 1;
  }

  // Satu pose = sudut sendi (rad) untuk satu state. Pose akhir = Σ bobot·pose.
  // Ayunan kaki dan lengan: sin(fase) × amplitudo. Lutut menekuk saat kaki terayun ke depan,
  // yaitu ketika cos(fase) positif untuk kaki kiri dan negatif untuk kaki kanan.
  // bob: naik-turun pinggul untuk lari dan lompat; diam dan jalan memakai kinematika maju (lihat animate).
  poseFor(state) {
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    const t = this.time;
    switch (state) {
      case 'jalan':
        return {
          hipL: -0.42 * s, hipR: 0.42 * s,
          kneeL: 0.1 + 0.75 * Math.max(0, c), kneeR: 0.1 + 0.75 * Math.max(0, -c),
          shoulderL: 0.4 * s, shoulderR: -0.12 * s, elbowL: -0.25, elbowR: -1.45,
          torso: 0.04, twist: 0.08 * s, bob: 0, breathe: 0, look: 0,
        };
      case 'lari':
        // Pinggul paling rendah saat kaki tumpu tepat di bawah badan (fase 0 dan π),
        // paling tinggi saat kedua kaki terbuka dan badan melayang (fase π/2 dan 3π/2).
        return {
          hipL: -0.85 * s, hipR: 0.85 * s,
          kneeL: 0.35 + 1.15 * Math.max(0, c), kneeR: 0.35 + 1.15 * Math.max(0, -c),
          shoulderL: 0.8 * s, shoulderR: -0.2 * s, elbowL: -1.1, elbowR: -1.5,
          torso: 0.22, twist: 0.14 * s, bob: -0.03 + 0.05 * Math.abs(s), breathe: 0, look: 0,
        };
      case 'lompat':
        return {
          hipL: -0.75, hipR: -0.2, kneeL: 1.1, kneeR: 0.55,
          shoulderL: -0.9, shoulderR: -0.4, elbowL: -0.6, elbowR: -1.5,
          torso: 0.1, twist: 0, bob: 0, breathe: 0, look: 0,
        };
      default: // diam: bernapas, tangan kiri sedikit terayun, sesekali menoleh
        return {
          hipL: 0, hipR: 0, kneeL: 0.05, kneeR: 0.05,
          shoulderL: 0.04 * Math.sin(t * 1.3), shoulderR: 0, elbowL: -0.12, elbowR: -1.45,
          torso: 0.015 * Math.sin(t * 1.7), twist: 0, bob: 0,
          breathe: 0.006 * Math.sin(t * 1.7),
          look: 0.4 * Math.sin(t * 0.37) * Math.max(0, Math.sin(t * 0.13 + 1)),
        };
    }
  }

  // speed: kecepatan horizontal (m/s); airborne: sedang di udara.
  animate(dt, speed = 0, airborne = false) {
    this.time += dt;
    const target = airborne ? 'lompat' : speed > 3.2 ? 'lari' : speed > 0.25 ? 'jalan' : 'diam';
    this.state = target;
    const w = this.weights;
    const k = 1 - Math.exp(-dt * 9); // transisi antar-state dihaluskan secara eksponensial
    for (const name of Object.keys(w)) w[name] += ((name === target ? 1 : 0) - w[name]) * k;

    // Fase bertambah sebanding jarak tempuh, jadi langkah kaki tidak tergelincir di tanah.
    const stride = WALK_STRIDE + (RUN_STRIDE - WALK_STRIDE) * w.lari;
    this.phase = (this.phase + ((speed * dt) / stride) * Math.PI * 2) % (Math.PI * 2);
    this.landing = Math.max(0, this.landing - dt / 0.35);

    // Pose akhir = Σ bobot·pose.
    const pose = this.pose;
    for (const key of POSE_KEYS) pose[key] = 0;
    for (const [name, weight] of Object.entries(w)) {
      if (weight < 0.001) continue;
      const p = this.poseFor(name);
      for (const key of POSE_KEYS) pose[key] += p[key] * weight;
    }

    // Aksi sesaat ditumpangkan di atas pose gerak.
    if (this.action) {
      const a = this.action;
      const spec = ACTIONS[a.name];
      a.t += dt;
      if (a.t >= spec.duration) {
        this.action = null;
        this.heldCoconut.visible = false;
      } else {
        const wIn = smooth(a.t / spec.fadeIn);
        const wOut = 1 - smooth((a.t - (spec.duration - spec.fadeOut)) / spec.fadeOut);
        const weight = Math.min(wIn, wOut);
        for (const [key, keys] of Object.entries(spec.keys)) {
          pose[key] += (sampleKeys(keys, a.t) - pose[key]) * weight;
        }
      }
    }

    // Mendarat: lutut menekuk dan badan merunduk sesaat, lalu kembali tegak.
    const crouch = this.landing * this.landing;
    pose.kneeL += 0.8 * crouch;
    pose.kneeR += 0.8 * crouch;
    pose.hipL -= 0.4 * crouch;
    pose.hipR -= 0.4 * crouch;
    pose.torso += 0.25 * crouch;
    pose.shoulderL -= 0.3 * crouch;

    this.hipL.rotation.x = pose.hipL;
    this.hipR.rotation.x = pose.hipR;
    this.kneeL.rotation.x = pose.kneeL;
    this.kneeR.rotation.x = pose.kneeR;
    this.shoulderL.rotation.set(pose.shoulderL, 0, 0.1);
    this.shoulderR.rotation.set(pose.shoulderR, 0, -0.1);
    this.elbowL.rotation.x = pose.elbowL;
    this.elbowR.rotation.x = pose.elbowR;
    this.torso.rotation.set(pose.torso, pose.twist, 0);
    this.torso.position.y = pose.breathe;
    this.head.rotation.set(-pose.torso * 0.6, pose.look, 0); // kepala tetap memandang ke depan

    // Tinggi pinggul. Saat diam, berjalan, dan mendarat, pinggul diturunkan sampai telapak yang
    // paling rendah tepat menyentuh tanah (kinematika maju), jadi kaki tidak melayang atau tenggelam.
    // Saat berlari dan melompat, tinggi pinggul mengikuti nilai bob dari pose.
    const planted = -Math.min(footHeight(pose.hipL, pose.kneeL), footHeight(pose.hipR, pose.kneeR));
    const plantWeight = Math.min(1, w.diam + w.jalan + crouch);
    this.hips.position.y = plantWeight * planted + (1 - plantWeight) * HIP_HEIGHT + pose.bob;

    // Obor menyala/padam dengan halus dan berkedip. Saat menyalakan lentera di siang hari, obor
    // dinyalakan sesaat (api dari obor menyulut sumbu pelita).
    const torchOn = this.torchLit || (this.action !== null && this.action.name === 'nyalakan');
    this.torchAmount += ((torchOn ? 1 : 0) - this.torchAmount) * (1 - Math.exp(-dt * 5));
    const flicker = 0.85 + 0.1 * Math.sin(this.time * 9.1) + 0.05 * Math.sin(this.time * 17.3);
    this.torchFlame.visible = this.torchAmount > 0.02;
    this.torchFlame.scale.set(this.torchAmount, this.torchAmount * flicker, this.torchAmount);
    this.torchTip.getWorldPosition(this.lightSource.position);
    this.lightSource.intensity = 6 * this.torchAmount * flicker;
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.geometry && !obj.geometry.userData.shared) obj.geometry.dispose(); // geometri kelapa dipakai bersama
    });
    for (const m of this.materials) m.dispose();
  }
}
