import * as THREE from 'three';

// Awan: gugusan bola pipih (puff) yang digambar dengan satu InstancedMesh.
// Setiap frame, pusat awan digeser searah angin (translasi) dan matriks setiap puff
// disusun ulang: M = T(pusat + offset) · S(skala). Awan yang keluar batas muncul lagi di sisi seberang.

const FIELD = 300; // setengah lebar area awan (m)

export class Clouds {
  constructor(rng, count = 16) {
    this.clouds = [];
    let total = 0;
    for (let k = 0; k < count; k++) {
      const puffs = [];
      const n = rng.int(6, 9);
      const length = rng.range(22, 38);
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : i / (n - 1);
        const r = rng.range(6, 9.5) * (1 - 0.35 * Math.abs(t - 0.5) * 2); // tengah lebih besar
        puffs.push({
          offset: new THREE.Vector3((t - 0.5) * length, r * 0.25 + rng.range(-0.8, 1.6), rng.range(-5, 5)),
          scale: new THREE.Vector3(r * rng.range(1.0, 1.3), r * 0.55, r * rng.range(0.8, 1.1)),
        });
      }
      this.clouds.push({
        center: new THREE.Vector3(rng.range(-FIELD, FIELD), rng.range(70, 95), rng.range(-FIELD, FIELD)),
        yaw: rng.range(0, Math.PI * 2),
        speed: rng.range(1.5, 3.0),
        puffs,
      });
      total += n;
    }

    const geometry = new THREE.SphereGeometry(1, 14, 10);
    this.material = new THREE.MeshLambertMaterial({
      name: 'Awan',
      color: 0xffffff,
      emissive: 0x9aa6b8,
      emissiveIntensity: 0.35,
    });
    this.mesh = new THREE.InstancedMesh(geometry, this.material, total);
    this.mesh.name = 'Awan';
    this.mesh.frustumCulled = false; // posisi berubah tiap frame
    this.windDir = new THREE.Vector2(1, 0);
    this.updateMatrices();
  }

  updateMatrices() {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    // Di dekat batas area awan mengecil sampai hilang, jadi perpindahan ke sisi seberang tidak terlihat.
    const edge = (v) => THREE.MathUtils.clamp((FIELD - Math.abs(v)) / 50, 0, 1);
    let i = 0;
    for (const cloud of this.clouds) {
      q.setFromAxisAngle(up, cloud.yaw);
      const fade = Math.min(edge(cloud.center.x), edge(cloud.center.z));
      for (const puff of cloud.puffs) {
        p.copy(puff.offset).multiplyScalar(fade).applyQuaternion(q).add(cloud.center);
        m.compose(p, q, s.copy(puff.scale).multiplyScalar(Math.max(fade, 0.001)));
        this.mesh.setMatrixAt(i++, m);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  // Awan memantulkan warna langit di sekitarnya: emissive mengikuti warna horizon,
  // jadi awan jingga saat senja dan gelap kebiruan saat malam.
  setLighting(env) {
    this.material.emissive.copy(env.horizon);
    this.material.emissiveIntensity = 0.3;
    this.material.color.setScalar(1 - 0.45 * env.overcast); // awan hujan lebih gelap
  }

  update(dt, ctx) {
    if (ctx.paused) return;
    const wind = ctx.wind ?? 1;
    for (const cloud of this.clouds) {
      cloud.center.x += this.windDir.x * cloud.speed * wind * dt;
      cloud.center.z += this.windDir.y * cloud.speed * wind * dt;
      // batas berulang (wrap-around) pada kedua sumbu
      if (cloud.center.x > FIELD) cloud.center.x -= 2 * FIELD;
      if (cloud.center.x < -FIELD) cloud.center.x += 2 * FIELD;
      if (cloud.center.z > FIELD) cloud.center.z -= 2 * FIELD;
      if (cloud.center.z < -FIELD) cloud.center.z += 2 * FIELD;
    }
    this.updateMatrices();
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}
