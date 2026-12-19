import * as THREE from 'three';
import { Materials } from '../utils/Materials.js';
import { PartList, box, place } from '../utils/GeometryUtils.js';
import { playGong } from '../utils/Sound.js';
import phongVertex from '../shaders/phong.vert?raw';
import phongFragment from '../shaders/phong.frag?raw';

// Gong perunggu pada rancak (rangka kayu) di alun-alun desa.
// Bentuk gong = permukaan putar (LatheGeometry) dari profil 2D.
// Material = ShaderMaterial Phong buatan sendiri dengan parameter ka, kd, ks, dan α.

// Profil setengah penampang gong (jari-jari, tinggi): pencu (tonjolan tengah) → muka → bahu → bibir.
const PROFILE = [
  [0.0, 0.17],
  [0.05, 0.165],
  [0.09, 0.15],
  [0.125, 0.115],
  [0.15, 0.07],
  [0.19, 0.05],
  [0.45, 0.042],
  [0.53, 0.02],
  [0.58, -0.04],
  [0.6, -0.17],
  [0.57, -0.18],
  [0.555, -0.06],
  [0.44, -0.02],
  [0.0, -0.01],
];

export const GONG_INFO = {
  title: 'Gong Perunggu',
  description:
    'Gong ageng dari perunggu, digantung pada rancak kayu di alun-alun desa. Dipukul untuk memanggil warga berkumpul. Klik gong untuk memukulnya.',
  technique:
    'LatheGeometry (benda putar dari profil 2D). Material ShaderMaterial Phong buatan sendiri: I = ka·ia + Σ(kd·(L·N)·id + ks·(R·V)^α·is). Ubah ka, kd, ks, dan α di panel "Material Phong" untuk melihat beda logam dan plastik.',
};

// Prasetel panel "Material Phong" (Lecture 7). Warna dasar sengaja sama di semua prasetel, jadi yang
// membedakan kesan bahan hanya ka, kd, ks, dan α.
export const PHONG_PRESETS = {
  'Perunggu (awal)': { ka: 0.3, kd: 0.8, ks: 0.75, alpha: 60 },
  'Logam mengilap': { ka: 0.2, kd: 0.45, ks: 1, alpha: 160 }, // sorot kecil, tajam, dan kuat
  Plastik: { ka: 0.35, kd: 1, ks: 0.3, alpha: 8 }, // sorot lebar dan lembut, warna dasar dominan
};
export const PHONG_COLOR = '#a47838'; // perunggu

export class Gong {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'Gong';
    this.group.userData.info = GONG_INFO;
    this.group.userData.selectable = true;
    this.group.userData.collider = { type: 'box', hx: 1.4, hz: 0.6 };

    // Rancak: dua tiang, palang atas berukir, kaki, tali, dan tabuh (pemukul).
    const wood = Materials.wood();
    const darkWood = Materials.darkWood();
    const parts = new PartList();
    const topY = 2.25;
    for (const x of [-1.0, 1.0]) {
      parts.add(darkWood, place(box(0.32, 0.18, 1.0, 1), { x, y: 0.09 }));
      parts.add(wood, place(box(0.16, topY, 0.16, 1), { x, y: topY / 2 }));
      parts.add(darkWood, place(new THREE.ConeGeometry(0.16, 0.3, 4), { x, y: topY + 0.32, ry: Math.PI / 4 }));
    }
    parts.add(darkWood, place(box(2.5, 0.2, 0.2, 1), { y: topY + 0.08 }));
    parts.add(wood, place(box(2.1, 0.1, 0.12, 1), { y: 0.32 }));
    // dua tali dari palang ke tepi atas gong (ujung bawahnya masuk sedikit ke bibir gong)
    for (const x of [-0.32, 0.32]) {
      parts.add(darkWood, place(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 5), { x, y: topY - 0.29 }));
    }
    parts.add(wood, place(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), { x: 0.85, y: 0.5, z: 0.35, rz: 0.35 }));
    parts.add(darkWood, place(new THREE.SphereGeometry(0.09, 10, 8), { x: 0.7, y: 0.92, z: 0.35 }));
    this.group.add(parts.build({ name: 'Rancak' }));

    // Gong: pivot di tali (atas) supaya bisa berayun seperti bandul saat dipukul.
    this.pivot = new THREE.Group();
    this.pivot.name = 'Gong:Pivot';
    this.pivot.position.y = topY - 0.45;
    this.group.add(this.pivot);

    const lathe = new THREE.LatheGeometry(
      PROFILE.map(([r, y]) => new THREE.Vector2(r, y)),
      56,
    );
    lathe.rotateX(Math.PI / 2); // sumbu putar Y → Z, jadi muka gong menghadap +z

    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uColor: { value: new THREE.Color(PHONG_COLOR) },
      uKa: { value: 0 }, // ka, kd, ks, dan α diisi setPhong()
      uKd: { value: 0 },
      uKs: { value: 0 },
      uShininess: { value: 1 },
      uAmbientLight: { value: new THREE.Color(0.35, 0.35, 0.38) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
      uMoonColor: { value: new THREE.Color(0, 0, 0) },
      uPointPos: { value: [new THREE.Vector3(), new THREE.Vector3()] },
      uPointColor: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
      uPointRange: { value: 14 },
    };
    this.material = new THREE.ShaderMaterial({
      name: 'PhongShader',
      uniforms: this.uniforms,
      vertexShader: phongVertex,
      fragmentShader: phongFragment,
      side: THREE.DoubleSide,
      fog: true,
    });

    this.gong = new THREE.Mesh(lathe, this.material);
    this.gong.name = 'Gong:Perunggu';
    this.gong.position.y = -0.62;
    this.gong.castShadow = true;
    this.pivot.add(this.gong);

    this.swing = 0; // sudut ayun (rad)
    this.swingVel = 0;
    this.setPhong(PHONG_PRESETS['Perunggu (awal)']);
  }

  // Parameter model pencahayaan Phong: koefisien ambient, difus, spekular, dan eksponen kilau.
  setPhong({ ka, kd, ks, alpha, color }) {
    const u = this.uniforms;
    u.uKa.value = ka;
    u.uKd.value = kd;
    u.uKs.value = ks;
    u.uShininess.value = alpha;
    if (color) u.uColor.value.set(color);
  }

  // Shader Phong buatan sendiri tidak membaca lampu scene, jadi keadaan siang–malam dikirim lewat uniform:
  // I matahari dan bulan = warna × intensitas, ia = cahaya sekitar (hemisfer + ambient).
  setLighting(env) {
    const u = this.uniforms;
    u.uSunDir.value.copy(env.sunDir);
    u.uSunColor.value.copy(env.sunRadiance);
    u.uMoonDir.value.copy(env.moonDir);
    u.uMoonColor.value.copy(env.moonRadiance);
    u.uAmbientLight.value.copy(env.ambient);
  }

  strike(strength = 1) {
    this.swingVel -= 0.9 * strength;
    playGong(strength);
  }

  update(dt) {
    // Bandul teredam: θ'' = −k·θ − c·θ'
    const k = 18;
    const c = 1.6;
    this.swingVel += (-k * this.swing - c * this.swingVel) * dt;
    this.swing += this.swingVel * dt;
    this.pivot.rotation.x = this.swing;
  }
}
