// Efek suara sintetis dengan Web Audio API (tanpa berkas audio).
// AudioContext baru dibuat saat interaksi pertama pengguna sesuai kebijakan autoplay browser.

let ctx = null;
let master = null;
export const soundSettings = { enabled: true, volume: 0.6 };

function audio() {
  if (!soundSettings.enabled) return null;
  if (!ctx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    ctx = new AudioContextClass();
    master = ctx.createGain();
    master.connect(ctx.destination);
    // Tab disembunyikan: loop animasi berhenti, jadi suara hujan yang berulang juga dihentikan.
    document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume()));
  }
  if (ctx.state === 'suspended') ctx.resume();
  master.gain.value = soundSettings.volume;
  return ctx;
}

// Dipanggil panel Pengaturan setelah volume diubah, supaya suara yang sedang berbunyi ikut berubah.
export function applyVolume() {
  if (master) master.gain.value = soundSettings.volume;
}

// Noise putih sepanjang seconds detik, bahan dasar desis, cipratan, dan hujan. envelope(x) mengatur bentuk
// keras-lemahnya, x = 0..1 dari awal sampai akhir.
function noiseBuffer(ac, seconds, envelope = null) {
  const length = Math.floor(ac.sampleRate * seconds);
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (envelope ? envelope(i / length) : 1);
  return buffer;
}

// Suara hujan: noise putih 3 detik yang diulang, disaring agar mirip gemuruh butir air. level 0..1 mengikuti
// derasnya hujan. Dipanggil setiap frame; node audio hanya disentuh bila level berubah.
let rain = null; // { source, gain, level }

export function setRainSound(level) {
  if (level < 0.01 || !soundSettings.enabled) {
    if (!rain) return;
    const { source, gain } = rain;
    rain = null;
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    source.stop(ctx.currentTime + 1);
    return;
  }
  if (!rain) {
    const ac = audio();
    if (!ac) return;
    const source = ac.createBufferSource();
    source.buffer = noiseBuffer(ac, 3);
    source.loop = true;
    const low = ac.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 3800;
    const high = ac.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 350;
    const gain = ac.createGain();
    gain.gain.value = 0;
    source.connect(low).connect(high).connect(gain).connect(master);
    source.start();
    rain = { source, gain, level: 0 };
  }
  if (Math.abs(level - rain.level) < 0.01) return;
  rain.level = level;
  rain.gain.gain.setTargetAtTime(0.13 * level, ctx.currentTime, 0.2);
}

// Gong: jumlah beberapa sinus dengan rasio frekuensi tak harmonis dan peluruhan eksponensial.
// Dua osilator yang frekuensinya sedikit berbeda menghasilkan "ombak" (beating) khas gong.
export function playGong(strength = 1) {
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime;
  const base = 82;
  const partials = [
    [1.0, 1.0, 6.0],
    [1.006, 0.6, 5.5],
    [2.08, 0.35, 3.2],
    [2.93, 0.22, 2.4],
    [4.17, 0.12, 1.6],
    [5.43, 0.07, 1.1],
  ];
  for (const [ratio, amp, decay] of partials) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * ratio * 1.02, now);
    osc.frequency.exponentialRampToValueAtTime(base * ratio, now + 0.6); // nada sedikit turun
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.32 * amp * strength, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + decay + 0.05);
  }
}

// Desis api saat lentera dinyalakan: noise putih yang disaring lalu memudar.
export function playIgnite() {
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac, 0.6, (x) => 1 - x);
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(900, now);
  filter.frequency.exponentialRampToValueAtTime(2600, now + 0.4);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.25, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
  src.connect(filter).connect(gain).connect(master);
  src.start(now);
}

// Roket kembang api meluncur: desis singkat yang naik nadanya. loudness 0..1 menurut jarak.
export function playLaunch(loudness = 1) {
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac, 0.9, (x) => Math.sin(Math.PI * x));
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 6;
  filter.frequency.setValueAtTime(700, now);
  filter.frequency.exponentialRampToValueAtTime(2400, now + 0.9);
  const gain = ac.createGain();
  gain.gain.value = 0.16 * loudness;
  src.connect(filter).connect(gain).connect(master);
  src.start(now);
}

// Letupan kembang api: dentuman rendah dan gemeretak. delay (s) = jarak / laju bunyi, jadi ledakan yang jauh
// terlihat lebih dulu daripada terdengar.
export function playPop(distanceFactor = 1, delay = 0) {
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime + delay;
  const crackle = ac.createBufferSource();
  // Gemeretak: noise yang hanya muncul di sebagian kecil sampel, lalu memudar.
  crackle.buffer = noiseBuffer(ac, 1.1, (x) => (Math.random() < 0.02 ? 3 : 0.25) * Math.exp(-5 * x));
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2600;
  const cg = ac.createGain();
  cg.gain.value = 0.22 * distanceFactor;
  crackle.connect(filter).connect(cg).connect(master);
  crackle.start(now);
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(180, now);
  osc.frequency.exponentialRampToValueAtTime(40, now + 0.35);
  gain.gain.setValueAtTime(0.4 * distanceFactor, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
  osc.connect(gain).connect(master);
  osc.start(now);
  osc.stop(now + 0.55);
}

// Bunyi "duk" kelapa membentur tanah: nada rendah yang cepat turun, keras-lemahnya mengikuti kecepatan.
export function playThud(strength = 1) {
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(150, now);
  osc.frequency.exponentialRampToValueAtTime(55, now + 0.12);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.min(0.5, 0.12 + 0.08 * strength), now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
  osc.connect(gain).connect(master);
  osc.start(now);
  osc.stop(now + 0.2);
}

// Bunyi "tok" kelapa membentur kayu, genteng, batu, atau logam: dua nada pendek yang cepat padam.
// pitch (Hz) = nada dasar menurut bahan.
export function playKnock(strength = 1, pitch = 380) {
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime;
  for (const [ratio, amp, decay] of [[1, 1, 0.1], [2.4, 0.35, 0.05]]) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch * ratio, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * ratio * 0.7, now + decay);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.min(0.45, 0.1 + 0.07 * strength) * amp, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + decay + 0.02);
  }
}

// Cipratan air: noise yang disaring lowpass dengan frekuensi turun, ditambah "plung" bernada rendah.
export function playSplash(strength = 1) {
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac, 0.5, (x) => (1 - x) ** 2);
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2400, now);
  filter.frequency.exponentialRampToValueAtTime(500, now + 0.4);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(Math.min(0.45, 0.15 + 0.06 * strength), now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
  src.connect(filter).connect(gain).connect(master);
  src.start(now);

  const osc = ac.createOscillator();
  const og = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(320, now);
  osc.frequency.exponentialRampToValueAtTime(120, now + 0.15);
  og.gain.setValueAtTime(0.0001, now);
  og.gain.exponentialRampToValueAtTime(0.18, now + 0.01);
  og.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
  osc.connect(og).connect(master);
  osc.start(now);
  osc.stop(now + 0.22);
}
