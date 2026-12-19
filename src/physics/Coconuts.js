import * as THREE from 'three';
import { COCONUT_RADIUS, COCONUT_INFO, coconutGeometry, coconutMaterial } from '../objects/Coconut.js';
import { GRAVITY } from './CharacterMotor.js';
import { Solids } from './Solids.js';
import { playSplash, playThud } from '../utils/Sound.js';

// Kelapa yang dilempar Penjaga Lentera (bonus fisika).
//
// Setiap kelapa = bola berjari-jari r = 0,17 m dengan posisi p, kecepatan v, orientasi q (quaternion),
// dan kecepatan sudut ω. Integrasi Euler semi-implisit dengan sub-langkah paling lama 1/120 s:
//   v ← v + a·dt      p ← p + v·dt      (a = gravitasi + hambatan udara + gaya apung di air)
// Kelapa yang cepat memakai sub-langkah lebih pendek: perpindahannya per langkah paling jauh r/2, jadi tidak
// melompati atap atau dinding yang tipis (tunneling).
//
// Hambatan udara kuadratik: a = −k·|v|·v, k = ρ_udara·C_d·A / (2m) = 1,2 · 0,47 · 0,091 / (2 · 1,2) ≈ 0,021 1/m.
//
// Tumbukan terjadi dengan tiga hal:
//   • tanah: bola menembus permukaan bila p.y − r < h(x, z); normal n dari beda hingga heightfield;
//   • benda padat (bangunan, batang pohon, batu, perahu, gong): bola terhadap segitiga mesh (Solids.js);
//   • kelapa lain: dua bola bermassa sama bertukar kecepatan di sepanjang garis pusatnya.
// Untuk tanah dan benda padat responsnya sama (lihat respond): bola digeser keluar, lalu kecepatannya
// dipantulkan terhadap normal kontak:
//   v′ = v − (1 + e)(v·n)n,   e = koefisien restitusi 0,4
// Komponen sejajar permukaan diredam gesekan gelinding, dan kelapa berputar menggelinding: ω = (n × v_t) / r.
// Gesekan statis menahan kelapa yang hampir diam di permukaan landai (tan α < μ_s), lalu kelapa "tidur"
// (tidak disimulasikan lagi) sampai tersentuh kelapa lain, ada objek yang dipindah, atau dihapus.
//
// Di laut: gaya apung sebanding volume yang tercelup (prinsip Archimedes). Massa jenis kelapa ±0,5 kali air,
// jadi percepatan apung a = g·(ρ_air/ρ_kelapa)·f = 2g·f dengan f = fraksi tercelup (0..1). Seimbang pada
// f = 0,5: kelapa mengapung setengah tenggelam dan naik-turun mengikuti gelombang (Water.waveHeight).
// Air juga meredam gerak (hambatan linear sebanding f).
//
// Semua kelapa digambar dengan satu InstancedMesh (paling banyak 12; yang paling lama diganti).

export const COCONUT = {
  max: 12,
  throwSpeed: 11, // m/s
  step: 1 / 120, // sub-langkah maksimum (s)
  drag: 0.021, // 1/m
  restitution: 0.4,
  rollDamping: 1.1, // 1/s, gesekan gelinding
  staticFriction: 0.35, // μ_s
  buoyancy: 2, // ρ_air / ρ_kelapa
  waterDrag: 2.2, // 1/s pada f = 1
  lifetime: 120, // s
};

const R = COCONUT_RADIUS;
const STICK = 0.8; // m/s: benturan yang lebih lambat dari ini tidak dipantulkan, jadi kelapa tidak bergetar
const MAX_STEPS = 24;
const _n = new THREE.Vector3();
const _vt = new THREE.Vector3();
const _surface = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class Coconuts {
  // effects: { splash(position, strength), dust(position, strength), knock(solid, position, strength) }
  // untuk partikel cipratan dan debu serta bunyi benturan di bangunan.
  constructor(effects) {
    this.effects = effects;
    this.terrain = null;
    this.water = null;
    this.solids = new Solids();
    this.items = [];
    this.onShift = null; // dipanggil bila urutan instance berubah (kelapa lama dihapus)

    this.mesh = new THREE.InstancedMesh(coconutGeometry(), coconutMaterial(), COCONUT.max);
    this.mesh.name = 'Kelapa (InstancedMesh)';
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.userData.info = COCONUT_INFO;
    this.mesh.userData.dynamicBounds = true; // bola pembatas dihitung ulang saat diklik
  }

  setWorld(island, water) {
    this.terrain = island.terrain;
    this.water = water;
    this.solids.setIsland(island);
  }

  get count() {
    return this.items.length;
  }

  // Kelapa baru di position dengan kecepatan velocity (m/s) dan putaran awal spin (rad/s).
  spawn(position, velocity, spin = null) {
    if (this.items.length >= COCONUT.max) this.removeAt(0); // yang paling lama diganti
    const c = {
      p: position.clone(),
      v: velocity.clone(),
      q: new THREE.Quaternion().setFromAxisAngle(_up, Math.random() * Math.PI * 2),
      w: spin ? spin.clone() : new THREE.Vector3(),
      age: 0,
      state: 'melayang', // melayang | menggelinding | mengapung | diam
      rest: 0, // lama hampir diam (s)
      inWater: false,
      lastThud: 0,
    };
    this.items.push(c);
    this.writeInstances();
    return c;
  }

  removeAt(index) {
    this.items.splice(index, 1);
    if (this.onShift) this.onShift();
  }

  clear() {
    if (this.items.length === 0) return;
    this.items.length = 0;
    this.writeInstances();
    if (this.onShift) this.onShift();
  }

  // Kelapa yang tidur disimulasikan lagi, misalnya setelah rumah di bawahnya digeser dengan gizmo.
  wake(c) {
    if (c.state !== 'diam') return;
    c.state = 'melayang';
    c.rest = 0;
  }

  wakeAll() {
    for (const c of this.items) this.wake(c);
  }

  update(dt) {
    if (dt <= 0 || this.items.length === 0) return;
    let awake = false;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const c = this.items[i];
      c.age += dt;
      c.lastThud += dt;
      // Kelapa yang terlalu lama, jatuh di luar area, atau hanyut jauh dihapus.
      if (c.age > COCONUT.lifetime || Math.abs(c.p.x) > 140 || Math.abs(c.p.z) > 140 || c.p.y < -20) this.removeAt(i);
      else if (c.state !== 'diam') awake = true;
    }
    if (awake) {
      this.solids.refresh();
      for (const c of this.items) if (c.state !== 'diam') this.advance(c, dt);
      this.collidePairs();
    }
    this.writeInstances();
  }

  // Satu frame dibagi menjadi sub-langkah yang cukup pendek, baik waktunya maupun jaraknya.
  advance(c, dt) {
    const reach = (c.v.length() + GRAVITY * dt) * dt; // jarak tempuh terjauh dalam frame ini
    const steps = Math.min(MAX_STEPS, Math.ceil(Math.max(dt / COCONUT.step, reach / (0.5 * R))));
    const solids = this.solids.near(c.p, R + reach + 0.05);
    for (let k = 0; k < steps; k++) this.step(c, dt / steps, solids, dt);
  }

  step(c, h, solids, dt) {
    const T = this.terrain;
    const W = this.water;
    const { p, v } = c;

    // Gravitasi dan hambatan udara kuadratik.
    v.y -= GRAVITY * h;
    const speed = v.length();
    if (speed > 0) v.multiplyScalar(Math.max(0, 1 - COCONUT.drag * speed * h));

    // Gaya apung dan hambatan air.
    const surface = W ? W.waveHeight(p.x, p.z) : 0;
    const bottom = p.y - R;
    const f = THREE.MathUtils.clamp((surface - bottom) / (2 * R), 0, 1);
    const overSea = T.heightAt(p.x, p.z) < surface;
    if (f > 0 && overSea) {
      v.y += COCONUT.buoyancy * GRAVITY * f * h;
      v.multiplyScalar(Math.exp(-COCONUT.waterDrag * f * h));
      c.w.multiplyScalar(Math.exp(-COCONUT.waterDrag * h));
      if (!c.inWater) {
        c.inWater = true;
        const impact = -v.y;
        if (impact > 1) {
          this.effects?.splash(new THREE.Vector3(p.x, surface, p.z), impact);
          playSplash(Math.min(3, impact / 3));
        }
      }
      c.state = 'mengapung';
    } else if (f === 0) {
      c.inWater = false;
    }

    p.addScaledVector(v, h);
    let touching = false;

    // Benda padat: kontak terdalam diselesaikan dulu, lalu diuji lagi (paling banyak tiga kali, misalnya di
    // sudut antara dinding dan lantai).
    for (let i = 0; i < 3 && this.solids.deepest(p, R, solids); i++) {
      const { normal, depth, point, solid } = this.solids.contact;
      p.addScaledVector(normal, depth);
      const impact = this.respond(c, normal, h, solid.velocityAt(point, dt, _surface));
      touching = true;
      if (impact > 1.2 && c.lastThud > 0.12) {
        c.lastThud = 0;
        this.effects?.knock(solid, point, impact);
      }
    }

    // Permukaan pulau.
    const ground = T.heightAt(p.x, p.z);
    if (p.y - R < ground) {
      p.y = ground + R;
      const impact = this.respond(c, T.normalAt(p.x, p.z, _n), h);
      touching = true;
      if (impact > 1.5 && c.lastThud > 0.12) {
        c.lastThud = 0;
        playThud(Math.min(4, impact / 2));
        if (!c.inWater) this.effects?.dust(new THREE.Vector3(p.x, ground + 0.05, p.z), impact);
      }
    }

    if (!touching && !c.inWater) {
      c.state = 'melayang';
      c.rest = 0;
    }

    // Orientasi: q ← Δq(ω·dt) · q.
    const wl = c.w.length();
    if (wl > 1e-4) {
      _dq.setFromAxisAngle(_axis.copy(c.w).divideScalar(wl), wl * h);
      c.q.premultiply(_dq);
    }
  }

  // Respons kontak pada permukaan dengan normal n. surface = kecepatan permukaan di titik kontak (perahu,
  // bilah kincir), null bila diam; pantulan dihitung dari kecepatan relatif terhadapnya.
  // Nilai kembali: laju benturan sebelum dipantulkan (m/s).
  respond(c, n, h, surface = null) {
    const { v } = c;
    if (surface) v.sub(surface);
    const vn = v.dot(n);
    const impact = Math.max(0, -vn);
    if (vn < 0) {
      const e = impact < STICK ? 0 : COCONUT.restitution;
      v.addScaledVector(n, -(1 + e) * vn); // v′ = v − (1 + e)(v·n)n
    }

    // Gesekan gelinding pada komponen sejajar permukaan, lalu putaran menggelinding ω = (n × v_t)/r.
    const along = v.dot(n);
    _vt.copy(v).addScaledVector(n, -along).multiplyScalar(Math.exp(-COCONUT.rollDamping * h));
    v.copy(_vt).addScaledVector(n, along);
    c.w.crossVectors(n, _vt).divideScalar(R);
    if (surface) v.add(surface);
    if (n.y < 0.5) return impact; // dinding: kelapa tidak bisa berhenti di sini
    if (!c.inWater) c.state = 'menggelinding';

    // Gesekan statis: hampir diam di permukaan yang cukup landai → berhenti dan tidur.
    const tanSlope = Math.sqrt(Math.max(0, 1 - n.y * n.y)) / n.y;
    if (!c.inWater && !surface && _vt.length() < 0.15 && tanSlope < COCONUT.staticFriction) {
      c.rest += h;
      v.multiplyScalar(0.8);
      if (c.rest > 0.5) {
        v.set(0, 0, 0);
        c.w.set(0, 0, 0);
        c.state = 'diam';
      }
    } else {
      c.rest = 0;
    }
    return impact;
  }

  // Kelapa dengan kelapa. Untuk dua massa yang sama, impuls di sepanjang garis pusat n membagi rata perubahan
  // kecepatan: Δv = (1 + e)·(v_rel·n)/2.
  collidePairs() {
    const { items } = this;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (a.state === 'diam' && b.state === 'diam') continue;
        const distance = _n.subVectors(b.p, a.p).length();
        if (distance >= 2 * R || distance < 1e-6) continue;
        _n.divideScalar(distance);
        const overlap = (2 * R - distance) / 2;
        a.p.addScaledVector(_n, -overlap);
        b.p.addScaledVector(_n, overlap);
        this.wake(a);
        this.wake(b);
        const approach = _vt.subVectors(b.v, a.v).dot(_n);
        if (approach >= 0) continue;
        const change = ((1 + COCONUT.restitution) * approach) / 2;
        a.v.addScaledVector(_n, change);
        b.v.addScaledVector(_n, -change);
        if (approach < -1.5) playThud(Math.min(3, -approach / 2));
      }
    }
  }

  writeInstances() {
    const mesh = this.mesh;
    this.items.forEach((c, i) => {
      // Mengecil sebelum dihapus (detik terakhir masa hidupnya).
      const fade = THREE.MathUtils.clamp(COCONUT.lifetime - c.age, 0, 1);
      _m.compose(c.p, c.q, _s.setScalar(fade));
      mesh.setMatrixAt(i, _m);
    });
    mesh.count = this.items.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (this.items.length > 0) mesh.computeBoundingSphere(); // untuk frustum culling dan bayangan
  }

  // Keterangan untuk panel info.
  describe(index) {
    const c = this.items[index];
    if (!c) return null;
    return `Kecepatan ${c.v.length().toFixed(1)} m/s · ${c.state} · umur ${Math.floor(c.age)} s`;
  }

  dispose() {
    this.mesh.dispose();
  }
}
