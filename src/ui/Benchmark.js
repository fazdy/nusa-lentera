import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { WEATHER_PRESETS } from '../world/Weather.js';
import { EDU_TOOLS } from '../edu/Education.js';

// Uji performa otomatis (Tahap 12), untuk mengisi tabel uji performa di rencana (Bagian 9.2) di Chrome dan
// Safari. Tombolnya ada di panel Performa.
//
// Empat skenario dijalankan berurutan. Setiap skenario diberi 2 detik penyesuaian (cahaya, hujan, dan ukuran
// kanvas mengendap), lalu diukur 8 detik sambil kamera berputar satu kali mengelilingi pulau dari pandangan luas
// Mode Jelajah. Dengan begitu setiap sisi pulau ikut terhitung dan hasilnya bisa dibandingkan antarbrowser.
//
// Selama uji, pengaturan Performa memakai nilai bawaan (pixel ratio 1,5, bayangan, dan minimap), resolusi
// otomatis dimatikan supaya resolusinya tetap, alat Mode Edukasi dimatikan, dan jam dihentikan. Semua itu,
// termasuk cuaca, lentera, dan posisi kamera, dikembalikan setelah uji selesai atau dibatalkan dengan Esc.
//
// Yang dicatat per skenario:
//   FPS        = (jumlah frame − 1) / waktu nyata antara frame pertama dan terakhir (performance.now)
//   Frame 95 % = 95 % selang antarframe tidak lebih lama dari ini; menunjukkan gambar tersendat atau tidak
//   Draw call dan segitiga = rata-rata renderer.info per frame (pass utama dan minimap)

const SETTLE = 2; // s
const MEASURE = 8; // s, satu putaran kamera
const STALL = 500; // ms: selang antarframe sepanjang ini (tab disembunyikan) mengulang pengukuran skenario
const MAX_RESTARTS = 2;

// Pandangan luas yang sama dengan pandangan awal Mode Jelajah di seed 2026.
const ORBIT_DISTANCE = 0.96; // × lebar daratan
const ORBIT_ELEVATION = THREE.MathUtils.degToRad(19); // di atas cakrawala
const ORBIT_AZIMUTH = THREE.MathUtils.degToRad(32); // dari arah +z
const ORBIT_TARGET_Y = 7; // m

export const SCENARIOS = [
  { name: 'Siang, pengaturan bawaan', hour: 12, lanterns: false, rain: false, saver: false },
  { name: 'Malam, 8 lentera menyala', hour: 20.5, lanterns: true, rain: false, saver: false },
  { name: 'Malam dan hujan', hour: 20.5, lanterns: true, rain: true, saver: false },
  { name: 'Mode Hemat (siang)', hour: 12, lanterns: false, rain: false, saver: true },
];

const number = (value, digits = 0) =>
  value.toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const ratio = (value) => value.toLocaleString('id-ID', { maximumFractionDigits: 2 }); // 1,5 · 1 · 1,25

// Nama dan versi browser dari userAgent, untuk judul tabel hasil.
function browserName() {
  const ua = navigator.userAgent;
  const version = (pattern) => ua.match(pattern)?.[1] ?? '';
  if (/Edg\//.test(ua)) return `Edge ${version(/Edg\/(\d+)/)}`;
  if (/Firefox\//.test(ua)) return `Firefox ${version(/Firefox\/(\d+)/)}`;
  if (/Electron\/|Claude\//.test(ua)) return `Chromium ${version(/Chrome\/(\d+)/)} (browser bawaan aplikasi)`;
  if (/Chrome\//.test(ua)) return `Chrome ${version(/Chrome\/(\d+)/)}`;
  if (/Safari\//.test(ua)) return `Safari ${version(/Version\/([\d.]+)/)}`;
  return 'Browser tidak dikenal';
}

// Nama GPU dari WEBGL_debug_renderer_info (Safari dan Firefox bisa hanya memberi nama umum).
// "ANGLE (Intel, ANGLE Metal Renderer: Intel(R) Iris(TM) Plus Graphics 645, Unspecified Version)"
// → "Intel(R) Iris(TM) Plus Graphics 645 (ANGLE Metal)".
function gpuLabel(name) {
  const angle = String(name).match(/^ANGLE \((?:[^,]*, )?(?:ANGLE )?(\w+) Renderer: (.+?)(?:, [^,]*)?\)$/);
  if (angle) return `${angle[2]} (ANGLE ${angle[1]})`;
  return String(name).replace(/^ANGLE \((.*)\)$/, '$1');
}

function gpuName(gl) {
  const context = gl.getContext();
  const ext = context.getExtension('WEBGL_debug_renderer_info');
  return gpuLabel(ext ? context.getParameter(ext.UNMASKED_RENDERER_WEBGL) : context.getParameter(context.RENDERER));
}

export class Benchmark {
  // onToggle(): dipanggil saat uji mulai atau berhenti dan saat jendela hasil dibuka atau ditutup,
  // supaya App mengatur tombol yang berlaku (Input.setModal).
  constructor(app, { onToggle }) {
    this.app = app;
    this.onToggle = onToggle;
    this.running = false;
    this.results = [];
    this.buildDialog();
  }

  get dialogOpen() {
    return this.dialog.open;
  }

  // ---------- Menjalankan uji ----------

  start() {
    if (this.running) return;
    const { app } = this;
    this.hideDialog();
    app.demo.stop();
    app.deselect();
    app.fireworks.clear(); // kembang api yang sedang berlangsung akan mengacaukan pengukuran
    app.celebration = null;
    this.saved = this.snapshot();

    // Keadaan uji: pengaturan Performa bawaan, tanpa alat Mode Edukasi, jam berhenti, kamera tidak bisa diputar.
    app.education.setActive(false);
    app.onEducationChanged();
    app.setSaver(false, { quiet: true });
    app.dayNight.shadows = true;
    app.minimap.setVisible(true);
    app.autoResolution.setEnabled(false);
    app.setResolution(CONFIG.render.maxPixelRatio);
    app.ctx.paused = false;
    app.dayNight.paused = true;
    app.rig.setMode('jelajah', { instant: true, force: true });
    app.rig.setLocked(true);
    app.panel.gui.hide(); // panel tidak bisa diubah di tengah uji

    this.running = true;
    this.results = [];
    this.index = -1;
    this.onToggle();
    this.next();
  }

  snapshot() {
    const { app } = this;
    const w = app.weather;
    const edu = {};
    for (const tool of EDU_TOOLS) edu[tool] = app.education[tool];
    return {
      hour: app.dayNight.hour,
      clockPaused: app.dayNight.paused,
      paused: app.ctx.paused,
      weather: { ...w.snapshot() },
      weatherNow: { ...w.current },
      beforeRain: w.beforeRain,
      wetness: w.wetness,
      lit: app.island.lanterns.map((l) => l.lit),
      lighthouse: app.island.lighthouse.active,
      saver: app.saver,
      saverRestore: app.saverRestore,
      ratio: app.renderer.pixelRatioCap,
      auto: app.autoResolution.enabled,
      shadows: app.dayNight.shadows,
      minimap: app.minimap.visible,
      edu,
      mode: app.rig.mode,
      tourOnce: app.rig.tourOnce, // tur pembuka berakhir di Mode Jelajah, tur biasa berulang
      position: app.camera.position.clone(),
      target: app.controls.target.clone(),
    };
  }

  next() {
    const { app } = this;
    this.index += 1;
    if (this.index >= SCENARIOS.length) {
      this.finish();
      return;
    }
    const scenario = SCENARIOS[this.index];
    this.apply(scenario);
    this.restarts = 0;
    this.settle();
    app.hud.toast(`Uji performa ${this.index + 1}/${SCENARIOS.length}: ${scenario.name}. Tekan Esc untuk membatalkan.`, (SETTLE + MEASURE) * 1000);
  }

  apply({ hour, lanterns, rain, saver }) {
    const { app } = this;
    app.setSaver(saver, { quiet: true });
    app.dayNight.setHour(hour);
    // Cuaca langsung ke nilai akhirnya (tanpa transisi), supaya hujan sudah deras saat pengukuran dimulai.
    const w = app.weather;
    Object.assign(w, WEATHER_PRESETS[rain ? 'Hujan' : 'Cerah']);
    for (const key of Object.keys(w.current)) w.current[key] = w[key];
    w.wetness = rain ? 1 : 0;
    w.apply();
    // Lentera dinyalakan langsung, bukan lewat misi, jadi tidak ada kembang api; mercusuar ikut menyala.
    for (const lantern of app.island.lanterns) {
      if (lanterns) lantern.ignite();
      else lantern.extinguish();
    }
    app.island.lighthouse.setActive(lanterns);
  }

  // Kamera kembali ke awal putaran, lalu diam selama penyesuaian.
  settle() {
    const { app } = this;
    const b = app.terrain.landBounds;
    const target = new THREE.Vector3(b.center.x, ORBIT_TARGET_Y, b.center.y);
    const d = b.size * ORBIT_DISTANCE;
    const flat = Math.cos(ORBIT_ELEVATION) * d;
    app.camera.position.set(
      target.x + Math.sin(ORBIT_AZIMUTH) * flat,
      target.y + Math.sin(ORBIT_ELEVATION) * d,
      target.z + Math.cos(ORBIT_AZIMUTH) * flat,
    );
    app.controls.target.copy(target);
    app.controls.autoRotate = false;
    app.controls.update();
    this.phase = 'settle';
    this.phaseEnd = performance.now() + SETTLE * 1000;
    this.frames = [];
  }

  // Dipanggil App setiap frame, sebelum menggambar.
  update() {
    if (!this.running) return;
    const now = performance.now();
    if (now < this.phaseEnd) return;
    if (this.phase === 'settle') {
      this.phase = 'measure';
      this.phaseEnd = now + MEASURE * 1000;
      this.frames = [];
      const c = this.app.controls;
      c.autoRotate = true;
      c.autoRotateSpeed = 60 / MEASURE; // OrbitControls: kecepatan 1 = satu putaran per 60 detik
    } else {
      this.app.controls.autoRotate = false;
      this.results.push(this.measure());
      this.next();
    }
  }

  // Dipanggil App setiap frame, setelah menggambar. info: renderer.info.render untuk frame ini.
  record(info) {
    if (!this.running || this.phase !== 'measure') return;
    const now = performance.now();
    const f = this.frames;
    if (f.length && now - f[f.length - 1].t > STALL && this.restarts < MAX_RESTARTS) {
      this.restarts += 1; // tab sempat disembunyikan: skenario ini diukur ulang
      this.settle();
      return;
    }
    f.push({ t: now, calls: info.calls, triangles: info.triangles });
  }

  measure() {
    const { app } = this;
    const f = this.frames;
    const n = f.length;
    const gaps = [];
    for (let i = 1; i < n; i++) gaps.push(f[i].t - f[i - 1].t);
    gaps.sort((a, b) => a - b);
    const mean = (key) => f.reduce((sum, frame) => sum + frame[key], 0) / n;
    const canvas = app.renderer.domElement;
    return {
      name: SCENARIOS[this.index].name,
      fps: n > 1 ? (n - 1) / ((f[n - 1].t - f[0].t) / 1000) : 0,
      p95: gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * 0.95))] : 0,
      calls: Math.round(mean('calls')),
      triangles: Math.round(mean('triangles')),
      ratio: app.renderer.renderer.getPixelRatio(),
      width: canvas.width,
      height: canvas.height,
      frames: n,
    };
  }

  finish() {
    const { app } = this;
    this.restore();
    this.environment = {
      browser: browserName(),
      gpu: gpuName(app.renderer.renderer),
      viewport: `${app.renderer.width} × ${app.renderer.height}`,
      dpr: window.devicePixelRatio || 1,
      seed: app.seed,
      date: new Date(),
    };
    console.info(`Uji performa: ${this.environment.browser}, ${this.environment.gpu}`);
    console.table(
      this.results.map((r) => ({
        Skenario: r.name,
        FPS: +r.fps.toFixed(1),
        'Frame 95 % (ms)': +r.p95.toFixed(1),
        'Draw call': r.calls,
        Segitiga: r.triangles,
        Resolusi: `${r.ratio}× (${r.width} × ${r.height})`,
      })),
    );
    app.hud.toast('Uji performa selesai.');
    this.showDialog();
  }

  cancel() {
    if (!this.running) return;
    this.restore();
    this.app.hud.toast('Uji performa dibatalkan; pengaturan dikembalikan.');
  }

  restore() {
    const { app, saved: s } = this;
    this.running = false;
    app.controls.autoRotate = false;
    app.rig.setLocked(false);

    app.setSaver(false, { quiet: true });
    if (s.saver) {
      app.setSaver(true, { quiet: true });
      app.saverRestore = s.saverRestore;
    }
    app.dayNight.shadows = s.shadows;
    app.minimap.setVisible(s.minimap);
    app.setResolution(s.ratio);
    app.autoResolution.setEnabled(s.auto);

    const w = app.weather;
    Object.assign(w, s.weather);
    Object.assign(w.current, s.weatherNow);
    w.beforeRain = s.beforeRain;
    w.wetness = s.wetness;
    w.apply();
    app.island.lanterns.forEach((lantern, i) => {
      if (!s.lit[i]) lantern.extinguish();
      else if (lantern.ignite()) lantern.pop = 0; // sudah menyala sebelum uji: tanpa animasi baru menyala
    });
    app.island.lighthouse.setActive(s.lighthouse);

    app.dayNight.setHour(s.hour);
    app.dayNight.paused = s.clockPaused;
    app.ctx.paused = s.paused;
    for (const tool of EDU_TOOLS) app.education.set(tool, s.edu[tool]);
    app.onEducationChanged();

    if (s.mode === 'jelajah') app.rig.flyTo(s.position, s.target);
    else app.rig.setMode(s.mode, { once: s.mode === 'tur' && s.tourOnce });
    app.panel.gui.show();
    this.onToggle();
  }

  // ---------- Jendela hasil ----------

  buildDialog() {
    const dialog = document.createElement('dialog');
    dialog.className = 'help bench';
    dialog.setAttribute('aria-labelledby', 'bench-title');
    dialog.innerHTML = `
      <div class="help-box">
        <header class="help-head">
          <h2 id="bench-title">Hasil uji performa</h2>
          <button type="button" class="help-close" aria-label="Tutup hasil uji">Tutup <kbd>Esc</kbd></button>
        </header>
        <div class="bench-body">
          <p class="bench-env"></p>
          <table class="bench-table">
            <thead>
              <tr>
                <th scope="col">Skenario</th>
                <th scope="col">FPS</th>
                <th scope="col" title="95 % selang antarframe tidak lebih lama dari angka ini">Frame 95 %</th>
                <th scope="col">Draw call</th>
                <th scope="col">Segitiga</th>
                <th scope="col">Resolusi</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
          <p class="bench-note">Setiap skenario diukur 8 detik selama kamera berputar satu kali mengelilingi pulau.
            Selama uji, resolusi otomatis dimatikan dan pengaturan Performa memakai nilai bawaan. Draw call dan
            segitiga adalah rata-rata per frame untuk kamera utama dan minimap.</p>
          <div class="bench-actions">
            <button type="button" class="bench-copy">Salin tabel</button>
            <button type="button" class="bench-again">Ulangi uji</button>
          </div>
        </div>
      </div>`;
    document.body.append(dialog);
    this.dialog = dialog;
    this.envEl = dialog.querySelector('.bench-env');
    this.rowsEl = dialog.querySelector('tbody');
    this.copyButton = dialog.querySelector('.bench-copy');

    dialog.querySelector('.help-close').addEventListener('click', () => this.hideDialog());
    dialog.querySelector('.bench-again').addEventListener('click', () => this.start());
    this.copyButton.addEventListener('click', () => this.copy());
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => (pressedOutside = event.target === dialog));
    dialog.addEventListener('click', (event) => {
      if (pressedOutside && event.target === dialog) this.hideDialog();
    });
    dialog.addEventListener('close', () => this.onToggle());
  }

  showDialog() {
    const env = this.environment;
    const date = env.date.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
    this.envEl.textContent =
      `${env.browser} · ${env.gpu} · jendela ${env.viewport} · devicePixelRatio ${ratio(env.dpr)} · ` +
      `seed ${env.seed} · ${date}`;
    this.rowsEl.innerHTML = this.results
      .map(
        (r) => `
        <tr class="${r.fps < CONFIG.autoResolution.lowFps ? 'low' : ''}">
          <th scope="row">${r.name}</th>
          <td>${number(r.fps, 1)}</td>
          <td>${number(r.p95, 1)} ms</td>
          <td>${number(r.calls)}</td>
          <td>${number(r.triangles)}</td>
          <td>${ratio(r.ratio)}× <span>(${r.width} × ${r.height})</span></td>
        </tr>`,
      )
      .join('');
    this.copyButton.textContent = 'Salin tabel';
    this.dialog.showModal();
    this.onToggle();
  }

  hideDialog() {
    if (this.dialog.open) this.dialog.close(); // memicu event 'close'
  }

  // Tabel Markdown, siap ditempel ke dokumen atau tabel slide.
  get text() {
    const env = this.environment;
    const head = `Uji performa Nusa Lentera: ${env.browser}, ${env.gpu}, jendela ${env.viewport}, devicePixelRatio ${ratio(env.dpr)}`;
    const rows = this.results.map(
      (r) =>
        `| ${r.name} | ${number(r.fps, 1)} | ${number(r.p95, 1)} ms | ${number(r.calls)} | ${number(r.triangles)} | ` +
        `${ratio(r.ratio)}× (${r.width} × ${r.height}) |`,
    );
    return [head, '', '| Skenario | FPS | Frame 95 % | Draw call | Segitiga | Resolusi |', '|---|---|---|---|---|---|', ...rows].join('\n');
  }

  async copy() {
    try {
      await navigator.clipboard.writeText(this.text);
      this.copyButton.textContent = 'Tabel tersalin';
    } catch {
      console.info(this.text); // clipboard ditolak (misalnya bukan https): teks tetap bisa disalin dari console
      this.copyButton.textContent = 'Gagal menyalin; tabel ada di console';
    }
  }
}
