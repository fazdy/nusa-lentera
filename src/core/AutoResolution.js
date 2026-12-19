import { CONFIG } from '../config.js';

// Resolusi otomatis (Tahap 12).
//
// Di Iris Plus 645 beban terbesar biasanya jumlah piksel yang diwarnai fragment shader. Di jendela 1440×820,
// pixel ratio 1,5 berarti kanvas 2160 × 1230 piksel dengan 4 sampel MSAA; pixel ratio 1,25 hanya 69 % dari
// jumlah itu. Diukur di MacBook ini (siang, seluruh pulau terlihat): 47,7 FPS pada 1,5 dan 60 FPS (batas layar)
// pada 1,25. Mematikan bayangan atau minimap masing-masing hanya menambah ±2,5 FPS.
//
// Aturannya:
//   1. FPS dirata-ratakan per jendela 2 detik. Frame yang macet (Pulau Baru dibangun, tab disembunyikan)
//      membatalkan jendela itu, jadi satu jeda panjang tidak menurunkan resolusi.
//   2. Dua jendela berturut-turut di bawah 30 FPS → pixel ratio turun 0,25 (paling rendah 0,75).
//   3. Jendela pertama setelah turun menguji hasilnya. Bila FPS naik kurang dari 10 %, beban frame bukan pada
//      jumlah piksel (melainkan di CPU atau jumlah verteks), jadi penurunan dibatalkan dan resolusi tidak
//      diturunkan di bawah nilai itu sampai FPS kembali jelas di atas 30 (≥ 33). Gambar tidak menjadi buram
//      tanpa manfaat.
//      Di MacBook ini, wireframe Mode Edukasi (±1,7 juta garis) masih terbantu: 22,4 FPS pada 1,5, lalu 25,1,
//      28,2, dan 32,4 pada 0,75, jadi resolusi turun sampai 0,75 dan target 30 FPS tercapai.
//   4. FPS bertahan di atas 55 selama 20 detik → pixel ratio naik 0,25, paling tinggi sampai batas
//      (1,5, atau 1 di Mode Hemat) dan tidak melebihi devicePixelRatio layar.
//   5. Bila resolusi harus turun lagi dalam 30 detik setelah naik, kenaikan itu dianggap gagal dan waktu
//      tunggu kenaikan berikutnya digandakan. Dengan begitu resolusi tidak naik-turun terus.
// Pengukurannya memakai waktu nyata (performance.now), bukan dt yang sudah dibatasi Loop.

const A = CONFIG.autoResolution;
const EPS = 1e-3;

export class AutoResolution {
  // getRatio(): pixel ratio yang sedang dipakai renderer.
  // setRatio(r): menerapkan pixel ratio baru.
  // onChange(r, fps, kind): dipanggil setelah resolusi diubah otomatis, kind = 'turun', 'naik', atau 'batal'.
  constructor({ getRatio, setRatio, onChange }) {
    this.getRatio = getRatio;
    this.setRatio = setRatio;
    this.onChange = onChange;
    this.enabled = true;
    this.ceiling = CONFIG.render.maxPixelRatio;
    this.raiseWait = A.raiseAfter;
    this.raisedAt = -Infinity; // waktu kenaikan terakhir (detik, menurut this.clock)
    this.clock = 0;
    this.last = 0;
    this.lastFps = 0;
    this.reset();
  }

  // Keadaan baru (dinyalakan, batas atas diganti): hasil uji penurunan sebelumnya tidak berlaku lagi.
  reset() {
    this.trial = null; // { from, fps }: penurunan yang hasilnya belum diukur
    this.floor = 0; // batas bawah setelah penurunan yang tidak menolong
    this.restart();
  }

  // Mulai mengukur dari awal, setelah jeda penyesuaian.
  restart(settle = A.settle) {
    this.settle = settle;
    this.time = 0;
    this.frames = 0;
    this.lowWindows = 0;
    this.highTime = 0;
  }

  setEnabled(on) {
    if (on === this.enabled) return;
    this.enabled = on;
    this.raiseWait = A.raiseAfter;
    this.reset();
  }

  setCeiling(ceiling) {
    this.ceiling = ceiling;
    this.reset();
  }

  // Batas atas yang benar-benar bisa dicapai: pixel ratio di atas devicePixelRatio tidak menambah piksel.
  get top() {
    return Math.min(this.ceiling, window.devicePixelRatio || 1);
  }

  // Dipanggil sekali setiap frame.
  update() {
    const now = performance.now();
    const dt = (now - this.last) / 1000;
    this.last = now;
    if (!this.enabled) return;
    if (dt <= 0 || dt > A.stall) {
      this.time = 0; // jendela yang memuat frame macet dibuang
      this.frames = 0;
      return;
    }
    this.clock += dt;
    if (this.settle > 0) {
      this.settle -= dt;
      return;
    }
    this.time += dt;
    this.frames += 1;
    if (this.time < A.window) return;

    const span = this.time;
    const fps = this.frames / span;
    this.lastFps = fps;
    this.time = 0;
    this.frames = 0;
    const ratio = this.getRatio();

    const trial = this.trial;
    this.trial = null;
    if (trial && fps < trial.fps * (1 + A.minGain)) {
      this.floor = trial.from;
      this.change(trial.from, fps, 'batal');
      return;
    }

    if (fps < A.lowFps) {
      this.highTime = 0;
      const bottom = Math.max(this.floor, CONFIG.render.minPixelRatio);
      if (++this.lowWindows < 2 || ratio <= bottom + EPS) return;
      if (this.clock - this.raisedAt < A.failWindow) this.raiseWait = Math.min(this.raiseWait * 2, A.maxRaiseWait);
      this.change(Math.max(bottom, ratio - A.step), fps, 'turun');
      this.trial = { from: ratio, fps };
      return;
    }
    this.lowWindows = 0;
    if (fps >= A.lowFps * (1 + A.minGain)) this.floor = 0; // beban berat sudah lewat: batas bawah dilepas
    if (fps < A.highFps || ratio >= this.top - EPS) {
      this.highTime = 0;
      return;
    }
    this.highTime += span;
    if (this.highTime < this.raiseWait) return;
    this.raisedAt = this.clock;
    this.change(Math.min(this.top, ratio + A.step), fps, 'naik');
  }

  change(ratio, fps, kind) {
    this.setRatio(ratio);
    this.restart();
    this.onChange?.(ratio, fps, kind);
  }
}
