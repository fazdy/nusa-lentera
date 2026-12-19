import * as THREE from 'three';
import Stats from 'three/addons/libs/stats.module.js';
import { CONFIG } from './config.js';
import { Renderer } from './core/Renderer.js';
import { Loop } from './core/Loop.js';
import { AutoResolution } from './core/AutoResolution.js';
import { Input } from './core/Input.js';
import { CameraRig, MODE_INFO } from './core/CameraRig.js';
import { TourPath } from './core/TourPath.js';
import { LAYERS, mainOnly } from './core/Layers.js';
import { buildObstacleBoxes } from './physics/Obstacles.js';
import { setMaxAnisotropy } from './utils/Textures.js';
import { Materials } from './utils/Materials.js';
import { Island, ISLAND_STEPS, WIND_DIR } from './world/Island.js';
import { Random } from './utils/Random.js';
import { windUniforms } from './objects/Trees.js';
import { Clouds } from './objects/Clouds.js';
import { Birds } from './objects/Birds.js';
import { Character, THROW_RELEASE } from './objects/Character.js';
import { Patrol } from './objects/Patrol.js';
import { CharacterMotor } from './physics/CharacterMotor.js';
import { SelectionPulse } from './fx/SelectionPulse.js';
import { ParticlePool } from './fx/ParticlePool.js';
import { Rain } from './fx/Rain.js';
import { Fireflies } from './fx/Fireflies.js';
import { Fireworks } from './fx/Fireworks.js';
import { Coconuts, COCONUT } from './physics/Coconuts.js';
import { COCONUT_RADIUS } from './objects/Coconut.js';
import { Quest } from './interaction/Quest.js';
import { playIgnite, playKnock } from './utils/Sound.js';
import { LightPool } from './fx/LightPool.js';
import { Water } from './world/Water.js';
import { Sky } from './world/Sky.js';
import { DayNight } from './world/DayNight.js';
import { Weather } from './world/Weather.js';
import { KeeperControl } from './interaction/KeeperControl.js';
import { Picker } from './interaction/Picker.js';
import { Selection } from './interaction/Selection.js';
import { Transformer } from './interaction/Transformer.js';
import { SelectionRing } from './fx/SelectionRing.js';
import { Minimap } from './ui/Minimap.js';
import { Hud } from './ui/Hud.js';
import { InfoPanel } from './ui/InfoPanel.js';
import { TouchControls } from './ui/TouchControls.js';
import { Help } from './ui/Help.js';
import { ControlPanel } from './ui/ControlPanel.js';
import { BonusDemo } from './ui/BonusDemo.js';
import { Benchmark } from './ui/Benchmark.js';
import { Education } from './edu/Education.js';

const GIZMO_LABEL = { translate: 'Geser (translasi)', rotate: 'Putar (rotasi)', scale: 'Skala' };
const IGNITE_DELAY = 0.3; // s setelah obor mulai diangkat, sumbu pelita tersulut
const NARROW_SCREEN = 640; // px: di bawah ini petunjuk dan panel info berebut tempat di bagian bawah layar
const TITLE_SHIFT_TIME = 1.6; // s: pulau bergeser dari samping judul ke tengah layar setelah Mulai
// Nada benturan kelapa (Hz) menurut nama material; material lain memakai nada kayu.
const KNOCK_PITCH = { Genteng: 560, Batu: 250, LogamGelap: 900, LogamMerah: 900, Kaca: 1100, KainLayar: 160, Bambu: 480 };
const FLASH_GAIN = 0.3; // kuat kilatan kembang api pada cahaya langit pulau
const CELEBRATION_DELAY = 1.1; // s antara lentera terakhir menyala dan kamera terbang ke mercusuar
const FIREWORKS_HOUR = 19.5; // kembang api selalu diputar di langit gelap
const PHASE_SETTLE = 0.6; // s: fase hari harus bertahan selama ini sebelum pesannya tampil
// Pesan resolusi otomatis (core/AutoResolution.js). r = pixel ratio baru, fps = rata-rata yang memicunya.
const AUTO_RES_MESSAGE = {
  turun: (r, fps) => `Rata-rata ${fps} FPS, di bawah 30: resolusi otomatis turun ke ${r}×.`,
  naik: (r, fps) => `FPS stabil di ${fps}: resolusi otomatis naik lagi ke ${r}×.`,
  batal: (r) => `Resolusi kembali ke ${r}×: menurunkannya tidak menambah FPS, jadi bebannya bukan pada jumlah piksel.`,
};
// Pesan pergantian fase hari selama misi belum selesai. n = jumlah lentera yang masih padam.
const PHASE_MESSAGE = {
  Senja: (n) => `Senja tiba. ${n} lentera belum menyala: masuk Mode Penjaga, lalu dekati titik abu-abu di minimap.`,
  Malam: (n) => `Malam tiba dan ${n} lentera masih padam.`,
};

// Pembagian bilah progres layar pembuka, kira-kira sebanding dengan lama setiap bagian.
const PROGRESS = { build: 0.37, shaders: 0.47, firstFrame: 0.16 };
const UP = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _spin = new THREE.Vector3();
const _wind = new THREE.Vector2();
const _sight = new THREE.Vector3();

// Menunggu sampai browser sempat menggambar. requestAnimationFrame berjalan tepat sebelum penggambaran dan
// setTimeout sesudahnya. Batas 120 ms menjaga proses memuat tetap jalan di tab yang tersembunyi, karena
// requestAnimationFrame tidak dipanggil di sana.
function nextPaint() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
    setTimeout(resolve, 120);
  });
}

// App merangkai semua modul dan menjalankan loop utama.
//
// Alur: new App() → load() membangun dunia selangkah demi selangkah sambil melaporkan progres ke layar
// pembuka → loop berjalan dan pulau tampil di belakang judul → start() saat tombol Mulai ditekan.
//
// Isi dunia: pulau prosedural, siklus siang–malam, cuaca, dan Penjaga Lentera (berpatroli atau dikendalikan
// pemain). Interaksi: tiga mode kamera, klik objek, gizmo transformasi, misi lentera, dan lempar kelapa.
export class App {
  constructor(container, startScreen) {
    this.container = container;
    this.startScreen = startScreen;
    this.started = false; // true setelah tombol Mulai ditekan
    this.seed = CONFIG.seed;
    // Konteks yang diteruskan ke update() setiap objek beranimasi.
    this.ctx = { time: 0, paused: false, night: 0, wind: 1, water: null };
    this.loadTimes = []; // [{ label, ms }] untuk catatan performa
  }

  // ---------- Memuat dan memulai ----------

  // Membangun dunia langkah demi langkah. Di antara dua langkah browser diberi kesempatan menggambar,
  // jadi bilah progres di layar pembuka bergerak sesuai pekerjaan yang benar-benar sudah selesai.
  // report(fraction 0..1, label)
  async load(report) {
    const t0 = performance.now();
    this.island = new Island(this.seed, { deferred: true });
    const steps = [
      { label: 'Menyiapkan WebGL 2', weight: 2, run: () => this.setupRenderer() },
      ...ISLAND_STEPS.map((step) => ({ ...step, run: () => step.run(this.island) })),
      { label: 'Mengisi laut dan langit', weight: 2, run: () => this.setupWorld() },
      { label: 'Menyiapkan Penjaga dan misi', weight: 2, run: () => this.setupInteraction() },
      { label: 'Menyiapkan panel dan kontrol', weight: 1, run: () => this.setupUi() },
    ];
    const total = steps.reduce((sum, step) => sum + step.weight, 0);
    let done = 0;
    for (const { label, weight, run } of steps) {
      report((done / total) * PROGRESS.build, label);
      await nextPaint();
      this.timeStep(label, run);
      done += weight;
    }

    const t1 = performance.now();
    await this.compileShaders((ready, count) =>
      report(PROGRESS.build + (ready / count) * PROGRESS.shaders, `Menyiapkan shader ${ready}/${count}`),
    );
    this.loadTimes.push({ label: 'Shader', ms: performance.now() - t1 });

    // Frame pertama mengunggah geometri dan tekstur ke GPU serta mengompilasi shader shadow map.
    report(1 - PROGRESS.firstFrame, 'Menggambar frame pertama');
    await nextPaint();
    this.loop = new Loop(this.renderer.renderer, (dt) => this.update(dt));
    this.layoutTitle();
    this.timeStep('Pemanasan efek', () => this.warmUp());
    this.timeStep('Frame pertama', () => this.update(0));
    this.loop.start();

    const v = this.island.vegetationStats;
    console.info(
      `Nusa Lentera siap dalam ${(performance.now() - t0).toFixed(0)} ms (seed ${this.seed}: kelapa ${v.kelapa}, ` +
        `pohon ${v.pohon}, semak ${v.semak}, batu ${v.batu}). Rincian: nusaLentera.loadTimes`,
    );
  }

  timeStep(label, run) {
    const t0 = performance.now();
    run();
    this.loadTimes.push({ label, ms: performance.now() - t0 });
  }

  // Semua material dikompilasi sebelum pulau ditampilkan. Dengan ekstensi KHR_parallel_shader_compile, driver
  // mengompilasi di thread lain dan halaman tetap responsif; tanpa itu, kompilasi terjadi di frame pertama
  // dan browser membeku sesaat. report(jumlah siap, jumlah semua)
  async compileShaders(report) {
    const gl = this.renderer.renderer;
    let finished = false;
    const compile = Promise.all([
      gl.compileAsync(this.scene, this.camera),
      gl.compileAsync(this.education.helperScene, this.camera), // garis tebal, grid, dan panah sumbu
    ]).then(() => (finished = true));
    while (!finished) {
      const programs = gl.info.programs;
      report(programs.filter((program) => program.isReady()).length, programs.length);
      await Promise.race([compile, nextPaint()]);
    }
  }

  // Pemakaian pertama sebuah program shader menunggu driver selesai menyiapkannya. Efek yang belum tampil (hujan,
  // kunang-kunang, partikel, api, sorot mercusuar, gizmo, minimap) digambar sekali di balik layar pembuka, jadi
  // kemunculan pertamanya nanti tidak tersendat.
  warmUp() {
    const gl = this.renderer.renderer;
    const hidden = [];
    this.scene.traverse((o) => {
      if (!o.visible && !o.isLight) hidden.push({ o, culled: o.frustumCulled });
    });
    for (const { o } of hidden) {
      o.visible = true;
      o.frustumCulled = false;
    }
    this.rain.prime();
    gl.render(this.scene, this.camera);
    this.education.warmUp(gl, this.camera);
    this.minimap.render(gl, this.scene);
    for (const { o, culled } of hidden) {
      o.visible = false;
      o.frustumCulled = culled;
    }
  }

  // Browser bisa mencabut konteks WebGL, misalnya saat GPU di-reset. three.js mengunggah ulang geometri, tekstur,
  // dan shader begitu konteksnya kembali. Sementara itu pengguna diberi tahu, bukan melihat layar kosong.
  watchContext() {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', () => {
      const advice = 'Menunggu browser memulihkannya. Bila layar tetap kosong, muat ulang halaman.';
      this.hud.banner('Tampilan 3D terputus dari GPU', advice, 3600e3);
    });
    canvas.addEventListener('webglcontextrestored', () => this.hud.banner('Tampilan 3D pulih', 'Silakan lanjutkan.', 2500));
  }

  // Tombol Mulai: layar pembuka memudar, HUD dan panel muncul, jam dan tur pembuka mulai berjalan.
  start() {
    if (this.started) return;
    this.started = true;
    this.startScreen.hide();
    this.syncModal();
  }

  // Tombol yang berlaku sekarang: bantuan, lalu layar pembuka, lalu permainan.
  syncModal() {
    if (this.help.visible) this.input.setModal({ KeyH: () => this.help.hide() });
    else if (this.benchmark?.dialogOpen) this.input.setModal({}); // Esc ditangani <dialog> sendiri
    else if (this.benchmark?.running) this.input.setModal({ Escape: () => this.benchmark.cancel() });
    else if (!this.started) this.input.setModal({ KeyH: () => this.help.show() });
    else this.input.setModal(null);
  }

  // Kartu judul menutupi sisi kiri layar (di ponsel: sisi bawah). Pulau digeser ke tengah area yang tersisa
  // dengan proyeksi tidak simetris (camera.setViewOffset), lalu kembali ke tengah setelah Mulai ditekan.
  layoutTitle() {
    this.titleOffset = this.startScreen.sceneOffset(this.renderer.width, this.renderer.height);
    this.titleShift ??= 1; // 1 = digeser penuh, 0 = proyeksi normal
  }

  updateTitleShift(dt) {
    if (!this.titleShift) return;
    if (this.started) this.titleShift = Math.max(0, this.titleShift - dt / TITLE_SHIFT_TIME);
    if (this.titleShift === 0) {
      this.camera.clearViewOffset();
      return;
    }
    const { width, height } = this.renderer;
    const k = THREE.MathUtils.smoothstep(this.titleShift, 0, 1);
    this.camera.setViewOffset(width, height, -this.titleOffset.x * k, this.titleOffset.y * k, width, height);
  }

  setupRenderer() {
    this.renderer = new Renderer(this.container);
    setMaxAnisotropy(this.renderer.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xbcdcf0, 0.0026);

    this.camera = new THREE.PerspectiveCamera(
      CONFIG.camera.fov,
      this.renderer.width / this.renderer.height,
      CONFIG.camera.near,
      CONFIG.camera.far,
    );
    this.camera.position.set(105, 58, 105);
    this.camera.layers.enable(LAYERS.MAIN_ONLY); // kamera utama juga melihat objek yang tidak tampil di minimap

    // Dua pass render per frame (kamera utama dan minimap). Shadow map cukup dihitung sekali, pada pass
    // kamera utama, dan statistik draw call dijumlahkan untuk seluruh frame.
    const gl = this.renderer.renderer;
    gl.shadowMap.autoUpdate = false;
    gl.info.autoReset = false;

    // Tiga mode kamera dan perpindahan halus di antaranya (lihat core/CameraRig.js).
    this.rig = new CameraRig(this.camera, this.renderer.domElement);
    this.controls = this.rig.controls; // titik pusatnya juga menjadi fokus pemilihan lampu lokal
    this.controls.target.set(0, 3, 0);
  }

  // Dunia di sekitar pulau, cahaya, dan cuaca. Pulau sendiri sudah dibangun lewat ISLAND_STEPS.
  setupWorld() {
    this.buildWorld();
    // Siklus siang–malam: empat lampu tetap, langit, dan kabut (lihat world/DayNight.js).
    this.dayNight = new DayNight(this.scene, this.sky);
    // Hujan (R): tetes, cipratan, dan riaknya dihitung di GPU (lihat fx/Rain.js).
    this.rain = new Rain(this.lightPool.lights, WIND_DIR);
    this.rain.setTerrain(this.terrain);
    this.scene.add(this.rain.group);
    this.weather = new Weather({
      ctx: this.ctx,
      dayNight: this.dayNight,
      water: this.water,
      clouds: this.clouds,
      rain: this.rain,
    });
    this.weather.setTerrain(this.terrain);
    // Kunang-kunang muncul saat gelap dan bersembunyi saat hujan (lihat fx/Fireflies.js).
    this.fireflies = new Fireflies();
    this.fireflies.setIsland(this.island);
    this.scene.add(this.fireflies.points);
    this.applyEnvironment(this.dayNight.state);
    this.phase = this.dayNight.phase;
    this.phaseAge = null; // detik sejak fase berganti; null = pesannya sudah ditangani
  }

  // Pilihan objek, partikel, kelapa, dan masukan pengguna.
  setupInteraction() {
    // Umpan balik objek terpilih: denyut skala sesaat dan cincin sorotan di permukaan tanah.
    this.selectionPulse = new SelectionPulse();
    this.selectionRing = new SelectionRing();
    this.scene.add(this.selectionRing.mesh);
    mainOnly(this.selectionRing.mesh);
    this.selection = new Selection({ ring: this.selectionRing, pulse: this.selectionPulse });
    this.surfaceHeight = (x, z) => Math.max(this.terrain.heightAt(x, z), this.water.waveHeight(x, z));

    // Partikel (CPU, satu THREE.Points per kolam): percikan api saat lentera menyala (blending aditif)
    // dan cipratan air atau debu saat kelapa jatuh (blending normal).
    this.sparks = new ParticlePool({ capacity: 480, name: 'Percikan Api' });
    this.splashes = new ParticlePool({ capacity: 400, blending: THREE.NormalBlending, toneMapped: true, name: 'Cipratan' });
    for (const pool of [this.sparks, this.splashes]) {
      this.scene.add(pool.points);
      mainOnly(pool.points);
    }
    // Kembang api setelah misi selesai, dengan kolam partikel sendiri (lihat fx/Fireworks.js).
    this.fireworks = new Fireworks(this.camera, this.surfaceHeight);
    this.scene.add(this.fireworks.points);
    this.celebration = null; // { t: detik sejak misi selesai, fly }; null = tidak ada perayaan yang menunggu
    this.updateParticleScale();

    // Kelapa yang dilempar (L): fisika sederhana, satu InstancedMesh.
    this.coconuts = new Coconuts({
      splash: (position, strength) => this.emitSplash(position, strength),
      dust: (position, strength) => this.emitDust(position, strength),
      knock: (solid, position, strength) => this.onCoconutKnock(solid, position, strength),
    });
    this.coconuts.setWorld(this.island, this.water);
    this.scene.add(this.coconuts.mesh);
    mainOnly(this.coconuts.mesh);
    // Kelapa lama dihapus → indeks instance bergeser, jadi pilihan pada kelapa dibatalkan.
    this.coconuts.onShift = () => {
      if (this.selection.object === this.coconuts.mesh) this.deselect();
    };
    this.pendingIgnite = null; // { lantern, t }
    this.pendingThrow = null; // { dir, t }

    this.rig.setTerrain(this.terrain);
    this.rig.setObstacles(buildObstacleBoxes(this.island)); // kamera Penjaga tidak masuk ke bangunan
    this.rig.setSubject(this.character.group);
    this.rig.setTour(new TourPath(this.island));
    this.rig.onModeChange((mode, prev) => this.onCameraMode(mode, prev));

    // Masukan keyboard dan pointer. Pointer dipasang setelah OrbitControls (dibuat CameraRig) dan
    // sebelum TransformControls, sehingga satu tekanan diproses berurutan: OrbitControls → App → gizmo.
    this.input = new Input();
    this.input.attachPointer(this.renderer.domElement);
    this.input.onPointerDownAt(() => this.onPointerDown());
    this.input.onTap((info) => this.onTap(info));

    // Klik objek: Raycaster (interaction/Picker.js). Gizmo: TransformControls (interaction/Transformer.js).
    this.picker = new Picker(this.camera);
    this.transformer = new Transformer(this.camera, this.renderer.domElement, this.scene, {
      onDragChange: (dragging) => this.rig.setLocked(dragging), // seretan gizmo tidak memutar kamera
      onChange: () => {
        this.infoPanel.update(0, true); // matriks di panel ikut berubah selama diseret
        this.coconuts.wakeAll(); // kelapa yang diam di atas objek ini ikut jatuh atau terdorong
      },
      onCommit: (object) => this.onObjectMoved(object),
    });
    // Tekanan pada pegangan gizmo bukan klik pilih objek.
    this.transformer.controls.addEventListener('mouseDown', () => this.input.consumePress());
    this.updatePickTargets();

    this.keeper = new KeeperControl(this.input, this.motor, this.camera);
  }

  // HUD, panel info, misi, minimap, kontrol sentuh, bantuan, dan panel pengaturan.
  setupUi() {
    const { container } = this;
    this.hud = new Hud(container);
    this.infoPanel = new InfoPanel(container, {
      onGizmo: (mode) => this.setGizmo(mode),
      onReset: () => this.resetSelected(),
      onClose: () => this.deselect(),
      extra: (selection) => this.extraInfo(selection),
      edu: () => this.educationView(),
    });

    // Misi lentera (interaction/Quest.js): progres di HUD, mercusuar menyala saat semua lentera menyala.
    this.quest = new Quest();
    this.quest.on('progress', (lantern) => this.onQuestProgress(lantern));
    this.quest.on('complete', () => this.onQuestComplete());
    this.quest.setLanterns(this.island.lanterns);

    this.minimap = new Minimap(container);
    this.scene.add(this.minimap.icons);
    this.minimap.setIsland(this.island);
    this.minimap.layout(this.renderer.width, this.renderer.height);

    // Layar sentuh: joystick dan tombol aksi untuk Mode Penjaga; chip mode di HUD bisa diketuk (= C).
    this.touch = new TouchControls(container, {
      ignite: () => this.igniteNearest(),
      throw: () => this.throwCoconut(),
      jump: () => {
        if (this.rig.mode === 'penjaga' && !this.ctx.paused) this.motor.jump();
      },
    });
    this.keeper.stick = this.touch.vector;
    this.coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    this.hud.onModeClick = (event) => {
      if (event.pointerType === 'touch') this.input.touchSeen = true;
      this.rig.cycleMode();
    };

    this.help = new Help({
      onToggle: (visible) => {
        this.syncModal();
        if (!visible && !this.started) this.startScreen.focus(); // Enter kembali menekan Mulai
      },
    });
    this.hud.onHelpClick = () => this.help.show();

    // Mode Edukasi (edu/Education.js): alat bantu digambar di scene sendiri sebagai pass kedua.
    this.education = new Education({
      scene: this.scene,
      container,
      labelsBefore: this.hud.root, // label helper di bawah HUD dan panel
      exclude: [
        this.sky.mesh, // tanpa kubah langit yang padat, latar belakang menjadi hitam
        this.minimap.icons,
        this.transformer.helper,
        this.selectionRing.mesh,
        this.rain.group,
      ],
      dayNight: this.dayNight,
      lightPool: this.lightPool,
    });
    this.education.setIsland(this.island);

    // Grafik FPS (stats.js), ditampilkan lewat panel Performa. Angka FPS di HUD selalu ada.
    this.stats = new Stats();
    this.stats.dom.classList.add('stats-panel');
    container.appendChild(this.stats.dom);
    this.statsVisible = false;
    // Contoh 2 kali per detik dari renderer.info, untuk panel Performa dan chip statistik Mode Edukasi.
    this.frameStats = { calls: 0, triangles: 0, lines: 0, points: 0, programs: 0, geometries: 0, textures: 0, helperCalls: 0, age: Infinity };

    // Resolusi otomatis dan Mode Hemat (Tahap 12), serta uji performa empat skenario di panel Performa.
    const gl = this.renderer.renderer;
    this.autoResolution = new AutoResolution({
      getRatio: () => gl.getPixelRatio(),
      setRatio: (ratio) => this.setResolution(ratio),
      // polite: pesan ini menunggu sampai pesan lain (misalnya petunjuk Mode Edukasi) selesai tampil
      onChange: (ratio, fps, kind) => this.hud.toast(AUTO_RES_MESSAGE[kind](ratio, Math.round(fps)), 4500, { polite: true }),
    });
    this.saver = false;
    this.saverRestore = null;
    this.benchmark = new Benchmark(this, { onToggle: () => this.syncModal() });

    this.bindKeys();
    this.demo = new BonusDemo(this); // peragaan satu klik untuk setiap fitur bonus
    this.panel = new ControlPanel(this);
    this.syncModal();

    this.watchContext();

    window.addEventListener('resize', () => {
      this.renderer.resize(this.camera);
      this.minimap.layout(this.renderer.width, this.renderer.height);
      this.updateParticleScale();
      if (!this.started) this.layoutTitle();
    });

    // Tur pembuka: satu putaran keliling pulau, lalu Mode Jelajah dari pandangan luas. Selama layar pembuka
    // tampil, kamera diam di titik awal tur (lihat update), jadi perpindahannya tidak terasa.
    if (CONFIG.camera.openingTour) this.rig.setMode('tur', { instant: true, once: true, fromStart: true });
    else this.hud.setMode(MODE_INFO.jelajah.label);
  }

  buildWorld() {
    this.adoptIsland();

    this.water = new Water(this.terrain);
    this.scene.add(this.water.mesh);
    this.ctx.water = this.water;

    this.sky = new Sky();
    this.scene.add(this.sky.mesh);
    mainOnly(this.sky.mesh);

    // Objek yang tidak bergantung pada seed pulau: awan, burung, dan karakter.
    windUniforms.uWindDir.value.copy(WIND_DIR);
    this.clouds = new Clouds(new Random(7), 14);
    this.clouds.windDir.copy(WIND_DIR);
    this.scene.add(this.clouds.mesh);

    this.birds = new Birds(new Random(11), 9);
    this.scene.add(this.birds.mesh);

    this.character = new Character();
    this.scene.add(this.character.group);

    // Objek yang tidak digambar ulang di minimap: langit dan awan menutupi pandangan dari atas,
    // sedangkan burung dan Penjaga terlalu kecil (Penjaga diwakili ikon panah).
    mainOnly(this.clouds.mesh);
    mainOnly(this.birds.mesh);
    mainOnly(this.character.group);
    // Penggerak fisik karakter, dikendalikan patroli selama pemain tidak memegang kendali.
    this.motor = new CharacterMotor(this.character.group, this.terrain);
    this.patrol = new Patrol(this.motor);
    this.motor.setObstacles(this.island.colliders, this.island.staticColliders); // rumah, pohon, batu
    this.placeCharacterAtSpawn();
    this.patrol.setIsland(this.island);

    // Lima PointLight tetap untuk lentera dan obor (lihat fx/LightPool.js).
    this.lightPool = new LightPool(this.scene);
  }

  // Memasang pulau yang sudah selesai dibangun ke scene.
  adoptIsland() {
    this.terrain = this.island.terrain;
    this.scene.add(this.island.group);

    // Bagian pulau yang tidak digambar ulang di minimap: lentera diwakili ikon titik, gong terlalu kecil
    // dari atas, kerucut sorot mercusuar (blending aditif) hanya menjadi noda terang di peta, dan dari
    // rumah hanya atapnya yang terlihat dari atas (dinding, lantai, dan umpak tertutup atap).
    for (const lantern of this.island.lanterns) mainOnly(lantern.group);
    mainOnly(this.island.lanternPosts);
    mainOnly(this.island.gong.group);
    mainOnly(this.island.lighthouse.beam);
    for (const house of this.island.group.children.filter((o) => o.name.startsWith('Rumah Limasan'))) {
      house.traverse((o) => {
        if (o.isMesh && o.material.name !== 'Genteng') mainOnly(o);
      });
    }
  }

  // Bonus prosedural: membangkitkan pulau baru dari seed lain. demo: dipanggil oleh peragaan bonus sendiri.
  regenerate(seed, { demo = false } = {}) {
    const t0 = performance.now();
    if (!demo) this.demo.stop(); // langkah peragaan menunjuk objek pulau lama
    this.seed = seed;
    this.deselect(); // gizmo dan pilihan menunjuk objek pulau lama
    this.pendingIgnite = null;
    this.pendingThrow = null;
    this.coconuts.clear();
    this.sparks.clear();
    this.splashes.clear();
    this.fireworks.clear();
    this.celebration = null;
    this.scene.remove(this.island.group);
    this.island.dispose();
    this.island = new Island(seed);
    this.adoptIsland();
    this.island.gong.setPhong(this.phong); // pengaturan panel tetap berlaku di pulau baru
    this.education.setIsland(this.island);
    this.water.setTerrain(this.terrain);
    this.rain.setTerrain(this.terrain);
    this.weather.setTerrain(this.terrain);
    this.fireflies.setIsland(this.island);
    this.applyEnvironment(this.dayNight.state); // gong baru menerima keadaan cahaya
    this.selectionPulse.stop();
    this.motor.setTerrain(this.terrain);
    this.motor.setObstacles(this.island.colliders, this.island.staticColliders);
    this.placeCharacterAtSpawn();
    this.patrol.setIsland(this.island); // rute baru dari jalan dan lentera pulau baru
    this.lightPool.reset(); // sumber cahaya lama sudah tidak ada

    this.rig.setTerrain(this.terrain);
    this.rig.setObstacles(buildObstacleBoxes(this.island));
    this.rig.setTour(new TourPath(this.island)); // lintasan tur mengikuti penanda pulau baru
    this.minimap.setIsland(this.island);
    this.updatePickTargets();
    this.coconuts.setWorld(this.island, this.water);
    this.quest.setLanterns(this.island.lanterns); // lentera pulau baru belum menyala: misi dimulai lagi
    // Di Mode Penjaga kamera langsung pindah ke belakang Penjaga di titik awal pulau baru.
    if (this.rig.mode === 'penjaga') this.rig.setMode('penjaga', { instant: true, force: true });
    this.hud.toast(`Pulau seed ${seed} dibangkitkan dalam ${(performance.now() - t0).toFixed(0)} ms.`);
  }

  // Lampu lokal: sumber cahaya (8 lentera dan obor) mendapat PointLight dari kolam lampu,
  // diutamakan yang paling dekat dengan titik fokus kamera.
  updateLocalLights(dt) {
    const sources = this.island.lanterns.map((l) => l.lightSource);
    sources.push(this.character.lightSource);
    this.lightPool.update(dt, sources, this.controls.target);

    // Shader Phong gong tidak membaca lampu scene, jadi dua lampu terdekat dikirim lewat uniform.
    const g = this.island.gong.uniforms;
    const near = this.lightPool.nearest(this.island.gong.group.position, 2);
    for (let i = 0; i < 2; i++) {
      const light = near[i];
      if (light) {
        g.uPointPos.value[i].copy(light.position);
        g.uPointColor.value[i].copy(light.color).multiplyScalar(light.intensity);
      } else {
        g.uPointColor.value[i].setRGB(0, 0, 0);
      }
    }
  }

  placeCharacterAtSpawn() {
    this.motor.reset(this.island.spawn, this.island.spawnYaw);
  }

  // Mode Penjaga menyerahkan kendali Penjaga ke pemain; mode lain mengembalikannya ke patroli.
  onCameraMode(mode, prev) {
    if (mode === prev) return;
    if (mode === 'tur') this.deselect(); // tur sinematik: tanpa gizmo dan panel info
    if (mode === 'penjaga') {
      this.patrol.enabled = false;
      this.patrol.wait = 0;
      this.motor.stop();
      this.motor.faceTarget = null;
    } else if (prev === 'penjaga') {
      this.motor.stop();
      this.patrol.enabled = true;
      this.patrol.resume(); // lanjut dari titik rute terdekat
    }
    const { label, hint, touchHint } = MODE_INFO[mode];
    this.hud.setMode(label);
    if (hint) this.hud.toast(this.isTouchDevice ? touchHint : hint, 5000);
  }

  // Perangkat sentuh: layarnya memakai jari sebagai pointer utama, atau kanvas pernah disentuh jari.
  get isTouchDevice() {
    return this.coarsePointer || this.input.touchSeen;
  }

  // Joystick dan tombol aksi hanya tampil di Mode Penjaga pada perangkat sentuh.
  updateTouchUi() {
    this.touch.setVisible(this.isTouchDevice && this.rig.mode === 'penjaga');
    if (!this.touch.visible) return;
    const m = this.minimap;
    this.touch.setButtonOffset(m.visible ? m.rect.size + 16 + 14 : 20); // tepat di atas minimap
  }

  // Meneruskan keadaan siang–malam ke modul yang tidak membaca lampu scene secara langsung.
  applyEnvironment(env) {
    this.ctx.night = env.night;
    this.water.setLighting(env);
    this.island.gong.setLighting(env); // shader Phong buatan sendiri
    this.clouds.setLighting(env);
    this.rain.setLighting(env);
    this.birds.mesh.visible = env.night < 0.5; // camar pulang ke sarang saat gelap
    Materials.window().emissiveIntensity = 2.2 * env.night; // jendela rumah menyala saat malam

    // Penjaga Lentera menyalakan obornya saat gelap. Dua ambang (histeresis) mencegah obor
    // menyala-padam berulang kali ketika faktor malam berada tepat di sekitar ambang.
    const c = this.character;
    if (!c.torchLit && env.night > 0.45) c.setTorch(true);
    else if (c.torchLit && env.night < 0.35) c.setTorch(false);
  }

  bindKeys() {
    const dn = this.dayNight;
    this.input.on('KeyN', () => (dn.paused = !dn.paused)); // jeda waktu
    this.input.on('Comma', () => dn.step(-1), { repeat: true }); // mundur 1 jam
    this.input.on('Period', () => dn.step(1), { repeat: true }); // maju 1 jam
    this.input.on('KeyP', () => (this.ctx.paused = !this.ctx.paused)); // jeda semua animasi

    this.input.on('KeyC', () => this.rig.cycleMode()); // Jelajah → Penjaga → Tur → Jelajah
    this.input.on('KeyM', () => this.minimap.setVisible(!this.minimap.visible));
    this.input.on('KeyR', () => this.toggleRain());
    this.input.on('Escape', () => {
      if (this.rig.mode === 'tur') this.rig.setMode('jelajah'); // keluar dari tur
      else if (!this.transformer.dragging) this.deselect(); // batalkan pilihan (gizmo ikut hilang)
    });
    // Gizmo transformasi untuk objek terpilih (angka di baris atas atau numpad).
    for (const [mode, keys] of [
      ['translate', ['Digit1', 'Numpad1']],
      ['rotate', ['Digit2', 'Numpad2']],
      ['scale', ['Digit3', 'Numpad3']],
    ]) {
      for (const key of keys) this.input.on(key, () => this.setGizmo(mode));
    }
    this.input.on('Space', () => {
      if (this.rig.mode === 'penjaga' && !this.ctx.paused) this.motor.jump();
    });
    this.input.on('KeyE', () => this.igniteNearest()); // nyalakan lentera terdekat (Mode Penjaga)
    this.input.on('KeyL', () => this.throwCoconut()); // lempar kelapa ke arah pandang kamera
    this.input.on('KeyH', () => this.help.show()); // ditutup dengan H lagi, Esc, atau klik di luar kotak
    this.input.on('KeyG', () => this.setEducation(!this.education.active)); // Mode Edukasi
  }

  // ---------- Mode Edukasi (Tahap 11) ----------

  // G atau sakelar "Mode Edukasi" di panel: alat bawaan mode menyala, atau semua alat padam.
  setEducation(on) {
    this.education.setActive(on);
    this.onEducationChanged();
    if (!on) {
      this.hud.toast('Mode Edukasi dimatikan.');
      return;
    }
    const hint = this.selection.current
      ? 'Vektor normal dan kotak pembatas tampil pada objek terpilih, matriks MVP-nya di panel info.'
      : 'Klik sebuah objek untuk melihat vektor normal, kotak pembatas, dan matriks MVP-nya.';
    this.hud.toast(`Mode Edukasi: wireframe, sumbu, helper lampu, frustum bayangan, dan statistik renderer. ${hint}`, 7000);
  }

  // Satu alat dari panel Pengaturan › Edukasi.
  setEducationTool(tool, on) {
    this.education.set(tool, on);
    this.onEducationChanged();
  }

  // Data Mode Edukasi untuk panel info objek terpilih.
  educationView() {
    const edu = this.education;
    return {
      mvp: edu.mvp,
      normals: edu.normals,
      bounds: edu.bounds,
      geometry: edu.mvp || edu.normals || edu.bounds,
      info: edu.infoFor(this.selection.current),
      camera: this.camera,
      width: this.renderer.width,
      height: this.renderer.height,
    };
  }

  onEducationChanged() {
    this.frameStats.age = Infinity; // angka chip statistik langsung diisi pada frame berikutnya
    if (!this.education.stats) this.hud.setStats(null);
    this.infoPanel.update(0, true); // blok MVP di panel info muncul atau hilang
  }

  // ---------- Pilih objek, panel info, dan gizmo (Tahap 8) ----------

  // Objek yang bisa diklik: objek pulau (rumah, gong, lentera, mercusuar, kincir, perahu), vegetasi dan
  // batu (instance), Penjaga, dan camar.
  updatePickTargets() {
    const instanced = this.island.group.children.filter((o) => o.isInstancedMesh && o.userData.info);
    this.picker.setTargets(
      [...this.island.selectables, ...instanced, this.character.group, this.birds.mesh, this.coconuts.mesh],
      this.terrain,
    );
  }

  // Pointer ditekan di kanvas (sebelum gizmo memprosesnya). true = tekanan dipakai, bukan untuk memilih.
  onPointerDown() {
    if (this.benchmark.running) return true; // kamera sedang diputar uji performa
    if (this.rig.mode === 'tur') {
      this.rig.setMode('jelajah'); // klik selama tur = keluar dari tur
      return true;
    }
    // Denyut skala dihentikan sebelum gizmo menyimpan skala awal objek (TransformControls.pointerDown).
    if (this.transformer.attached) this.selectionPulse.stop();
    return false;
  }

  onTap(info) {
    if (this.benchmark.running || this.rig.mode === 'tur' || this.rig.transitioning || this.transformer.dragging) return;
    const hit = this.picker.pick(info.ndc);
    if (!hit) {
      this.deselect(); // klik tanah, laut, atau langit
      return;
    }
    if (hit.object === this.island.gong.group) this.island.gong.strike(1); // gong berbunyi saat diklik
    this.select(hit);
  }

  select(hit) {
    this.selection.select(hit);
    this.infoPanel.show(this.selection);
    // Gizmo yang sedang tampil pindah ke objek baru dengan mode yang sama bila objek itu bisa ditransformasi.
    if (this.transformer.attached) {
      if (this.selection.transformable) {
        this.selectionPulse.stop();
        this.transformer.attach(hit.object, this.transformer.mode);
      } else {
        this.transformer.detach();
      }
    }
    this.infoPanel.setGizmoMode(this.transformer.mode);
  }

  deselect() {
    if (this.transformer.dragging) return;
    this.transformer.detach();
    this.selection.clear();
    this.infoPanel.hide();
    this.infoPanel.setGizmoMode(null);
  }

  // Tombol 1/2/3 atau tombol di panel info. Mode yang sama sekali lagi menyembunyikan gizmo.
  setGizmo(mode) {
    const current = this.selection.current;
    if (!current) {
      this.hud.toast('Klik sebuah objek terlebih dahulu, lalu tekan 1, 2, atau 3.');
      return;
    }
    if (!this.selection.transformable) {
      this.hud.toast(`${current.info.title} tidak bisa ditransformasi dengan gizmo.`);
      return;
    }
    if (this.transformer.dragging) return;
    this.selectionPulse.stop(); // skala kembali ke nilai dasar sebelum gizmo dipasang
    const shown = this.transformer.toggle(current.object, mode);
    this.infoPanel.setGizmoMode(shown);
    if (shown) this.hud.toast(`Gizmo ${GIZMO_LABEL[shown]}: seret pegangan merah (x), hijau (y), atau biru (z).`);
  }

  resetSelected() {
    if (!this.selection.transformable || this.transformer.dragging) return;
    this.selectionPulse.stop();
    if (this.transformer.reset(this.selection.object)) this.hud.toast(`${this.selection.current.info.title} kembali ke posisi awal.`);
  }

  // Objek selesai digeser, diputar, diskalakan, atau di-reset. Tumbukan kamera dan karakter membaca matriks
  // dunia setiap frame, jadi cukup lintasan tur (stasiun dan pengangkatan di atas rintangan) dan rute
  // patroli (singgah di lentera) yang dihitung ulang.
  onObjectMoved(object) {
    const t0 = performance.now();
    this.rig.setTour(new TourPath(this.island));
    this.coconuts.wakeAll();
    if (this.island.lanterns.some((l) => l.group === object)) this.patrol.setIsland(this.island);
    this.infoPanel.update(0, true);
    console.debug(`${object.name} dipindah; lintasan tur dihitung ulang dalam ${(performance.now() - t0).toFixed(1)} ms`);
  }

  // Keterangan dinamis di panel info.
  extraInfo(selection) {
    const o = selection.object;
    if (o === this.character.group) {
      const m = this.motor;
      return `Kecepatan ${m.speed.toFixed(1)} m/s · ${m.grounded ? 'menapak' : 'di udara'} · obor ${this.character.torchLit ? 'menyala' : 'padam'}`;
    }
    const lantern = this.island.lanterns.find((l) => l.group === o);
    if (lantern) return lantern.lit ? 'Status: menyala' : 'Status: padam (dekati di Mode Penjaga, lalu tekan E)';
    if (o === this.island.lighthouse.group) {
      return this.island.lighthouse.active ? 'Lampu sorot: menyala' : 'Lampu sorot: padam (menyala setelah 8 lentera menyala)';
    }
    if (o === this.coconuts.mesh) return this.coconuts.describe(selection.current.instanceId);
    const roof = o.userData.roofStats;
    if (roof) {
      return `Atap limasan: ${roof.vertexIndexed} vertex + ${roof.indexCount} indeks (${roof.indexCount / 3} segitiga); tanpa indeks perlu ${roof.vertexNonIndexed} vertex`;
    }
    return null;
  }

  // ---------- Misi lentera dan lempar kelapa (Tahap 8) ----------

  // E: lentera belum menyala terdekat dalam 2,5 m. Penjaga menghadap lentera dan mengangkat obornya;
  // sumbu pelita tersulut IGNITE_DELAY detik kemudian (lihat updateActions).
  igniteNearest() {
    if (this.rig.mode !== 'penjaga') {
      this.hud.toast('Tekan C untuk masuk Mode Penjaga, dekati lentera, lalu tekan E.');
      return;
    }
    if (this.ctx.paused || this.character.busy) return;
    const position = this.character.group.position;
    const near = this.quest.nearestUnlit(position);
    if (!near) {
      const far = this.quest.nearestUnlit(position, Infinity);
      if (!far) this.hud.toast('Semua lentera sudah menyala.');
      else this.hud.toast(`Lentera terdekat yang belum menyala berjarak ${far.distance.toFixed(1)} m. Dekati sampai kurang dari 2,5 m.`);
      return;
    }
    const lp = near.lantern.group.position;
    this.motor.faceTarget = new THREE.Vector2(lp.x, lp.z);
    this.character.act('nyalakan');
    this.pendingIgnite = { lantern: near.lantern, t: 0 };
  }

  // L: kelapa dilempar dengan tangan kiri ke arah pandang kamera. Sudut lempar = sudut dongak kamera
  // + 0,5 rad (±29°), dibatasi 9°–60°; kelajuan 11 m/s ditambah kecepatan Penjaga (kerangka acuan bergerak).
  throwCoconut() {
    if (this.rig.mode !== 'penjaga') {
      this.hud.toast('Tekan C untuk masuk Mode Penjaga, lalu tekan L untuk melempar kelapa.');
      return;
    }
    if (this.ctx.paused || this.character.busy) return;
    this.camera.getWorldDirection(_dir);
    const len = Math.hypot(_dir.x, _dir.z) || 1;
    const hx = _dir.x / len;
    const hz = _dir.z / len;
    const angle = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(_dir.y, -1, 1)) + 0.5, 0.15, 1.05);
    const p = this.character.group.position;
    this.motor.faceTarget = new THREE.Vector2(p.x + hx * 10, p.z + hz * 10); // badan menghadap arah lempar
    this.character.act('lempar');
    this.pendingThrow = { dir: new THREE.Vector3(hx * Math.cos(angle), Math.sin(angle), hz * Math.cos(angle)), t: 0 };
  }

  // Aksi yang menunggu momen animasi: sumbu tersulut saat obor terangkat, kelapa lepas saat lengan terayun.
  updateActions(adt) {
    const ig = this.pendingIgnite;
    if (ig && (ig.t += adt) >= IGNITE_DELAY) {
      this.pendingIgnite = null;
      this.quest.ignite(ig.lantern);
    }
    const th = this.pendingThrow;
    if (th && (th.t += adt) >= THROW_RELEASE) {
      this.pendingThrow = null;
      // Dari dada ke tangan: bila Penjaga menghadap dinding, kelapa lepas di depan dinding itu.
      const chest = this.character.group.position.clone();
      chest.y += 1.2;
      const origin = this.coconuts.solids.sweep(chest, this.character.releaseCoconut(), COCONUT_RADIUS);
      const velocity = th.dir.clone().multiplyScalar(COCONUT.throwSpeed).add(this.motor.velocity);
      // Putaran ke belakang (backspin) di sekitar sumbu kanan arah lempar, sedikit acak.
      _spin.crossVectors(th.dir, UP).normalize().multiplyScalar(-6 - Math.random() * 4);
      this.coconuts.spawn(origin, velocity, _spin);
    }
  }

  // Kelapa membentur benda padat. Gong yang kena lemparan ikut berbunyi dan berayun.
  onCoconutKnock(solid, position, strength) {
    const { gong } = this.island;
    if (solid.mesh === gong.gong) {
      gong.strike(THREE.MathUtils.clamp(strength / 6, 0.35, 1.2));
      return;
    }
    playKnock(Math.min(4, strength / 2), KNOCK_PITCH[solid.mesh.material.name]);
    if (strength > 3) this.emitDust(position, strength / 2);
  }

  onQuestProgress(lantern) {
    this.hud.setProgress(this.quest.count, this.quest.total);
    if (!lantern) return;
    // Lentera baru menyala: percikan api dari pelita, bunyi desis, dan pesan progres.
    const origin = lantern.worldLampPosition;
    origin.y += 0.12;
    this.sparks.emit({
      origin,
      count: 64,
      direction: UP,
      spread: 1.2,
      speed: [1.5, 3.8],
      life: [0.6, 1.3],
      size: [0.022, 0.05],
      gravity: 0.6,
      drag: 1.2,
      colorStart: 0xffc861,
      colorEnd: 0xff3d0a,
      jitter: 0.06,
    });
    playIgnite();
    this.hud.toast(`Lentera ${this.quest.count}/${this.quest.total} menyala.`, 2600);
  }

  onQuestComplete() {
    this.island.lighthouse.setActive(true);
    this.hud.banner(
      'Delapan lentera menyala!',
      'Mercusuar Nusa Lentera kembali bersinar, menuntun perahu nelayan pulang ke pulau.',
    );
    this.celebration = { t: 0, fly: false };
    console.info('Misi lentera selesai: mercusuar menyala.');
  }

  // Beberapa saat setelah lentera terakhir menyala: kamera Penjaga terbang ke seberang mercusuar, lalu kembang
  // api dimulai. Di Mode Jelajah dan Tur kamera tidak dipindahkan; kembang api muncul di arah pandangnya.
  updateCelebration(adt) {
    const c = this.celebration;
    if (!c || (c.t += adt) < CELEBRATION_DELAY) return;
    this.celebration = null;
    const follow = this.rig.mode === 'penjaga';
    this.startFireworks({ fly: follow || c.fly });
    if (!follow) return;
    const back = this.isTouchDevice ? 'Ketuk “Kamera”' : 'Tekan C';
    this.hud.toast(`Kembang api untuk Penjaga Lentera! ${back} untuk kembali berjalan.`, 7000);
  }

  // fly: kamera pindah ke titik pandang mercusuar. Bila langit masih terang, hari dipercepat sampai malam.
  startFireworks({ fly }) {
    if (this.ctx.night < 0.9) this.dayNight.glideTo(FIREWORKS_HOUR);
    if (fly) this.viewLighthouse();
    this.fireworks.start();
  }

  // Kamera di sisi tanjung, memandang mercusuar dengan laut lepas di belakangnya. Dari dua sisi dipilih yang
  // garis pandangnya paling bebas dari bukit; sisi yang menghadap barat (sisa cahaya senja) didahulukan.
  viewLighthouse() {
    const L = this.island.lighthouse.group.position;
    const outward = new THREE.Vector3(L.x, 0, L.z);
    if (outward.lengthSq() < 1) outward.set(-1, 0, 0);
    outward.normalize();
    const target = new THREE.Vector3(L.x, L.y + 11, L.z);
    let best = null;
    for (const side of [1, -1]) {
      const position = target.clone().addScaledVector(outward, -18);
      position.x -= outward.z * 52 * side;
      position.z += outward.x * 52 * side;
      position.y += 5;
      let clearance = Infinity;
      for (let k = 0; k <= 10; k++) {
        _sight.lerpVectors(position, target, k / 10);
        clearance = Math.min(clearance, _sight.y - this.terrain.heightAt(_sight.x, _sight.z));
      }
      const score = Math.min(clearance, 8) + (position.x > target.x ? 1 : 0);
      if (!best || score > best.score) best = { position, score };
    }
    this.rig.flyTo(best.position, target);
  }

  // Petunjuk kontekstual di tengah bawah, menurut keadaan sekarang: dijeda, sedang tur, atau dekat lentera
  // yang belum menyala di Mode Penjaga.
  updatePrompt() {
    let text = null;
    const touch = this.isTouchDevice;
    const { rig } = this;
    if (this.ctx.paused) {
      text = touch ? 'Animasi dijeda' : 'Animasi dijeda · tekan P untuk melanjutkan';
    } else if (rig.mode === 'tur') {
      const place = rig.tour.placeAt(rig.tourArc) ?? 'Tur keliling pulau';
      text = `${place} · ${touch ? 'ketuk layar' : 'klik atau Esc'} untuk menjelajah sendiri`;
    } else if (rig.mode === 'penjaga' && !rig.transitioning && !this.character.busy) {
      if (this.quest.nearestUnlit(this.character.group.position)) {
        text = this.touch.visible ? 'Ketuk tombol E untuk menyalakan lentera' : 'Tekan E untuk menyalakan lentera';
      }
    }
    // Layar sempit: panel info dan petunjuk menempati area yang sama; panel info didahulukan.
    if (this.infoPanel.visible && window.innerWidth <= NARROW_SCREEN) text = null;
    this.hud.setPrompt(text);
  }

  // Pesan saat senja dan malam tiba selama masih ada lentera yang padam. Fase harus bertahan sebentar dulu,
  // jadi menggeser slider jam melewati beberapa fase tidak memunculkan pesan beruntun.
  updatePhase(dt) {
    const { phase } = this.dayNight;
    if (phase !== this.phase) {
      this.phase = phase;
      this.phaseAge = 0;
      return;
    }
    if (this.phaseAge === null || (this.phaseAge += dt) < PHASE_SETTLE) return;
    this.phaseAge = null;
    if (this.demo.current) return; // keterangan peragaan bonus tidak ditimpa
    const unlit = this.quest.total - this.quest.count;
    if (unlit > 0 && PHASE_MESSAGE[phase]) this.hud.toast(PHASE_MESSAGE[phase](unlit), 5500);
  }

  // R: hujan turun, atau reda dan cuaca sebelumnya kembali.
  toggleRain() {
    const raining = this.weather.toggleRain();
    this.hud.toast(raining ? 'Hujan turun. Tekan R lagi untuk menghentikannya.' : 'Hujan reda.');
  }

  // ---------- Dipanggil panel pengaturan ----------

  resetQuest() {
    this.quest.reset(); // semua lentera padam, misi dimulai lagi dari awal
    this.island.lighthouse.setActive(false);
    this.celebration = null;
    this.fireworks.clear();
  }

  // Semua objek yang pernah dipindah gizmo kembali ke pose awalnya.
  resetObjects() {
    if (this.transformer.dragging) return;
    this.selectionPulse.stop();
    const moved = this.island.selectables.filter((object) => this.transformer.restore(object));
    if (moved.length) {
      this.coconuts.wakeAll();
      this.rig.setTour(new TourPath(this.island));
      this.patrol.setIsland(this.island);
      this.infoPanel.update(0, true);
    }
    this.hud.toast(moved.length ? `${moved.length} objek kembali ke posisi awal.` : 'Semua objek sudah di posisi awal.');
  }

  // Kamera terbang ke depan gong untuk mengamati efek ka, kd, ks, dan α.
  viewGong() {
    const { group } = this.island.gong;
    const target = group.localToWorld(new THREE.Vector3(0, 1.25, 0));
    const position = group.localToWorld(new THREE.Vector3(1.1, 1.75, 3.1));
    this.rig.flyTo(position, target);
  }

  setResolution(ratio) {
    this.renderer.setPixelRatioCap(ratio);
    this.updateParticleScale(); // ukuran titik partikel dihitung dalam piksel drawing buffer
  }

  // Resolusi yang dipilih pengguna di panel didahulukan: resolusi otomatis berhenti mengubahnya.
  setResolutionManual(ratio) {
    this.autoResolution.setEnabled(false);
    this.setResolution(ratio);
  }

  setAutoResolution(on) {
    this.autoResolution.setEnabled(on);
  }

  // Mode Hemat (Tahap 12): resolusi 1×, bayangan matahari dan minimap mati, tetes hujan separuh. Resolusi
  // otomatis tetap bekerja, dengan batas atas 1×. Saat Mode Hemat dimatikan, bayangan, minimap, dan resolusi
  // kembali seperti sebelumnya, kecuali yang sudah dinyalakan atau dinaikkan sendiri oleh pengguna.
  setSaver(on, { quiet = false } = {}) {
    if (on === this.saver) return;
    this.saver = on;
    const { dayNight: dn, minimap } = this;
    const S = CONFIG.saver;
    if (on) {
      this.saverRestore = { shadows: dn.shadows, minimap: minimap.visible, ratio: this.renderer.pixelRatioCap };
      dn.shadows = false;
      minimap.setVisible(false);
      this.autoResolution.setCeiling(S.pixelRatio);
      this.setResolution(Math.min(this.renderer.pixelRatioCap, S.pixelRatio));
    } else {
      const r = this.saverRestore;
      if (!dn.shadows) dn.shadows = r.shadows;
      if (!minimap.visible) minimap.setVisible(r.minimap);
      this.autoResolution.setCeiling(CONFIG.render.maxPixelRatio);
      if (this.renderer.pixelRatioCap <= S.pixelRatio) this.setResolution(r.ratio);
    }
    this.rain.density = on ? S.rainDensity : 1;
    this.hud.setSaver(on);
    if (quiet) return;
    this.hud.toast(
      on
        ? `Mode Hemat: resolusi ${S.pixelRatio}×, bayangan matahari dan minimap mati, tetes hujan separuh.`
        : 'Mode Hemat dimatikan: resolusi, bayangan, dan minimap kembali seperti sebelumnya.',
    );
  }

  setStatsVisible(visible) {
    this.statsVisible = visible;
    document.body.classList.toggle('stats-on', visible); // panel info dan joystick naik di atas grafik
  }

  emitSplash(position, strength) {
    const k = Math.min(4, strength) / 4;
    this.splashes.emit({
      origin: position,
      count: Math.round(14 + 22 * k),
      direction: UP,
      spread: 0.6,
      speed: [1.0, 2.0 + 2.5 * k],
      life: [0.5, 0.95],
      size: [0.07, 0.15],
      gravity: 1,
      drag: 0.6,
      colorStart: 0xf4fbff,
      colorEnd: 0xa9d3ee,
      jitter: 0.18,
    });
  }

  emitDust(position, strength) {
    this.splashes.emit({
      origin: position,
      count: Math.round(6 + Math.min(4, strength) * 2),
      direction: UP,
      spread: 1.3,
      speed: [0.4, 1.1],
      life: [0.4, 0.8],
      size: [0.09, 0.18],
      gravity: 0.12,
      drag: 2.4,
      colorStart: 0xd8c39c,
      colorEnd: 0xa28a64,
      jitter: 0.2,
    });
  }

  // Ukuran titik partikel bergantung pada tinggi drawing buffer (piksel perangkat) dan sudut pandang kamera.
  updateParticleScale() {
    const height = this.renderer.height * this.renderer.renderer.getPixelRatio();
    for (const fx of [this.sparks, this.splashes, this.fireworks, this.rain, this.fireflies]) {
      fx.setViewport(height, this.camera.fov);
    }
  }

  update(dt) {
    if (this.statsVisible) this.stats.begin();
    const gl = this.renderer.renderer;
    gl.info.reset(); // statistik draw call untuk seluruh frame (dua pass render)

    // P menjeda semua animasi: objek menerima dt = 0, sedangkan kamera tetap bisa digerakkan.
    const adt = this.ctx.paused ? 0 : dt;
    this.ctx.time += adt;
    // Jam dan tur ditahan selama layar pembuka atau bantuan tampil, jadi pengguna tidak melewatkan apa pun.
    const held = !this.started || this.help.visible;

    this.demo.update(held ? 0 : adt); // langkah peragaan bonus yang sedang berjalan
    this.benchmark.update(); // pergantian skenario uji performa (waktu nyata)
    if (this.started) this.autoResolution.update(); // pixel ratio turun bila FPS di bawah 30
    this.weather.update(dt); // angin, kabut, dan gelombang mendekati nilai dari panel
    this.dayNight.update(held ? 0 : dt, this.ctx); // jam berjalan kecuali dijeda (N) atau semua dijeda (P)
    this.applyEnvironment(this.dayNight.state);
    this.island.update(adt, this.ctx);
    this.clouds.update(adt, this.ctx);
    this.birds.update(adt, this.ctx);
    // Arah gerak Penjaga: dari pemain (WASD) di Mode Penjaga, dari patroli di mode lain.
    if (this.rig.mode === 'penjaga') this.keeper.update();
    else this.patrol.update(adt);
    this.motor.update(adt); // percepatan, gravitasi, dan menapak di tanah
    if (this.motor.justLanded) this.character.land();
    this.character.animate(adt, this.motor.speed, !this.motor.grounded);
    this.updateActions(adt); // sumbu lentera tersulut / kelapa lepas dari tangan sesuai momen animasi
    this.coconuts.update(adt); // fisika kelapa: gravitasi, hambatan, pantulan, gaya apung
    this.sparks.update(adt);
    this.splashes.update(adt);
    this.updateCelebration(adt);
    this.selectionPulse.update(dt); // umpan balik pilihan memakai waktu nyata
    this.rig.update(dt, held ? 0 : adt); // kamera: orbit, mengikuti Penjaga, tur, atau perpindahan mode
    this.updateTitleShift(dt);
    this.selection.update(dt, this.surfaceHeight); // cincin sorotan mengikuti objek terpilih
    this.infoPanel.update(dt); // posisi, rotasi, skala, dan matriks objek terpilih (10 kali per detik)
    this.updateTouchUi();
    this.updateHud(dt);
    // Kembang api: roket diarahkan menurut pose kamera, kilatannya menerangi pulau dan terpantul di laut.
    this.fireworks.update(adt, this.rig.destination);
    this.dayNight.flash.copy(this.fireworks.glow).multiplyScalar(FLASH_GAIN);
    this.water.setBursts(this.fireworks.reflections);
    this.updateLocalLights(adt); // lampu lokal dipilih dari yang terdekat ke titik pusat kamera
    this.water.update(adt);
    // Langit dan kotak hujan mengikuti posisi kamera yang sudah final.
    this.sky.update(adt, this.camera, _wind.copy(WIND_DIR).multiplyScalar(this.ctx.wind));
    this.rain.update(adt, this.camera, this.ctx.wind);
    const glow = this.ctx.night * (1 - this.weather.current.rain);
    this.fireflies.update(adt, glow, this.character.group.position, this.scene.fog.density);
    this.minimap.update(this.character.group, this.camera, this.island.lanterns);
    this.education.update({
      selection: this.selection,
      tour: this.rig.tour,
      camera: this.camera,
      width: this.renderer.width,
      height: this.renderer.height,
    });

    // Pass 1: kamera utama, layar penuh (shadow map dihitung di sini).
    // Pass 2: alat bantu Mode Edukasi dengan kamera yang sama, di atas gambar pass 1 (hanya bila ada yang menyala).
    // Pass 3: kamera ortografis minimap, dibatasi viewport dan scissor di pojok kanan bawah.
    gl.shadowMap.needsUpdate = true;
    gl.render(this.scene, this.camera);
    this.education.render(gl, this.camera);
    if (this.started) {
      this.education.setSolid(true); // minimap tetap padat walaupun wireframe menyala
      this.minimap.render(gl, this.scene);
      this.education.setSolid(false);
    }

    this.sampleFrameStats(dt);
    if (this.statsVisible) this.stats.end();
  }

  updateHud(dt) {
    const dn = this.dayNight;
    this.hud.update({
      clock: dn.clock,
      phase: dn.phase,
      note: this.weather.raining ? 'hujan' : null,
      fps: this.loop.fps,
      timePaused: dn.paused || this.ctx.paused,
    });
    this.updatePhase(dt);
    this.updatePrompt();
  }

  // Draw call dan segitiga untuk panel Performa dan chip statistik Mode Edukasi, diambil dua kali per detik agar
  // angkanya terbaca. Angkanya hanya untuk pulau (pass utama dan minimap); pass alat bantu dicatat terpisah.
  sampleFrameStats(dt) {
    const { info } = this.renderer.renderer;
    this.benchmark.record(info.render); // setiap frame, selama uji performa sedang mengukur
    const fs = this.frameStats;
    if ((fs.age += dt) < 0.5) return;
    const { calls, triangles, lines, points } = info.render;
    // Wireframe menggambar setiap segitiga sebagai tiga garis, dan renderer menghitungnya sebagai garis.
    const wired = this.education.wireframe ? Math.round(lines / 3) : 0;
    Object.assign(fs, {
      calls,
      triangles: triangles + wired,
      lines, // wireframe: setiap segitiga menjadi 3 garis, jadi angka ini ±3 × segitiga
      points,
      programs: info.programs.length,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      helperCalls: this.education.passCalls,
      age: 0,
    });
    if (this.education.stats) this.hud.setStats(fs);
  }
}
