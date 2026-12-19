import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// CameraRig: tiga mode kamera dan perpindahan halus di antaranya.
//
//   Jelajah → OrbitControls bebas di sekitar pulau: putar, zoom, dan geser sejajar tanah.
//   Penjaga → orbit orang ketiga; titik pusat orbit mengikuti Penjaga Lentera setinggi bahu.
//   Tur     → kamera mengikuti kurva Catmull-Rom (TourPath) sambil melihat titik fokusnya.
//
// Perpindahan mode (±0,8 detik, easing smoothstep): posisi kamera diinterpolasi linear ditambah busur ke atas
// supaya tidak menembus bukit, sedangkan arah pandang diinterpolasi sferis (slerp quaternion) dan jarak
// ke titik pusat diinterpolasi linear. Dengan slerp, kamera berputar dengan laju yang rata walaupun
// titik pusat awal dan tujuan berjauhan. Selama perpindahan OrbitControls dimatikan; setelah selesai,
// kontrol melanjutkan dari pose kamera saat itu.
// Pose tujuan selalu memenuhi batas OrbitControls mode tujuan, jadi kamera tidak meloncat.
//
// Di semua mode kamera dijaga tetap di atas tanah dan permukaan laut (clampAboveGround). Di Mode Penjaga
// kamera juga tidak boleh masuk ke dalam bangunan (updateArm dan obstacleHit).

export const MODES = ['jelajah', 'penjaga', 'tur'];

// hint dan touchHint: pesan singkat di HUD saat mode dimulai. Petunjuk tur ditampilkan terus oleh App.
export const MODE_INFO = {
  jelajah: {
    label: 'Jelajah',
    hint: 'Seret untuk memutar · scroll untuk zoom · klik kanan untuk menggeser · klik objek untuk info',
    touchHint: 'Satu jari memutar · cubit untuk zoom · dua jari menggeser · ketuk objek untuk info',
  },
  penjaga: {
    label: 'Penjaga',
    hint: 'WASD berjalan · Shift berlari · Spasi melompat · E menyalakan lentera · L melempar kelapa',
    touchHint: 'Joystick untuk berjalan (dorong ke tepi = berlari) · E nyalakan lentera · L lempar kelapa · ⤒ lompat',
  },
  tur: { label: 'Tur' },
};

// Batas OrbitControls per mode. Sudut kutub diukur dari sumbu +y (0 = tepat dari atas, π/2 = mendatar).
const ORBIT = {
  jelajah: { minDistance: 3, maxDistance: 300, minPolarAngle: 0, maxPolarAngle: 1.5, enablePan: true },
  // Penjaga: tidak tepat dari atas (arah "maju" WASD jadi tak tentu), tetapi boleh sedikit mendongak
  // (±106°) agar bulan dan bintang bisa dilihat dari dekat tanah.
  penjaga: { minDistance: 2.5, maxDistance: 14, minPolarAngle: 0.35, maxPolarAngle: 1.85, enablePan: false },
};

const CLEARANCE = { jelajah: 1.0, penjaga: 0.45, tur: 2.5, transisi: 0.8 }; // tinggi minimum di atas tanah/laut (m)
const FOLLOW_HEIGHT = 1.45; // titik pusat orbit Penjaga setinggi bahu (m)
const PENJAGA_DISTANCE = 5.2; // jarak awal kamera di belakang Penjaga (m)
const PENJAGA_RISE = 1.9; // kamera sedikit lebih tinggi dari bahu (m)
const PENJAGA_ARM = Math.hypot(PENJAGA_DISTANCE, PENJAGA_RISE); // panjang lengan awal (±5,5 m)
const TRANSITION = 0.8; // lama dasar perpindahan mode (s)
const TOUR_RAMP = 2.5; // tur yang dimulai dari keadaan diam (tur pembuka) mencapai laju penuh dalam 2,5 s

// Easing smoothstep 3x² − 2x³: mulai dan berhenti dengan kecepatan nol, laju puncak 1,5× rata-rata
// (easing kubik in-out mencapai 3×, sehingga putaran kamera per frame terlalu besar).
const ease = (x) => x * x * (3 - 2 * x);

export class CameraRig {
  constructor(camera, domElement) {
    this.camera = camera;
    this.controls = new OrbitControls(camera, domElement);
    const c = this.controls;
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.screenSpacePanning = false; // geser sejajar permukaan tanah, seperti peta
    c.maxTargetRadius = 140; // titik pusat tidak bisa digeser jauh dari pulau (diukur dari c.cursor = titik asal)

    this.mode = 'jelajah';
    this.transition = null;
    this.terrain = null;
    this.obstacles = []; // [{ object, box }] kotak pembatas lokal bangunan (physics/Obstacles.js)
    this.subject = null; // Object3D yang diikuti di Mode Penjaga
    this.tour = null; // TourPath
    this.tourArc = 0; // posisi kamera di sepanjang lintasan tur (m)
    this.tourOnce = false; // tur pembuka: kembali ke Mode Jelajah setelah satu putaran
    this.tourRamp = 1; // 0 = diam, 1 = laju penuh
    this.tourPosition = new THREE.Vector3();
    this.tourFocus = new THREE.Vector3(); // fokus yang sudah dihaluskan
    this.tourFocusRaw = new THREE.Vector3();
    this.follow = new THREE.Vector3(); // titik pusat orbit Penjaga (dihaluskan)
    this.armLength = PENJAGA_ARM; // jarak orbit pilihan pengguna di Mode Penjaga (hanya berubah lewat zoom)
    this.armCurrent = PENJAGA_ARM; // jarak aktual: memendek seketika bila terhalang, memanjang kembali halus
    this.armEnd = 0; // jarak kamera–titik pusat di akhir frame sebelumnya (0 = belum ada)
    // OrbitControls juga memperbarui kamera di dalam event (roda mouse, cubit, seretan), di antara dua frame.
    // Event 'change' di luar update() rig menandai perubahan seperti itu (lihat restoreArm).
    this.updating = false;
    this.orbitEvent = false;
    c.addEventListener('change', () => {
      if (!this.updating) this.orbitEvent = true;
    });
    this.jelajahPose = null;
    this.listeners = [];
    this.locked = false; // OrbitControls ditahan selama gizmo TransformControls diseret (Tahap 8)
    this.lookUp = false; // Mode Jelajah boleh menengadah ke langit (flyTo dengan lookUp)

    this._pose = { position: new THREE.Vector3(), target: new THREE.Vector3() };
    this._prev = new THREE.Vector3();
    this._offset = new THREE.Vector3();
    this._dirFrom = new THREE.Vector3();
    this._dirTo = new THREE.Vector3();
    this._turn = new THREE.Quaternion();
    this._noTurn = new THREE.Quaternion();
    this._inverse = new THREE.Matrix4();
    this._a = new THREE.Vector3();
    this._b = new THREE.Vector3();
    this._hit = new THREE.Vector3();
    this._ray = new THREE.Ray();
    this._spherical = new THREE.Spherical();

    this.applyOrbitLimits('jelajah');
    // Klik di kanvas selama tur = keluar dari tur; ditangani App lewat Input (Tahap 8).
  }

  get target() {
    return this.controls.target;
  }

  get transitioning() {
    return this.transition !== null;
  }

  // Pose yang sedang dituju: akhir perpindahan, atau pose sekarang bila kamera tidak berpindah.
  get destination() {
    if (this.transition) return this.poseFor(this.mode);
    this._pose.position.copy(this.camera.position);
    this._pose.target.copy(this.controls.target);
    return this._pose;
  }

  // Menahan atau melepas OrbitControls tanpa mengganggu aturan mode: kontrol hanya aktif bila tidak
  // ditahan, tidak sedang perpindahan, dan modenya memakai orbit (Tur tidak).
  setLocked(locked) {
    this.locked = locked;
    this.controls.enabled = !locked && !this.transition && !!ORBIT[this.mode];
  }

  setTerrain(terrain) {
    this.terrain = terrain;
  }

  setSubject(object) {
    this.subject = object;
  }

  setObstacles(obstacles) {
    this.obstacles = obstacles;
  }

  // Lintasan tur baru (misalnya setelah Pulau Baru). Bila sedang tur, lanjut dari titik terdekat.
  setTour(tour) {
    this.tour = tour;
    if (this.mode === 'tur') {
      this.tourArc = tour.nearestArc(this.camera.position);
      tour.sample(this.tourArc, this.tourPosition, this.tourFocusRaw);
    }
  }

  onModeChange(fn) {
    this.listeners.push(fn);
  }

  cycleMode() {
    this.setMode(MODES[(MODES.indexOf(this.mode) + 1) % MODES.length]);
  }

  // instant: langsung tanpa perpindahan halus. once: tur berhenti setelah satu putaran.
  // fromStart: tur dimulai dari stasiun pertama. force: pose dihitung ulang walau mode sama.
  setMode(mode, { instant = false, once = false, fromStart = false, force = false } = {}) {
    if (!MODES.includes(mode)) return;
    const prev = this.mode;
    if (mode === prev && !force && !fromStart) return;
    this.mode = mode;
    this.lookUp = false;

    if (mode === 'tur') {
      this.tourOnce = once;
      this.tourRamp = instant ? 0 : 1; // perpindahan halus sudah punya easing sendiri
      this.tourArc = fromStart ? 0 : this.tour.nearestArc(this.camera.position);
      this.tour.sample(this.tourArc, this.tourPosition, this.tourFocusRaw);
      this.tourFocus.copy(this.tourFocusRaw);
    } else if (mode === 'penjaga') {
      this.follow.copy(this.subject.position).y += FOLLOW_HEIGHT;
      this.armLength = PENJAGA_ARM;
      this.armCurrent = PENJAGA_ARM;
      this.armEnd = 0;
    } else {
      this.jelajahPose = this.jelajahEntryPose(prev);
    }

    if (instant) {
      const pose = this.poseFor(mode);
      this.camera.position.copy(pose.position);
      this.controls.target.copy(pose.target);
      this.camera.lookAt(pose.target);
      this.finishTransition();
    } else {
      this.startTransition();
    }
    for (const fn of this.listeners) fn(mode, prev);
  }

  // Terbang ke pose tertentu lalu lanjut di Mode Jelajah (misalnya tombol "Lihat gong" di panel).
  // lookUp: titik yang dilihat boleh lebih tinggi daripada kamera, misalnya untuk memandang bintang.
  flyTo(position, target, { lookUp = false } = {}) {
    const prev = this.mode;
    this.mode = 'jelajah';
    this.lookUp = lookUp;
    this.jelajahPose = { position: position.clone(), target: target.clone() };
    this.fitOrbit(this.jelajahPose.position, this.jelajahPose.target, this.orbitLimits('jelajah'));
    this.clampAboveGround(this.jelajahPose.position, CLEARANCE.jelajah);
    this.startTransition();
    for (const fn of this.listeners) fn('jelajah', prev);
  }

  // Pose tujuan setiap mode: { position, target }. Pose Penjaga dan Tur bergerak setiap frame.
  poseFor(mode) {
    const pose = this._pose;
    if (mode === 'tur') {
      pose.position.copy(this.tourPosition);
      this.clampAboveGround(pose.position, CLEARANCE.tur);
      pose.target.copy(this.tourFocus);
    } else if (mode === 'penjaga') {
      // Di belakang Penjaga, searah hadapnya (karakter menghadap +z lokal: (sin yaw, cos yaw)).
      const yaw = this.subject.rotation.y;
      pose.target.copy(this.follow);
      pose.position.set(
        this.follow.x - Math.sin(yaw) * PENJAGA_DISTANCE,
        this.follow.y + PENJAGA_RISE,
        this.follow.z - Math.cos(yaw) * PENJAGA_DISTANCE,
      );
      const t = this.obstacleHit(pose.position, pose.target);
      if (t < 1) pose.position.lerpVectors(pose.target, pose.position, t);
      this.clampAboveGround(pose.position, CLEARANCE.penjaga);
    } else {
      pose.position.copy(this.jelajahPose.position);
      pose.target.copy(this.jelajahPose.target);
    }
    return pose;
  }

  // Pose masuk Mode Jelajah. Dari Penjaga: mundur dan naik untuk pandangan luas di sekitar Penjaga.
  // Dari Tur: tetap di tempat, hanya disesuaikan dengan batas orbit Mode Jelajah.
  jelajahEntryPose(prev) {
    const target = this.controls.target.clone();
    const position = this.camera.position.clone();
    if (prev === 'penjaga') {
      const away = position.clone().sub(target).setY(0);
      if (away.lengthSq() < 1e-6) away.set(0, 0, 1);
      away.normalize();
      const radius = 24;
      const elevation = 0.62; // ±35° di atas cakrawala
      position.copy(target).addScaledVector(away, radius * Math.cos(elevation));
      position.y = target.y + radius * Math.sin(elevation);
    }
    // Titik pusat tidak boleh di dalam tanah (aturan yang sama dengan keepTargetAboveGround),
    // diterapkan sekarang supaya kamera tidak terangkat mendadak di akhir perpindahan.
    const ground = Math.max(this.terrain ? this.terrain.heightAt(target.x, target.z) : 0, 0);
    if (target.y < ground) {
      position.y += ground - target.y;
      target.y = ground;
    }
    this.fitOrbit(position, target, ORBIT.jelajah);
    this.clampAboveGround(position, CLEARANCE.jelajah);
    return { position, target };
  }

  // Menyesuaikan posisi kamera agar jarak dan sudut kutubnya berada dalam batas OrbitControls.
  fitOrbit(position, target, limits) {
    const offset = position.clone().sub(target);
    const s = this._spherical.setFromVector3(offset);
    s.radius = THREE.MathUtils.clamp(s.radius, limits.minDistance, limits.maxDistance);
    s.phi = THREE.MathUtils.clamp(s.phi, Math.max(limits.minPolarAngle, 0.05), limits.maxPolarAngle - 0.01);
    position.copy(target).add(offset.setFromSpherical(s));
  }

  startTransition() {
    const from = { position: this.camera.position.clone(), target: this.controls.target.clone() };
    const to = this.poseFor(this.mode);
    const distance = from.position.distanceTo(to.position);
    // Pose sudah sama (misalnya keluar dari tur ke Jelajah): langsung selesai, kontrol tidak dikunci.
    if (distance < 0.05 && from.target.distanceTo(to.target) < 0.05) {
      this.finishTransition();
      return;
    }
    this.controls.enabled = false;
    this.transition = {
      from,
      t: 0,
      duration: TRANSITION + Math.min(0.6, distance / 220), // 0,8 s; perpindahan jauh sedikit lebih lama
      lift: Math.min(18, distance * 0.12), // tinggi busur di tengah perpindahan
    };
  }

  finishTransition() {
    this.transition = null;
    const orbit = ORBIT[this.mode];
    if (orbit) {
      this.applyOrbitLimits(this.mode);
      this.resetOrbitMomentum();
      this.controls.enabled = !this.locked;
      if (this.mode === 'penjaga') {
        this.armCurrent = this.camera.position.distanceTo(this.controls.target);
        this.armEnd = this.armCurrent;
        this.orbitEvent = false;
      }
    } else {
      this.controls.enabled = false; // Mode Tur: kamera digerakkan lintasan, bukan pengguna
    }
  }

  orbitLimits(mode) {
    if (mode !== 'jelajah' || !this.lookUp) return ORBIT[mode];
    return { ...ORBIT.jelajah, maxPolarAngle: ORBIT.penjaga.maxPolarAngle };
  }

  applyOrbitLimits(mode) {
    const o = this.orbitLimits(mode);
    const c = this.controls;
    c.minDistance = o.minDistance;
    c.maxDistance = o.maxDistance;
    c.minPolarAngle = o.minPolarAngle;
    c.maxPolarAngle = o.maxPolarAngle;
    c.enablePan = o.enablePan;
  }

  // Sisa momentum damping dari seretan sebelum perpindahan dibuang agar kamera tidak bergeser sendiri.
  // OrbitControls tidak punya API publik untuk ini, jadi field internalnya dinolkan bila ada.
  resetOrbitMomentum() {
    const c = this.controls;
    c._sphericalDelta?.set(0, 0, 0);
    c._panOffset?.set(0, 0, 0);
    if (typeof c._scale === 'number') c._scale = 1;
  }

  // Kamera dijaga di atas tanah dan laut. Ketinggian tanah diambil maksimum dari lima titik
  // (tengah dan ±0,6 m) supaya bidang near kamera tidak menembus lereng curam di dekatnya.
  clampAboveGround(position, clearance) {
    if (!this.terrain) return false;
    const T = this.terrain;
    const { x, z } = position;
    const e = 0.6;
    const ground = Math.max(
      0,
      T.heightAt(x, z),
      T.heightAt(x + e, z),
      T.heightAt(x - e, z),
      T.heightAt(x, z + e),
      T.heightAt(x, z - e),
    );
    const minY = ground + clearance;
    if (position.y >= minY) return false;
    position.y = minY;
    return true;
  }

  // dt: waktu nyata (perpindahan dan orbit tetap jalan saat dijeda). adt: waktu animasi (tur ikut dijeda P).
  update(dt, adt) {
    this.updating = true; // event 'change' OrbitControls selama ini berasal dari frame, bukan dari event
    this.step(dt, adt);
    if (this.mode === 'penjaga' && !this.transition) this.armEnd = this.camera.position.distanceTo(this.controls.target);
    this.updating = false;
  }

  step(dt, adt) {
    if (this.mode === 'penjaga') this.updateFollow(dt);
    if (this.mode === 'tur') this.advanceTour(adt);

    if (this.transition) {
      this.updateTransition(dt);
      return;
    }

    if (this.mode === 'tur') {
      const pose = this.poseFor('tur');
      this.camera.position.copy(pose.position);
      this.controls.target.copy(pose.target);
      this.camera.lookAt(pose.target);
      return;
    }

    if (this.mode === 'jelajah') this.keepTargetAboveGround();
    if (this.mode === 'penjaga') this.restoreArm();
    this.controls.update(dt);
    let moved = false;
    if (this.mode === 'penjaga') moved = this.updateArm(dt);
    moved = this.clampAboveGround(this.camera.position, CLEARANCE[this.mode]) || moved;
    if (moved) this.camera.lookAt(this.controls.target);
  }

  // Lengan kamera Penjaga (seperti "spring arm" pada game orang ketiga): panjang pilihan pengguna dibaca
  // setelah OrbitControls (zoom), lalu dipendekkan bila ada bangunan di antara Penjaga dan kamera.
  // Memendek seketika agar dinding tidak sempat tembus pandang, memanjang kembali secara eksponensial.
  updateArm(dt) {
    const target = this.controls.target;
    const position = this.camera.position;
    this.armLength = position.distanceTo(target);
    const allowed = this.armLength * this.obstacleHit(position, target);
    this.armCurrent =
      allowed < this.armCurrent ? allowed : this.armCurrent + (allowed - this.armCurrent) * (1 - Math.exp(-5 * dt));
    if (Math.abs(this.armCurrent - this.armLength) < 1e-4) return false;
    position.lerpVectors(target, position, this.armCurrent / this.armLength);
    return true;
  }

  // Kamera tidak boleh masuk ke dalam bangunan. Segmen titik pusat → kamera diubah ke ruang lokal
  // setiap bangunan lalu diuji dengan Ray.intersectBox. Hasilnya t ∈ [0, 1]: bagian segmen yang bebas
  // (1 = tidak terhalang). Titik pusat yang sendiri berada di dalam kotak (mis. di bawah atap) dilewati.
  obstacleHit(position, target) {
    let tMin = 1;
    for (const { object, box } of this.obstacles) {
      const inverse = this._inverse.copy(object.matrixWorld).invert();
      const a = this._a.copy(target).applyMatrix4(inverse);
      if (box.containsPoint(a)) continue; // titik pusat sendiri di dalam kotak (mis. Penjaga di bawah atap)
      const b = this._b.copy(position).applyMatrix4(inverse);
      const length = a.distanceTo(b);
      if (length < 1e-6) continue;
      this._ray.set(a, b.sub(a).divideScalar(length));
      if (this._ray.intersectBox(box, this._hit)) {
        const t = this._hit.distanceTo(a) / length;
        if (t < tMin) tMin = t;
      }
    }
    return Math.max(tMin, 0.05);
  }

  // Mode Penjaga: penahan tanah hanya menaikkan kamera untuk frame ini. Sebelum OrbitControls bekerja,
  // jarak kamera dikembalikan ke panjang lengan pilihan pengguna; tanpa ini jarak orbit terus menyusut
  // setiap kali kamera ditahan tanah saat mendongak.
  //
  // Zoom dengan roda mouse atau cubitan diterapkan OrbitControls langsung di dalam event, di antara dua
  // frame. Zoom itu dibaca sebagai rasio jarak sekarang terhadap jarak akhir frame lalu, setelah jarak akhir
  // itu dibatasi min/max seperti yang dilakukan OrbitControls. Dengan begitu, rotasi saat lengan sedang
  // dipendekkan bangunan (di bawah jarak minimum) tidak terbaca sebagai zoom.
  restoreArm() {
    const c = this.controls;
    const offset = this._offset.subVectors(this.camera.position, c.target);
    const len = offset.length();
    if (len < 1e-6) return;
    if (this.orbitEvent && this.armEnd > 0) {
      const base = THREE.MathUtils.clamp(this.armEnd, c.minDistance, c.maxDistance);
      this.armLength = THREE.MathUtils.clamp(this.armLength * (len / base), c.minDistance, c.maxDistance);
    }
    this.orbitEvent = false;
    this.camera.position.copy(c.target).addScaledVector(offset, this.armLength / len);
  }

  // Titik pusat orbit mengikuti Penjaga. Arah mendatar diikuti cepat, arah tegak lebih lambat supaya
  // kamera tidak ikut tersentak saat Penjaga melompat. Kamera digeser sejauh pergeseran titik pusat,
  // sehingga jarak dan sudut orbit pilihan pengguna tetap.
  updateFollow(dt) {
    const p = this.subject.position;
    const kxz = 1 - Math.exp(-14 * dt);
    const ky = 1 - Math.exp(-5 * dt);
    this._prev.copy(this.follow);
    this.follow.x += (p.x - this.follow.x) * kxz;
    this.follow.z += (p.z - this.follow.z) * kxz;
    this.follow.y += (p.y + FOLLOW_HEIGHT - this.follow.y) * ky;
    if (!this.transition) {
      this.camera.position.add(this._prev.subVectors(this.follow, this._prev));
      this.controls.target.copy(this.follow);
    }
  }

  // Maju di sepanjang lintasan tur dengan kecepatan v(s); fokus dihaluskan eksponensial.
  advanceTour(adt) {
    if (!this.tour || adt <= 0) return;
    const tour = this.tour;
    let finished = false;
    if (this.tourRamp < 1) this.tourRamp = Math.min(1, this.tourRamp + adt / TOUR_RAMP);
    this.tourArc += tour.speedAt(this.tourArc) * ease(this.tourRamp) * adt;
    if (this.tourArc >= tour.length) {
      if (this.tourOnce) {
        this.tourArc = tour.length;
        finished = true;
      } else {
        this.tourArc -= tour.length;
      }
    }
    tour.sample(this.tourArc, this.tourPosition, this.tourFocusRaw);
    this.tourFocus.lerp(this.tourFocusRaw, 1 - Math.exp(-2.5 * adt));
    if (finished && !this.transition) this.setMode('jelajah'); // tur pembuka selesai di pandangan luas
  }

  updateTransition(dt) {
    const tr = this.transition;
    tr.t += dt;
    const a = Math.min(1, tr.t / tr.duration);
    const e = ease(a);
    const to = this.poseFor(this.mode); // tujuan bisa bergerak (Penjaga berjalan, tur berjalan)

    // Posisi: linear + busur sin(πa) ke atas.
    const pos = this.camera.position.lerpVectors(tr.from.position, to.position, e);
    pos.y += Math.sin(Math.PI * a) * tr.lift;
    this.clampAboveGround(pos, CLEARANCE.transisi);

    // Arah pandang: slerp dari arah awal ke arah tujuan; jarak ke titik pusat: linear.
    const fromDir = this._dirFrom.subVectors(tr.from.target, tr.from.position);
    const fromDist = fromDir.length();
    fromDir.divideScalar(fromDist);
    const toDir = this._dirTo.subVectors(to.target, to.position);
    const toDist = toDir.length();
    toDir.divideScalar(toDist);
    this._turn.setFromUnitVectors(fromDir, toDir);
    fromDir.applyQuaternion(this._noTurn.identity().slerp(this._turn, e));
    this.controls.target.copy(pos).addScaledVector(fromDir, THREE.MathUtils.lerp(fromDist, toDist, e));

    this.camera.lookAt(this.controls.target);
    if (a >= 1) {
      // Tepat di pose tujuan (tanpa busur), lalu kontrol mode tujuan aktif.
      this.camera.position.copy(to.position);
      this.controls.target.copy(to.target);
      this.camera.lookAt(to.target);
      this.finishTransition();
    }
  }

  // Mode Jelajah: titik pusat yang digeser ke lereng tidak boleh berada di dalam tanah.
  // Kamera ikut dinaikkan sejauh yang sama agar sudut pandang tidak berubah.
  keepTargetAboveGround() {
    const t = this.controls.target;
    const ground = Math.max(this.terrain ? this.terrain.heightAt(t.x, t.z) : 0, 0);
    if (t.y < ground) {
      this.camera.position.y += ground - t.y;
      t.y = ground;
    }
  }
}
