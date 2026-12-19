import * as THREE from 'three';
import { Materials } from '../utils/Materials.js';
import { merge, paint, place } from '../utils/GeometryUtils.js';
import { glowTexture } from '../utils/Textures.js';

// Lentera bambu (obor pelita). Tiang, ruas bambu, kurungan, dan pelita tanah liat digabung
// menjadi satu mesh berwarna vertex (material Phong). Saat menyala: api (MeshBasicMaterial),
// pendar (Sprite aditif), dan PointLight yang berkedip; lampu membesar sesaat (animasi skala).

const POST_H = 2.1;
const BAMBOO = 0xa39a52;
const NODE = 0x6f6a32;
const DARK = 0x3d2a1c;
const CLAY = 0x9a5a36;

let sharedPostGeometry = null;
let sharedFlameGeometry = null;
let sharedGlowMaterial = null;
let sharedHitGeometry = null;
let sharedHitMaterial = null;

// Geometri tiang dipakai bersama oleh satu InstancedMesh untuk kedelapan lentera (lihat Island).
export function postGeometry() {
  if (sharedPostGeometry) return sharedPostGeometry;
  const parts = [];
  parts.push(paint(place(new THREE.CylinderGeometry(0.24, 0.3, 0.16, 7), { y: 0.08 }), 0x7d776d)); // alas batu
  parts.push(paint(place(new THREE.CylinderGeometry(0.06, 0.07, POST_H, 8), { y: POST_H / 2 }), BAMBOO));
  for (let i = 1; i <= 4; i++) {
    parts.push(paint(place(new THREE.CylinderGeometry(0.075, 0.075, 0.035, 8), { y: (POST_H / 5) * i }), NODE)); // ruas
  }
  // kurungan: alas, 4 bilah tegak, dan tudung
  parts.push(paint(place(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 8), { y: POST_H + 0.02 }), DARK));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    parts.push(paint(place(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 4), { x: Math.cos(a) * 0.17, y: POST_H + 0.24, z: Math.sin(a) * 0.17 }), DARK));
  }
  parts.push(paint(place(new THREE.ConeGeometry(0.27, 0.2, 8), { y: POST_H + 0.5 }), DARK)); // ujung bilah masuk ke tudung
  parts.push(paint(place(new THREE.SphereGeometry(0.035, 6, 4), { y: POST_H + 0.63 }), DARK));
  // pelita tanah liat tempat sumbu
  parts.push(paint(place(new THREE.CylinderGeometry(0.09, 0.06, 0.08, 10), { y: POST_H + 0.08 }), CLAY));
  sharedPostGeometry = merge(parts);
  sharedPostGeometry.userData.shared = true; // dipakai bersama 8 lentera, tidak dibuang saat Pulau Baru
  return sharedPostGeometry;
}

function flameGeometry() {
  if (sharedFlameGeometry) return sharedFlameGeometry;
  // api berbentuk tetes: bola yang dipanjangkan ke atas
  const g = new THREE.SphereGeometry(0.06, 10, 8);
  g.scale(1, 2.1, 1);
  g.translate(0, 0.1, 0);
  g.userData.shared = true;
  sharedFlameGeometry = g;
  return g;
}

function glowMaterial() {
  if (sharedGlowMaterial) return sharedGlowMaterial;
  sharedGlowMaterial = new THREE.SpriteMaterial({
    map: glowTexture(),
    color: 0xffa64d,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  sharedGlowMaterial.userData.shared = true;
  return sharedGlowMaterial;
}

export const LANTERN_INFO = {
  title: 'Lentera Bambu',
  description:
    'Pelita tanah liat di atas tiang bambu yang menerangi jalan desa. Penjaga Lentera menyalakannya menjelang malam (tombol E di Mode Penjaga).',
  technique:
    'PointLight (jarak dan peluruhan) dengan kedip dari jumlah sinus. Lampu diambil dari kolam lampu (light pool) agar jumlah lampu tetap. Api memakai MeshBasicMaterial, pendar memakai Sprite blending aditif. Delapan tiang (Phong, warna vertex) digambar sekaligus dengan satu InstancedMesh. Lampu membesar saat menyala (animasi skala).',
};

// Kotak sentuh tak terlihat untuk klik. Raycaster tetap mengenai mesh dengan visible = false,
// sedangkan renderer melewatinya (tanpa draw call).
function hitbox() {
  if (!sharedHitGeometry) {
    sharedHitGeometry = new THREE.CylinderGeometry(0.32, 0.32, POST_H + 0.7, 8);
    sharedHitGeometry.translate(0, (POST_H + 0.7) / 2, 0);
    sharedHitGeometry.userData.shared = true;
    sharedHitMaterial = new THREE.MeshBasicMaterial();
    sharedHitMaterial.userData.shared = true;
  }
  const mesh = new THREE.Mesh(sharedHitGeometry, sharedHitMaterial);
  mesh.name = 'Lentera:Hitbox';
  mesh.visible = false;
  return mesh;
}

export class Lantern {
  constructor(index) {
    this.index = index;
    this.group = new THREE.Group();
    this.group.name = `Lentera ${index + 1}`;
    this.group.userData.info = LANTERN_INFO;
    this.group.userData.selectable = true;
    this.group.userData.collider = { type: 'circle', r: 0.4 };

    // Tiang digambar oleh InstancedMesh bersama (Island.lanternPosts) yang matriksnya
    // disalin dari Group ini, jadi tiang ikut bergerak saat lentera ditransformasi.
    this.group.add(hitbox());

    // Bagian lampu yang membesar saat menyala; pivot di pelita.
    this.lamp = new THREE.Group();
    this.lamp.name = 'Lentera:Lampu';
    this.lamp.position.y = POST_H + 0.1;
    this.group.add(this.lamp);

    this.flame = new THREE.Mesh(flameGeometry(), Materials.flame());
    this.flame.name = 'Lentera:Api';
    this.flame.visible = false;
    this.lamp.add(this.flame);

    this.glow = new THREE.Sprite(glowMaterial());
    this.glow.name = 'Lentera:Pendar';
    this.glow.position.y = 0.12;
    this.glow.visible = false;
    this.lamp.add(this.glow);

    // Sumber cahaya lentera. PointLight-nya dipinjam dari LightPool (lihat fx/LightPool.js):
    // jumlah lampu di scene tetap, jadi menyalakan lentera tidak memicu kompilasi ulang shader.
    this.lightSource = {
      position: new THREE.Vector3(),
      color: new THREE.Color(0xffa040),
      intensity: 0,
      distance: 14,
    };

    this.lit = false;
    this.amount = 0; // 0..1 tingkat nyala
    this.pop = 0; // denyut skala sesaat setelah dinyalakan
    this.phase = index * 12.9898;
  }

  get worldLampPosition() {
    return this.lamp.getWorldPosition(new THREE.Vector3());
  }

  ignite() {
    if (this.lit) return false;
    this.lit = true;
    this.pop = 1;
    return true;
  }

  extinguish() {
    this.lit = false;
    this.pop = 0;
  }

  update(dt, ctx) {
    const target = this.lit ? 1 : 0;
    this.amount += (target - this.amount) * (1 - Math.exp(-dt * 4));
    this.pop = Math.max(0, this.pop - dt * 1.6);

    const t = ctx.time + this.phase;
    // Kedip: jumlah beberapa sinus berfrekuensi tak sebanding, mirip noise 1D.
    const flicker = 0.82 + 0.1 * Math.sin(t * 7.3) + 0.06 * Math.sin(t * 13.7 + 1.3) + 0.04 * Math.sin(t * 23.1);
    const on = this.amount > 0.01;

    // Skala lampu: 1 → membesar ±35% saat baru menyala lalu kembali (ease-out).
    const s = 1 + 0.35 * Math.sin(this.pop * Math.PI) * this.pop;
    this.lamp.scale.setScalar(s);

    this.flame.visible = on;
    this.glow.visible = on;
    this.flame.scale.set(this.amount, this.amount * (0.85 + 0.3 * flicker), this.amount);
    const glowSize = (0.9 + 0.5 * (ctx.night ?? 1)) * this.amount * (0.92 + 0.12 * flicker);
    this.glow.scale.setScalar(glowSize);
    this.lamp.getWorldPosition(this.lightSource.position);
    this.lightSource.position.y += 0.15;
    this.lightSource.intensity = 12 * this.amount * flicker;
  }
}
