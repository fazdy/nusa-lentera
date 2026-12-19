import * as THREE from 'three';
import { Random } from '../utils/Random.js';

// Patroli Penjaga Lentera selama tidak dikendalikan pemain (Mode Jelajah dan Tur).
// Penjaga menyusuri ketiga jalan setapak desa (pantai, bukit, tanjung), berhenti sejenak di setiap
// lentera sambil menghadapnya, lalu kembali ke alun-alun. Sebagian perjalanan pulang ditempuh
// dengan berlari dan kadang diselingi lompatan, jadi keempat animasi (diam, jalan, lari, lompat)
// terlihat tanpa masukan pemain. Rute mengikuti titik-titik jalan (Terrain.paths) yang sudah
// dijauhkan dari rumah, pohon, dan batu, sehingga Penjaga tidak menembus objek.
//
// Patroli hanya mengisi arah gerak; gerak fisiknya diurus CharacterMotor.

const PASS_RADIUS = 1.0; // jarak untuk melewati titik jalan (m)
const ARRIVE_RADIUS = 0.3; // jarak untuk berhenti di titik singgah (m)
const SLOW_RADIUS = 1.2; // mulai memperlambat langkah sebelum titik singgah (m)
const STAND_OFFSET = 0.5; // titik berdiri digeser dari jalan ke arah lentera (m)
const SQUARE_RADIUS = 6; // lentera sejauh ini dari pusat desa dianggap lentera alun-alun (m)
const STUCK_TIME = 1.5; // tanpa kemajuan selama ini (mis. jalan dihalangi rumah yang digeser), target dilewati (s)

// Titik jalan dan lentera → daftar target: { x, z, run, stop (detik), face (Vector2), jump }.
function buildRoute(island, rng) {
  const T = island.terrain;
  const center = T.villageCenter;
  const names = Object.keys(T.paths);
  const stops = Object.fromEntries(names.map((n) => [n, []]));
  const squareStops = [];

  // Setiap lentera dipetakan ke titik jalan terdekat.
  for (const lantern of island.lanterns) {
    const lp = lantern.group.position;
    const face = new THREE.Vector2(lp.x, lp.z);
    if (face.distanceTo(center) < SQUARE_RADIUS) {
      squareStops.push(face);
      continue;
    }
    let best = { d: Infinity, name: null, i: 0 };
    for (const name of names) {
      T.paths[name].forEach((q, i) => {
        const d = q.distanceTo(face);
        if (d < best.d) best = { d, name, i };
      });
    }
    stops[best.name].push({ i: best.i, face });
  }

  const route = [];
  const stopAt = (from, face) => {
    // Berdiri di antara jalan dan lentera, sedikit lebih dekat ke lentera.
    const stand = from.clone().addScaledVector(face.clone().sub(from).normalize(), STAND_OFFSET);
    route.push({ x: stand.x, z: stand.y, run: false, stop: rng.range(2, 3.5), face, jump: false });
  };

  let leg = 0; // urutan jalan yang benar-benar dilalui
  for (const name of names) {
    const pts = T.paths[name];
    const list = stops[name].sort((a, b) => a.i - b.i);
    if (list.length === 0) continue;
    const last = list[list.length - 1].i;

    // Berangkat: berjalan dari alun-alun ke lentera terjauh, singgah di setiap lentera.
    for (let i = 1; i <= last; i++) {
      route.push({ x: pts[i].x, z: pts[i].y, run: false, stop: 0, face: null, jump: false });
      for (const s of list) if (s.i === i) stopAt(pts[i], s.face);
    }

    // Pulang: perjalanan pulang pertama selalu berlari dan berisi satu lompatan, jadi keempat animasi
    // pasti muncul dalam satu putaran; perjalanan pulang berikutnya diundi.
    const run = leg === 0 || rng.chance(0.5);
    const jumpAt = leg === 0 || rng.chance(0.6) ? Math.round(last * rng.range(0.3, 0.7)) : -1;
    leg++;
    for (let i = last - 1; i >= 0; i--) {
      route.push({ x: pts[i].x, z: pts[i].y, run, stop: 0, face: null, jump: i === jumpAt && i > 0 });
    }

    // Di alun-alun: singgah di lentera alun-alun setelah jalan pertama.
    if (name === names[0]) for (const face of squareStops) stopAt(center, face);
  }
  return route;
}

export class Patrol {
  constructor(motor) {
    this.motor = motor;
    this.enabled = true; // dimatikan saat pemain mengendalikan Penjaga (Tahap 7)
    this.route = [];
    this.index = 0;
    this.wait = 0;
    this.bestDistance = Infinity; // jarak terdekat ke target saat ini (deteksi tertahan)
    this.stuck = 0;
    this.skipped = 0; // jumlah target yang dilewati karena tertahan
  }

  // Rute dibangun ulang dari jalan dan lentera pulau; seed pulau membuat patroli selalu sama.
  setIsland(island) {
    this.route = buildRoute(island, new Random((island.seed ^ 0x5bd1e995) >>> 0));
    this.resume();
  }

  // Melanjutkan patroli dari target rute terdekat (setelah Pulau Baru atau saat kendali dikembalikan).
  resume() {
    const p = this.motor.object.position;
    let best = 0;
    let bestD = Infinity;
    this.route.forEach((t, i) => {
      const d = (t.x - p.x) ** 2 + (t.z - p.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    this.index = best;
    this.wait = 0;
    this.motor.faceTarget = null;
    this.bestDistance = Infinity;
    this.stuck = 0;
  }

  update(dt) {
    if (!this.enabled || dt <= 0 || this.route.length === 0) return;
    const m = this.motor;

    // Sedang singgah: berdiri menghadap lentera sampai waktunya habis.
    if (this.wait > 0) {
      this.wait -= dt;
      m.stop();
      if (this.wait <= 0) {
        m.faceTarget = null;
        this.advance();
      }
      return;
    }

    const t = this.route[this.index];
    const p = m.object.position;
    const dx = t.x - p.x;
    const dz = t.z - p.z;
    const dist = Math.hypot(dx, dz);
    const radius = t.stop > 0 ? ARRIVE_RADIUS : PASS_RADIUS * (t.run ? 1.5 : 1);

    if (dist < radius) {
      if (t.jump) m.jump();
      if (t.stop > 0) {
        this.wait = t.stop;
        m.stop();
        m.faceTarget = t.face;
      } else {
        this.advance();
      }
      return;
    }

    // Tertahan penghalang: jarak tidak berkurang 10 cm selama 1,5 s → lanjut ke target berikutnya.
    if (dist < this.bestDistance - 0.1) {
      this.bestDistance = dist;
      this.stuck = 0;
    } else if ((this.stuck += dt) > STUCK_TIME) {
      this.skipped++;
      this.advance();
      return;
    }

    // Menuju target; langkah melambat menjelang titik singgah agar berhenti tepat (perilaku "arrive").
    const slow = t.stop > 0 ? Math.min(1, dist / SLOW_RADIUS) : 1;
    m.setWish((dx / dist) * slow, (dz / dist) * slow, t.run);
  }

  advance() {
    this.index = (this.index + 1) % this.route.length;
    this.bestDistance = Infinity;
    this.stuck = 0;
  }

  // Ringkasan rute untuk pengecekan di console.
  get summary() {
    return {
      targets: this.route.length,
      stops: this.route.filter((t) => t.stop > 0).length,
      runs: this.route.filter((t) => t.run).length,
      jumps: this.route.filter((t) => t.jump).length,
    };
  }
}
