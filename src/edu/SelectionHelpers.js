import * as THREE from 'three';
import { LineBatch } from './LineBatch.js';

// Alat bantu untuk objek terpilih (Mode Edukasi):
//   • vektor normal setiap vertex,
//   • kotak pembatas: OBB (kotak di ruang lokal objek, ikut berputar) dan AABB (sejajar sumbu dunia),
//   • sumbu lokal objek: kolom 1–3 matriks model, digambar dari titik pivot.
//
// Normal tidak ditransformasi dengan matriks model M, tetapi dengan matriks normal N = (M₃ₓ₃⁻¹)ᵀ:
//   p′ = M·p        n′ = normalize(N·n)        garis normal: p′ → p′ + L·n′
// Dengan skala tak seragam (gizmo skala pada satu sumbu), M membuat normal miring sehingga tidak lagi tegak
// lurus permukaan; N menjaganya tetap tegak lurus. VertexNormalsHelper bawaan three.js memakai rumus yang
// sama, tetapi hanya untuk satu Mesh dan garisnya setebal 1 piksel. Di sini rumus itu dipakai untuk Group
// (rumah, mercusuar, Penjaga) dan untuk satu instance InstancedMesh (pohon, batu).
//
// AABB dihitung dari 8 sudut OBB. Saat objek diputar, AABB membesar walaupun objeknya tidak berubah ukuran.
// Semua dihitung ulang hanya bila salah satu matriks berubah (gizmo, animasi Penjaga, kelapa terbang).

const MAX_NORMALS = 24000; // lebih dari ini, sebagian vertex dilewati (lihat stride)
const NORMAL_BASE = new THREE.Color(0x9d174d); // pangkal garis normal (di permukaan)
const NORMAL_TIP = new THREE.Color(0xf9a8d4); // ujung garis normal
const OBB_COLOR = new THREE.Color(0x22d3ee);
const AABB_COLOR = new THREE.Color(0xfbbf24);
// Warna sumbu sama dengan gizmo, panel info, dan sumbu dunia: x merah, y hijau, z biru.
const AXIS_COLORS = [new THREE.Color(0xf87171), new THREE.Color(0x4ade80), new THREE.Color(0x60a5fa)];

// Urutan sudut kotak: bit 0 = x, bit 1 = y, bit 2 = z (0 = min, 1 = maks). Rusuk = dua sudut yang beda 1 bit.
const BOX_EDGES = [
  [0, 1], [2, 3], [4, 5], [6, 7], // sejajar x
  [0, 2], [1, 3], [4, 6], [5, 7], // sejajar y
  [0, 4], [1, 5], [2, 6], [3, 7], // sejajar z
];

const _m = new THREE.Matrix4();
const _inverse = new THREE.Matrix4();
const _toRoot = new THREE.Matrix4();
const _normalMatrix = new THREE.Matrix3();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _v = new THREE.Vector3();
const _box = new THREE.Box3();
const _part = new THREE.Box3();
const _corners = Array.from({ length: 8 }, () => new THREE.Vector3());
const _aabbCorners = Array.from({ length: 8 }, () => new THREE.Vector3());

function boxCorners(box, out, matrix = null) {
  for (let i = 0; i < 8; i++) {
    out[i].set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    if (matrix) out[i].applyMatrix4(matrix);
  }
  return out;
}

function triangleCount(geometry) {
  return (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
}

export class SelectionHelpers {
  constructor() {
    this.normals = new LineBatch({ capacity: MAX_NORMALS, width: 1.6, name: 'Edukasi: vektor normal' });
    // Kotak dan sumbu digambar tanpa uji kedalaman, jadi rusuk di balik objek tetap terlihat.
    this.boxes = new LineBatch({ capacity: 30, width: 2.5, depthTest: false, name: 'Edukasi: kotak pembatas' });
    this.key = null; // pilihan yang sedang dilayani: objek + nomor instance
    this.parts = []; // [{ mesh, instanceId, matrix }]
    this.root = new THREE.Matrix4(); // matriks dunia objek terpilih (pivot dan sumbu lokalnya)
    this.localBox = new THREE.Box3(); // kotak pembatas di ruang lokal objek
    this.signature = new Float32Array(0); // salinan semua matriks untuk mendeteksi perubahan
    this.dirty = true;
    this.info = null; // ringkasan untuk panel info
  }

  // Pilihan berganti: daftar mesh penyusunnya dikumpulkan sekali.
  select(current) {
    this.parts = [];
    this.info = null;
    this.dirty = true;
    if (!current) return;
    const { object, instanceId } = current;
    if (instanceId !== null) {
      this.parts.push({ mesh: object, instanceId, matrix: new THREE.Matrix4() });
    } else {
      object.traverseVisible((o) => {
        // noPick: kerucut sorot mercusuar (70 m) bukan bagian bentuk menara.
        if (o.isMesh && !o.isInstancedMesh && !o.userData.noPick) this.parts.push({ mesh: o, instanceId: null, matrix: new THREE.Matrix4() });
      });
    }
    this.signature = new Float32Array((this.parts.length + 1) * 16);
    const meshes = this.parts.length;
    let vertices = 0;
    let triangles = 0;
    for (const { mesh } of this.parts) {
      vertices += mesh.geometry.attributes.position.count;
      triangles += triangleCount(mesh.geometry);
    }
    this.info = { meshes, vertices, triangles, normals: 0, stride: 1, bounded: false, obb: new THREE.Vector3(), aabb: new THREE.Vector3() };
  }

  // Matriks dunia setiap bagian dan objek induknya. true bila ada yang berubah sejak pemanggilan terakhir.
  readMatrices(current) {
    const { object, instanceId } = current;
    if (instanceId !== null) {
      object.updateWorldMatrix(true, false);
      object.getMatrixAt(instanceId, _m);
      this.root.multiplyMatrices(object.matrixWorld, _m);
      this.parts[0].matrix.copy(this.root);
    } else {
      object.updateWorldMatrix(true, true); // termasuk sendi Penjaga yang baru dianimasikan
      this.root.copy(object.matrixWorld);
      for (const part of this.parts) part.matrix.copy(part.mesh.matrixWorld);
    }
    let changed = false;
    const s = this.signature;
    const write = (matrix, offset) => {
      const e = matrix.elements;
      for (let i = 0; i < 16; i++) {
        if (s[offset + i] !== e[i]) {
          s[offset + i] = e[i];
          changed = true;
        }
      }
    };
    write(this.root, 0);
    this.parts.forEach((part, i) => write(part.matrix, (i + 1) * 16));
    return changed;
  }

  // Mengganti pilihan yang dilayani bila objek atau nomor instance-nya berbeda.
  track(current) {
    const key = current ? `${current.object.uuid}:${current.instanceId}` : null;
    if (key === this.key) return;
    this.key = key;
    this.select(current);
  }

  // show: { normals, bounds }. Dipanggil setiap frame.
  update(current, show) {
    this.track(current);
    const wanted = (show.normals || show.bounds) && this.parts.length > 0;
    if (!wanted) {
      if (this.normals.count || this.boxes.count) {
        this.normals.clear();
        this.boxes.clear();
      }
      this.dirty = true;
      return;
    }
    const changed = this.readMatrices(current);
    if (!changed && !this.dirty && show.normals === this.shownNormals && show.bounds === this.shownBounds) return;
    this.dirty = false;
    this.shownNormals = show.normals;
    this.shownBounds = show.bounds;
    this.computeLocalBox();
    if (show.normals) this.drawNormals();
    else this.normals.clear();
    if (show.bounds) this.drawBounds();
    else this.boxes.clear();
  }

  // Kotak pembatas di ruang lokal objek: kotak setiap bagian dibawa ke ruang lokal objek lalu digabung.
  computeLocalBox() {
    const box = this.localBox.makeEmpty();
    _inverse.copy(this.root).invert();
    for (const { mesh, matrix } of this.parts) {
      const g = mesh.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      _toRoot.multiplyMatrices(_inverse, matrix);
      box.union(_part.copy(g.boundingBox).applyMatrix4(_toRoot));
    }
  }

  drawNormals() {
    const batch = this.normals;
    batch.begin();
    const total = this.info.vertices;
    const stride = Math.max(1, Math.ceil(total / MAX_NORMALS));
    const length = THREE.MathUtils.clamp(0.045 * this.localBox.getSize(_v).length(), 0.05, 0.55);
    for (const { mesh, matrix } of this.parts) {
      const { position, normal } = mesh.geometry.attributes;
      if (!normal) continue;
      _normalMatrix.getNormalMatrix(matrix); // (M₃ₓ₃⁻¹)ᵀ
      for (let i = 0; i < position.count; i += stride) {
        _p.fromBufferAttribute(position, i).applyMatrix4(matrix);
        _n.fromBufferAttribute(normal, i).applyMatrix3(_normalMatrix).normalize();
        batch.push(_p.x, _p.y, _p.z, _p.x + _n.x * length, _p.y + _n.y * length, _p.z + _n.z * length, NORMAL_BASE, NORMAL_TIP);
      }
    }
    batch.end();
    this.info.normals = batch.count;
    this.info.stride = stride;
  }

  drawBounds() {
    const batch = this.boxes;
    batch.begin();
    const obb = boxCorners(this.localBox, _corners, this.root);
    for (const [a, b] of BOX_EDGES) batch.segment(obb[a], obb[b], OBB_COLOR);

    // AABB dunia dari 8 sudut OBB.
    _box.setFromPoints(obb);
    const aabb = boxCorners(_box, _aabbCorners);
    for (const [a, b] of BOX_EDGES) batch.segment(aabb[a], aabb[b], AABB_COLOR);

    // Sumbu lokal: dari pivot M·(0,0,0) ke M·(a·eᵢ). Panjangnya ikut skala objek, karena kolom M = sumbu × skala.
    const size = this.localBox.getSize(_v);
    const reach = 0.55 * Math.max(size.x, size.y, size.z);
    const pivot = _p.setFromMatrixPosition(this.root);
    for (let i = 0; i < 3; i++) {
      _n.set(i === 0 ? reach : 0, i === 1 ? reach : 0, i === 2 ? reach : 0).applyMatrix4(this.root);
      batch.segment(pivot, _n, AXIS_COLORS[i]);
    }
    batch.end();

    // Ukuran OBB di dunia = ukuran lokal × panjang kolom matriks (skala); ukuran AABB langsung dari kotaknya.
    const e = this.root.elements;
    this.info.obb.set(
      size.x * Math.hypot(e[0], e[1], e[2]),
      size.y * Math.hypot(e[4], e[5], e[6]),
      size.z * Math.hypot(e[8], e[9], e[10]),
    );
    _box.getSize(this.info.aabb);
    this.info.bounded = true;
  }

  get meshes() {
    return [this.normals.mesh, this.boxes.mesh];
  }
}
