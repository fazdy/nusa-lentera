import * as THREE from 'three';
import vertexShader from '../shaders/sky.vert?raw';
import fragmentShader from '../shaders/sky.frag?raw';
import { waterNoiseTexture } from '../utils/Textures.js';

// Kubah langit: bola besar yang dilihat dari dalam (BackSide) dengan ShaderMaterial sendiri.
export class Sky {
  constructor() {
    this.uniforms = {
      uZenith: { value: new THREE.Color(0x4a8fd4) },
      uHorizon: { value: new THREE.Color(0xbcdcf0) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 0.95, 0.85) },
      uGlow: { value: 1 }, // kekuatan pendar matahari (kuat saat terbit dan terbenam)
      uSunVisible: { value: 1 },
      uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
      uMoonVisible: { value: 0 },
      uStars: { value: 0 },
      uTime: { value: 0 },
      uOvercast: { value: 0 }, // 0 = cerah, 1 = tertutup awan hujan
      uNoiseTex: { value: waterNoiseTexture() }, // kanal B: pola awan mendung
      uCloudShift: { value: new THREE.Vector2() }, // awan mendung bergeser searah angin
    };

    this.material = new THREE.ShaderMaterial({
      name: 'LangitShader',
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.BackSide, // permukaan dalam bola yang digambar
      depthWrite: false,
      depthTest: false, // selalu di belakang semua objek
      toneMapped: false, // warna horizon = warna kabut persis
      fog: false,
    });

    // Jari-jari 900 m < bidang far kamera (1000 m) agar tidak terpotong.
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), this.material);
    this.mesh.name = 'Langit';
    this.mesh.renderOrder = -1000; // digambar paling awal
    this.mesh.frustumCulled = false;
  }

  // wind: Vector2 kecepatan angin (arah × kekuatan).
  update(dt, camera, wind) {
    this.mesh.position.copy(camera.position); // langit ikut kamera sehingga tak terjangkau
    this.uniforms.uTime.value += dt; // kelip bintang
    this.uniforms.uCloudShift.value.addScaledVector(wind, -0.006 * dt);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
