import * as THREE from 'three';

// Kolam partikel di CPU (bonus partikel). Sejumlah tetap partikel disimpan dalam satu THREE.Points,
// jadi semua partikel cukup satu draw call. Setiap partikel punya posisi, kecepatan, umur, gravitasi,
// dan hambatan udara, dan diperbarui dengan Euler semi-implisit:
//   v ← (v + g·dt) · e^(−c·dt)      p ← p + v·dt
// Partikel yang mati diberi ukuran 0, lalu slotnya dipakai ulang (ring buffer). Tidak ada objek baru
// yang dibuat saat efek muncul, jadi tidak ada jeda pengumpulan sampah (GC).
//
// Ukuran titik dihitung di vertex shader agar mengecil sesuai jarak (proyeksi perspektif):
//   gl_PointSize = ukuran (m) · uScale / jarak,   uScale = tinggi layar (px) / (2 · tan(fov/2))

const VERTEX = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aSize * uScale / max(-mv.z, 0.1), 96.0);
}`;

// Titik bulat lembut dari gl_PointCoord: terang di tengah, memudar ke tepi. Warna disimpan linear
// (THREE.Color), lalu diubah ke sRGB layar oleh colorspace_fragment seperti shader lain di proyek ini.
// Tone mapping hanya aktif bila material.toneMapped = true (cipratan air), tidak untuk percikan api.
const FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vColor, vAlpha * (1.0 - r2));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const G = 9.81;
const UP = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _d = new THREE.Vector3();
const _u = new THREE.Vector3();
const _w = new THREE.Vector3();
const _c0 = new THREE.Color();
const _c1 = new THREE.Color();

const rand = (min, max) => min + Math.random() * (max - min);

export class ParticlePool {
  // blending: AdditiveBlending untuk percikan api (bercahaya), NormalBlending untuk cipratan air.
  constructor({ capacity = 512, blending = THREE.AdditiveBlending, toneMapped = false, name = 'Partikel' } = {}) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.alphas = new Float32Array(capacity);

    const geometry = new THREE.BufferGeometry();
    const attr = (array, size) => new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', attr(this.positions, 3));
    geometry.setAttribute('aColor', attr(this.colors, 3));
    geometry.setAttribute('aSize', attr(this.sizes, 1));
    geometry.setAttribute('aAlpha', attr(this.alphas, 1));

    this.material = new THREE.ShaderMaterial({
      name: `${name}Shader`,
      uniforms: { uScale: { value: 600 } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false, // partikel saling tembus pandang, tidak saling menutup di depth buffer
      blending,
      toneMapped,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.name = name;
    this.points.frustumCulled = false; // posisi berubah tiap frame; bola pembatas tidak dihitung ulang
    this.points.renderOrder = 5;
    this.points.visible = false; // tanpa partikel hidup tidak ada draw call

    // Keadaan simulasi (CPU)
    this.velocities = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity); // sisa umur (s); ≤ 0 berarti mati
    this.maxLife = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity); // kelipatan g
    this.drag = new Float32Array(capacity); // hambatan (1/s)
    this.baseSize = new Float32Array(capacity);
    this.twinkle = new Float32Array(capacity); // 0..1: kelip acak menjelang padam
    this.colorStart = new Float32Array(capacity * 3);
    this.colorEnd = new Float32Array(capacity * 3);
    this.cursor = 0;
    this.alive = 0;
  }

  // Skala ukuran titik: tinggi drawing buffer (px) dan sudut pandang vertikal kamera (derajat).
  setViewport(heightPx, fovDeg) {
    this.material.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
  }

  // Memancarkan sejumlah partikel dari satu titik. Arah acak di dalam kerucut (spread = setengah sudut
  // kerucut; π = ke segala arah) di sekitar direction, ditambah kecepatan dasar velocity.
  // pattern(n, count, arah) bisa menggantikan arah acak itu: fungsi ini mengisi vektor arah partikel ke-n dan
  // mengembalikan pengali lajunya (dipakai kembang api untuk pola bola dan cincin).
  emit({
    origin,
    count = 30,
    direction = UP,
    spread = Math.PI,
    speed = [1, 3],
    velocity = null,
    life = [0.6, 1.2],
    size = [0.05, 0.1],
    gravity = 1,
    drag = 1,
    colorStart = 0xffe08a,
    colorEnd = 0xff6a1f,
    jitter = 0,
    pattern = null,
    twinkle = 0,
  }) {
    _c0.set(colorStart);
    _c1.set(colorEnd);
    // Basis ortonormal di sekitar arah utama.
    _dir.copy(direction).normalize();
    _u.set(1, 0, 0);
    if (Math.abs(_dir.x) > 0.9) _u.set(0, 1, 0);
    _u.cross(_dir).normalize();
    _w.crossVectors(_dir, _u);
    const cosMax = Math.cos(spread);

    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity; // slot tertua ditimpa bila penuh
      let s = rand(speed[0], speed[1]);
      if (pattern) {
        s *= pattern(n, count, _d);
      } else {
        // Arah seragam pada tudung bola: cos θ acak di [cos spread, 1], φ acak di [0, 2π).
        const cosT = 1 - Math.random() * (1 - cosMax);
        const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
        const phi = Math.random() * Math.PI * 2;
        _d.copy(_dir).multiplyScalar(cosT);
        _d.addScaledVector(_u, Math.cos(phi) * sinT).addScaledVector(_w, Math.sin(phi) * sinT);
      }
      const k = i * 3;
      this.positions[k] = origin.x + (Math.random() - 0.5) * jitter;
      this.positions[k + 1] = origin.y + (Math.random() - 0.5) * jitter;
      this.positions[k + 2] = origin.z + (Math.random() - 0.5) * jitter;
      this.velocities[k] = _d.x * s + (velocity ? velocity.x : 0);
      this.velocities[k + 1] = _d.y * s + (velocity ? velocity.y : 0);
      this.velocities[k + 2] = _d.z * s + (velocity ? velocity.z : 0);
      const l = rand(life[0], life[1]);
      if (this.life[i] <= 0) this.alive++;
      this.life[i] = l;
      this.maxLife[i] = l;
      this.gravity[i] = gravity;
      this.drag[i] = drag;
      this.baseSize[i] = rand(size[0], size[1]);
      this.twinkle[i] = twinkle;
      const tint = 0.85 + Math.random() * 0.3;
      this.colorStart[k] = _c0.r * tint;
      this.colorStart[k + 1] = _c0.g * tint;
      this.colorStart[k + 2] = _c0.b * tint;
      this.colorEnd[k] = _c1.r;
      this.colorEnd[k + 1] = _c1.g;
      this.colorEnd[k + 2] = _c1.b;
    }
    this.points.visible = true;
  }

  update(dt) {
    if (this.alive === 0 || dt <= 0) return;
    const { positions: P, velocities: V, colors: C } = this;
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.sizes[i] = 0;
        this.alphas[i] = 0;
        continue;
      }
      alive++;
      const k = i * 3;
      const damp = Math.exp(-this.drag[i] * dt);
      V[k] *= damp;
      V[k + 1] = (V[k + 1] - G * this.gravity[i] * dt) * damp;
      V[k + 2] *= damp;
      P[k] += V[k] * dt;
      P[k + 1] += V[k + 1] * dt;
      P[k + 2] += V[k + 2] * dt;
      // f: 1 saat lahir → 0 saat mati. Warna bergeser ke colorEnd, memudar di 40 % umur terakhir.
      const f = this.life[i] / this.maxLife[i];
      C[k] = this.colorEnd[k] + (this.colorStart[k] - this.colorEnd[k]) * f;
      C[k + 1] = this.colorEnd[k + 1] + (this.colorStart[k + 1] - this.colorEnd[k + 1]) * f;
      C[k + 2] = this.colorEnd[k + 2] + (this.colorStart[k + 2] - this.colorEnd[k + 2]) * f;
      const flicker = f < 0.6 ? 1 - this.twinkle[i] * Math.random() : 1;
      this.alphas[i] = Math.min(1, f / 0.4) * flicker;
      this.sizes[i] = this.baseSize[i] * (0.55 + 0.45 * f);
    }
    this.alive = alive;
    this.points.visible = alive > 0;
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = true;
    a.aColor.needsUpdate = true;
    a.aSize.needsUpdate = true;
    a.aAlpha.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.sizes.fill(0);
    this.alphas.fill(0);
    this.alive = 0;
    this.points.visible = false;
    this.points.geometry.attributes.aSize.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
