import * as THREE from 'three';

// Kolam lampu (light pool): sejumlah tetap PointLight yang dipinjamkan ke sumber cahaya
// terdekat (lentera dan obor). Alasannya:
//  1. three.js menghitung SEMUA lampu yang terlihat di setiap piksel, termasuk yang intensitasnya 0.
//  2. Mengubah jumlah lampu yang terlihat memaksa semua material dikompilasi ulang
//     (di ANGLE Metal ±0,5 detik per program; layar akan membeku beberapa detik).
// Jadi jumlah lampu dibuat tetap (POOL_SIZE) dan hanya posisi serta intensitasnya yang berubah.
// Sumber yang paling dekat dengan titik fokus kamera mendapat lampu; perpindahan dihaluskan
// dengan bobot yang naik-turun perlahan dan slot yang "lengket" agar lampu tidak meloncat.

export const POOL_SIZE = 5;
const MAX_ACTIVE = 4; // satu slot cadangan untuk sumber yang sedang memudar

export class LightPool {
  constructor(parent) {
    this.lights = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      const light = new THREE.PointLight(0xffa040, 0, 14, 2);
      light.name = `Lampu Lokal ${i + 1}`;
      parent.add(light);
      this.lights.push(light);
    }
    this.enabled = true; // sakelar panel: false → semua lampu lokal berintensitas 0
    this.weights = new Map(); // sumber → bobot halus 0..1
    this.slots = new Array(POOL_SIZE).fill(null); // slot → sumber
  }

  // sources: [{ position: Vector3, color: Color, intensity, distance }]; objek sumber dipakai sebagai kunci.
  update(dt, sources, focus) {
    const lit = sources.filter((s) => s.intensity > 0.001);
    lit.sort((a, b) => a.position.distanceToSquared(focus) - b.position.distanceToSquared(focus));
    const wanted = new Set(lit.slice(0, MAX_ACTIVE));

    const k = 1 - Math.exp(-dt * 3);
    for (const s of sources) {
      const w = this.weights.get(s) ?? 0;
      this.weights.set(s, w + ((wanted.has(s) ? 1 : 0) - w) * k);
    }

    // Lepas slot yang sumbernya sudah padam atau hilang; beri slot kosong ke sumber baru.
    for (let i = 0; i < POOL_SIZE; i++) {
      const s = this.slots[i];
      if (s && (!sources.includes(s) || (this.weights.get(s) ?? 0) < 0.005)) this.slots[i] = null;
    }
    for (const s of wanted) {
      if (this.slots.includes(s)) continue;
      const free = this.slots.indexOf(null);
      if (free >= 0) this.slots[free] = s;
    }

    this.lights.forEach((light, i) => {
      const s = this.slots[i];
      if (!s) {
        light.intensity = 0;
        return;
      }
      light.position.copy(s.position);
      light.color.copy(s.color);
      light.distance = s.distance;
      light.intensity = this.enabled ? s.intensity * (this.weights.get(s) ?? 0) : 0;
    });
  }

  // Dua lampu terdekat ke suatu titik (untuk shader Phong gong yang tidak membaca lampu scene).
  nearest(point, count = 2) {
    return this.lights
      .filter((l) => l.intensity > 0.001)
      .sort((a, b) => a.position.distanceToSquared(point) - b.position.distanceToSquared(point))
      .slice(0, count);
  }

  reset() {
    this.weights.clear();
    this.slots.fill(null);
    for (const light of this.lights) light.intensity = 0;
  }
}
