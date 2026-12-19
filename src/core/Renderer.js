import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Membungkus WebGLRenderer (WebGL 2): pengaturan warna, tone mapping, bayangan,
// pixel ratio, dan penyesuaian ukuran kanvas.
export class Renderer {
  constructor(container) {
    this.container = container;

    // Bila browser menolak membuat konteks WebGL, alasannya dibawa di pesan kesalahan (lihat StartScreen.fail).
    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    let reason = '';
    canvas.addEventListener('webglcontextcreationerror', (event) => (reason = event.statusMessage));
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true, // MSAA bawaan untuk menghaluskan tepi segitiga
        powerPreference: 'high-performance',
      });
    } catch (error) {
      throw new Error(`WebGL: ${reason || error.message}`, { cause: error });
    }

    // Keluaran dalam ruang warna sRGB. Perhitungan cahaya tetap di ruang linear.
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Tone mapping ACES memetakan intensitas HDR ke rentang layar 0..1.
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = CONFIG.render.exposure;

    // Shadow map. Di r187, PCFShadowMap memakai sampel Vogel disk;
    // kelembutan tepi diatur lewat light.shadow.radius.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.pixelRatioCap = CONFIG.render.maxPixelRatio;
    this.applyPixelRatio();
    this.renderer.setSize(this.width, this.height);
    container.appendChild(this.renderer.domElement);
  }

  get width() {
    return this.container.clientWidth;
  }

  get height() {
    return this.container.clientHeight;
  }

  get domElement() {
    return this.renderer.domElement;
  }

  // Pixel ratio efektif = min(devicePixelRatio, batas). Batas bisa diturunkan otomatis.
  applyPixelRatio() {
    const ratio = Math.min(window.devicePixelRatio || 1, this.pixelRatioCap);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height);
  }

  setPixelRatioCap(cap) {
    this.pixelRatioCap = THREE.MathUtils.clamp(cap, CONFIG.render.minPixelRatio, CONFIG.render.maxPixelRatio);
    this.applyPixelRatio();
  }

  // Dipanggil saat jendela berubah ukuran. Aspect kamera diperbarui lalu
  // matriks proyeksi dihitung ulang, seperti mat4.perspective di Lecture 6.
  resize(camera) {
    const w = this.width;
    const h = this.height;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
}
