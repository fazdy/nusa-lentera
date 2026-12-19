import * as THREE from 'three';
import { LAYERS } from '../core/Layers.js';

// Pemilihan objek dengan Raycaster (klik atau ketuk).
//  1. Posisi pointer → NDC (−1..1). Raycaster.setFromCamera membentuk sinar dari kamera lewat titik itu
//     (titik NDC dikembalikan ke ruang dunia dengan invers matriks proyeksi dan matriks kamera).
//  2. Sinar diuji ke objek yang bisa dipilih. three.js menguji bola pembatas dulu, baru segitiganya,
//     termasuk setiap instance InstancedMesh (hasilnya membawa instanceId).
//  3. Medan dan laut tidak diuji per segitiga (±80.000 segitiga). Sinar dimajukan bertahap di atas
//     heightfield sampai berada di bawah permukaan, lalu titik potongnya dihaluskan dengan bisection.
//     Bila tanah atau laut lebih dekat daripada objek pertama, klik dianggap mengenai tanah (batal pilih).

const MAX_GROUND_DISTANCE = 900; // m
const MAX_TERRAIN_HEIGHT = 40; // di atas ketinggian ini sinar yang naik pasti tidak mengenai pulau

export class Picker {
  constructor(camera) {
    this.camera = camera;
    this.raycaster = new THREE.Raycaster();
    // Lentera, gong, karakter, dan dinding rumah hanya ada di layer MAIN_ONLY (lihat core/Layers.js).
    this.raycaster.layers.set(LAYERS.WORLD);
    this.raycaster.layers.enable(LAYERS.MAIN_ONLY);
    this.targets = [];
    this.terrain = null;
    this._ndc = new THREE.Vector2();
    this._p = new THREE.Vector3();
  }

  setTargets(targets, terrain) {
    this.targets = targets;
    this.terrain = terrain;
  }

  // ndc: {x, y}. Hasil: { object, instanceId, info, point, distance } atau null (tanah, laut, langit).
  pick(ndc) {
    this._ndc.set(ndc.x, ndc.y);
    this.raycaster.setFromCamera(this._ndc, this.camera);
    // Raycaster tidak memeriksa visible, jadi objek yang sedang disembunyikan (mis. camar saat malam)
    // disaring di sini. Anak yang tak terlihat tetap diuji: kotak sentuh lentera memang tak terlihat.
    const targets = this.targets.filter((o) => o.visible);
    for (const o of targets) if (o.isInstancedMesh && o.userData.dynamicBounds) o.computeBoundingSphere();
    const hits = this.raycaster.intersectObjects(targets, true);
    const first = hits.find((h) => !h.object.userData.noPick);
    const ground = this.groundDistance(this.raycaster.ray, first ? first.distance : MAX_GROUND_DISTANCE);
    if (!first || (ground !== null && ground < first.distance)) return null;
    return this.resolve(first);
  }

  // Dari mesh yang terkena naik ke induk yang menyimpan data info (misalnya dinding → Rumah Limasan).
  resolve(hit) {
    const mesh = hit.object;
    if (mesh.isInstancedMesh) {
      if (!mesh.userData.info) return null;
      return { object: mesh, instanceId: hit.instanceId, info: mesh.userData.info, point: hit.point, distance: hit.distance };
    }
    let o = mesh;
    while (o && !o.userData.info) o = o.parent;
    if (!o) return null;
    return { object: o, instanceId: null, info: o.userData.info, point: hit.point, distance: hit.distance };
  }

  // Jarak sepanjang sinar ke permukaan pulau atau laut (y = 0), atau null bila tidak kena.
  // Langkah 0,25 m di dekat kamera dan 1 % jarak di kejauhan, lalu 14 kali bisection (±0,1 mm).
  groundDistance(ray, maxDistance) {
    const T = this.terrain;
    if (!T) return null;
    const p = this._p;
    const below = (t) => {
      ray.at(t, p);
      return p.y <= Math.max(T.heightAt(p.x, p.z), 0);
    };
    let prev = 0;
    let t = 0;
    while (t < maxDistance) {
      t = Math.min(t + Math.max(0.25, t * 0.01), maxDistance);
      if (below(t)) {
        let lo = prev;
        let hi = t;
        for (let i = 0; i < 14; i++) {
          const mid = (lo + hi) / 2;
          if (below(mid)) hi = mid;
          else lo = mid;
        }
        return hi;
      }
      if (ray.direction.y >= 0 && p.y > MAX_TERRAIN_HEIGHT) return null; // naik ke langit
      prev = t;
    }
    return null;
  }
}
