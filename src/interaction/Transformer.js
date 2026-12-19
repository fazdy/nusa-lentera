import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { LAYERS, mainOnly } from '../core/Layers.js';

// Gizmo transformasi interaktif (TransformControls dari three.js addons) untuk objek terpilih.
//   1 = translasi (geser, sumbu dunia)   2 = rotasi (sumbu lokal)   3 = skala (sumbu lokal)
// Menekan tombol mode yang sama sekali lagi menyembunyikan gizmo.
//
// TransformControls mengubah position, quaternion (rotation), dan scale objek. three.js lalu menyusun
// matriks model M = T · R · S (Object3D.updateMatrix), dan matriks dunia = matriks dunia induk × M.
// Panel info menampilkan matriks dunia ini sehingga efek setiap seretan langsung terlihat.
//
// Selama gizmo diseret OrbitControls ditahan (CameraRig.setLocked), jadi seretan tidak ikut memutar kamera.

const SPACE = { translate: 'world', rotate: 'local', scale: 'local' };
const SCALE_MIN = 0.25;
const SCALE_MAX = 4;
const LIMIT_XZ = 115; // objek tidak bisa digeser keluar dari area pulau (m)
const LIMIT_Y = [-8, 40];

export class Transformer {
  // handlers: { onDragChange(dragging), onChange(), onCommit(object) }
  constructor(camera, domElement, scene, handlers) {
    this.handlers = handlers;
    const tc = new TransformControls(camera, domElement);
    tc.setSize(0.8);
    this.controls = tc;

    // Gizmo hanya digambar kamera utama (tidak muncul di minimap). Raycaster bawaan gizmo ikut
    // diaktifkan di layer MAIN_ONLY agar pegangannya tetap bisa diklik.
    this.helper = tc.getHelper();
    this.helper.name = 'Gizmo Transformasi';
    mainOnly(this.helper);
    tc.getRaycaster().layers.enable(LAYERS.MAIN_ONLY);
    scene.add(this.helper);

    this.object = null;
    this.mode = null;

    tc.addEventListener('dragging-changed', (event) => {
      const object = tc.object;
      if (object) object.userData.dragging = event.value; // mis. Perahu berhenti mengapung selama diseret
      handlers.onDragChange(event.value);
      if (!event.value && object) handlers.onCommit(object);
    });
    tc.addEventListener('objectChange', () => {
      this.constrain();
      handlers.onChange();
    });
  }

  get dragging() {
    return this.controls.dragging;
  }

  get attached() {
    return this.object !== null;
  }

  // Memasang gizmo pada objek dengan mode tertentu. Mode yang sama → gizmo disembunyikan (toggle).
  toggle(object, mode) {
    if (this.object === object && this.mode === mode) {
      this.detach();
      return null;
    }
    this.attach(object, mode);
    return mode;
  }

  attach(object, mode) {
    const tc = this.controls;
    if (this.object !== object) tc.attach(object);
    this.object = object;
    this.mode = mode;
    tc.setMode(mode);
    tc.setSpace(SPACE[mode]);
  }

  detach() {
    if (this.controls.dragging) return; // jangan lepas di tengah seretan
    this.controls.detach();
    this.object = null;
    this.mode = null;
  }

  // Batas wajar: skala tidak nol atau negatif (objek terbalik), objek tetap di sekitar pulau.
  constrain() {
    const o = this.object;
    if (!o) return;
    o.scale.set(
      THREE.MathUtils.clamp(o.scale.x, SCALE_MIN, SCALE_MAX),
      THREE.MathUtils.clamp(o.scale.y, SCALE_MIN, SCALE_MAX),
      THREE.MathUtils.clamp(o.scale.z, SCALE_MIN, SCALE_MAX),
    );
    o.position.x = THREE.MathUtils.clamp(o.position.x, -LIMIT_XZ, LIMIT_XZ);
    o.position.z = THREE.MathUtils.clamp(o.position.z, -LIMIT_XZ, LIMIT_XZ);
    o.position.y = THREE.MathUtils.clamp(o.position.y, LIMIT_Y[0], LIMIT_Y[1]);
  }

  // Kembali ke posisi, rotasi, dan skala awal (disimpan Island.add di userData.initial).
  reset(object) {
    if (!object.userData.initial) return false;
    this.restore(object);
    this.handlers.onCommit(object);
    return true;
  }

  // Sama seperti reset() tanpa memberi tahu App. true bila pose objek memang berubah.
  restore(object) {
    const { position, rotation, scale } = object.userData.initial;
    if (object.position.equals(position) && object.rotation.equals(rotation) && object.scale.equals(scale)) return false;
    object.position.copy(position);
    object.rotation.copy(rotation);
    object.scale.copy(scale);
    object.updateMatrixWorld(true);
    return true;
  }

  dispose() {
    this.controls.detach();
    this.helper.removeFromParent();
    this.controls.dispose();
  }
}
