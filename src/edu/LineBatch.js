import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

// Kumpulan ruas garis tebal untuk alat bantu Mode Edukasi.
//
// WebGL hanya menjamin garis setebal 1 piksel (gl.lineWidth di atas 1 diabaikan hampir semua GPU), dan
// garis setipis itu hampir hilang di proyektor. LineSegments2 (addon three.js) menggambar setiap ruas
// sebagai persegi panjang kecil (dua segitiga) yang dilebarkan di vertex shader sebesar linewidth piksel
// CSS. Semua ruas digambar dengan instancing: satu draw call untuk satu LineBatch.
//
// Buffer dialokasikan sekali sebesar capacity. Isi baru ditulis ke array yang sama (begin → push → end),
// lalu hanya bagian yang terpakai yang dikirim ulang ke GPU (addUpdateRange), dan instanceCount = jumlah
// ruas. Warna ditulis per ujung ruas, jadi ruas bisa bergradasi dari pangkal ke ujung.

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _color = new THREE.Color();
const edgeCache = new WeakMap(); // geometri → posisi ruas wireframe-nya (WireframeGeometry)

// Ruas tepi segitiga sebuah geometri, seperti yang digambar material.wireframe.
function wireEdges(geometry) {
  let edges = edgeCache.get(geometry);
  if (!edges) {
    const wire = new THREE.WireframeGeometry(geometry);
    edges = wire.attributes.position.array.slice();
    wire.dispose();
    edgeCache.set(geometry, edges);
  }
  return edges;
}

export class LineBatch {
  // width: tebal garis (piksel CSS). depthTest: false = selalu tampil di depan (seperti sinar-X).
  // opacity < 1: garis tembus pandang yang tidak menulis kedalaman (tidak menutupi garis lain).
  constructor({ capacity, width = 2, name, depthTest = true, opacity = 1 }) {
    this.capacity = capacity;
    this.count = 0;
    this.positions = new Float32Array(capacity * 6); // xyz pangkal, xyz ujung
    this.colors = new Float32Array(capacity * 6); // rgb pangkal, rgb ujung (ruang warna linear)

    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(this.positions); // memakai array ini langsung, tanpa salinan
    geometry.setColors(this.colors);
    geometry.instanceCount = 0;
    this.positionBuffer = geometry.attributes.instanceStart.data;
    this.colorBuffer = geometry.attributes.instanceColorStart.data;
    this.positionBuffer.setUsage(THREE.DynamicDrawUsage);
    this.colorBuffer.setUsage(THREE.DynamicDrawUsage);

    this.material = new LineMaterial({
      linewidth: width,
      vertexColors: true,
      toneMapped: false, // warna helper tetap cerah, tidak ikut tone mapping
      depthTest,
      transparent: opacity < 1,
      depthWrite: opacity >= 1,
      opacity,
    });
    this.mesh = new LineSegments2(geometry, this.material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false; // isinya berubah-ubah, jadi bola pembatasnya tidak dihitung ulang
    if (!depthTest) this.mesh.renderOrder = 10; // digambar setelah helper yang diuji kedalamannya
  }

  begin() {
    this.count = 0;
  }

  // Ruas (ax, ay, az) → (bx, by, bz). ca, cb: THREE.Color di pangkal dan ujung.
  push(ax, ay, az, bx, by, bz, ca, cb = ca) {
    if (this.count >= this.capacity) return false;
    const i = this.count * 6;
    const p = this.positions;
    p[i] = ax;
    p[i + 1] = ay;
    p[i + 2] = az;
    p[i + 3] = bx;
    p[i + 4] = by;
    p[i + 5] = bz;
    const c = this.colors;
    c[i] = ca.r;
    c[i + 1] = ca.g;
    c[i + 2] = ca.b;
    c[i + 3] = cb.r;
    c[i + 4] = cb.g;
    c[i + 5] = cb.b;
    this.count++;
    return true;
  }

  segment(a, b, ca, cb = ca) {
    return this.push(a.x, a.y, a.z, b.x, b.y, b.z, ca, cb);
  }

  // Lingkaran mendatar (pusat, jari-jari) sebagai n ruas.
  circle(center, radius, color, n = 48) {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      this.push(
        center.x + Math.cos(a0) * radius, center.y, center.z + Math.sin(a0) * radius,
        center.x + Math.cos(a1) * radius, center.y, center.z + Math.sin(a1) * radius,
        color,
      );
    }
  }

  // Menyalin garis sebuah helper three.js (DirectionalLightHelper, SpotLightHelper, CameraHelper, ...) ke
  // batch ini dalam koordinat dunia. Line = titik berurutan, LineSegments = pasangan titik, Mesh dengan
  // material wireframe = tepi segitiganya. color: warna pengganti; tanpa itu warna material helper dipakai.
  // limit: jumlah ruas pertama yang diambil dari setiap objek garis (mis. hanya 12 rusuk kotak CameraHelper).
  pushObject(root, color = null, limit = Infinity) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const g = o.geometry;
      if (!g || !o.visible) return;
      const m = o.matrixWorld;
      const position = g.attributes.position;
      const own = color ?? _color.copy(o.material.color);
      if (o.isLineSegments || o.isLine) {
        const pairs = o.isLineSegments;
        const n = position.count;
        const last = pairs ? n - 1 : o.isLineLoop ? n : n - 1;
        let k = 0;
        for (let i = 0; i < last && k < limit; i += pairs ? 2 : 1, k++) {
          _a.fromBufferAttribute(position, i).applyMatrix4(m);
          _b.fromBufferAttribute(position, (i + 1) % n).applyMatrix4(m);
          this.segment(_a, _b, own);
        }
      } else if (o.isMesh && o.material.wireframe) {
        const e = wireEdges(g);
        for (let i = 0; i < e.length; i += 6) {
          _a.fromArray(e, i).applyMatrix4(m);
          _b.fromArray(e, i + 3).applyMatrix4(m);
          this.segment(_a, _b, own);
        }
      }
    });
  }

  // Mengirim bagian yang terpakai ke GPU.
  end() {
    const n = this.count;
    this.mesh.geometry.instanceCount = n;
    for (const buffer of [this.positionBuffer, this.colorBuffer]) {
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, Math.max(6, n * 6));
      buffer.needsUpdate = true;
    }
  }

  clear() {
    this.begin();
    this.end();
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
