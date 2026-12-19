import * as THREE from 'three';

// Benda padat di pulau: tumbukan bola dengan segitiga mesh (bonus Physics Simulation).
//
// Yang dipakai adalah segitiga yang benar-benar digambar, jadi kelapa memantul di atap limasan, tiang,
// lambung perahu, dan batu tepat di tempat yang terlihat. Ujinya berurutan dari yang murah ke yang mahal:
//   1. Bola pembatas: benda yang jauh dari kelapa dilewati (broad phase).
//   2. Jarak ke bidang segitiga: |n·p − d| > r berarti tidak mungkin bersentuhan.
//   3. Titik terdekat q pada segitiga: bersentuhan bila |p − q| < r.
//      Normal kontak = (p − q)/|p − q| dan kedalaman = r − |p − q|.
// Respons tumbukannya (pantulan, gesekan, menggelinding) dihitung di Coconuts.js.
//
// Segitiga disimpan dalam koordinat dunia dan baru dihitung saat ada kelapa di dekatnya. Bila matriks benda
// berubah (digeser gizmo, bilah kincir berputar, perahu terayun), segitiganya dihitung ulang, dan selisih
// posisinya menjadi kecepatan permukaan. Karena itu bilah kincir bisa memukul kelapa.
//
// Pohon, batu, dan tiang lentera digambar dengan InstancedMesh: setiap instance menjadi satu benda dengan
// bentuk userData.solidGeometry. Untuk pohon bentuk itu hanya batangnya, jadi kelapa menembus daun.

const STRIDE = 13; // angka per segitiga: tiga titik (9), normal (3), jarak bidang ke titik asal (1)
const MAX_SURFACE_SPEED = 9; // m/s, supaya benda yang ditarik cepat dengan gizmo tidak melontarkan kelapa jauh

const _world = new THREE.Matrix4();
const _inverse = new THREE.Matrix4();
const _triangle = new THREE.Triangle();
const _ab = new THREE.Vector3();
const _ac = new THREE.Vector3();
const _q = new THREE.Vector3();
const _d = new THREE.Vector3();

class Solid {
  // index: nomor instance, atau −1 untuk mesh biasa. root: objek pulau pemilik mesh ini.
  constructor(mesh, root, index = -1) {
    this.mesh = mesh;
    this.root = root;
    this.index = index;
    this.geometry = index < 0 ? mesh.geometry : mesh.userData.solidGeometry;
    if (!this.geometry.boundingSphere) this.geometry.computeBoundingSphere();
    this.matrix = new THREE.Matrix4().makeScale(0, 0, 0); // belum pernah dibaca
    this.previous = new THREE.Matrix4();
    this.sphere = new THREE.Sphere();
    this.stamp = -1; // nomor pemeriksaan terakhir
    this.moving = false;
    this.stale = true;
    this.data = null; // Float32Array segitiga dunia
    this.length = 0;
  }

  refresh(stamp) {
    if (this.index < 0) _world.copy(this.mesh.matrixWorld);
    else this.mesh.getMatrixAt(this.index, _world); // Group pulau diam di titik asal
    this.moving = false;
    if (!this.matrix.equals(_world)) {
      this.moving = this.stamp === stamp - 1; // berubah tepat sejak frame lalu
      this.previous.copy(this.matrix);
      this.matrix.copy(_world);
      this.sphere.copy(this.geometry.boundingSphere).applyMatrix4(_world);
      this.stale = true;
    }
    this.stamp = stamp;
  }

  // Segitiga dalam koordinat dunia. Segitiga tanpa luas (kutub bola, puncak kerucut) dilewati.
  triangles() {
    if (!this.stale) return this.data;
    const { index } = this.geometry;
    const { position } = this.geometry.attributes;
    const count = index ? index.count : position.count;
    this.data ??= new Float32Array((count / 3) * STRIDE);
    const { a, b, c } = _triangle;
    const out = this.data;
    let o = 0;
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(this.matrix);
      b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(this.matrix);
      c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(this.matrix);
      const n = _ab.subVectors(b, a).cross(_ac.subVectors(c, a));
      const area = n.length();
      if (area < 1e-9) continue;
      n.divideScalar(area);
      a.toArray(out, o);
      b.toArray(out, o + 3);
      c.toArray(out, o + 6);
      n.toArray(out, o + 9);
      out[o + 12] = n.dot(a);
      o += STRIDE;
    }
    this.length = o;
    this.stale = false;
    return out;
  }

  // Kecepatan permukaan di titik kontak: perpindahan titik benda yang sama sejak frame lalu dibagi dt.
  // null bila benda tidak bergerak.
  velocityAt(point, dt, target) {
    if (!this.moving) return null;
    target.copy(point).applyMatrix4(_inverse.copy(this.matrix).invert()).applyMatrix4(this.previous);
    return target.subVectors(point, target).divideScalar(dt).clampLength(0, MAX_SURFACE_SPEED);
  }
}

export class Solids {
  constructor() {
    this.list = [];
    this.stamp = 0;
    // Hasil deepest(): objek yang sama dipakai ulang setiap kali.
    this.contact = { normal: new THREE.Vector3(), point: new THREE.Vector3(), depth: 0, solid: null };
  }

  setIsland(island) {
    this.list = [];
    const lanterns = new Set(island.lanterns.map((l) => l.group)); // tiangnya ada di InstancedMesh lanternPosts
    for (const root of island.selectables) {
      if (lanterns.has(root)) continue;
      root.traverse((o) => {
        if (o.isMesh && !o.userData.noPick) this.list.push(new Solid(o, root)); // noPick: kerucut sorot mercusuar
      });
    }
    for (const mesh of island.group.children) {
      if (!mesh.isInstancedMesh || !mesh.userData.solidGeometry) continue;
      for (let i = 0; i < mesh.count; i++) this.list.push(new Solid(mesh, mesh, i));
    }
  }

  // Membaca matriks semua benda. Dipanggil sekali per frame selama ada kelapa yang bergerak.
  refresh() {
    this.stamp++;
    for (const solid of this.list) solid.refresh(this.stamp);
  }

  // Benda yang bola pembatasnya beririsan dengan bola (p, r).
  near(p, r) {
    return this.list.filter((solid) => solid.sphere.center.distanceToSquared(p) < (solid.sphere.radius + r) ** 2);
  }

  // Kontak terdalam antara bola (p, r) dan daftar benda, disimpan di this.contact. false = tidak bersentuhan.
  deepest(p, r, solids) {
    const best = this.contact;
    best.depth = 0;
    best.solid = null;
    for (const solid of solids) {
      const T = solid.triangles();
      for (let i = 0; i < solid.length; i += STRIDE) {
        const side = T[i + 9] * p.x + T[i + 10] * p.y + T[i + 11] * p.z - T[i + 12];
        if (side > r || side < -r) continue;
        _triangle.a.fromArray(T, i);
        _triangle.b.fromArray(T, i + 3);
        _triangle.c.fromArray(T, i + 6);
        _triangle.closestPointToPoint(p, _q);
        const distance = _d.subVectors(p, _q).length();
        if (r - distance <= best.depth) continue;
        best.depth = r - distance;
        best.solid = solid;
        best.point.copy(_q);
        if (distance > 1e-6) best.normal.copy(_d).divideScalar(distance);
        else best.normal.fromArray(T, i + 9);
      }
    }
    return best.solid !== null;
  }

  // Menggerakkan bola dari from ke to dan berhenti di benda pertama yang tersentuh. Dipakai saat kelapa lepas
  // dari tangan Penjaga yang berdiri menghadap dinding, supaya kelapa tidak muncul di dalam rumah.
  sweep(from, to, r) {
    this.refresh();
    const length = from.distanceTo(to);
    const solids = this.near(from, length + r);
    const steps = Math.ceil(length / (r * 0.5));
    const p = from.clone();
    for (let i = 1; i <= steps; i++) {
      p.lerpVectors(from, to, i / steps);
      if (!this.deepest(p, r, solids)) continue;
      return p.addScaledVector(this.contact.normal, this.contact.depth);
    }
    return p;
  }
}
