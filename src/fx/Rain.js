import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Random } from '../utils/Random.js';
import { mainOnly } from '../core/Layers.js';
import { setRainSound } from '../utils/Sound.js';
import localLight from '../shaders/localLight.glsl?raw';
import dropVertex from '../shaders/rain.vert?raw';
import dropFragment from '../shaders/rain.frag?raw';
import splashVertex from '../shaders/splash.vert?raw';
import splashFragment from '../shaders/splash.frag?raw';

// Hujan di GPU (bonus Shader Programming dan Particle System).
//
//   Tetes    → 8.000 segi empat tipis dalam satu InstancedBufferGeometry (satu draw call). Posisi setiap tetes
//              dihitung vertex shader (shaders/rain.vert); CPU hanya mengirim beberapa uniform per frame.
//   Cipratan → 900 titik (THREE.Points) di permukaan pulau. Lokasi, umur, dan ketinggiannya juga dihitung di
//              vertex shader, dengan membaca ketinggian medan dari tekstur (shaders/splash.vert).
//   Riak air → digambar shader laut lewat uniform uRain (shaders/water.frag).
//
// Bandingkan dengan ParticlePool, yang menyimpan dan menghitung setiap partikel di CPU. Cara itu cocok untuk
// partikel yang jumlahnya sedikit dan dipicu kejadian; hujan butuh ribuan partikel yang geraknya seragam.
//
// Derasnya hujan (amount 0..1, diatur world/Weather.js) menentukan jumlah tetes dan cipratan yang digambar.

THREE.ShaderChunk.nusa_local_light = localLight;

const BOX = new THREE.Vector3(38, 22, 38); // kotak hujan di sekitar kamera (m)
const AHEAD = 12; // pusat kotak digeser sejauh ini ke arah pandang, jadi lebih banyak tetes masuk layar (m)
const FALL_SPEED = 8.5; // kecepatan akhir tetes hujan besar (m/s)
const WIND_DRIFT = 2.1; // kecepatan mendatar tetes untuk angin ×1 (m/s)
const EXPOSURE = 1 / 20; // bukaan rana semu (s): goresan ±0,4 m
const SPLASH_AREA = 30; // m

export class Rain {
  // lights: daftar PointLight tetap dari LightPool (lentera dan obor terdekat).
  constructor(lights, windDir) {
    this.lights = lights;
    this.windDir = windDir; // Vector2 (x, z)
    this.amount = 0;
    this.max = CONFIG.particles.rain;
    this.density = 1; // bagian tetes dan cipratan yang digambar (Mode Hemat: CONFIG.saver.rainDensity)

    // Uniform yang sama dipakai tetes dan cipratan (objeknya dibagi, jadi cukup diisi sekali).
    this.shared = {
      uCenter: { value: new THREE.Vector3() },
      uScale: { value: 600 },
      uColor: { value: new THREE.Color(0.6, 0.65, 0.7) },
      uLightPos: { value: lights.map(() => new THREE.Vector3()) },
      uLightColor: { value: lights.map(() => new THREE.Color(0, 0, 0)) },
    };
    this.group = new THREE.Group();
    this.group.name = 'Hujan';
    this.buildDrops();
    this.buildSplashes();
    mainOnly(this.group); // tidak digambar ulang di minimap
    this._dir = new THREE.Vector3();
  }

  material(name, uniforms, vertexShader, fragmentShader) {
    return new THREE.ShaderMaterial({
      name,
      uniforms: { ...this.shared, ...uniforms },
      defines: { LOCAL_LIGHTS: this.lights.length },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false, // tetes tembus pandang: diuji terhadap kedalaman, tetapi tidak menutupi yang lain
    });
  }

  buildDrops() {
    const rng = new Random(5);
    const n = this.max;
    const geometry = new THREE.InstancedBufferGeometry();
    // Segi empat dasar: x = −1..1 (lebar), y = 0..1 (kepala → ekor).
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    const seeds = new Float32Array(n * 4).map(() => rng.float());
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    geometry.instanceCount = 0;

    this.dropUniforms = {
      uBox: { value: BOX },
      uShift: { value: new THREE.Vector3() },
      uVelocity: { value: new THREE.Vector3(0, -FALL_SPEED, 0) },
      uExposure: { value: EXPOSURE },
      uWidth: { value: 0.011 },
      uOpacity: { value: 0.5 },
    };
    this.drops = new THREE.Mesh(geometry, this.material('HujanShader', this.dropUniforms, dropVertex, dropFragment));
    this.drops.material.side = THREE.DoubleSide;
    this.drops.name = 'Tetes Hujan';
    this.drops.frustumCulled = false; // posisinya dihitung di GPU
    this.drops.renderOrder = 7; // setelah laut, jadi tetes di bawah permukaan air tertutup
    this.drops.visible = false;
    this.group.add(this.drops);
  }

  buildSplashes() {
    const rng = new Random(6);
    this.maxSplashes = CONFIG.particles.rainSplashes;
    const n = this.maxSplashes;
    const seeds = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) seeds.set([rng.range(0, 100), rng.float(), rng.range(0.28, 0.5), rng.float()], i * 4);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // hanya penentu jumlah titik
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    this.splashUniforms = {
      uTime: { value: 0 },
      uArea: { value: SPLASH_AREA },
      uGround: { value: null },
      uHeightInfo: { value: new THREE.Vector4() },
      uOpacity: { value: 0.75 },
    };
    this.splashes = new THREE.Points(geometry, this.material('CipratanHujanShader', this.splashUniforms, splashVertex, splashFragment));
    this.splashes.name = 'Cipratan Hujan';
    this.splashes.frustumCulled = false;
    this.splashes.renderOrder = 6;
    this.splashes.visible = false;
    this.group.add(this.splashes);
  }

  setTerrain(terrain) {
    this.splashUniforms.uGround.value = terrain.groundTexture;
    this.splashUniforms.uHeightInfo.value.copy(terrain.heightInfo);
  }

  setViewport(heightPx, fovDeg) {
    this.shared.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
  }

  // Butir air membiaskan cahaya di sekitarnya: warnanya campuran horizon dan cahaya langit.
  setLighting(env) {
    const c = this.shared.uColor.value;
    c.copy(env.horizon).multiplyScalar(0.7);
    c.r += env.skyAmbient.r * 0.35 + 0.015;
    c.g += env.skyAmbient.g * 0.35 + 0.018;
    c.b += env.skyAmbient.b * 0.35 + 0.025;
  }

  // Satu tetes dan satu cipratan untuk pemanasan (App.warmUp); update() mengaturnya lagi saat hujan turun.
  prime() {
    this.drops.geometry.instanceCount = 1;
    this.splashes.geometry.setDrawRange(0, 1);
  }

  // dt = 0 saat animasi dijeda: goresan berhenti di udara dan suaranya hilang.
  update(dt, camera, wind) {
    const a = this.amount;
    const raining = a > 0.004;
    this.drops.visible = raining;
    this.splashes.visible = raining;
    setRainSound(dt > 0 ? a : 0);
    const shift = this.dropUniforms.uShift.value;
    const time = this.splashUniforms.uTime;
    if (!raining) {
      shift.set(0, 0, 0); // perpindahan dimulai lagi dari nol, jadi ketelitian float tidak berkurang
      time.value = 0;
      return;
    }
    this.drops.geometry.instanceCount = Math.round(this.max * a * this.density);
    this.splashes.geometry.setDrawRange(0, Math.round(this.maxSplashes * a * this.density));

    const v = this.dropUniforms.uVelocity.value;
    v.set(this.windDir.x * wind * WIND_DRIFT, -FALL_SPEED, this.windDir.y * wind * WIND_DRIFT);
    shift.addScaledVector(v, dt);
    shift.x %= BOX.x; // pergeseran mendatar berulang setiap satu lebar kotak
    shift.z %= BOX.z;
    time.value += dt;

    camera.getWorldDirection(this._dir);
    this.shared.uCenter.value.copy(camera.position).addScaledVector(this._dir, AHEAD);
    this.lights.forEach((light, i) => {
      this.shared.uLightPos.value[i].copy(light.position);
      this.shared.uLightColor.value[i].copy(light.color).multiplyScalar(light.intensity);
    });
  }

  dispose() {
    for (const o of [this.drops, this.splashes]) {
      o.geometry.dispose();
      o.material.dispose();
    }
  }
}
