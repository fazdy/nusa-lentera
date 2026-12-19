import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Random } from '../utils/Random.js';
import { mainOnly } from '../core/Layers.js';
import vertexShader from '../shaders/fireflies.vert?raw';
import fragmentShader from '../shaders/fireflies.frag?raw';

// Kunang-kunang di malam hari (bonus Particle System): 200 titik dengan blending aditif dalam satu draw call.
//
// CPU hanya menentukan tempat tinggalnya sekali per pulau; gerak dan kedipnya dihitung vertex shader
// (shaders/fireflies.vert). Dua pertiga berkelompok di pohon dan semak, sisanya di sepanjang jalan setapak.
// Satu kelompok memakai laju dan fase kedip yang hampir sama, meniru kunang-kunang Asia Tenggara (Pteroptyx)
// yang berkedip serempak di satu pohon.
//
// Tempatnya dibangkitkan dari seed pulau, jadi pulau yang sama selalu punya kunang-kunang yang sama.

const GROUPED = 2 / 3; // bagian yang berkelompok di pohon dan semak
const GROUP_SIZE = 7;
const MIN_GROUND = 0.5; // m di atas permukaan laut: tidak ada kunang-kunang di pasir basah

export class Fireflies {
  constructor() {
    const n = CONFIG.particles.fireflies;
    this.count = n;
    this.amount = 0; // 0..1: malam dan tidak hujan
    this.groups = []; // pusat kelompok { x, y, z }, dipakai peragaan bonus untuk mengarahkan kamera

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    geometry.setAttribute('aBlink', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.uniforms = {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uScale: { value: 600 },
      uFogDensity: { value: 0.0026 },
      uKeeper: { value: new THREE.Vector3(0, -100, 0) },
    };
    this.points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        name: 'KunangKunangShader',
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false, // sumber cahaya: warnanya tidak diredupkan tone mapping
      }),
    );
    this.points.name = 'Kunang-Kunang';
    this.points.frustumCulled = false; // posisi akhirnya dihitung di GPU
    this.points.renderOrder = 4;
    this.points.visible = false;
    mainOnly(this.points);
  }

  // Menentukan tempat tinggal di pulau baru: ditolak bila terlalu dekat ke air atau di dalam bangunan.
  setIsland(island) {
    const rng = new Random(Math.imul(island.seed, 1597334677) >>> 0);
    const { terrain } = island;
    const { position, aSeed, aBlink } = this.points.geometry.attributes;
    const blocked = (x, z) =>
      terrain.heightAt(x, z) < MIN_GROUND ||
      island.exclusions.some((e) => !e.open && (x - e.x) ** 2 + (z - e.z) ** 2 < (e.r - 0.8) ** 2);

    let i = 0;
    const add = (x, z, height, rate, phase) => {
      position.setXYZ(i, x, terrain.heightAt(x, z) + height, z);
      aSeed.setXYZW(i, rng.float(), rng.float(), rng.float(), rng.range(0.4, 0.9));
      aBlink.setXY(i, rate, phase);
      i++;
    };

    // 1) Kelompok di pohon dan semak.
    this.groups = [];
    const homes = island.greenery.filter((p) => !blocked(p.x, p.z));
    const grouped = Math.round(this.count * GROUPED);
    while (i < grouped && homes.length) {
      const [home] = homes.splice(Math.floor(rng.float() * homes.length), 1);
      const rate = rng.range(0.3, 0.42);
      const phase = rng.float();
      this.groups.push({ x: home.x, y: home.y, z: home.z });
      for (let k = 0; k < GROUP_SIZE && i < grouped; k++) {
        const a = rng.range(0, Math.PI * 2);
        const r = rng.range(0.9, 2.6);
        add(home.x + Math.cos(a) * r, home.z + Math.sin(a) * r, rng.range(0.8, 2.6), rate, phase + rng.range(-0.05, 0.05));
      }
    }

    // 2) Sendiri-sendiri di kanan-kiri jalan setapak.
    const paths = Object.values(terrain.paths);
    for (let attempt = 0; i < this.count && attempt < this.count * 40; attempt++) {
      const p = rng.pick(rng.pick(paths));
      const x = p.x + rng.range(-6, 6);
      const z = p.y + rng.range(-6, 6);
      if (!blocked(x, z)) add(x, z, rng.range(0.7, 2.2), rng.range(0.26, 0.5), rng.float());
    }
    this.points.geometry.setDrawRange(0, i);
    for (const attribute of [position, aSeed, aBlink]) attribute.needsUpdate = true;
  }

  setViewport(heightPx, fovDeg) {
    this.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
  }

  // amount: 0..1; keeper: posisi Penjaga (kaki); fogDensity: kerapatan kabut scene.
  update(dt, amount, keeper, fogDensity) {
    this.amount = amount;
    this.points.visible = amount > 0.01;
    if (!this.points.visible) return;
    const u = this.uniforms;
    u.uTime.value += dt;
    u.uAmount.value = amount;
    u.uFogDensity.value = fogDensity;
    u.uKeeper.value.set(keeper.x, keeper.y + 1.1, keeper.z);
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
