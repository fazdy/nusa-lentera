// Denyut skala singkat untuk objek yang baru dipilih (transformasi skala sebagai umpan balik):
//   s(t) = 1 + A · sin(2π · f · t) · e^(−t/τ)
// Objek membesar dan mengecil tiga kali dengan simpangan yang meluruh, lalu kembali ke skala semula.
// Skala asli disimpan dulu, jadi skala hasil gizmo (Tahap 8) tidak ikut berubah.
// Denyut memakai waktu nyata (bukan waktu animasi dunia), sehingga tetap terlihat saat dunia dijeda.

const AMPLITUDE = 0.08; // simpangan awal 8 %
const FREQUENCY = 2.4; // denyut per detik
const DECAY = 0.4; // konstanta peluruhan τ (detik)
const DURATION = 1.25; // setelah ini simpangan < 0,4 % dan denyut dihentikan

export class SelectionPulse {
  constructor() {
    this.target = null;
    this.baseScale = null;
    this.t = 0;
  }

  start(object) {
    this.stop();
    this.target = object;
    this.baseScale = object.scale.clone();
    this.t = 0;
  }

  // Mengembalikan skala asli (dipanggil juga sebelum gizmo skala mulai diseret).
  stop() {
    if (this.target) this.target.scale.copy(this.baseScale);
    this.target = null;
  }

  get active() {
    return this.target !== null;
  }

  update(dt) {
    if (!this.target) return;
    this.t += dt;
    if (this.t >= DURATION) {
      this.stop();
      return;
    }
    const s = 1 + AMPLITUDE * Math.sin(2 * Math.PI * FREQUENCY * this.t) * Math.exp(-this.t / DECAY);
    this.target.scale.copy(this.baseScale).multiplyScalar(s);
  }
}
