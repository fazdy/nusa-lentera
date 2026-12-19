import * as THREE from 'three';

// Burung camar: badan, ekor, dan dua sayap segitiga dalam satu BufferGeometry (+z = depan).
// Atribut aWing (0 di badan, 1 di ujung sayap) dipakai vertex shader untuk mengepakkan sayap:
//   y += sin(ω·t + fase) · aWing² · amplitudo
// Fase tiap burung disimpan di InstancedBufferAttribute aPhase sehingga kepakannya tidak seragam.

const WHITE = 0xf3f4f2;
const GREY = 0xaeb6bf;
const BLACK = 0x2b2b2b;
const BEAK = 0xe0a030;
const SPAN = 0.68;

function createBirdGeometry() {
  const positions = [];
  const colors = [];
  const wing = [];
  const c = new THREE.Color();
  const tri = (a, b, d, color, w = [0, 0, 0]) => {
    positions.push(...a, ...b, ...d);
    for (let k = 0; k < 3; k++) {
      c.set(Array.isArray(color) ? color[k] : color);
      colors.push(c.r, c.g, c.b);
    }
    wing.push(...w);
  };

  // Badan: oktahedron memanjang (moncong, ekor, dan cincin atas–kanan–bawah–kiri)
  const nose = [0, 0, 0.26];
  const tail = [0, 0.02, -0.2];
  const ring = [
    [0, 0.065, 0.02],
    [0.06, 0, 0.02],
    [0, -0.05, 0.02],
    [-0.06, 0, 0.02],
  ];
  for (let i = 0; i < 4; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % 4];
    tri(nose, b, a, [BEAK, WHITE, WHITE]);
    tri(tail, a, b, WHITE);
  }
  // Ekor kipas
  tri([0, 0.02, -0.16], [0.09, 0.02, -0.33], [-0.09, 0.02, -0.33], WHITE);

  // Sayap kiri dan kanan: panel dalam (segi empat) dan panel luar (segitiga) dengan ujung hitam
  for (const s of [-1, 1]) {
    const rootF = [0.05 * s, 0.015, 0.09];
    const rootB = [0.05 * s, 0.015, -0.08];
    const elbowF = [0.34 * s, 0.03, 0.07];
    const elbowB = [0.34 * s, 0.03, -0.13];
    const tip = [SPAN * s, 0.0, -0.12];
    const wr = 0.05 / SPAN;
    const we = 0.34 / SPAN;
    tri(rootF, elbowF, rootB, GREY, [wr, we, wr]);
    tri(rootB, elbowF, elbowB, GREY, [wr, we, we]);
    tri(elbowF, tip, elbowB, [GREY, BLACK, GREY], [we, 1, we]);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
  g.computeVertexNormals();
  return g;
}

export const BIRD_INFO = {
  title: 'Burung Camar',
  description: 'Camar yang terbang berputar di atas pulau.',
  technique:
    'InstancedMesh; kepakan sayap dihitung di vertex shader dari atribut aWing dan fase per instance. Lintasan melingkar dengan kemiringan (bank) ke arah belokan.',
};

export class Birds {
  constructor(rng, count = 9) {
    const geometry = createBirdGeometry();
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) phases[i] = rng.range(0, Math.PI * 2);
    geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

    this.uniforms = { uTime: { value: 0 } };
    this.material = new THREE.MeshLambertMaterial({ name: 'Camar', vertexColors: true, side: THREE.DoubleSide });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aWing;\nattribute float aPhase;\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
// kepakan dengan selingan meluncur: amplitudo naik-turun perlahan
float glide = 0.35 + 0.65 * smoothstep(-0.3, 0.6, sin(uTime * 0.35 + aPhase * 2.3));
float flap = sin(uTime * 7.5 + aPhase) * glide;
transformed.y += flap * aWing * aWing * 0.42 + aWing * 0.04;
transformed.x *= 1.0 - 0.1 * abs(flap) * aWing;`,
        );
    };

    this.mesh = new THREE.InstancedMesh(geometry, this.material, count);
    this.mesh.name = 'Burung Camar';
    this.mesh.frustumCulled = false;
    this.mesh.userData.info = BIRD_INFO;
    this.mesh.userData.dynamicBounds = true; // matriks instance berubah tiap frame: bola pembatas dihitung ulang saat diklik

    this.birds = [];
    for (let i = 0; i < count; i++) {
      const radius = rng.range(14, 32);
      const speed = rng.range(6.5, 9.5); // m/s
      this.birds.push({
        cx: rng.range(-35, 35),
        cz: rng.range(-35, 35),
        radius,
        height: rng.range(22, 38),
        omega: (speed / radius) * rng.sign(),
        angle: rng.range(0, Math.PI * 2),
        bob: rng.range(0, Math.PI * 2),
        scale: rng.range(1.4, 1.9), // sedikit dibesarkan agar terlihat dari darat
      });
    }
    this.time = 0;
    this.update(0, { paused: false });
  }

  update(dt, ctx) {
    if (!ctx.paused) this.time += dt;
    this.uniforms.uTime.value = this.time;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    this.birds.forEach((b, i) => {
      if (!ctx.paused) b.angle += b.omega * dt;
      const ca = Math.cos(b.angle);
      const sa = Math.sin(b.angle);
      p.set(b.cx + b.radius * ca, b.height + Math.sin(this.time * 0.5 + b.bob) * 1.5, b.cz + b.radius * sa);
      // arah terbang = turunan posisi terhadap waktu (tangen lingkaran)
      const vx = -sa * b.omega;
      const vz = ca * b.omega;
      const yaw = Math.atan2(vx, vz);
      // Pusat lingkaran berada di sisi +x lokal bila omega < 0. Sayap di sisi pusat diturunkan (bank).
      const bank = 0.35 * Math.sign(b.omega);
      e.set(0, yaw, bank, 'YXZ');
      q.setFromEuler(e);
      m.compose(p, q, s.setScalar(b.scale));
      this.mesh.setMatrixAt(i, m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}
