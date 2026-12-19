import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

// Batu: icosahedron (subdivisi 1) yang vertex-nya digeser noise lalu dipipihkan.
// Warna vertex abu-abu dengan lumut hijau di bagian yang menghadap ke atas.
// Digambar dengan InstancedMesh dan MeshStandardMaterial kasar (roughness tinggi, flat shading).

const perlin = new ImprovedNoise();

export function createRockGeometry(rng) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const pos = g.attributes.position;
  const seed = rng.range(0, 100);
  const squash = rng.range(0.5, 0.75);
  const stretch = rng.range(1.0, 1.4);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // dua oktaf noise: bentuk besar dan permukaan bergerigi
    const n = perlin.noise(v.x * 1.1 + seed, v.y * 1.1, v.z * 1.1 - seed) * 0.35 + perlin.noise(v.x * 3 + seed, v.y * 3, v.z * 3) * 0.12;
    v.multiplyScalar(1 + n);
    v.set(v.x * stretch, v.y * squash, v.z);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();

  const colors = new Float32Array(pos.count * 3);
  const nor = g.attributes.normal;
  const stone = new THREE.Color(0x8b8680);
  const darkStone = new THREE.Color(0x66615c);
  const moss = new THREE.Color(0x6f7f45);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const n = perlin.noise(pos.getX(i) * 2.2 + seed, pos.getY(i) * 2.2, pos.getZ(i) * 2.2);
    c.copy(stone).lerp(darkStone, THREE.MathUtils.clamp(0.5 + n, 0, 1));
    c.lerp(moss, THREE.MathUtils.smoothstep(nor.getY(i), 0.55, 0.9) * 0.55); // lumut di permukaan atas
    c.toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}

export const ROCK_INFO = {
  title: 'Batu',
  description: 'Batu karang di garis pantai (sebagian terendam ombak) dan bongkahan di lereng bukit.',
  technique:
    'IcosahedronGeometry (subdivisi 1) yang vertex-nya digeser dua oktaf noise Perlin lalu dipipihkan. Lumut = warna vertex menurut normal yang menghadap ke atas. MeshStandardMaterial kasar, InstancedMesh dengan rotasi dan kemiringan acak.',
};

let rockMaterial = null;
export function getRockMaterial() {
  if (!rockMaterial) {
    rockMaterial = new THREE.MeshStandardMaterial({
      name: 'Batu',
      vertexColors: true,
      roughness: 0.95,
      metalness: 0,
      flatShading: true,
    });
    rockMaterial.userData.shared = true;
  }
  return rockMaterial;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

// placements: [{x, y, z, rotation, tilt, scale, tint}]
export function buildRockInstances(geometry, placements, name) {
  const mesh = new THREE.InstancedMesh(geometry, getRockMaterial(), placements.length);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  placements.forEach((pl, i) => {
    _q.setFromEuler(_e.set(pl.tilt, pl.rotation, pl.tilt * 0.6));
    _m.compose(_p.set(pl.x, pl.y, pl.z), _q, _s.setScalar(pl.scale));
    mesh.setMatrixAt(i, _m);
    mesh.setColorAt(i, _c.setScalar(pl.tint ?? 1));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}
