import * as THREE from 'three';
import { Materials } from '../utils/Materials.js';
import { PartList, box, place, merge } from '../utils/GeometryUtils.js';

// Kincir angin di puncak bukit. Contoh scene graph bertingkat:
//   Kincir → Menara → Kepala (rotasi Y menghadap angin) → Poros (rotasi Z, berputar) → 4 Bilah
// Matriks dunia sebuah bilah = M_kincir · M_menara · M_kepala · M_poros · M_bilah,
// sama dengan urutan komposisi transformasi p′ = A·B·C·p di Lecture 4.

const TOWER_H = 7;

function scaleUV(geometry, su, sv) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geometry;
}

export const WINDMILL_INFO = {
  title: 'Kincir Angin',
  description:
    'Kincir angin kayu di puncak bukit, dipakai warga untuk menggiling hasil panen. Kepalanya selalu menghadap arah angin.',
  technique:
    'Scene graph bertingkat: Kincir → Menara → Kepala (rotasi Y) → Poros (rotasi Z) → Bilah. Matriks dunia bilah = M_kincir·M_menara·M_kepala·M_poros·M_bilah. Kecepatan putar mengikuti angin dan cuaca.',
};

export class Windmill {
  constructor() {
    const wood = Materials.wood();
    const darkWood = Materials.darkWood();
    const stone = Materials.stone();
    const roof = Materials.roof();
    const cloth = Materials.cloth();

    this.group = new THREE.Group();
    this.group.name = 'Kincir Angin';
    this.group.userData.info = WINDMILL_INFO;
    this.group.userData.selectable = true;
    this.group.userData.collider = { type: 'circle', r: 2.3 };

    // Menara: limas terpancung segi empat (silinder 4 segmen diputar 45°) di atas pondasi batu.
    const towerParts = new PartList();
    towerParts.add(stone, place(scaleUV(new THREE.CylinderGeometry(2.0, 2.2, 1.5, 8), 5, 0.6), { y: -0.25 })); // menjorok ke tanah
    towerParts.add(wood, place(scaleUV(new THREE.CylinderGeometry(0.85, 1.6, TOWER_H, 4), 3, 3), { y: 0.5 + TOWER_H / 2, ry: Math.PI / 4 }));
    towerParts.add(darkWood, place(box(0.8, 1.5, 0.1, 1), { y: 1.25, z: 1.18, rx: -0.1 }));
    this.tower = towerParts.build({ name: 'Menara' });
    this.tower.name = 'Menara';
    this.group.add(this.tower);

    // Kepala: badan kayu dengan atap pelana (prisma segitiga) — berotasi pada sumbu Y.
    this.head = new THREE.Group();
    this.head.name = 'Kepala';
    this.head.position.y = 0.5 + TOWER_H;
    const headParts = new PartList();
    headParts.add(wood, place(box(1.5, 1.2, 2.0, 1), { y: 0.6 }));
    const gable = new THREE.CylinderGeometry(1.05, 1.05, 2.3, 3, 1, false, Math.PI); // satu sudut prisma menghadap ke atas
    gable.rotateX(Math.PI / 2);
    scaleUV(gable, 2, 1.4);
    headParts.add(roof, place(gable, { y: 1.45 }));
    this.head.add(headParts.build({ name: 'Kepala' }));
    this.tower.add(this.head);

    // Poros: berputar pada sumbu Z (menghadap +z dari kepala).
    this.axle = new THREE.Group();
    this.axle.name = 'Poros';
    this.axle.position.set(0, 0.75, 1.15);
    const axleParts = new PartList();
    axleParts.add(darkWood, place(new THREE.CylinderGeometry(0.12, 0.12, 0.6, 10), { rx: Math.PI / 2 }));
    axleParts.add(darkWood, place(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 10), { z: 0.3, rx: Math.PI / 2 }));
    this.axle.add(axleParts.build({ name: 'Poros' }));
    this.head.add(this.axle);

    // Empat bilah: rangka kayu dan layar kain, masing-masing digabung jadi satu mesh.
    const spars = [];
    const sails = [];
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const along = new THREE.Vector2(Math.sin(a), Math.cos(a));
      const side = new THREE.Vector2(Math.cos(a), -Math.sin(a));
      spars.push(place(box(0.16, 4.4, 0.1, 1), { x: along.x * 2.3, y: along.y * 2.3, z: 0.35, rz: -a }));
      const sail = new THREE.PlaneGeometry(1.0, 3.6);
      const c = along.clone().multiplyScalar(2.65).addScaledVector(side, 0.58);
      sails.push(place(sail, { x: c.x, y: c.y, z: 0.32, rz: -a }));
    }
    this.blades = new THREE.Group();
    this.blades.name = 'Bilah';
    const sparMesh = new THREE.Mesh(merge(spars), wood);
    const sailMesh = new THREE.Mesh(merge(sails), cloth);
    for (const m of [sparMesh, sailMesh]) {
      m.castShadow = true;
      m.receiveShadow = true;
      this.blades.add(m);
    }
    this.axle.add(this.blades);

    this.speed = 1.2; // rad/detik, diatur angin dan panel GUI
    this.windAngle = 0; // arah datang angin (rad)
    this.time = 0;
  }

  update(dt, ctx) {
    if (ctx.paused) return;
    this.time += dt;
    const wind = ctx.wind ?? 1;
    this.axle.rotation.z -= this.speed * wind * dt; // bilah berputar pada sumbu Z poros
    // Kepala perlahan menyesuaikan arah angin (osilasi kecil di sekitar arah angin).
    this.head.rotation.y = this.windAngle + Math.sin(this.time * 0.15) * 0.25;
  }
}
