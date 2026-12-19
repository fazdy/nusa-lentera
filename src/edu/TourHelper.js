import * as THREE from 'three';
import { LineBatch } from './LineBatch.js';

// Lintasan Mode Tur (Mode Edukasi): kurva Catmull-Rom posisi kamera yang sudah diangkat di atas rintangan
// (TourPath.sample), dan garis dari setiap stasiun ke titik yang dilihat kamera di sana (lookAt).
// Warna kurva berubah dari kuning ke jingga searah perjalanan kamera.

const SAMPLES = 640;
const START = new THREE.Color(0xfde047);
const END = new THREE.Color(0xf97316);
const LOOK = new THREE.Color(0xe2e8f0);
const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _focus = new THREE.Vector3();
const _c0 = new THREE.Color();
const _c1 = new THREE.Color();

export class TourHelper {
  constructor() {
    this.lines = new LineBatch({ capacity: SAMPLES + 64, width: 3, name: 'Edukasi: lintasan tur' });
    this.labels = []; // { position, text, color }
  }

  setTour(tour) {
    const b = this.lines;
    b.begin();
    const L = tour.length;
    tour.sample(0, _p0, _focus);
    for (let i = 1; i <= SAMPLES; i++) {
      tour.sample((i / SAMPLES) * L, _p1, _focus);
      _c0.lerpColors(START, END, (i - 1) / SAMPLES);
      _c1.lerpColors(START, END, i / SAMPLES);
      b.segment(_p0, _p1, _c0, _c1);
      _p0.copy(_p1);
    }
    this.labels = [];
    for (const station of tour.stations) {
      tour.sample(station.arc, _p0, _focus);
      b.segment(_p0, _focus, LOOK);
      if (station.slow) this.labels.push({ position: _p0.clone(), text: `Tur: ${station.name}`, color: START });
    }
    b.end();
  }

  get meshes() {
    return [this.lines.mesh];
  }
}
