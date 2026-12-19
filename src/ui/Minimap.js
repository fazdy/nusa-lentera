import * as THREE from 'three';
import { LAYERS, mapOnly } from '../core/Layers.js';

// Minimap: OrthographicCamera yang melihat pulau tegak lurus dari atas (proyeksi paralel), digambar
// ke pojok kanan bawah kanvas pada pass render kedua setiap frame:
//   setViewport(x, y, s, s) → hasil proyeksi dipetakan ke kotak kecil itu saja
//   setScissor(x, y, s, s) + setScissorTest(true) → clear dan gambar dibatasi ke kotak itu,
//   sehingga gambar kamera utama di luar kotak tidak terhapus.
//
// Kamera minimap melihat layer WORLD dan MAP_ICON. Ikon (penanda Penjaga, kerucut pandang kamera
// utama, titik lentera) hanya berada di layer MAP_ICON sehingga tidak muncul di kamera utama.
// Benda yang tidak berguna atau tidak terlihat dari atas (langit, awan, burung, karakter, lentera, gong,
// sorot mercusuar, serta dinding dan lantai rumah di bawah atap) ada di MAIN_ONLY sehingga tidak
// digambar ulang di sini; setiap mesh yang dilewati menghemat satu draw call.
// Utara (−z) berada di atas karena camera.up = (0, 0, −1).

const HEIGHT = 60; // ketinggian kamera minimap (m)
const ICON_Y = 45; // ketinggian ikon: di atas semua objek pulau, di bawah kamera
const MARGIN = 16; // jarak kotak minimap dari tepi kanvas (piksel CSS)
const PANEL_GAP = 8; // celah antara panel Pengaturan dan kotak minimap (piksel CSS)

// Ukuran ikon dalam piksel layar; dikalikan meter-per-piksel agar tetap sama besar di layar.
const MARKER_PX = 1; // geometri penanda sudah dalam satuan piksel
const CONE_PX = 30;
const LANTERN_PX = 10; // diameter titik lentera (piksel CSS)

// Warna dalam sRGB (dikirim apa adanya ke layar; shader titik tidak melakukan konversi warna).
const LIT = [1.0, 0.76, 0.24];
const UNLIT = [0.77, 0.8, 0.85];

// Titik lentera: satu THREE.Points (satu draw call untuk semua lentera). gl_PointSize dalam piksel
// framebuffer, jadi ukurannya tetap di layar. Fragment shader membentuk lingkaran bertepi gelap
// dari gl_PointCoord (0..1 di dalam titik) dan membuang piksel di luar lingkaran.
const DOT_VERTEX = `
attribute vec3 iconColor;
uniform float uSize;
varying vec3 vColor;
void main() {
  vColor = iconColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = uSize;
}`;

const DOT_FRAGMENT = `
varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  vec3 edge = vec3(0.106, 0.141, 0.2);
  gl_FragColor = vec4(r > 0.68 ? edge : vColor, 1.0);
}`;

function basicMaterial(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthTest: false, // ikon selalu di atas pulau
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
}

// Panah navigasi menghadap +z (setelah diputar ke bidang xz), ukuran dalam piksel.
function arrowGeometry(scale) {
  const shape = new THREE.Shape();
  shape.moveTo(0, -7 * scale);
  shape.lineTo(5 * scale, 5 * scale);
  shape.lineTo(0, 2.4 * scale);
  shape.lineTo(-5 * scale, 5 * scale);
  shape.closePath();
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2); // ujung (0, −7) → (0, 0, +7)
}

export class Minimap {
  constructor(container) {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, HEIGHT + 30);
    this.camera.name = 'Kamera Minimap';
    this.camera.up.set(0, 0, -1);
    this.camera.layers.set(LAYERS.WORLD);
    this.camera.layers.enable(LAYERS.MAP_ICON);

    this.visible = true;
    this.rect = { x: 0, y: 0, size: 0 };
    this.half = 90; // setengah lebar area peta (m)
    this.center = new THREE.Vector2();
    this._size = new THREE.Vector2();
    this._dir = new THREE.Vector3();

    this.icons = new THREE.Group();
    this.icons.name = 'Ikon Minimap';
    this.buildIcons();

    this.frame = document.createElement('div');
    this.frame.className = 'minimap-frame';
    this.frame.innerHTML = '<span class="minimap-north">U</span>';
    container.appendChild(this.frame);
  }

  buildIcons() {
    // Kerucut pandang kamera utama (geometri dibuat ulang bila FOV horizontal berubah).
    this.coneMaterial = basicMaterial(0xffffff, 0.3);
    this.cone = new THREE.Mesh(new THREE.BufferGeometry(), this.coneMaterial);
    this.cone.renderOrder = 10;
    this.coneFov = -1;

    // Titik lentera: kuning bila menyala, abu-abu bila padam.
    this.dotMaterial = new THREE.ShaderMaterial({
      name: 'IkonLenteraShader',
      uniforms: { uSize: { value: LANTERN_PX } },
      vertexShader: DOT_VERTEX,
      fragmentShader: DOT_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      transparent: true, // digambar setelah laut, bersama ikon lain (urutan lewat renderOrder)
    });
    this.dots = new THREE.Points(new THREE.BufferGeometry(), this.dotMaterial);
    this.dots.name = 'Ikon Lentera';
    this.dots.renderOrder = 12;
    this.dots.frustumCulled = false;
    this.dotCount = 0;

    // Penanda Penjaga: panah oranye bertepi gelap, menghadap arah hadap karakter.
    this.marker = new THREE.Group();
    const outline = new THREE.Mesh(arrowGeometry(1.45), basicMaterial(0x1b2433));
    outline.position.z = -0.4; // digeser ke belakang agar tebal tepi depan dan belakang hampir sama
    outline.renderOrder = 13;
    const fill = new THREE.Mesh(arrowGeometry(1), basicMaterial(0xff8a1f));
    fill.renderOrder = 14;
    this.marker.add(outline, fill);

    this.icons.add(this.cone, this.dots, this.marker);
    mapOnly(this.icons);
  }

  // Area peta mengikuti kotak pembatas daratan pulau (berbeda untuk setiap seed).
  setIsland(island) {
    const b = island.terrain.landBounds;
    this.center.copy(b.center);
    this.half = b.size / 2 + 10;
    const cam = this.camera;
    cam.left = -this.half;
    cam.right = this.half;
    cam.top = this.half;
    cam.bottom = -this.half;
    cam.position.set(b.center.x, HEIGHT, b.center.y);
    cam.lookAt(b.center.x, 0, b.center.y);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  setVisible(visible) {
    this.visible = visible;
    this.frame.classList.toggle('hidden', !visible);
    this.updateSpace();
  }

  // Tinggi pojok kanan bawah yang dipakai minimap (0 bila disembunyikan). Panel Pengaturan berhenti di atasnya:
  // nilainya ditulis ke variabel CSS --minimap-space yang membatasi tinggi panel (styles.css).
  get space() {
    return this.visible && this.rect.size > 0 ? this.rect.size + MARGIN + PANEL_GAP : 0;
  }

  updateSpace() {
    document.documentElement.style.setProperty('--minimap-space', `${this.space}px`);
  }

  // Ukuran kotak mengikuti ukuran layar: 24% sisi terpendek, dibatasi 140–230 piksel.
  layout(width, height) {
    const size = Math.round(THREE.MathUtils.clamp(Math.min(width, height) * 0.24, 140, 230));
    this.rect = { x: width - size - MARGIN, y: MARGIN, size }; // y diukur dari bawah kanvas (konvensi WebGL)
    this.frame.style.width = `${size}px`;
    this.frame.style.height = `${size}px`;
    this.frame.style.right = `${MARGIN}px`;
    this.frame.style.bottom = `${MARGIN}px`;
    this.updateSpace();
  }

  // Buffer titik lentera dibuat ulang hanya bila jumlah lentera berubah (8 per pulau).
  ensureDots(count) {
    if (count === this.dotCount) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('iconColor', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.dots.geometry.dispose();
    this.dots.geometry = geometry;
    this.dotCount = count;
  }

  update(subject, mainCamera, lanterns) {
    if (!this.visible || this.rect.size <= 0) return;
    const mpp = (2 * this.half) / this.rect.size; // meter per piksel

    // Penjaga
    this.marker.position.set(subject.position.x, ICON_Y + 2, subject.position.z);
    this.marker.rotation.y = subject.rotation.y;
    this.marker.scale.setScalar(mpp * MARKER_PX);

    // Kerucut pandang: sudut = FOV horizontal kamera utama, arah = arah pandang mendatar.
    const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(mainCamera.fov) / 2) * mainCamera.aspect);
    if (Math.abs(hfov - this.coneFov) > 0.005) {
      this.cone.geometry.dispose();
      this.cone.geometry = new THREE.CircleGeometry(1, 24, -Math.PI / 2 - hfov / 2, hfov).rotateX(-Math.PI / 2);
      this.coneFov = hfov;
    }
    mainCamera.getWorldDirection(this._dir);
    // Kamera di luar area peta (misalnya pandangan luas Mode Jelajah): kerucut ditaruh di tepi peta.
    const edge = this.half - 4 * mpp;
    const cx = THREE.MathUtils.clamp(mainCamera.position.x - this.center.x, -edge, edge) + this.center.x;
    const cz = THREE.MathUtils.clamp(mainCamera.position.z - this.center.y, -edge, edge) + this.center.y;
    this.cone.position.set(cx, ICON_Y, cz);
    this.cone.rotation.y = Math.atan2(this._dir.x, this._dir.z);
    this.cone.scale.setScalar(CONE_PX * mpp);

    // Lentera: posisi (bisa dipindah gizmo) dan warna nyala.
    this.ensureDots(lanterns.length);
    const position = this.dots.geometry.attributes.position;
    const color = this.dots.geometry.attributes.iconColor;
    lanterns.forEach((lantern, i) => {
      const p = lantern.group.position;
      position.setXYZ(i, p.x, ICON_Y + 1, p.z);
      color.setXYZ(i, ...(lantern.lit ? LIT : UNLIT));
    });
    position.needsUpdate = true;
    color.needsUpdate = true;
  }

  // Pass render kedua. Matriks dunia sudah diperbarui oleh render kamera utama, jadi pembaruan
  // otomatis scene graph dilewati untuk menghemat waktu CPU.
  render(renderer, scene) {
    if (!this.visible || this.rect.size <= 0) return;
    const { x, y, size } = this.rect;
    this.dotMaterial.uniforms.uSize.value = LANTERN_PX * renderer.getPixelRatio(); // piksel CSS → framebuffer
    renderer.setViewport(x, y, size, size);
    renderer.setScissor(x, y, size, size);
    renderer.setScissorTest(true);
    const auto = scene.matrixWorldAutoUpdate;
    const fog = scene.fog.density;
    scene.matrixWorldAutoUpdate = false;
    scene.fog.density = 0; // peta tetap jelas walaupun kabut sedang tebal
    renderer.render(scene, this.camera);
    scene.fog.density = fog;
    scene.matrixWorldAutoUpdate = auto;
    renderer.setScissorTest(false);
    renderer.getSize(this._size);
    renderer.setViewport(0, 0, this._size.x, this._size.y);
  }
}
