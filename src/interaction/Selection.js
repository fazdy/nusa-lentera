import * as THREE from 'three';

// Objek terpilih beserta umpan baliknya: cincin sorotan di permukaan tanah (fx/SelectionRing.js)
// dan denyut skala sesaat (fx/SelectionPulse.js).
//
// Pilihan bisa berupa Object3D biasa (rumah, mercusuar, lentera, ...) atau satu instance dari
// InstancedMesh (pohon, semak, batu). Instance tidak punya Object3D sendiri: posisinya hanya ada di
// matriks instance, jadi instance hanya ditampilkan infonya dan tidak diberi gizmo.

const _box = new THREE.Box3();
const _part = new THREE.Box3();
const _inverse = new THREE.Matrix4();
const _toLocal = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();

// Tapak objek dalam ruang lokalnya: pusat (x, z) dan jari-jari cincin. Dihitung sekali saat dipilih,
// lalu setiap frame diubah ke ruang dunia dengan matriks dunia objek (ikut bergerak bila digeser gizmo).
function objectFootprint(object) {
  object.updateWorldMatrix(true, true);
  _inverse.copy(object.matrixWorld).invert();
  _box.makeEmpty();
  object.traverse((o) => {
    if (!o.isMesh || o.isSprite || o.userData.noPick) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    _toLocal.multiplyMatrices(_inverse, o.matrixWorld);
    _box.union(_part.copy(o.geometry.boundingBox).applyMatrix4(_toLocal));
  });
  if (_box.isEmpty()) return { x: 0, z: 0, radius: 1 };
  const sx = _box.max.x - _box.min.x;
  const sz = _box.max.z - _box.min.z;
  // Di antara lingkaran dalam dan lingkaran luar kotak tapak, ditambah sedikit jarak.
  const radius = 0.5 * (0.6 * Math.hypot(sx, sz) + 0.4 * Math.max(sx, sz)) + 0.3;
  return { x: (_box.min.x + _box.max.x) / 2, z: (_box.min.z + _box.max.z) / 2, radius };
}

export class Selection {
  constructor({ ring, pulse }) {
    this.ring = ring;
    this.pulse = pulse;
    this.current = null; // { object, instanceId, info }
    this.footprint = null;
    this.center = new THREE.Vector3();
  }

  get object() {
    return this.current ? this.current.object : null;
  }

  get isInstance() {
    return !!this.current && this.current.instanceId !== null;
  }

  // Hanya objek pulau yang ditandai selectable (bukan instance, bukan karakter) yang boleh diberi gizmo.
  get transformable() {
    return !!this.current && !this.isInstance && this.current.object.userData.selectable === true;
  }

  is(object) {
    return !!this.current && this.current.object === object && !this.isInstance;
  }

  select(target) {
    this.clear();
    this.current = { object: target.object, instanceId: target.instanceId ?? null, info: target.info };
    if (this.isInstance) {
      const mesh = target.object;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const size = mesh.geometry.boundingBox.getSize(_v);
      mesh.getMatrixAt(target.instanceId, _m);
      _m.decompose(_v.set(0, 0, 0), _q, _s);
      const scale = Math.max(_s.x, _s.z);
      this.footprint = { x: 0, z: 0, radius: THREE.MathUtils.clamp(0.25 * Math.max(size.x, size.z) * scale, 0.8, 2.2) };
    } else {
      this.footprint = objectFootprint(target.object);
      this.pulse.start(target.object); // denyut skala sesaat sebagai tanda terpilih
    }
    this.ring.show();
  }

  clear() {
    if (this.current && !this.isInstance && this.pulse.target === this.current.object) this.pulse.stop();
    this.current = null;
    this.footprint = null;
    this.ring.hide();
  }

  // Matriks dunia pilihan: matrixWorld objek, atau matrixWorld InstancedMesh × matriks instance.
  worldMatrix(target = new THREE.Matrix4()) {
    const c = this.current;
    if (!c) return target.identity();
    if (c.instanceId === null) {
      c.object.updateWorldMatrix(true, false);
      return target.copy(c.object.matrixWorld);
    }
    c.object.getMatrixAt(c.instanceId, _m);
    return target.multiplyMatrices(c.object.matrixWorld, _m);
  }

  // Cincin mengikuti objek (yang bisa bergerak: karakter berjalan, objek digeser gizmo).
  update(dt, surface) {
    if (!this.current) return;
    const m = this.worldMatrix(_m);
    const f = this.footprint;
    const c = this.center.set(f.x, 0, f.z).applyMatrix4(m);
    let radius = f.radius;
    if (!this.isInstance) {
      // Skala dunia objek pada sumbu x dan z (panjang kolom matriks).
      const e = m.elements;
      radius *= Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[8], e[9], e[10]));
    }
    this.ring.update(dt, c.x, c.z, radius, surface);
  }
}
