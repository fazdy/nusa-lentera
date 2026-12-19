// Misi lentera: Penjaga Lentera menyalakan kedelapan lentera desa.
//
//  • Di Mode Penjaga, tombol E menyalakan lentera terdekat yang belum menyala bila jaraknya kurang dari
//    2,5 m (diukur mendatar dari Penjaga ke tiang lentera). Efeknya diatur App: lampu membesar sesaat,
//    api dan PointLight menyala, percikan partikel, dan bunyi desis.
//  • Progres = jumlah lentera yang menyala. Saat lentera terakhir menyala, event "complete" dipicu satu
//    kali: mercusuar menyala, pesan keberhasilan tampil, lalu kembang api (fx/Fireworks.js).
//
// Quest hanya menyimpan aturan dan memancarkan event; modul lain mendengarkan lewat on().

export const IGNITE_DISTANCE = 2.5; // m

export class Quest {
  constructor() {
    this.lanterns = [];
    this.completed = false;
    this.listeners = { progress: [], complete: [] };
  }

  setLanterns(lanterns) {
    this.lanterns = lanterns;
    this.completed = this.total > 0 && this.count === this.total;
    this.emit('progress', null);
  }

  get count() {
    let n = 0;
    for (const l of this.lanterns) if (l.lit) n++;
    return n;
  }

  get total() {
    return this.lanterns.length;
  }

  on(event, fn) {
    this.listeners[event].push(fn);
  }

  emit(event, payload) {
    for (const fn of this.listeners[event]) fn(payload, this);
  }

  // Lentera belum menyala yang terdekat dari position (Vector3) dalam jarak maxDistance (m).
  nearestUnlit(position, maxDistance = IGNITE_DISTANCE) {
    let best = null;
    let bestD = maxDistance;
    for (const lantern of this.lanterns) {
      if (lantern.lit) continue;
      const p = lantern.group.position;
      const d = Math.hypot(p.x - position.x, p.z - position.z);
      if (d < bestD) {
        bestD = d;
        best = lantern;
      }
    }
    return best ? { lantern: best, distance: bestD } : null;
  }

  // Menyalakan satu lentera. true bila lentera itu baru menyala.
  ignite(lantern) {
    if (!lantern.ignite()) return false;
    this.emit('progress', lantern);
    if (!this.completed && this.count === this.total) {
      this.completed = true;
      this.emit('complete', null);
    }
    return true;
  }

  // Semua lentera dipadamkan: misi dimulai lagi dari awal.
  reset() {
    for (const lantern of this.lanterns) lantern.extinguish();
    this.completed = false;
    this.emit('progress', null);
  }
}
