import * as THREE from 'three';

// Kotak pembatas bangunan dalam ruang lokal objek (OBB = oriented bounding box).
// Kotak dihitung sekali dari geometri semua mesh objek; saat dipakai, titik dunia diubah ke ruang
// lokal dengan matriks dunia invers objek, jadi kotak tetap benar walau objek dipindah, diputar,
// atau diskalakan (gizmo Tahap 8). Rumah yang diputar pun tertutup rapat, tidak seperti lingkaran.
//
// Dipakai kamera Mode Penjaga agar tidak masuk ke dalam rumah, mercusuar, kincir, atau gong.
// Lentera dilewati: tiangnya ramping dan tidak menghalangi pandangan.

const MARGIN = 0.25; // jarak aman kamera dari dinding (m)

function localBounds(object, skip) {
  object.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(object.matrixWorld).invert();
  const toLocal = new THREE.Matrix4();
  const box = new THREE.Box3();
  const part = new THREE.Box3();
  object.traverse((o) => {
    if (!o.isMesh || skip.has(o)) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    toLocal.multiplyMatrices(inverse, o.matrixWorld); // mesh → ruang lokal objek
    box.union(part.copy(o.geometry.boundingBox).applyMatrix4(toLocal));
  });
  return box.expandByScalar(MARGIN);
}

// [{ object, box }]: box dalam ruang lokal object.
export function buildObstacleBoxes(island) {
  const lanterns = new Set(island.lanterns.map((l) => l.group));
  const skip = new Set([island.lighthouse.beam]); // kerucut sorot sepanjang 70 m bukan benda padat
  return island.colliders.filter((o) => !lanterns.has(o)).map((object) => ({ object, box: localBounds(object, skip) }));
}
