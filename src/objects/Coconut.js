import * as THREE from 'three';

// Buah kelapa yang dilempar Penjaga Lentera (tombol L). Bentuknya bola yang sedikit lonjong
// dengan tiga "mata" di ujungnya. Gerak dan tumbukannya diurus modul fisika.

export const COCONUT_RADIUS = 0.17;

let geometry = null;
let material = null;

export function coconutGeometry() {
  if (geometry) return geometry;
  const g = new THREE.SphereGeometry(COCONUT_RADIUS, 14, 10);
  g.scale(1, 1.15, 1); // sedikit lonjong
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const husk = new THREE.Color(0x6e4a28);
  const dark = new THREE.Color(0x2c1d10);
  const c = new THREE.Color();
  const eyes = [0, 2.09, 4.19].map((a) => new THREE.Vector3(Math.cos(a) * 0.05, COCONUT_RADIUS * 1.12, Math.sin(a) * 0.05));
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const nearEye = Math.min(...eyes.map((e) => e.distanceTo(v)));
    c.copy(husk).lerp(dark, THREE.MathUtils.smoothstep(nearEye, 0.06, 0.02)); // mata kelapa
    c.multiplyScalar(0.9 + 0.1 * Math.sin(v.y * 90)); // serat sabut
    c.toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.userData.shared = true;
  geometry = g;
  return g;
}

export function coconutMaterial() {
  if (material) return material;
  material = new THREE.MeshStandardMaterial({ name: 'Kelapa', vertexColors: true, roughness: 0.85 });
  material.userData.shared = true;
  return material;
}

export function createCoconutMesh() {
  const mesh = new THREE.Mesh(coconutGeometry(), coconutMaterial());
  mesh.name = 'Kelapa';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export const COCONUT_INFO = {
  title: 'Buah Kelapa',
  description: 'Kelapa yang dilempar Penjaga Lentera. Memantul di tanah, atap, dan batang pohon, serta mengapung di laut.',
  technique:
    'Integrasi Euler semi-implisit (sub-langkah 1/120 s) dengan gravitasi dan hambatan udara kuadratik; tumbukan bola dengan heightfield pulau dan segitiga mesh bangunan; pantulan v′ = v − (1 + e)(v·n)n; menggelinding ω = (n × v)/r; gaya apung Archimedes sebanding fraksi tercelup. Semua kelapa digambar dengan satu InstancedMesh.',
};
