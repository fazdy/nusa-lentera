import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { CONFIG } from '../config.js';
import { WEATHER_PRESETS } from '../world/Weather.js';
import { PHONG_PRESETS, PHONG_COLOR } from '../objects/Gong.js';
import { soundSettings, applyVolume } from '../utils/Sound.js';
import { DEMO_LIST } from './BonusDemo.js';

// Panel Pengaturan (lil-gui) di kanan atas. Panel ini hanya menghubungkan kontrol ke modul lain; tidak ada
// perhitungan grafika di sini.
//
// Kontrol yang didaftarkan lewat setting() dikembalikan ke nilai awalnya oleh tombol "Pengaturan awal".
// Pemakaian getter/setter dengan listen() membuat panel selalu menampilkan keadaan sebenarnya, misalnya
// saat mode kamera diganti lewat tombol C atau minimap lewat tombol M.

const SMALL_SCREEN = '(max-width: 540px), (max-height: 480px)'; // ponsel tegak dan mendatar, sama dengan styles.css
const DEMO_ROOM = '(min-width: 1000px)'; // layar yang cukup lebar untuk panel dan peragaan sekaligus

const CUSTOM = 'Atur sendiri'; // pilihan prasetel saat nilainya sudah digeser pengguna

// Alat Mode Edukasi: [nama properti di Education, label, keterangan saat kursor di atasnya].
const EDU_TOOL_LABELS = [
  ['wireframe', 'Wireframe', 'Semua mesh digambar sebagai garis tepi segitiga (material.wireframe)'],
  ['normals', 'Vektor normal', 'Normal setiap vertex objek terpilih, ditransformasi dengan matriks normal (M⁻¹)ᵀ'],
  ['bounds', 'Kotak pembatas', 'OBB biru muda (ikut berputar), AABB kuning (sejajar sumbu dunia), dan sumbu lokal objek terpilih'],
  ['axes', 'Sumbu dan grid 10 m', 'Sumbu dunia x merah, y hijau, z biru, dan grid 10 m setinggi permukaan laut'],
  ['lights', 'Helper lampu', 'Directional (matahari, bulan), hemisphere, point (lentera, obor), dan spot (mercusuar)'],
  ['frustum', 'Frustum bayangan', 'Kotak kamera ortografis shadow map matahari: hanya benda di dalamnya yang berbayang'],
  ['stats', 'Statistik renderer', 'Draw call, segitiga, garis, titik, program, geometri, dan tekstur di HUD'],
  ['mvp', 'Matriks MVP', 'Matriks M, V, P, P·V·M dan perjalanan titik pivot ke layar di panel info'],
  ['uv', 'Tekstur UV (papan catur)', 'Tekstur diganti papan catur A1–H8 dengan repeat dan wrapping yang sama'],
  ['tour', 'Lintasan tur', 'Kurva Catmull-Rom kamera Mode Tur dan arah pandang di setiap stasiun'],
];

function matchPreset(presets, values) {
  const match = Object.entries(presets).find(([, p]) => Object.entries(p).every(([key, v]) => values[key] === v));
  return match ? match[0] : CUSTOM;
}

export class ControlPanel {
  constructor(app) {
    this.app = app;
    this.settings = [];
    this.gui = new GUI({ title: 'Pengaturan', width: 260 });

    this.buildTime();
    this.buildCamera();
    this.buildLight();
    this.buildWeather();
    this.buildPhong();
    this.buildEducation();
    this.buildDemo();
    this.buildPerformance();
    this.buildSound();
    this.buildIsland();
    this.buildReset();

    // Hanya grup Waktu yang terbuka, jadi semua judul grup terlihat sekaligus.
    this.gui.folders.forEach((folder, i) => i > 0 && folder.close());
    for (const folder of this.gui.folders) folder.$title.addEventListener('click', () => this.makeRoom(folder));
    // Layar kecil (ponsel): panel dilipat agar pemandangan tidak tertutup. Ketuk judulnya untuk membuka.
    // Jendela desktop yang dipersempit sampai seukuran ponsel juga melipat panelnya.
    const small = window.matchMedia(SMALL_SCREEN);
    if (small.matches) this.gui.close();
    small.addEventListener?.('change', (event) => event.matches && this.gui.close());
  }

  // Grup yang baru dibuka tidak boleh mendorong panel sampai menutupi minimap: bila semua grup yang terbuka
  // tidak muat di atas minimap, grup lainnya dilipat. Bila satu grup saja sudah tidak muat (misalnya grup
  // Edukasi di layar setinggi 720 px), tinggi panel dibatasi CSS sampai di atas minimap dan isinya digulir.
  makeRoom(opened) {
    if (opened._closed) return;
    const { folders } = this.gui;
    const rows = folders.reduce((n, f) => n + 1 + (f._closed ? 0 : f.controllers.length), 1); // 1: judul panel
    const room = window.innerHeight - this.app.minimap.space;
    if (rows * opened.$title.offsetHeight <= room) return;
    for (const folder of folders) if (folder !== opened && !folder._closed) folder.openAnimated(false);
  }

  setting(controller) {
    this.settings.push(controller);
    return controller;
  }

  // Baris keterangan yang hanya dibaca.
  readout(folder, object, property, name) {
    const controller = folder.add(object, property).name(name).disable().listen();
    controller.domElement.classList.add('readout');
    return controller;
  }

  buildTime() {
    const { dayNight: dn, ctx } = this.app;
    const folder = this.gui.addFolder('Waktu');
    const hour = this.setting(folder.add(dn, 'hour', 0, 23.99, 0.01).onChange((value) => dn.setHour(value)));
    // Kolom angka lil-gui menampilkan jam desimal (16,75), padahal HUD menulis 16.45. Kolom itu disembunyikan
    // lewat CSS dan jamnya ditulis di label dengan format yang sama seperti HUD.
    hour.domElement.classList.add('slider-only');
    const refresh = hour.updateDisplay.bind(hour);
    let clock = '';
    hour.updateDisplay = () => {
      if (clock !== dn.clock) hour.name(`Jam <strong>${(clock = dn.clock)}</strong>`);
      return refresh();
    };
    hour.updateDisplay();
    hour.listen();
    this.setting(folder.add(dn, 'speed', 0, 30, 0.5).name('Laju (jam/menit)'));
    this.setting(folder.add(dn, 'paused').name('Jeda jam (N)').listen());
    this.setting(folder.add(ctx, 'paused').name('Jeda animasi (P)').listen());
    const jump = {
      pagi: () => dn.setHour(7),
      siang: () => dn.setHour(12),
      senja: () => dn.setHour(17.75),
      malam: () => dn.setHour(20.5),
    };
    folder.add(jump, 'pagi').name('Pagi (07.00)');
    folder.add(jump, 'siang').name('Siang (12.00)');
    folder.add(jump, 'senja').name('Senja (17.45)');
    folder.add(jump, 'malam').name('Malam (20.30)');
  }

  buildCamera() {
    const { rig, minimap } = this.app;
    const folder = this.gui.addFolder('Kamera');
    const proxy = {
      get mode() {
        return rig.mode;
      },
      set mode(mode) {
        rig.setMode(mode);
      },
      tur: () => rig.setMode('tur', { fromStart: true }),
    };
    folder.add(proxy, 'mode', { Jelajah: 'jelajah', Penjaga: 'penjaga', Tur: 'tur' }).name('Mode (C)').listen();
    this.setting(folder.add(minimap, 'visible').name('Minimap (M)').listen().onChange((v) => minimap.setVisible(v)));
    folder.add(proxy, 'tur').name('Tur dari awal');
  }

  // Sakelar lampu: lampu tidak disembunyikan (visible tetap true) melainkan intensitasnya dibuat 0,
  // supaya jumlah lampu tetap dan shader tidak perlu dikompilasi ulang.
  buildLight() {
    const { app } = this;
    const dn = app.dayNight;
    const folder = this.gui.addFolder('Cahaya');
    this.setting(folder.add(dn.enabled, 'sun').name('Matahari (Directional)'));
    this.setting(folder.add(dn.enabled, 'moon').name('Bulan (Directional)'));
    this.setting(folder.add(dn.enabled, 'hemi').name('Langit (Hemisphere)'));
    this.setting(folder.add(dn.enabled, 'ambient').name('Ambient'));
    this.setting(folder.add(app.lightPool, 'enabled').name('Lentera, obor (Point)'));
    const proxy = {
      get mercusuar() {
        return app.island.lighthouse.active;
      },
      set mercusuar(on) {
        app.island.lighthouse.setActive(on);
      },
      // Lewat Quest, jadi progres, percikan, dan event misi selesai tetap berlaku.
      nyalakan: () => app.island.lanterns.forEach((l) => app.quest.ignite(l)),
      padamkan: () => {
        app.demo.stop(); // peragaan misi tidak menyalakannya lagi
        app.resetQuest();
      },
    };
    folder.add(proxy, 'mercusuar').name('Mercusuar (Spot)').listen();
    // Eksposur: pengali cahaya sebelum tone mapping ACES (uniform, tanpa kompilasi ulang).
    this.setting(folder.add(app.renderer.renderer, 'toneMappingExposure', 0.4, 2, 0.05).name('Eksposur'));
    folder.add(proxy, 'nyalakan').name('Nyalakan 8 lentera');
    folder.add(proxy, 'padamkan').name('Padamkan lentera');
  }

  buildWeather() {
    const { weather } = this.app;
    const folder = this.gui.addFolder('Cuaca');
    const proxy = {
      get preset() {
        return matchPreset(WEATHER_PRESETS, weather);
      },
      set preset(name) {
        weather.setPreset(name);
      },
    };
    folder.add(proxy, 'preset', [...Object.keys(WEATHER_PRESETS), CUSTOM]).name('Prasetel').listen();
    this.setting(folder.add(weather, 'rain', 0, 1, 0.05).name('Hujan (R)').listen());
    this.setting(folder.add(weather, 'wind', 0, 3, 0.1).name('Angin (×)').listen());
    this.setting(folder.add(weather, 'fog', 0, 6, 0.1).name('Kabut (×)').listen());
    this.setting(folder.add(weather, 'waves', 0, 2.5, 0.1).name('Gelombang (×)').listen());
    this.setting(folder.add(weather, 'clouds').name('Awan').listen());
  }

  // Koefisien model pencahayaan Phong pada gong (shader buatan sendiri, shaders/phong.frag).
  buildPhong() {
    const { app } = this;
    const values = { ...PHONG_PRESETS['Perunggu (awal)'], color: PHONG_COLOR };
    app.phong = values;
    const apply = () => app.island.gong.setPhong(values);
    const folder = this.gui.addFolder('Material Phong (gong)');
    const proxy = {
      get preset() {
        return matchPreset(PHONG_PRESETS, values);
      },
      set preset(name) {
        Object.assign(values, PHONG_PRESETS[name]);
        apply();
      },
      lihat: () => app.viewGong(),
    };
    folder.add(proxy, 'lihat').name('Lihat gong dari dekat');
    folder.add(proxy, 'preset', [...Object.keys(PHONG_PRESETS), CUSTOM]).name('Prasetel').listen();
    this.setting(folder.add(values, 'ka', 0, 1, 0.01).name('ka (ambient)').listen().onChange(apply));
    this.setting(folder.add(values, 'kd', 0, 1, 0.01).name('kd (difus)').listen().onChange(apply));
    this.setting(folder.add(values, 'ks', 0, 1, 0.01).name('ks (spekular)').listen().onChange(apply));
    this.setting(folder.add(values, 'alpha', 1, 200, 1).name('α (kilau)').listen().onChange(apply));
    this.setting(folder.addColor(values, 'color').name('Warna dasar').onChange(apply));
  }

  // Mode Edukasi (edu/Education.js). Sakelar pertama sama dengan tombol G; sakelar lain menyalakan satu alat.
  buildEducation() {
    const { app } = this;
    const { education } = app;
    const folder = this.gui.addFolder('Edukasi');
    const mode = {
      get on() {
        return education.active;
      },
      set on(value) {
        app.setEducation(value);
      },
    };
    this.setting(folder.add(mode, 'on').name('Mode Edukasi (G)').listen());
    for (const [tool, label, hint] of EDU_TOOL_LABELS) {
      const controller = folder.add(education, tool).name(label).listen();
      controller.onChange((value) => app.setEducationTool(tool, value));
      controller.domElement.title = hint;
      this.setting(controller);
    }
  }

  // Satu tombol untuk setiap fitur bonus (ui/BonusDemo.js). Di layar sempit panel dilipat dulu supaya
  // peragaannya terlihat.
  buildDemo() {
    const { app } = this;
    const folder = this.gui.addFolder('Peragaan bonus');
    for (const { id, label } of DEMO_LIST) {
      const run = () => {
        if (!window.matchMedia(DEMO_ROOM).matches) this.gui.close();
        app.demo.start(id);
      };
      folder.add({ run }, 'run').name(label);
    }
  }

  // Tahap 12: Mode Hemat, resolusi (manual atau otomatis), bayangan, grafik FPS, angka renderer.info, dan uji
  // performa empat skenario. Kotak centang memakai listen() karena Mode Hemat, resolusi otomatis, dan uji
  // performa juga mengubah nilainya.
  buildPerformance() {
    const { app } = this;
    const folder = this.gui.addFolder('Performa');
    const proxy = {
      get hemat() {
        return app.saver;
      },
      set hemat(on) {
        app.setSaver(on);
      },
      get resolusi() {
        return app.renderer.pixelRatioCap;
      },
      set resolusi(ratio) {
        app.setResolutionManual(ratio);
      },
      get otomatis() {
        return app.autoResolution.enabled;
      },
      set otomatis(on) {
        app.setAutoResolution(on);
      },
      get kanvas() {
        const { width, height } = app.renderer.domElement;
        return `${width} × ${height} px`;
      },
      get grafik() {
        return app.statsVisible;
      },
      set grafik(on) {
        app.setStatsVisible(on);
      },
      get drawCall() {
        return app.frameStats.calls.toLocaleString('id-ID');
      },
      get segitiga() {
        return app.frameStats.triangles.toLocaleString('id-ID');
      },
      uji: () => app.benchmark.start(), // panel disembunyikan selama uji
    };
    const hint = (controller, text) => {
      controller.domElement.title = text;
      return controller;
    };
    const { minPixelRatio, maxPixelRatio } = CONFIG.render;
    const { lowFps, highFps } = CONFIG.autoResolution;
    // Urutan pendaftaran = urutan "Pengaturan awal": Mode Hemat dilepas dulu, lalu resolusi, lalu otomatisnya.
    this.setting(hint(folder.add(proxy, 'hemat').name('Mode Hemat').listen(), 'Resolusi 1×, bayangan matahari dan minimap mati, tetes hujan separuh'));
    this.setting(
      hint(
        folder.add(proxy, 'resolusi', minPixelRatio, maxPixelRatio, 0.25).name('Resolusi (piksel/px)').listen(),
        'Batas pixel ratio kanvas. Mengubahnya sendiri mematikan resolusi otomatis.',
      ),
    );
    this.setting(
      hint(
        folder.add(proxy, 'otomatis').name('Resolusi otomatis').listen(),
        `Turun 0,25 bila rata-rata FPS di bawah ${lowFps}, naik lagi bila FPS bertahan di atas ${highFps}`,
      ),
    );
    hint(this.readout(folder, proxy, 'kanvas', 'Ukuran kanvas'), 'Jumlah piksel yang digambar = ukuran jendela × pixel ratio');
    this.setting(folder.add(app.dayNight, 'shadows').name('Bayangan matahari').listen());
    this.setting(folder.add(proxy, 'grafik').name('Grafik FPS').listen());
    this.readout(folder, proxy, 'drawCall', 'Draw call per frame');
    this.readout(folder, proxy, 'segitiga', 'Segitiga per frame');
    hint(folder.add(proxy, 'uji').name('Uji performa (±45 detik)'), 'Empat skenario rencana uji: siang, malam dengan 8 lentera, malam dan hujan, Mode Hemat');
  }

  buildSound() {
    const folder = this.gui.addFolder('Suara');
    this.setting(folder.add(soundSettings, 'enabled').name('Suara aktif'));
    this.setting(folder.add(soundSettings, 'volume', 0, 1, 0.05).name('Volume').onChange(applyVolume));
  }

  // Bonus prosedural: pulau lain dari seed acak.
  buildIsland() {
    const { app } = this;
    const folder = this.gui.addFolder('Pulau');
    const proxy = {
      get seed() {
        return String(app.seed);
      },
      acak: () => app.regenerate(Math.floor(Math.random() * 100000)),
      awal: () => app.regenerate(CONFIG.seed),
    };
    this.readout(folder, proxy, 'seed', 'Seed');
    folder.add(proxy, 'acak').name('Pulau Baru');
    folder.add(proxy, 'awal').name('Kembali ke seed awal');
  }

  buildReset() {
    const { app } = this;
    const folder = this.gui.addFolder('Reset');
    const actions = {
      pengaturan: () => {
        this.resetSettings();
        app.hud.toast('Semua pengaturan kembali ke nilai awal.');
      },
      objek: () => app.resetObjects(),
      misi: () => {
        app.demo.stop();
        app.resetQuest();
        app.hud.toast('Misi diulang: kedelapan lentera padam.');
      },
    };
    folder.add(actions, 'pengaturan').name('Pengaturan awal');
    folder.add(actions, 'objek').name('Posisi semua objek');
    folder.add(actions, 'misi').name('Ulangi misi lentera');
  }

  resetSettings() {
    for (const controller of this.settings) controller.reset();
  }
}
