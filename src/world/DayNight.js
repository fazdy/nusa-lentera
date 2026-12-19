import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Siklus siang–malam. Jam (0–24) menentukan:
//  • arah matahari dan bulan (lintasan lingkaran yang dimiringkan),
//  • warna dan intensitas empat lampu: HemisphereLight dan AmbientLight (cahaya sekitar),
//    DirectionalLight matahari (dengan shadow map), dan DirectionalLight bulan (tanpa bayangan),
//  • warna langit, kabut, pendar matahari, bintang, dan faktor malam (0 = siang, 1 = malam).
// Warna dan intensitas diambil dari tabel keyframe per jam lalu diinterpolasi linear.
//
// Jumlah lampu tidak pernah berubah; yang berubah hanya warna, arah, dan intensitasnya.
// Lampu yang "dimatikan" lewat panel cukup diberi intensitas 0, jadi shader tidak dikompilasi ulang.

// Lintasan matahari: lingkaran besar yang dimiringkan SUN_TILT dari bidang timur–barat ke arah
// selatan (+z). Desember di Jawa (±7° LS), matahari tengah hari berada ±16–20° di selatan zenit.
// Penyederhanaan: terbit tepat di timur (+x) pukul 06.00, terbenam di barat (−x) pukul 18.00.
const SUN_TILT = 0.35;
// Bulan hampir purnama: berseberangan dengan matahari, terbit ±35 menit sebelum matahari terbenam,
// dan lintasannya miring ke utara (−z).
const MOON_TILT = -0.3;
const MOON_LEAD = 0.15;
const MOON_INTENSITY = 1.0;
const MOON_COLOR = 0xa9bde6;
const AMBIENT_COLOR = 0x8fa3d1;
const LIGHT_DISTANCE = 200; // jarak semu lampu arah dari pusat pulau (posisi kamera bayangan)
const OVERCAST_TINT = new THREE.Color(0.62, 0.7, 0.8); // abu-abu kebiruan awan hujan (linear)
const luminance = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; // kecerahan yang dirasakan mata (Rec. 709)

// Tabel keyframe. Warna dalam hex sRGB.
//   zenit, horizon  : warna langit di atas kepala dan di cakrawala (horizon = warna kabut)
//   matahari, I_mtr : warna dan intensitas DirectionalLight matahari
//   langit, tanah   : dua warna HemisphereLight; I_hemi intensitasnya
//   I_amb           : intensitas AmbientLight (lantai cahaya malam)
//   pendar          : kekuatan pendar matahari di langit (kuat saat terbit dan terbenam)
//   kabut           : kerapatan FogExp2
// prettier-ignore
const TABLE = [
  // jam    zenit     horizon   matahari  I_mtr  langit    tanah     I_hemi I_amb  pendar kabut
  [0,      0x050b1c, 0x15213a, 0xff9a5a, 0.0,   0x3a5088, 0x141924, 0.6,   0.25,  0.0,   0.0030], // malam
  [4.6,    0x050b1c, 0x15213a, 0xff9a5a, 0.0,   0x3a5088, 0x141924, 0.6,   0.25,  0.0,   0.0030], // malam
  [5.3,    0x111d42, 0x434466, 0xff8a50, 0.0,   0x4f5b8f, 0x1e2230, 0.62,  0.22,  0.6,   0.0034], // fajar biru
  [5.85,   0x2c4475, 0xd88a64, 0xff8c4a, 0.0,   0x8a8aa8, 0x2e2e30, 0.7,   0.18,  2.0,   0.0034], // fajar
  [6.4,    0x46679f, 0xf0a56e, 0xffa060, 1.3,   0xd8c0b0, 0x4a4636, 0.85,  0.10,  2.2,   0.0032], // terbit
  [7.3,    0x4a80c8, 0xd6e2e8, 0xffe0bc, 2.3,   0xcfe0f5, 0x5a6638, 1.0,   0.05,  1.2,   0.0028], // pagi
  [9,      0x3d7cc9, 0xbcdcf0, 0xfff4e4, 2.7,   0xcfe6ff, 0x5d6b3a, 1.1,   0.04,  1.0,   0.0026], // siang
  [15,     0x3d7cc9, 0xc4def0, 0xfff1dc, 2.6,   0xcfe6ff, 0x5d6b3a, 1.1,   0.04,  1.0,   0.0026], // siang
  [16.3,   0x4777b8, 0xe6d7bc, 0xffd6a0, 2.4,   0xe0dccc, 0x5d6238, 1.0,   0.05,  1.3,   0.0026], // sore
  [17.25,  0x46679f, 0xf2c48c, 0xffb070, 1.9,   0xe8c8a8, 0x524c34, 0.9,   0.06,  1.9,   0.0027], // keemasan
  [17.85,  0x34507f, 0xe8956a, 0xff7a3a, 1.1,   0xc89a8c, 0x3c3430, 0.75,  0.10,  2.6,   0.0028], // terbenam
  [18.35,  0x1f2f5c, 0x9c6172, 0xff6a40, 0.0,   0x6a6490, 0x262434, 0.62,  0.16,  1.6,   0.0030], // senja
  [18.9,   0x0f1a3c, 0x313a62, 0xff6a40, 0.0,   0x46558c, 0x1a1d2a, 0.6,   0.22,  0.5,   0.0030], // jam biru
  [19.6,   0x050b1c, 0x15213a, 0xff9a5a, 0.0,   0x3a5088, 0x141924, 0.6,   0.25,  0.0,   0.0030], // malam
  [24,     0x050b1c, 0x15213a, 0xff9a5a, 0.0,   0x3a5088, 0x141924, 0.6,   0.25,  0.0,   0.0030], // malam
];

const COLOR_FIELDS = ['zenith', 'horizon', 'sun', 'hemiSky', 'hemiGround'];
const NUMBER_FIELDS = ['sunI', 'hemiI', 'ambI', 'glow', 'fog'];

// Baris tabel → objek keyframe. THREE.Color(hex) mengubah sRGB ke ruang linear tempat cahaya dihitung.
const KEYFRAMES = TABLE.map(([h, zenith, horizon, sun, sunI, hemiSky, hemiGround, hemiI, ambI, glow, fog]) => ({
  h,
  zenith: new THREE.Color(zenith),
  horizon: new THREE.Color(horizon),
  sun: new THREE.Color(sun),
  hemiSky: new THREE.Color(hemiSky),
  hemiGround: new THREE.Color(hemiGround),
  sunI,
  hemiI,
  ambI,
  glow,
  fog,
}));

// Interpolasi linear antara dua keyframe yang mengapit jam tersebut.
function sampleKeyframes(hour, out) {
  let i = 0;
  while (i < KEYFRAMES.length - 2 && KEYFRAMES[i + 1].h <= hour) i++;
  const a = KEYFRAMES[i];
  const b = KEYFRAMES[i + 1];
  const t = (hour - a.h) / (b.h - a.h);
  for (const f of COLOR_FIELDS) out[f].lerpColors(a[f], b[f], t);
  for (const f of NUMBER_FIELDS) out[f] = a[f] + (b[f] - a[f]) * t;
  return out;
}

// Arah ke benda langit pada jam tertentu: sudut θ = (jam − 6)/24 · 2π (+ geseran),
// titik pada lingkaran x = cos θ, y = sin θ, lalu lingkaran dimiringkan sebesar tilt terhadap sumbu x.
function celestialDirection(hour, offset, tilt, target) {
  const theta = ((hour - 6) / 24) * Math.PI * 2 + offset;
  const s = Math.sin(theta);
  return target.set(Math.cos(theta), s * Math.cos(tilt), s * Math.sin(tilt));
}

const smoothstep = THREE.MathUtils.smoothstep; // smoothstep(x, min, max)
const _tmp = new THREE.Color();

export function phaseName(hour) {
  if (hour >= 4.5 && hour < 6) return 'Fajar';
  if (hour >= 6 && hour < 10) return 'Pagi';
  if (hour >= 10 && hour < 15) return 'Siang';
  if (hour >= 15 && hour < 17.5) return 'Sore';
  if (hour >= 17.5 && hour < 19) return 'Senja';
  return 'Malam';
}

// 16.5 → "16.30" (penulisan jam dalam bahasa Indonesia memakai titik).
export function clockText(hour) {
  const minutes = Math.floor(hour * 60) % 1440;
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${hh}.${mm}`;
}

export class DayNight {
  constructor(scene, sky) {
    this.scene = scene;
    this.sky = sky;

    this.hour = CONFIG.time.startHour;
    this.speed = CONFIG.time.speed; // jam permainan per menit nyata
    this.paused = false; // jeda waktu saja (tombol N); animasi lain tetap berjalan
    // Sakelar lampu di panel. Lampu tidak disembunyikan, hanya intensitasnya dikali 0.
    this.enabled = { sun: true, moon: true, hemi: true, ambient: true };
    this.fogScale = 1; // pengali kerapatan kabut, diatur cuaca (world/Weather.js)
    this.overcast = 0; // mendung 0..1, diatur cuaca: 0 = langit cerah, 1 = tertutup awan hujan
    this.shadows = true; // sakelar bayangan matahari di panel Performa
    this.flash = new THREE.Color(0, 0, 0); // kilatan kembang api (fx/Fireworks.js), ditambahkan ke cahaya langit
    this.glide = null; // waktu yang sedang dipercepat: { from, span, seconds, t } (lihat glideTo)

    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    this.hemi.name = 'Cahaya Hemisfer';
    scene.add(this.hemi);

    this.ambient = new THREE.AmbientLight(AMBIENT_COLOR, 0);
    this.ambient.name = 'Cahaya Ambient';
    scene.add(this.ambient);

    this.sun = new THREE.DirectionalLight(0xffffff, 0);
    this.sun.name = 'Matahari';
    this.sun.castShadow = true;
    const size = CONFIG.render.shadowMapSize;
    this.sun.shadow.mapSize.set(size, size);
    const s = 95; // frustum bayangan ortografis dipas ke seluruh pulau
    Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 400 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 2.5;
    scene.add(this.sun, this.sun.target);

    this.moon = new THREE.DirectionalLight(MOON_COLOR, 0);
    this.moon.name = 'Bulan';
    scene.add(this.moon, this.moon.target);

    this.key = {
      zenith: new THREE.Color(),
      horizon: new THREE.Color(),
      sun: new THREE.Color(),
      hemiSky: new THREE.Color(),
      hemiGround: new THREE.Color(),
    };

    // Keadaan lingkungan yang dibaca modul lain (laut, gong, awan, jendela, lentera).
    this.state = {
      hour: this.hour,
      night: 0, // 0 = siang, 1 = malam penuh
      overcast: 0,
      stars: 0,
      sunDir: new THREE.Vector3(),
      moonDir: new THREE.Vector3(),
      sunRadiance: new THREE.Color(), // warna × intensitas matahari
      moonRadiance: new THREE.Color(),
      skyAmbient: new THREE.Color(), // warna langit hemisfer × intensitas + ambient
      ambient: new THREE.Color(), // rata-rata cahaya sekitar untuk shader Phong (ia)
      zenith: this.key.zenith,
      horizon: this.key.horizon,
    };

    this.apply();
  }

  setHour(hour) {
    this.glide = null; // jam yang dipilih pengguna membatalkan percepatan waktu
    this.hour = ((hour % 24) + 24) % 24;
    this.apply();
  }

  // Waktu dipercepat maju sampai jam tertentu dengan laju yang mulus, misalnya dari sore ke malam sebelum
  // kembang api. Tetap berjalan walau jam dijeda (N), karena ini bagian dari adegan, bukan jam biasa.
  glideTo(hour, seconds = null) {
    const span = (((hour - this.hour) % 24) + 24) % 24;
    this.glide = { from: this.hour, span, seconds: seconds ?? THREE.MathUtils.clamp(span * 0.55, 1.5, 4), t: 0 };
  }

  step(hours) {
    this.setHour(this.hour + hours);
  }

  get phase() {
    return phaseName(this.hour);
  }

  get clock() {
    return clockText(this.hour);
  }

  update(dt, ctx) {
    const g = this.glide;
    if (g && !ctx.paused) {
      g.t = Math.min(1, g.t + dt / g.seconds);
      this.hour = (g.from + g.span * smoothstep(g.t, 0, 1)) % 24;
      if (g.t === 1) this.glide = null;
    } else if (!this.paused && !ctx.paused) {
      this.hour = (this.hour + (dt * this.speed) / 60) % 24;
    }
    this.apply();
  }

  apply() {
    const st = this.state;
    const key = sampleKeyframes(this.hour, this.key);
    st.hour = this.hour;

    celestialDirection(this.hour, 0, SUN_TILT, st.sunDir);
    celestialDirection(this.hour, Math.PI + MOON_LEAD, MOON_TILT, st.moonDir);
    const sunHeight = st.sunDir.y; // sinus sudut elevasi matahari
    const moonHeight = st.moonDir.y;

    // Faktor malam: 0 saat matahari > 3,4° di atas cakrawala, 1 saat < −11,5° (akhir senja).
    st.night = 1 - smoothstep(sunHeight, -0.2, 0.06);
    st.stars = 1 - smoothstep(sunHeight, -0.3, -0.12);
    const sunUp = smoothstep(sunHeight, -0.035, 0.05); // cahaya matahari padam saat piringannya tenggelam
    const moonUp = smoothstep(moonHeight, -0.02, 0.15);

    // Mendung: awan tebal menghalangi cahaya langsung dan menyebarkannya ke segala arah. Matahari dan bulan
    // meredup (bayangan ikut melembut), sedangkan warna langit ditarik ke abu-abu yang kecerahannya sebanding.
    const cloudy = this.overcast;
    const clear = 1 - cloudy;
    st.overcast = cloudy;
    if (cloudy > 0) this.tintOvercast(key, cloudy);

    const on = this.enabled;
    this.sun.color.copy(key.sun);
    this.sun.intensity = key.sunI * sunUp * (1 - 0.75 * cloudy) * (on.sun ? 1 : 0);
    this.sun.position.copy(st.sunDir).multiplyScalar(LIGHT_DISTANCE);
    // Saat matahari padam atau bayangan dimatikan, shadow map tidak digambar ulang (hemat satu render pass).
    // Bayangan dimatikan lewat shadow.intensity = 0, bukan castShadow = false, karena mengubah jumlah lampu
    // berbayangan memaksa three.js mengompilasi ulang semua material yang terkena cahaya.
    this.sun.shadow.intensity = this.shadows ? 1 : 0;
    this.sun.shadow.autoUpdate = this.shadows && this.sun.intensity > 0.001;

    this.moon.intensity = MOON_INTENSITY * moonUp * st.night * (1 - 0.65 * cloudy) * (on.moon ? 1 : 0);
    this.moon.position.copy(st.moonDir).multiplyScalar(LIGHT_DISTANCE);

    this.hemi.color.copy(key.hemiSky);
    this.hemi.groundColor.copy(key.hemiGround);
    // Langit mendung menjadi sumber cahaya yang luas: cahaya hemisfer bertambah selama matahari masih di atas.
    this.hemi.intensity = key.hemiI * (1 + 0.9 * cloudy * sunUp) * (on.hemi ? 1 : 0);
    this.ambient.intensity = key.ambI * (on.ambient ? 1 : 0);
    // Kembang api meledak di atas pulau, jadi kilatannya masuk ke sisi langit cahaya hemisfer. Warna lampu
    // dikalikan intensitasnya dulu supaya bisa dijumlahkan dengan warna kilatan.
    if (this.flash.r + this.flash.g + this.flash.b > 0.001 && on.hemi) {
      this.hemi.color.multiplyScalar(this.hemi.intensity).add(this.flash);
      this.hemi.groundColor.multiplyScalar(this.hemi.intensity);
      this.hemi.intensity = 1;
    }

    // Kabut berwarna sama dengan horizon langit agar pulau menyatu dengan cakrawala.
    this.scene.fog.color.copy(key.horizon);
    this.scene.fog.density = key.fog * this.fogScale;

    const u = this.sky.uniforms;
    u.uZenith.value.copy(key.zenith);
    u.uHorizon.value.copy(key.horizon);
    u.uSunDir.value.copy(st.sunDir);
    u.uSunColor.value.copy(key.sun);
    u.uGlow.value = key.glow * clear;
    u.uSunVisible.value = clear;
    u.uMoonDir.value.copy(st.moonDir);
    u.uMoonVisible.value = smoothstep(moonHeight, -0.03, 0.03) * (0.3 + 0.7 * st.night) * clear;
    u.uStars.value = st.stars * clear;
    u.uOvercast.value = cloudy;

    st.sunRadiance.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    st.moonRadiance.copy(this.moon.color).multiplyScalar(this.moon.intensity);
    st.skyAmbient
      .copy(this.hemi.color)
      .multiplyScalar(this.hemi.intensity)
      .add(_tmp.copy(this.ambient.color).multiplyScalar(this.ambient.intensity));
    st.ambient
      .copy(this.hemi.groundColor)
      .lerp(this.hemi.color, 0.6)
      .multiplyScalar(this.hemi.intensity)
      .add(_tmp.copy(this.ambient.color).multiplyScalar(this.ambient.intensity));
  }

  // Warna langit, cakrawala, dan cahaya hemisfer mendekati warna awan hujan sebesar amount (0..1).
  tintOvercast(key, amount) {
    const sky = 0.35 * luminance(key.zenith) + 0.65 * luminance(key.horizon);
    const pull = (color, level) => color.lerp(_tmp.copy(OVERCAST_TINT).multiplyScalar(level), 0.88 * amount);
    pull(key.zenith, sky * 0.8);
    pull(key.horizon, sky * 1.05);
    pull(key.hemiSky, luminance(key.hemiSky) * 1.25);
  }
}
