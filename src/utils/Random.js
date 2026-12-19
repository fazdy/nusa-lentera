// Pembangkit bilangan acak dengan seed (deterministik).
// Seed yang sama selalu menghasilkan urutan angka yang sama, sehingga pulau
// prosedural dapat dibangkitkan ulang persis sama.

// mulberry32: PRNG 32-bit yang cepat dan cukup baik untuk grafika.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; // hasil di [0, 1)
  };
}

export class Random {
  constructor(seed) {
    this.seed = seed;
    this.next = mulberry32(seed);
  }

  float() {
    return this.next();
  }

  range(min, max) {
    return min + (max - min) * this.next();
  }

  int(min, max) {
    return Math.floor(this.range(min, max + 1));
  }

  chance(p) {
    return this.next() < p;
  }

  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }

  pick(list) {
    return list[Math.floor(this.next() * list.length)];
  }
}
