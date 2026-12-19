import * as THREE from 'three';
import vertexShader from '../shaders/water.vert?raw';
import fragmentShader from '../shaders/water.frag?raw';
import { HEIGHT_TEX_MIN, HEIGHT_TEX_RANGE } from './Terrain.js';
import { waterNoiseTexture } from '../utils/Textures.js';

// Laut dengan ShaderMaterial buatan sendiri dan "kembaran" CPU untuk ketinggian gelombang.

const G = 9.81;

// Empat gelombang: panjang gelombang L (m), amplitudo A (m), dan arah (derajat).
export const WAVES = [
  { length: 24, amplitude: 0.22, direction: 20 },
  { length: 14, amplitude: 0.13, direction: -35 },
  { length: 9, amplitude: 0.07, direction: 75 },
  { length: 5.5, amplitude: 0.035, direction: 140 },
];

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Grid polar: cincin makin renggang ke luar (r = R·(i/N)²), jadi vertex rapat
// di sekitar pulau dan hemat di kejauhan. Laut meluas sampai cakrawala.
function buildPolarGrid(radius, rings, sectors) {
  const positions = new Float32Array((rings + 1) * (sectors + 1) * 3);
  let p = 0;
  for (let i = 0; i <= rings; i++) {
    const r = radius * (i / rings) ** 2;
    for (let j = 0; j <= sectors; j++) {
      const a = (j / sectors) * Math.PI * 2;
      positions[p++] = Math.cos(a) * r;
      positions[p++] = 0;
      positions[p++] = Math.sin(a) * r;
    }
  }
  const indices = [];
  const row = sectors + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sectors; j++) {
      const a = i * row + j; // cincin dalam, sudut j
      const b = a + 1; // cincin dalam, sudut j+1
      const c = a + row; // cincin luar, sudut j
      const d = c + 1; // cincin luar, sudut j+1
      // berlawanan jarum jam dilihat dari atas → sisi depan menghadap ke atas
      indices.push(a, b, c, c, b, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

export class Water {
  constructor(terrain) {
    this.terrain = terrain;
    this.time = 0;
    this.waveScale = 1;
    this.rain = 0; // derasnya hujan 0..1: riak tetes di permukaan

    // Setiap gelombang disimpan sebagai vec4 (arah x, arah z, A, k) dengan k = 2π / L.
    this.waves = WAVES.map((w) => {
      const a = THREE.MathUtils.degToRad(w.direction);
      return new THREE.Vector4(Math.cos(a), Math.sin(a), w.amplitude, (2 * Math.PI) / w.length);
    });

    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: { value: 0 },
      uWaveScale: { value: 1 },
      uRain: { value: 0 },
      uWaves: { value: this.waves },
      uHeightTex: { value: terrain.heightTexture },
      uHeightInfo: { value: terrain.heightInfo },
      uHeightRange: { value: new THREE.Vector2(HEIGHT_TEX_MIN, HEIGHT_TEX_RANGE) },
      uNoiseTex: { value: waterNoiseTexture() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
      uMoonColor: { value: new THREE.Color(0, 0, 0) },
      uAmbient: { value: new THREE.Color(0.3, 0.35, 0.4) },
      uSkyZenith: { value: new THREE.Color(0x4a8fd4) },
      uSkyHorizon: { value: new THREE.Color(0xbcdcf0) },
      uDeepColor: { value: new THREE.Color(0x0a3f5f) },
      uShallowColor: { value: new THREE.Color(0x15a89c) },
      uFoamColor: { value: new THREE.Color(0xf2fbff) },
      uBurstPos: { value: [new THREE.Vector3(), new THREE.Vector3()] },
      uBurstColor: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
    };

    this.material = new THREE.ShaderMaterial({
      name: 'LautShader',
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      fog: true,
    });

    this.mesh = new THREE.Mesh(buildPolarGrid(900, 150, 192), this.material);
    this.mesh.name = 'Laut';
    this.mesh.frustumCulled = false; // vertex digeser di GPU, jadi batas bawaan tidak akurat
  }

  // Dipanggil saat Pulau Baru dibangkitkan.
  setTerrain(terrain) {
    this.terrain = terrain;
    this.uniforms.uHeightTex.value = terrain.heightTexture;
    this.uniforms.uHeightInfo.value = terrain.heightInfo;
  }

  // Keadaan siang–malam → uniform laut. Faktor 0,33 dan 0,4 menyetel kecerahan badan air
  // agar seimbang dengan pantulan langit.
  setLighting(env) {
    const u = this.uniforms;
    u.uSunDir.value.copy(env.sunDir);
    u.uSunColor.value.copy(env.sunRadiance).multiplyScalar(0.33);
    u.uMoonDir.value.copy(env.moonDir);
    u.uMoonColor.value.copy(env.moonRadiance).multiplyScalar(0.33);
    u.uAmbient.value.copy(env.skyAmbient).multiplyScalar(0.4);
    u.uSkyZenith.value.copy(env.zenith);
    u.uSkyHorizon.value.copy(env.horizon);
  }

  // Dua ledakan kembang api yang paling terang: [{ position, color }], color hitam = tidak ada.
  setBursts(bursts) {
    bursts.forEach(({ position, color }, i) => {
      this.uniforms.uBurstPos.value[i].copy(position);
      this.uniforms.uBurstColor.value[i].copy(color);
    });
  }

  update(dt) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uWaveScale.value = this.waveScale;
    this.uniforms.uRain.value = this.rain;
  }

  // Kembaran CPU dari vertex shader: ketinggian permukaan laut di (x, z) saat ini.
  waveHeight(x, z) {
    const depth = Math.max(-this.terrain.heightAt(x, z), 0);
    const atten = smoothstep(0, 2.5, depth);
    if (atten === 0) return 0;
    let h = 0;
    for (const w of this.waves) {
      const omega = Math.sqrt(G * w.w);
      h += w.z * Math.sin(w.w * (w.x * x + w.y * z) - omega * this.time);
    }
    return h * this.waveScale * atten;
  }

  // Normal permukaan laut di (x, z), dari beda hingga ketinggian gelombang.
  waveNormal(x, z, target = new THREE.Vector3()) {
    const e = 0.4;
    const hx = this.waveHeight(x + e, z) - this.waveHeight(x - e, z);
    const hz = this.waveHeight(x, z + e) - this.waveHeight(x, z - e);
    return target.set(-hx, 2 * e, -hz).normalize();
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
