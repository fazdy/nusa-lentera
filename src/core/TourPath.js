import * as THREE from 'three';

// Lintasan Mode Tur (juga tur pembuka): kurva Catmull-Rom tertutup yang melewati titik-titik menarik.
//
// Ada dua kurva dengan jumlah titik kontrol sama:
//   cameraCurve → posisi kamera
//   focusCurve  → titik yang dilihat kamera (lookAt)
// Titik kontrol ke-i keduanya berpasangan: saat kamera berada di stasiun i, kamera melihat objek i.
//
// Posisi kamera memakai parameterisasi panjang busur: getPointAt(u) dengan u = s / panjang, s dalam meter.
// Dengan begitu kecepatan kamera bisa diatur langsung dalam m/s. Kamera melambat di dekat stasiun
// (desa, perahu, mercusuar, kincir) dan melaju di antaranya; perubahannya memakai smoothstep agar halus.
// Titik fokus diambil dari focusCurve pada parameter t yang sama dengan kamera (getUtoTmapping),
// sehingga pasangan stasiun tetap terjaga.
//
// Kurva bertipe 'centripetal' (α = 0,5): tidak membentuk simpul atau lekukan tajam walaupun jarak
// antar-titik kontrol sangat berbeda.
//
// Kurva di antara titik kontrol bisa melengkung rendah melewati tajuk pohon atau atap. Karena itu
// lintasan dicek di 1.000 titik terhadap tanah, vegetasi, dan bangunan. Kekurangan tinggi di setiap
// titik disebar dengan jendela kosinus (lebar 30 m) lalu ditambahkan ke y, sehingga kamera naik dan
// turun dengan mulus di atas rintangan, bukan meloncat.
//
// Stasiun dihitung dari penanda pulau, jadi setiap seed (Pulau Baru) mendapat lintasan sendiri.

const V_MIN = 6; // kecepatan di dekat stasiun (m/s)
const V_MAX = 17; // kecepatan di antara stasiun (m/s)
const RAMP = 26; // jarak busur untuk berubah dari lambat ke cepat (m)
const MIN_CLEARANCE = 4; // tinggi minimum titik kontrol di atas tanah atau laut (m)
const SAMPLES_PER_SEGMENT = 60;
const LIFT_SAMPLES = 1000; // titik pengecekan rintangan di sepanjang lintasan
const LIFT_WIDTH = 30; // lebar jendela kosinus pengangkatan (m)
const OBSTACLE_MARGIN = 2.5; // jarak aman di atas dan di samping rintangan (m)

function smoothstep(e0, e1, x) {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

const TWO_PI = Math.PI * 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Stasiun tur: { camera: Vector3, focus: Vector3, slow: boolean, name }.
// Nama stasiun yang lambat (slow) tampil di HUD saat kamera melewatinya (lihat placeAt).
function buildStations(island) {
  const T = island.terrain;
  const vc = T.villageCenter; // Vector2 (x, z)
  const vh = T.villageHeight;
  const forward = T.landmarks.villageForward; // dari desa ke pantai
  const lh = island.lighthouse.group.position;
  const wm = island.windmill.group.position;
  const boat = island.boat.group.position;
  const center = T.landBounds.center;
  // Fokus pandangan luas: tengah daratan, sedikit di atas permukaan tanah di titik itu.
  const centerY = Math.max(T.heightAt(center.x, center.y), 0) + 1;

  // Arah keliling: +1 bila tanjung berada berlawanan arah jarum jam dari desa (sudut = atan2(z, x)).
  const thetaV = Math.atan2(vc.y, vc.x);
  const dir = Math.sign(wrap(Math.atan2(lh.z, lh.x) - thetaV)) || 1;
  const polar = (a, r) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  const outward = (x, z) => new THREE.Vector2(x, z).normalize();
  const tangent = (x, z) => {
    const a = Math.atan2(z, x);
    return new THREE.Vector2(-Math.sin(a) * dir, Math.cos(a) * dir); // arah maju di sepanjang keliling
  };
  // Sudut tempuh dari desa searah keliling, 0..2π.
  const travelled = (p) => {
    const o = ((Math.atan2(p.y, p.x) - thetaV) * dir) % TWO_PI;
    return o < 0 ? o + TWO_PI : o;
  };

  const stations = [];
  const add = (name, xz, y, focus, slow) => {
    const ground = Math.max(T.heightAt(xz.x, xz.y), 0);
    const camera = new THREE.Vector3(xz.x, Math.max(y, ground + MIN_CLEARANCE), xz.y);
    stations.push({ name, camera, focus, slow });
  };

  // 1. Pandangan luas dari laut: titik awal dan akhir tur pembuka (pose ini juga sah untuk Mode Jelajah).
  const startAngle = thetaV - dir * 1.0;
  add('Pandangan luas', polar(startAngle, 118), 50, new THREE.Vector3(center.x, centerY, center.y), false);

  // 2. Desa: dari sisi pantai melihat rumah-rumah; bukit dan kincir menjadi latar belakang.
  const tV = tangent(vc.x, vc.y);
  add(
    'Desa pesisir dan rumah limasan',
    vc.clone().addScaledVector(forward, 24).addScaledVector(tV, -6),
    vh + 8,
    new THREE.Vector3(vc.x, vh + 1.5, vc.y),
    true,
  );

  // 3. Perahu: dari laut di samping perahu, dengan pulau sebagai latar.
  const b = new THREE.Vector2(boat.x, boat.z);
  add('Perahu jukung', b.clone().addScaledVector(tV, 10).addScaledVector(forward, 8), 4.5, new THREE.Vector3(boat.x, 0.8, boat.z), true);

  // 4–5. Mercusuar: mendekat dari samping, lalu memutar ke luar ujung tanjung.
  const l = new THREE.Vector2(lh.x, lh.z);
  const oL = outward(lh.x, lh.z);
  const tL = tangent(lh.x, lh.z);
  add('Mercusuar', l.clone().addScaledVector(oL, 10).addScaledVector(tL, -24), lh.y + 9, new THREE.Vector3(lh.x, lh.y + 8, lh.z), true);
  add('Mercusuar di ujung tanjung', l.clone().addScaledVector(oL, 22).addScaledVector(tL, 5), lh.y + 15, new THREE.Vector3(lh.x, lh.y + 8, lh.z), true);

  // 6. Kincir angin di puncak bukit. Bilah menghadap datangnya angin (arah hadap kepala kincir),
  //    jadi kamera ditaruh di sisi itu, digeser sedikit ke luar pulau, agar piringan bilah terlihat dari depan.
  const w = new THREE.Vector2(wm.x, wm.z);
  const a = island.windmill.windAngle; // kepala menghadap (sin a, cos a)
  const facing = new THREE.Vector2(Math.sin(a), Math.cos(a)).addScaledVector(outward(wm.x, wm.z), 0.5).normalize();
  const windmillCam = w.clone().addScaledVector(facing, 24).addScaledVector(tangent(wm.x, wm.z), -6);
  add('Kincir angin di puncak bukit', windmillCam, wm.y + 6, new THREE.Vector3(wm.x, wm.y + 6, wm.z), true);

  // 7. Sisi belakang pulau, di tengah busur antara kincir dan pandangan luas.
  const back = (travelled(w) + (TWO_PI - 1.0)) / 2;
  add('Sisi belakang', polar(thetaV + dir * back, 100), 30, new THREE.Vector3(center.x, centerY - 0.5, center.y), false);

  return stations;
}

// Rintangan untuk kamera tur: lingkaran { x, z, r } dengan puncak setinggi top.
// Bangunan dan penanda memakai kotak pembatas mesh-nya (kerucut sorot mercusuar tidak dihitung);
// vegetasi dan batu memakai kotak pembatas geometri InstancedMesh yang diskalakan per instance.
function collectObstacles(island) {
  const obstacles = [];
  const box = new THREE.Box3();
  const part = new THREE.Box3();
  const skip = new Set([island.lighthouse.beam]);
  for (const object of island.colliders) {
    object.updateWorldMatrix(true, true);
    box.makeEmpty();
    object.traverse((o) => {
      if (!o.isMesh || skip.has(o)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.union(part.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
    });
    if (box.isEmpty()) continue;
    obstacles.push({
      x: (box.min.x + box.max.x) / 2,
      z: (box.min.z + box.max.z) / 2,
      r: Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2,
      top: box.max.y,
    });
  }

  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  island.group.traverse((o) => {
    if (!o.isInstancedMesh) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    const radius = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z); // jari-jari tajuk
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      m.decompose(pos, quat, scl);
      const s = Math.max(scl.x, scl.y, scl.z);
      obstacles.push({ x: pos.x, z: pos.z, r: radius * s, top: pos.y + bb.max.y * s });
    }
  });
  return obstacles;
}

export class TourPath {
  constructor(island) {
    this.stations = buildStations(island);
    const n = this.stations.length;
    this.cameraCurve = new THREE.CatmullRomCurve3(this.stations.map((s) => s.camera), true, 'centripetal');
    this.focusCurve = new THREE.CatmullRomCurve3(this.stations.map((s) => s.focus), true, 'centripetal');

    // Tabel panjang busur: stasiun ke-i berada di t = i/n, yaitu indeks i·SAMPLES_PER_SEGMENT.
    this.cameraCurve.arcLengthDivisions = n * SAMPLES_PER_SEGMENT;
    const lengths = this.cameraCurve.getLengths();
    this.length = lengths[lengths.length - 1];
    this.stations.forEach((s, i) => (s.arc = lengths[i * SAMPLES_PER_SEGMENT]));
    this.slowArcs = this.stations.filter((s) => s.slow).map((s) => s.arc);
    this.lift = this.computeLift(island);

    // Lama satu putaran = ∫ ds / v(s), dihitung numerik.
    let duration = 0;
    const steps = 2000;
    for (let i = 0; i < steps; i++) duration += this.length / steps / this.speedAt(((i + 0.5) * this.length) / steps);
    this.duration = duration;
  }

  // Tabel pengangkatan: lift[j] = maks_k (kekurangan_k · w(|s_j − s_k|)), w = jendela kosinus.
  computeLift(island) {
    const T = island.terrain;
    const obstacles = collectObstacles(island);
    const N = LIFT_SAMPLES;
    const step = this.length / N;
    const deficit = new Float32Array(N);
    const p = new THREE.Vector3();
    for (let j = 0; j < N; j++) {
      this.cameraCurve.getPointAt(j / N, p);
      let need = Math.max(T.heightAt(p.x, p.z), 0) + MIN_CLEARANCE - 0.5;
      for (const o of obstacles) {
        if (Math.hypot(p.x - o.x, p.z - o.z) < o.r + OBSTACLE_MARGIN) need = Math.max(need, o.top + OBSTACLE_MARGIN);
      }
      deficit[j] = Math.max(0, need - p.y);
    }

    const lift = new Float32Array(N);
    const reach = Math.ceil(LIFT_WIDTH / step);
    for (let k = 0; k < N; k++) {
      const d = deficit[k];
      if (d <= 0) continue;
      for (let o = -reach; o <= reach; o++) {
        const dist = Math.abs(o) * step;
        if (dist >= LIFT_WIDTH) continue;
        const w = 0.5 * (1 + Math.cos((Math.PI * dist) / LIFT_WIDTH)); // 1 di titik rintangan, 0 di tepi jendela
        const j = (((k + o) % N) + N) % N;
        lift[j] = Math.max(lift[j], d * w);
      }
    }
    this.maxLift = Math.max(...lift);
    this.obstacleCount = obstacles.length;
    return lift;
  }

  liftAt(s) {
    const N = LIFT_SAMPLES;
    const x = (((s / this.length) * N) % N + N) % N;
    const j = Math.floor(x);
    const f = x - j;
    return this.lift[j] * (1 - f) + this.lift[(j + 1) % N] * f;
  }

  // Kecepatan kamera (m/s) pada jarak busur s: lambat di dekat stasiun yang menarik.
  speedAt(s) {
    let d = Infinity;
    for (const a of this.slowArcs) {
      const x = Math.abs(s - a) % this.length;
      d = Math.min(d, x, this.length - x);
    }
    return V_MIN + (V_MAX - V_MIN) * smoothstep(0, RAMP, d);
  }

  // Nama tempat yang sedang disorot (stasiun terdekat dalam 32 m lintasan), atau null di antara dua tempat.
  placeAt(s) {
    let name = null;
    let best = 32;
    for (const station of this.stations) {
      if (!station.slow) continue;
      const x = Math.abs(s - station.arc) % this.length;
      const d = Math.min(x, this.length - x);
      if (d < best) {
        best = d;
        name = station.name;
      }
    }
    return name;
  }

  // Posisi kamera dan titik fokus pada jarak busur s.
  sample(s, position, focus) {
    const L = this.length;
    const u = (((s % L) + L) % L) / L;
    this.cameraCurve.getPointAt(u, position);
    position.y += this.liftAt(s);
    this.focusCurve.getPoint(this.cameraCurve.getUtoTmapping(u), focus);
  }

  // Jarak busur titik lintasan yang paling dekat dengan suatu posisi (awal tur yang paling dekat dengan kamera).
  nearestArc(point) {
    const p = new THREE.Vector3();
    let best = 0;
    let bestD = Infinity;
    const steps = 240;
    for (let i = 0; i < steps; i++) {
      this.cameraCurve.getPointAt(i / steps, p);
      const d = p.distanceToSquared(point);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return (best / steps) * this.length;
  }
}
