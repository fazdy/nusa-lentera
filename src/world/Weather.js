import { windUniforms } from '../objects/Trees.js';

// Cuaca: kekuatan angin, kerapatan kabut, tinggi gelombang, awan, dan hujan.
//
// Panel mengubah nilai tujuan (this.wind, this.fog, this.waves, this.rain). Nilai yang dipakai dunia
// mendekatinya secara eksponensial, jadi pohon, perahu, kabut, dan hujan berubah halus, bukan meloncat:
//   nilai ← nilai + (tujuan − nilai) · (1 − e^(−k·dt))
//
// Satu angka angin dibaca banyak objek: goyangan pohon (uniform vertex shader), kecepatan putar bilah
// kincir, laju awan, dan miringnya hujan. Tinggi gelombang mengubah shader laut sekaligus kembaran CPU-nya,
// sehingga perahu dan kelapa yang mengapung ikut naik turun lebih tinggi.
//
// Derasnya hujan (0..1) juga menentukan mendung: langit memucat, matahari dan bulan redup (DayNight.overcast),
// permukaan laut beriak, dan tanah perlahan menggelap karena basah.

const RATE = 1.8; // 1/s: ±90 % perubahan tercapai dalam 1,3 detik
const WET_IN = 4; // s, tetapan waktu tanah menjadi basah
const WET_OUT = 20; // s, tetapan waktu tanah mengering

export const WEATHER_PRESETS = {
  Cerah: { wind: 1, fog: 1, waves: 1, rain: 0, clouds: true },
  Berangin: { wind: 2.4, fog: 1.1, waves: 1.9, rain: 0, clouds: true },
  Berkabut: { wind: 0.4, fog: 4.5, waves: 0.6, rain: 0, clouds: true },
  Hujan: { wind: 1.8, fog: 2.6, waves: 1.6, rain: 1, clouds: true },
};
const KEYS = ['wind', 'fog', 'waves', 'rain'];

export class Weather {
  constructor({ ctx, dayNight, water, clouds, rain }) {
    this.ctx = ctx;
    this.dayNight = dayNight;
    this.water = water;
    this.cloudMesh = clouds.mesh;
    this.rainFx = rain; // fx/Rain.js
    this.ground = null; // material medan, diisi setTerrain()

    Object.assign(this, WEATHER_PRESETS.Cerah);
    this.current = { ...WEATHER_PRESETS.Cerah };
    this.beforeRain = null; // cuaca sebelum hujan, dikembalikan saat hujan dihentikan dengan R
    this.wetness = 0;
  }

  setTerrain(terrain) {
    this.ground = terrain.mesh.material;
    this.apply();
  }

  get raining() {
    return this.rain > 0;
  }

  setPreset(name) {
    const preset = WEATHER_PRESETS[name];
    if (!preset) return; // "Atur sendiri" tidak mengubah apa pun
    if (preset.rain > 0 && !this.raining) this.beforeRain = this.snapshot();
    Object.assign(this, preset);
  }

  snapshot() {
    const { wind, fog, waves, rain, clouds } = this;
    return { wind, fog, waves, rain, clouds };
  }

  // Tombol R. Hujan mengubah angin, kabut, dan gelombang sekaligus, jadi menghentikannya mengembalikan
  // cuaca semula. Hujan yang dinyalakan lewat slider tidak punya cuaca semula: cukup derasnya yang dinolkan.
  toggleRain() {
    if (this.raining) Object.assign(this, this.beforeRain ?? { rain: 0 });
    else this.setPreset('Hujan');
    return this.raining;
  }

  update(dt) {
    if (!this.raining) this.beforeRain = null;
    const c = this.current;
    const a = 1 - Math.exp(-RATE * dt);
    for (const key of KEYS) {
      const d = this[key] - c[key];
      c[key] = Math.abs(d) < 1e-3 ? this[key] : c[key] + d * a;
    }
    const wet = Math.min(1, c.rain * 2);
    this.wetness += (wet - this.wetness) * (1 - Math.exp(-dt / (wet > this.wetness ? WET_IN : WET_OUT)));
    this.apply();
  }

  apply() {
    const c = this.current;
    this.ctx.wind = c.wind; // dibaca kincir, awan, dan hujan
    windUniforms.uWindStrength.value = c.wind; // dibaca vertex shader pohon, kelapa, dan semak
    this.dayNight.fogScale = c.fog;
    this.dayNight.overcast = Math.min(1, c.rain * 1.4); // gerimis pun sudah cukup mendung
    this.water.waveScale = c.waves;
    this.water.rain = c.rain;
    this.rainFx.amount = c.rain;
    this.cloudMesh.visible = this.clouds;
    this.ground?.color.setScalar(1 - 0.28 * this.wetness); // tanah basah memantulkan lebih sedikit cahaya
  }
}
