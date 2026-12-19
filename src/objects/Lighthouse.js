import * as THREE from 'three';
import { Materials } from '../utils/Materials.js';
import { PartList, box, place } from '../utils/GeometryUtils.js';
import beamVertex from '../shaders/beam.vert?raw';
import beamFragment from '../shaders/beam.frag?raw';

// Mercusuar di ujung tanjung. Menara belang merah–putih, ruang lampu kaca,
// SpotLight yang berputar, dan kerucut sorot (shader aditif).
// Mercusuar menyala setelah misi 8 lentera selesai (atau lewat panel Cahaya).

const TOWER_H = 13;
const BASE_H = 1;
const LAMP_Y = BASE_H + TOWER_H + 0.25 + 0.8; // tengah ruang lampu
const BEAM_LENGTH = 70;

// Kerucut sorot dan materialnya dipakai bersama mercusuar di setiap pulau (selalu hanya ada satu mercusuar), jadi
// tidak dibuang saat Pulau Baru. Sorot tersembunyi selama mercusuar padam. Bila materialnya ikut dibuang, program
// shadernya hilang, dan saat mercusuar pertama kali menyala di pulau baru, GPU menyiapkan program serta pipeline
// Metal-nya di tengah perayaan: satu frame 81,5 ms (diukur di MacBook ini; frame biasa ±26 ms).
let sharedBeam = null;
function beamParts() {
  if (sharedBeam) return sharedBeam;
  const geometry = new THREE.ConeGeometry(Math.tan(0.2) * BEAM_LENGTH, BEAM_LENGTH, 28, 1, true);
  geometry.rotateX(-Math.PI / 2); // puncak kerucut ke −z, alas ke +z
  geometry.translate(0, 0, BEAM_LENGTH / 2); // puncak tepat di sumber cahaya
  geometry.userData.shared = true;
  const material = new THREE.ShaderMaterial({
    name: 'SorotShader',
    uniforms: {
      uColor: { value: new THREE.Color(0xfff0c0) },
      uIntensity: { value: 0 },
      uLength: { value: BEAM_LENGTH },
    },
    vertexShader: beamVertex,
    fragmentShader: beamFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  material.userData.shared = true;
  sharedBeam = { geometry, material };
  return sharedBeam;
}

// UV silinder diskalakan agar tekstur tidak meregang: u keliling, v tinggi.
function scaleUV(geometry, su, sv) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geometry;
}

export const LIGHTHOUSE_INFO = {
  title: 'Mercusuar',
  description:
    'Menara suar di ujung tanjung yang memandu perahu nelayan pulang. Lampunya menyala setelah kedelapan lentera desa dinyalakan.',
  technique:
    'Silinder bertingkat dengan tekstur belang (UV diskalakan). Cahaya SpotLight (sudut, penumbra, peluruhan) yang target-nya berputar bersama kerucut sorot ShaderMaterial berblending aditif. Kaca memakai material transparan.',
};

export class Lighthouse {
  constructor() {
    const parts = new PartList();
    const stone = Materials.stone();
    const stripes = Materials.lighthouse();
    const metal = Materials.darkMetal();
    const red = Materials.redMetal();
    const darkWood = Materials.darkWood();

    // Alas batu segi delapan dan menara
    // alas menjorok 1,5 m ke dalam tanah agar tidak melayang di tanah yang miring
    parts.add(stone, place(scaleUV(new THREE.CylinderGeometry(3.0, 3.3, BASE_H + 1.5, 8), 6, 1.2), { y: (BASE_H - 1.5) / 2 }));
    // Lima pasang belang: koordinat v dikali 5 sehingga tekstur (1 pasang) berulang 5 kali.
    parts.add(stripes, place(scaleUV(new THREE.CylinderGeometry(1.25, 2.1, TOWER_H, 28), 1, 5), { y: BASE_H + TOWER_H / 2 }));
    parts.add(darkWood, place(box(1.0, 1.9, 0.12, 1), { y: BASE_H + 0.95, z: 2.02, rx: -0.06 }));

    // Balkon, pagar, ruang lampu, dan atap kubah
    const galleryY = BASE_H + TOWER_H;
    parts.add(metal, place(new THREE.CylinderGeometry(1.95, 1.7, 0.25, 28), { y: galleryY + 0.12 }));
    parts.add(metal, place(new THREE.TorusGeometry(1.85, 0.04, 6, 36), { y: galleryY + 1.0, rx: Math.PI / 2 }));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      parts.add(metal, place(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 5), { x: Math.cos(a) * 1.85, y: galleryY + 0.62, z: Math.sin(a) * 1.85 }));
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      parts.add(metal, place(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 5), { x: Math.cos(a) * 1.05, y: LAMP_Y, z: Math.sin(a) * 1.05 }));
    }
    parts.add(red, place(new THREE.ConeGeometry(1.35, 1.1, 24), { y: LAMP_Y + 0.8 + 0.55 }));
    parts.add(red, place(new THREE.SphereGeometry(0.16, 12, 8), { y: LAMP_Y + 0.8 + 1.15 }));

    this.group = parts.build({ name: 'Mercusuar' });
    this.group.name = 'Mercusuar';
    this.group.userData.info = LIGHTHOUSE_INFO;
    this.group.userData.selectable = true;
    this.group.userData.collider = { type: 'circle', r: 3.4 };

    // Kaca (transparan, mesh terpisah karena digambar setelah objek padat)
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1.6, 20, 1, true), Materials.glass());
    glass.position.y = LAMP_Y;
    glass.name = 'Mercusuar:Kaca';
    this.group.add(glass);

    // Bola lampu: MeshBasicMaterial sendiri agar warnanya bisa diubah saat menyala.
    this.lampMaterial = new THREE.MeshBasicMaterial({ color: 0x3a3a30, toneMapped: false });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), this.lampMaterial);
    lamp.position.y = LAMP_Y;
    lamp.name = 'Mercusuar:Lampu';
    this.group.add(lamp);

    // Rotor: SpotLight, target-nya, dan kerucut sorot berputar bersama.
    this.rotor = new THREE.Group();
    this.rotor.name = 'Mercusuar:Rotor';
    this.rotor.position.y = LAMP_Y;
    this.group.add(this.rotor);

    this.spot = new THREE.SpotLight(0xfff2c4, 0, 260, 0.2, 0.55, 1.2);
    this.spot.name = 'Sorot Mercusuar';
    this.spot.target.position.set(0, -2.5, 40); // sedikit menunduk ke arah laut
    this.rotor.add(this.spot, this.spot.target);

    const beam = beamParts();
    this.beamUniforms = beam.material.uniforms;
    this.beamUniforms.uIntensity.value = 0; // sisa nilai dari mercusuar pulau sebelumnya
    this.beam = new THREE.Mesh(beam.geometry, beam.material);
    this.beam.name = 'Mercusuar:Sorot';
    this.beam.userData.noPick = true; // kerucut cahaya 70 m tidak ikut diklik dan tidak dihitung dalam tapak cincin
    this.beam.rotation.x = Math.atan2(2.5, 40); // sejajar dengan arah SpotLight
    this.beam.visible = false;
    this.rotor.add(this.beam);

    this.active = false;
    this.power = 0; // 0..1, transisi halus saat menyala/padam
    this.rotationSpeed = 0.6; // rad/detik
  }

  setActive(on) {
    this.active = on;
  }

  update(dt, ctx) {
    const target = this.active ? 1 : 0;
    this.power += (target - this.power) * (1 - Math.exp(-dt * 2.5));
    if (!ctx.paused) this.rotor.rotation.y += this.rotationSpeed * dt;
    const night = ctx.night ?? 1;
    this.spot.intensity = 380 * this.power; // selalu visible: jumlah lampu tetap, shader tidak dikompilasi ulang
    // Sisi depan dan belakang kerucut sama-sama dijumlahkan (aditif), jadi nilainya dijaga kecil.
    this.beamUniforms.uIntensity.value = this.power * (0.05 + 0.2 * night);
    this.beam.visible = this.power > 0.01;
    this.lampMaterial.color.setRGB(0.23 + 2.2 * this.power, 0.23 + 2.0 * this.power, 0.19 + 1.3 * this.power);
  }
}
