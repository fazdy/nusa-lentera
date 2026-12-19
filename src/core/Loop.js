import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Loop animasi utama berbasis requestAnimationFrame (lewat renderer.setAnimationLoop).
// Setiap frame: hitung dt, batasi dt, ukur FPS, lalu panggil onFrame(dt, waktu).
export class Loop {
  constructor(renderer, onFrame) {
    this.renderer = renderer;
    this.onFrame = onFrame;

    // THREE.Timer menggantikan THREE.Clock yang usang sejak r183.
    // connect(document) memakai Page Visibility API: saat tab disembunyikan,
    // waktu tidak terus menumpuk sehingga dt tidak melonjak saat kembali.
    this.timer = new THREE.Timer();
    this.timer.connect(document);

    this.maxDt = CONFIG.loop.maxDt;
    this.fps = 60;
    this.frameMs = 16.7;
    this._accTime = 0;
    this._accFrames = 0;
    this.running = false;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.renderer.setAnimationLoop((timestamp) => this.tick(timestamp));
  }

  stop() {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }

  tick(timestamp) {
    this.timer.update(timestamp);
    const rawDt = this.timer.getDelta();
    // dt dibatasi agar fisika dan animasi tetap stabil bila satu frame sangat lambat.
    const dt = Math.min(rawDt, this.maxDt);

    // FPS dirata-ratakan per 0,5 detik supaya angkanya tidak berkedip.
    this._accTime += rawDt;
    this._accFrames += 1;
    if (this._accTime >= 0.5) {
      this.fps = this._accFrames / this._accTime;
      this.frameMs = (this._accTime / this._accFrames) * 1000;
      this._accTime = 0;
      this._accFrames = 0;
    }

    this.onFrame(dt, this.timer.getElapsed());
  }
}
