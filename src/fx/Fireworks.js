import * as THREE from 'three';
import { ParticlePool } from './ParticlePool.js';
import { mainOnly } from '../core/Layers.js';
import { playLaunch, playPop } from '../utils/Sound.js';

// Kembang api saat misi selesai (bonus Particle System dan Physics Simulation).
//
//   1. Roket diluncurkan dari permukaan tepat di bawah titik ledak dengan laju v₀ = √(2·g·Δh), sehingga
//      lajunya habis di ketinggian Δh, lalu pecah di sana (hukum kekekalan energi: ½v₀² = g·Δh).
//   2. Pecahannya adalah partikel ParticlePool dengan gravitasi dan hambatan udara. Karena v meluruh
//      eksponensial (v = v₀·e^(−c·t)), bola ledakan mengembang cepat lalu berhenti di jari-jari v₀/c.
//   3. Setiap ledakan menerangi pulau sesaat (world/DayNight.js) dan terpantul di laut (shaders/water.frag).
//   4. Bunyinya menyusul cahayanya: tunda = jarak / 343 m/s.
//
// Titik ledak ditentukan dari arah pandang kamera saat roket direncanakan, jadi pertunjukan selalu terlihat.

const G = 9.81;
const SOUND_SPEED = 343; // m/s
const MIN_HEIGHT = 25; // tinggi ledakan terendah di atas permukaan (m)
const MAX_FLIGHT = 3.5; // s, roket direncanakan selama ini sebelum waktu ledaknya
const FLASH_LIFE = 1.6; // s
const UP = new THREE.Vector3(0, 1, 0);

// [warna awal, warna akhir]
const COLORS = {
  emas: [0xffc04d, 0xf07012],
  merah: [0xff4a38, 0xd3122f],
  putih: [0xffffff, 0xb9cdff],
  hijau: [0x7dff72, 0x1fae4f],
  biru: [0x74b4ff, 0x2a6bff],
  ungu: [0xe58bff, 0xb02bd1],
};

// Susunan pertunjukan: t = saat meledak (s), x dan y = letak di layar (−1..1, dari tengah layar),
// kind = pola ledakan, color = warna, core = warna inti (pola dua warna). Penutupnya merah putih.
const SHOW = [
  { t: 2.8, x: -0.12, y: 0.36, kind: 'bola', color: 'emas' },
  { t: 3.7, x: -0.48, y: 0.46, kind: 'bola', color: 'biru', core: 'putih' },
  { t: 4.5, x: 0.26, y: 0.5, kind: 'cincin', color: 'hijau', core: 'emas' },
  { t: 5.3, x: -0.26, y: 0.55, kind: 'dahan', color: 'emas' },
  { t: 6.4, x: 0.1, y: 0.4, kind: 'bola', color: 'ungu', core: 'emas' },
  { t: 7.0, x: -0.55, y: 0.42, kind: 'cincin', color: 'merah', core: 'putih' },
  { t: 7.8, x: 0.3, y: 0.56, kind: 'dahan', color: 'emas' },
  { t: 8.6, x: -0.16, y: 0.5, kind: 'bola', color: 'hijau', core: 'putih' },
  { t: 10.0, x: -0.58, y: 0.5, kind: 'bola', color: 'merah' },
  { t: 10.15, x: 0.32, y: 0.5, kind: 'bola', color: 'putih' },
  { t: 10.3, x: -0.36, y: 0.4, kind: 'bola', color: 'putih' },
  { t: 10.45, x: 0.1, y: 0.38, kind: 'bola', color: 'merah' },
  { t: 11.1, x: -0.13, y: 0.6, kind: 'dahan', color: 'emas', big: true },
];
export const SHOW_LENGTH = 13.5; // s, sampai bintang terakhir padam

const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _p = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _color = new THREE.Color();
const rand = (min, max) => min + Math.random() * (max - min);

function randomDirection(out) {
  // Arah seragam di permukaan bola: y acak di [−1, 1], sudut putar acak.
  const y = rand(-1, 1);
  const a = rand(0, Math.PI * 2);
  const r = Math.sqrt(1 - y * y);
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}

// Pola arah untuk ParticlePool.emit. Setiap bintang terdiri dari TAIL partikel searah dengan laju sedikit
// berbeda, jadi terlihat seperti goresan pendek, bukan titik. Nilai kembali = pengali laju.
const TAIL = 3;

function spherePattern() {
  const d = new THREE.Vector3();
  return (n, count, out) => {
    if (n % TAIL === 0) randomDirection(d);
    out.copy(d);
    return 1 - 0.075 * (n % TAIL);
  };
}

// Lingkaran di bidang miring acak: arah = a·cos φ + b·sin φ dengan a dan b tegak lurus.
function ringPattern() {
  const normal = randomDirection(new THREE.Vector3());
  normal.y = Math.sign(normal.y || 1) * Math.max(Math.abs(normal.y), 0.35); // tidak tampak sebagai garis dari samping
  normal.normalize();
  const a = new THREE.Vector3(1, 0, 0).cross(normal).normalize();
  const b = new THREE.Vector3().crossVectors(normal, a);
  return (n, count, out) => {
    const phi = (Math.floor(n / TAIL) / (count / TAIL)) * Math.PI * 2;
    out.copy(a).multiplyScalar(Math.cos(phi)).addScaledVector(b, Math.sin(phi));
    return 1 - 0.06 * (n % TAIL);
  };
}

export class Fireworks {
  // camera: sudut pandang dan rasio layar. surfaceHeight(x, z): tinggi tanah atau laut.
  constructor(camera, surfaceHeight) {
    this.camera = camera;
    this.surfaceHeight = surfaceHeight;
    this.pool = new ParticlePool({ capacity: 3200, name: 'Kembang Api' });
    this.points = this.pool.points;
    mainOnly(this.points);

    this.queue = []; // ledakan yang belum diluncurkan
    this.carriers = []; // roket dan dahan: titik bermassa yang meninggalkan jejak partikel
    this.flashes = []; // { position, color, strength, age }
    this.time = 0;
    this.glow = new THREE.Color(0, 0, 0); // cahaya gabungan untuk menerangi pulau
    // Dua ledakan paling terang, dipantulkan shader laut.
    this.reflections = [0, 1].map(() => ({ position: new THREE.Vector3(0, 50, 0), color: new THREE.Color(0, 0, 0) }));
  }

  get running() {
    return this.queue.length > 0 || this.carriers.length > 0 || this.pool.alive > 0;
  }

  start() {
    this.time = 0;
    this.queue = SHOW.map((event) => ({ ...event, launchAt: null, point: null }));
  }

  clear() {
    this.queue = [];
    this.carriers = [];
    this.flashes = [];
    this.pool.clear();
    this.updateLight(0);
  }

  // view: { position, target } pose kamera (atau pose tujuannya bila kamera sedang berpindah).
  update(dt, view) {
    if (dt > 0) {
      this.time += dt;
      this.updateQueue(view);
      this.updateCarriers(dt, view);
      this.pool.update(dt);
    }
    this.updateLight(dt);
  }

  updateQueue(view) {
    for (const event of this.queue) {
      if (event.point || this.time < event.t - MAX_FLIGHT) continue;
      event.point = this.burstPoint(event, view);
      event.ground = this.surfaceHeight(event.point.x, event.point.z);
      event.launchAt = event.t - Math.sqrt((2 * (event.point.y - event.ground)) / G); // lama naik t = √(2Δh/g)
    }
    this.queue = this.queue.filter((event) => {
      if (!event.point || this.time < event.launchAt) return true;
      this.launch(event, view);
      return false;
    });
  }

  // Letak di layar (x, y) diubah menjadi titik dunia: arah = depan + x·tan(fov_h/2)·kanan + y·tan(fov_v/2)·atas.
  burstPoint({ x, y }, view) {
    _f.subVectors(view.target, view.position).normalize();
    _r.crossVectors(_f, UP).normalize();
    _u.crossVectors(_r, _f);
    const ty = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const tx = ty * this.camera.aspect;
    const point = new THREE.Vector3()
      .copy(_f)
      .addScaledVector(_r, (x + rand(-0.04, 0.04)) * tx)
      .addScaledVector(_u, (y + rand(-0.04, 0.04)) * ty)
      .normalize()
      .multiplyScalar(rand(82, 104))
      .add(view.position);
    point.y = Math.max(point.y, this.surfaceHeight(point.x, point.z) + MIN_HEIGHT);
    return point;
  }

  launch(event, view) {
    const { point, ground } = event;
    this.carriers.push({
      p: new THREE.Vector3(point.x, ground, point.z),
      v: new THREE.Vector3(0, Math.sqrt(2 * G * (point.y - ground)), 0),
      gravity: 1,
      drag: 0,
      life: Infinity, // habis saat lajunya nol
      debt: 0,
      trail: { rate: 75, life: [0.25, 0.55], size: [0.24, 0.4], colors: COLORS.emas, twinkle: 0.5, gravity: 0.3 },
      event,
    });
    playLaunch(Math.min(1, 45 / view.position.distanceTo(point)));
  }

  // Roket dan dahan digerakkan Euler semi-implisit yang sama dengan partikel dan kelapa.
  updateCarriers(dt, view) {
    const next = [];
    for (const c of this.carriers) {
      const damp = Math.exp(-c.drag * dt);
      _a.copy(c.p);
      c.v.y -= G * c.gravity * dt;
      c.v.multiplyScalar(damp);
      c.p.addScaledVector(c.v, dt);
      c.life -= dt;
      // Jejak: partikel dipancarkan merata di antara posisi frame lalu dan sekarang.
      c.debt += c.trail.rate * dt;
      for (; c.debt >= 1; c.debt--) {
        this.pool.emit({
          origin: _p.lerpVectors(_a, c.p, Math.random()),
          count: 1,
          speed: [0.1, 0.6],
          life: c.trail.life,
          size: c.trail.size,
          gravity: c.trail.gravity,
          drag: 1,
          colorStart: c.trail.colors[0],
          colorEnd: c.trail.colors[1],
          twinkle: c.trail.twinkle,
        });
      }
      if (c.event && c.v.y <= 0) this.burst(c.p, c.event, view, next);
      else if (c.life > 0) next.push(c);
    }
    this.carriers = next;
  }

  burst(position, { kind, color, core, big }, view, carriers) {
    const origin = position.clone();
    const [c0, c1] = COLORS[color];
    const common = { origin, gravity: 0.22, drag: 1.35, size: [0.6, 0.85], life: [1.3, 2.0], twinkle: 0.35 };
    if (kind === 'dahan') {
      // Dahan emas: bintang berat yang jatuh melengkung sambil meninggalkan jejak bara.
      const count = big ? 30 : 20;
      for (let i = 0; i < count; i++) {
        randomDirection(_b);
        _b.y = _b.y * 0.8 + 0.25;
        carriers.push({
          p: origin.clone(),
          v: _b.clone().multiplyScalar(rand(13, 17) * (big ? 1.3 : 1)),
          gravity: 0.5,
          drag: 0.95,
          life: rand(1.2, 1.6),
          debt: Math.random(),
          trail: { rate: 26, life: [0.8, 1.5], size: [0.34, 0.55], colors: [c0, c1], twinkle: 0.75, gravity: 0.07 },
          event: null,
        });
      }
      this.pool.emit({ ...common, count: 40, speed: [2, 7], colorStart: 0xffffff, colorEnd: c1, life: [0.3, 0.7] });
    } else {
      const ring = kind === 'cincin';
      this.pool.emit({
        ...common,
        count: (ring ? 40 : 72) * TAIL,
        speed: ring ? [20, 20.4] : [17.5, 19],
        pattern: ring ? ringPattern() : spherePattern(),
        colorStart: c0,
        colorEnd: c1,
      });
      if (core) {
        const [k0, k1] = COLORS[core];
        this.pool.emit({ ...common, count: 26 * TAIL, speed: [8, 9.5], pattern: spherePattern(), colorStart: k0, colorEnd: k1, life: [0.9, 1.5] });
      }
    }
    // Kilatan cahaya: warnanya campuran awal dan akhir, meredup eksponensial (lihat updateLight).
    const light = new THREE.Color(c0).lerp(_color.set(c1), 0.5);
    this.flashes.push({ position: origin, color: light, strength: big ? 1.5 : 1, age: 0 });
    const distance = view.position.distanceTo(origin);
    playPop(Math.min(1, 55 / distance) * (big ? 1.3 : 1), distance / SOUND_SPEED);
  }

  // Menjumlahkan kilatan untuk cahaya pulau dan memilih dua yang paling terang untuk pantulan di laut.
  updateLight(dt) {
    this.glow.setRGB(0, 0, 0);
    for (const slot of this.reflections) slot.color.setRGB(0, 0, 0);
    if (!this.flashes.length) return;
    this.flashes = this.flashes.filter((flash) => (flash.age += dt) < FLASH_LIFE);
    for (const flash of this.flashes) {
      const fade = 1 - flash.age / FLASH_LIFE;
      flash.level = flash.strength * Math.exp(-2.2 * flash.age) * Math.min(1, fade * 4);
      this.glow.add(_color.copy(flash.color).multiplyScalar(flash.level));
    }
    this.flashes.sort((a, b) => b.level - a.level);
    this.reflections.forEach((slot, i) => {
      const flash = this.flashes[i];
      if (!flash) return;
      slot.position.copy(flash.position);
      slot.color.copy(flash.color).multiplyScalar(flash.level);
    });
  }

  setViewport(heightPx, fovDeg) {
    this.pool.setViewport(heightPx, fovDeg);
  }

  dispose() {
    this.pool.dispose();
  }
}
