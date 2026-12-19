import * as THREE from 'three';
import { LineBatch } from './LineBatch.js';

// Helper lampu dan frustum bayangan (Mode Edukasi). Jenis lampu di pulau dan cara menggambarnya:
//   Matahari, bulan  → DirectionalLightHelper: bidang persegi di posisi lampu dan garis ke target.
//                      Cahaya arah datang sejajar dari arah itu; jaraknya tidak berpengaruh pada terang.
//   Langit           → HemisphereLight: oktahedron, setengah atas warna langit dan setengah bawah warna tanah.
//                      Lampu ini tidak punya posisi, jadi helpernya diletakkan di atas pulau.
//   Lentera, obor    → PointLightHelper dan lingkaran sejauh light.distance (di luar itu cahayanya nol).
//   Mercusuar        → SpotLightHelper: kerucut bersudut light.angle sepanjang light.distance.
//   Frustum bayangan → CameraHelper pada salinan kamera ortografis shadow map matahari. Sudut kotaknya adalah
//                      P⁻¹ × sudut kubus NDC (±1, ±1, ±1). Hanya benda di dalam kotak ini yang bisa berbayang.
// AmbientLight tidak punya arah maupun posisi, jadi tidak punya helper.
//
// Helper three.js dihitung seperti biasa (update), lalu garisnya disalin ke LineBatch agar tebal.
// Lampu yang padam (intensitas 0) digambar abu-abu; lampu kolam yang sedang tidak dipakai tidak digambar.

const OFF_COLOR = new THREE.Color(0x7b8494);
const FRUSTUM_COLOR = new THREE.Color(0xff9f1c);
const HEMI_SIZE = 3; // m
const HEMI_LIFT = 18; // m di atas tanah tengah pulau
const _color = new THREE.Color();
const _sky = new THREE.Color();
const _ground = new THREE.Color();
const _mid = new THREE.Color();
const _ring = new THREE.Color();
const _v = new THREE.Vector3();
const _target = new THREE.Vector3();

// Warna lampu yang diterangkan (kanal terbesar = 1) supaya helpernya terlihat; abu-abu bila padam.
function shown(light, out = _color) {
  if (light.intensity <= 0.001) return out.copy(OFF_COLOR);
  out.copy(light.color);
  const k = Math.max(out.r, out.g, out.b);
  return k > 0 ? out.multiplyScalar(1 / k) : out.copy(OFF_COLOR);
}

export class LightHelpers {
  constructor(dayNight, lightPool) {
    this.dayNight = dayNight;
    this.lightPool = lightPool;
    this.lines = new LineBatch({ capacity: 900, width: 2, name: 'Edukasi: helper lampu' });
    this.frustum = new LineBatch({ capacity: 16, width: 2, name: 'Edukasi: frustum bayangan' });

    // Helper three.js tidak dimasukkan ke scene; hanya dipakai untuk menghitung garisnya.
    this.sunHelper = new THREE.DirectionalLightHelper(dayNight.sun, 8);
    this.moonHelper = new THREE.DirectionalLightHelper(dayNight.moon, 6);
    this.pointHelpers = lightPool.lights.map((light) => new THREE.PointLightHelper(light, 0.6));
    this.spotHelper = null; // milik mercusuar pulau yang sedang aktif (setIsland)
    this.hemiCenter = new THREE.Vector3(0, 30, 0);

    // Salinan kamera bayangan: kamera aslinya hanya diperbarui saat shadow map digambar (siang hari).
    this.shadowCamera = dayNight.sun.shadow.camera.clone();
    this.cameraHelper = new THREE.CameraHelper(this.shadowCamera);

    // Label: { position, text, color } yang diisi update(), dibaca Education.
    this.labels = [];
  }

  setIsland(island) {
    this.spotHelper?.dispose();
    this.spotHelper = new THREE.SpotLightHelper(island.lighthouse.spot);
    const T = island.terrain;
    const c = T.landBounds.center;
    this.hemiCenter.set(c.x, Math.max(T.heightAt(c.x, c.y), 0) + HEMI_LIFT, c.y);
  }

  update(showLights, showFrustum) {
    this.labels.length = 0;
    if (showLights) this.drawLights();
    else if (this.lines.count) this.lines.clear();
    if (showFrustum) this.drawFrustum();
    else if (this.frustum.count) this.frustum.clear();
  }

  label(position, text, color) {
    this.labels.push({ position: position.clone(), text, color: color.clone() });
  }

  drawLights() {
    const dn = this.dayNight;
    const b = this.lines;
    b.begin();

    for (const [helper, light, name] of [
      [this.sunHelper, dn.sun, 'Matahari · DirectionalLight'],
      [this.moonHelper, dn.moon, 'Bulan · DirectionalLight'],
    ]) {
      helper.update();
      const color = shown(light);
      b.pushObject(helper, color);
      if (light.position.y > -20) this.label(_v.copy(light.position).setY(light.position.y + 10), name, color);
    }

    // HemisphereLight: puncak atas = warna langit, puncak bawah = warna tanah, sabuk tengah = campuran.
    const h = dn.hemi;
    const on = h.intensity > 0.001;
    const brighten = (c) => c.multiplyScalar(1 / Math.max(c.r, c.g, c.b, 1e-6));
    brighten(_sky.copy(on ? h.color : OFF_COLOR));
    brighten(_ground.copy(on ? h.groundColor : OFF_COLOR));
    _mid.copy(_sky).lerp(_ground, 0.5);
    const c = this.hemiCenter;
    const s = HEMI_SIZE;
    const ring = [
      [s, 0],
      [0, s],
      [-s, 0],
      [0, -s],
    ];
    for (let i = 0; i < 4; i++) {
      const [x0, z0] = ring[i];
      const [x1, z1] = ring[(i + 1) % 4];
      b.push(c.x, c.y + s, c.z, c.x + x0, c.y, c.z + z0, _sky);
      b.push(c.x, c.y - s, c.z, c.x + x0, c.y, c.z + z0, _ground);
      b.push(c.x + x0, c.y, c.z + z0, c.x + x1, c.y, c.z + z1, _mid);
    }
    this.label(_v.copy(c).setY(c.y + s + 1.2), 'Langit · HemisphereLight', _sky);

    // Lampu kolam (lentera dan obor): hanya yang sedang dipinjamkan ke sebuah sumber cahaya.
    let labelled = false;
    for (const helper of this.pointHelpers) {
      const light = helper.light;
      if (light.intensity <= 0.001) continue;
      helper.update();
      const color = shown(light);
      b.pushObject(helper, color);
      b.circle(light.position, light.distance, _ring.copy(color).multiplyScalar(0.55), 40); // lebih redup
      if (!labelled) {
        labelled = true;
        this.label(_v.copy(light.position).setY(light.position.y + 1.4), `PointLight · jangkauan ${light.distance} m`, color);
      }
    }

    // SpotLight mercusuar.
    const spot = this.spotHelper;
    if (spot) {
      spot.update();
      const color = shown(spot.light);
      b.pushObject(spot, color);
      spot.light.getWorldPosition(_v);
      this.label(_v.setY(_v.y + 3), 'Mercusuar · SpotLight', color);
    }
    b.end();
  }

  // Kamera bayangan matahari: posisinya di lampu, menghadap target lampu (sama dengan LightShadow.updateMatrices).
  drawFrustum() {
    const sun = this.dayNight.sun;
    const cam = this.shadowCamera;
    cam.position.copy(sun.position);
    cam.lookAt(sun.target.getWorldPosition(_target));
    cam.updateMatrixWorld();
    const color = sun.intensity > 0.001 ? FRUSTUM_COLOR : OFF_COLOR;
    const b = this.frustum;
    b.begin();
    b.pushObject(this.cameraHelper, color, 12); // 12 rusuk: bidang dekat, bidang jauh, dan sisi
    b.end();
    // Label di tepi atas penampang tengah kotak, di sekitar pulau.
    const middle = (cam.near + cam.far) / 2;
    _v.set(0, cam.top, -middle).applyMatrix4(cam.matrixWorld);
    this.label(_v, `Frustum bayangan · ortografis ${cam.right - cam.left} × ${cam.top - cam.bottom} m`, color);
  }

  get meshes() {
    return [this.lines.mesh, this.frustum.mesh];
  }
}
