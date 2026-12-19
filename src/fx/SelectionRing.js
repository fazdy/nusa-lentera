import * as THREE from 'three';

// Cincin sorotan di sekeliling objek terpilih, "ditempel" ke permukaan: setiap vertex cincin diberi
// ketinggian tanah (atau permukaan laut yang bergelombang) tepat di bawahnya, jadi cincin mengikuti
// lereng dan tidak tenggelam di sisi atas bukit. Empat baris vertex membentuk tiga pita berwarna
// vertex RGBA: tepi dalam transparan → pita emas terang → garis tepi gelap tipis. Garis gelap membuat
// cincin tetap terbaca di atas pasir yang terang.

const SEGMENTS = 72;
const LIFT = 0.06; // jarak di atas permukaan (m), dibantu polygonOffset agar tidak berkedip (z-fighting)
const GOLD = new THREE.Color('#ffb52e'); // hex sRGB → linear (ColorManagement)
const RIM = new THREE.Color('#2a1a05');
// Baris vertex dari dalam ke luar: warna, alpha, dan posisi radial (lihat update).
const ROWS = [
  { color: GOLD, alpha: 0 },
  { color: GOLD, alpha: 0.9 },
  { color: GOLD, alpha: 1 },
  { color: RIM, alpha: 0.6 },
];

export class SelectionRing {
  constructor() {
    const rows = ROWS.length;
    const count = rows * SEGMENTS;
    this.positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 4);
    for (let r = 0; r < rows; r++) {
      for (let s = 0; s < SEGMENTS; s++) {
        const i = (r * SEGMENTS + s) * 4;
        colors[i] = ROWS[r].color.r;
        colors[i + 1] = ROWS[r].color.g;
        colors[i + 2] = ROWS[r].color.b;
        colors[i + 3] = ROWS[r].alpha;
      }
    }
    // Pita segiempat di antara baris yang berurutan, dua segitiga per segmen; cincin tertutup.
    const index = [];
    for (let r = 0; r < rows - 1; r++) {
      for (let s = 0; s < SEGMENTS; s++) {
        const a = r * SEGMENTS + s;
        const b = r * SEGMENTS + ((s + 1) % SEGMENTS);
        const c = a + SEGMENTS;
        const d = b + SEGMENTS;
        index.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4)); // 4 komponen → alpha per vertex
    geometry.setIndex(index);

    this.material = new THREE.MeshBasicMaterial({
      name: 'CincinPilihan',
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'Cincin Pilihan';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3; // setelah laut yang transparan
    this.mesh.visible = false;
    this.time = 0;
  }

  show() {
    this.mesh.visible = true;
    this.time = 0;
  }

  hide() {
    this.mesh.visible = false;
  }

  // cx, cz: pusat (m); radius: jari-jari luar (m). surface(x, z): tinggi permukaan di bawah cincin.
  update(dt, cx, cz, radius, surface) {
    if (!this.mesh.visible) return;
    this.time += dt;
    const width = THREE.MathUtils.clamp(radius * 0.3, 0.3, 1.0);
    const edge = THREE.MathUtils.clamp(radius * 0.025, 0.05, 0.14); // tebal pita emas dan garis gelap
    const radii = [radius - width, radius - 2 * edge, radius - edge, radius];
    const P = this.positions;
    for (let r = 0; r < ROWS.length; r++) {
      for (let s = 0; s < SEGMENTS; s++) {
        const a = (s / SEGMENTS) * Math.PI * 2;
        const x = cx + Math.cos(a) * radii[r];
        const z = cz + Math.sin(a) * radii[r];
        const i = (r * SEGMENTS + s) * 3;
        P[i] = x;
        P[i + 1] = surface(x, z) + LIFT;
        P[i + 2] = z;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    // Berdenyut pelan agar terlihat "hidup" tanpa mengganggu.
    this.material.opacity = 0.72 + 0.28 * Math.sin(this.time * 4);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
