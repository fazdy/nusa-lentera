import * as THREE from 'three';
import { SelectionHelpers } from './SelectionHelpers.js';
import { LightHelpers } from './LightHelpers.js';
import { TourHelper } from './TourHelper.js';
import { UvChecker } from './UvChecker.js';
import { Labels } from './Labels.js';
import { LineBatch } from './LineBatch.js';

// Mode Edukasi: alat bantu yang memperlihatkan susunan scene di balik gambar yang tampil.
//   wireframe → semua mesh digambar sebagai garis tepi segitiganya (gl.LINES, bukan gl.TRIANGLES)
//   normals   → vektor normal setiap vertex objek terpilih (edu/SelectionHelpers.js)
//   bounds    → kotak pembatas OBB dan AABB serta sumbu lokal objek terpilih
//   axes      → sumbu dunia x merah, y hijau, z biru, dan grid 10 m setinggi permukaan laut
//   lights    → helper lampu directional, hemisphere, point, dan spot (edu/LightHelpers.js)
//   frustum   → kotak kamera ortografis shadow map matahari
//   stats     → draw call, segitiga, garis, titik, program shader, geometri, dan tekstur di HUD
//   mvp       → matriks model, view, proyeksi, dan perjalanan titik pivot di panel info
//   uv        → papan catur pengganti tekstur (edu/UvChecker.js)
//   tour      → kurva Catmull-Rom kamera Mode Tur (edu/TourHelper.js)
// Tombol G menyalakan semua alat kecuali uv dan tour, atau mematikan semuanya bila ada yang menyala.
//
// Garis bantu disimpan di scene terpisah yang digambar setelah scene utama tanpa menghapus buffer warna dan
// kedalaman (pass kedua). Karena itu garis bantu tetap tertutup bukit yang ada di depannya, tidak tampil di
// minimap, tidak ikut menjadi wireframe, dan tidak ikut terhitung dalam statistik draw call pulau.
//
// Wireframe hanya berlaku di pandangan utama. Minimap dan shadow map tetap digambar dari segitiga penuh:
// garis di peta kecil tidak terbaca, dan bayangan dari garis hanya berupa jaring tipis. Diukur di MacBook ini
// (pandangan desa), wireframe di keduanya menambah ±15 ms per frame.

export const EDU_TOOLS = ['wireframe', 'normals', 'bounds', 'axes', 'lights', 'frustum', 'stats', 'mvp', 'uv', 'tour'];
const MODE_TOOLS = new Set(['wireframe', 'normals', 'bounds', 'axes', 'lights', 'frustum', 'stats', 'mvp']);

const AXIS_LENGTH = 45; // m
const AXIS_RADIUS = 0.18;
const GRID_SIZE = 240;
const GRID_STEP = 10;
const GRID_Y = 0.6; // sedikit di atas puncak gelombang agar tidak timbul-tenggelam

// Shadow map menyalin material.wireframe ke depth material-nya. Hook ini dipanggil tepat sebelum objek
// digambar ke shadow map, jadi bayangannya tetap dari segitiga penuh.
function solidShadow(renderer, object, camera, shadowCamera, geometry, depthMaterial) {
  depthMaterial.wireframe = false;
}

// Panah sumbu dari tabung dan kerucut. AxesHelper bawaan memakai garis yang tebalnya selalu 1 piksel
// (batas WebGL), jadi hampir tidak terlihat dari jauh atau di proyektor.
function arrow(color, rotate) {
  const material = new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false, depthTest: false, transparent: true });
  const shaft = new THREE.CylinderGeometry(AXIS_RADIUS, AXIS_RADIUS, AXIS_LENGTH, 8).translate(0, AXIS_LENGTH / 2, 0);
  const head = new THREE.ConeGeometry(AXIS_RADIUS * 4, 3, 12).translate(0, AXIS_LENGTH + 1.5, 0);
  return [shaft, head].map((geometry) => {
    const mesh = new THREE.Mesh(rotate(geometry), material);
    mesh.renderOrder = 20; // digambar terakhir dan menembus bukit
    return mesh;
  });
}

// Grid 10 m setinggi permukaan laut dari garis tebal. Grid tertutup daratan, jadi hanya tampil di atas laut.
function buildGrid() {
  const n = GRID_SIZE / GRID_STEP + 1;
  const grid = new LineBatch({ capacity: 2 * n, width: 1.25, opacity: 0.5, name: 'Edukasi: grid 10 m' });
  const white = new THREE.Color(1, 1, 1);
  const half = GRID_SIZE / 2;
  grid.begin();
  for (let i = 0; i < n; i++) {
    const v = -half + i * GRID_STEP;
    grid.push(-half, GRID_Y, v, half, GRID_Y, v, white); // sejajar x
    grid.push(v, GRID_Y, -half, v, GRID_Y, half, white); // sejajar z
  }
  grid.end();
  return grid.mesh;
}

function buildAxes() {
  const group = new THREE.Group();
  group.name = 'Edukasi: sumbu dan grid';
  // Titik asal dunia berada di dalam bukit, jadi sumbu digambar menembus medan (tanpa uji kedalaman).
  // Warnanya sama dengan gizmo dan panel info. Tabung tegak (y) diputar ke arah x dan z.
  group.add(
    buildGrid(),
    ...arrow(0xf87171, (g) => g.rotateZ(-Math.PI / 2)), // x
    ...arrow(0x4ade80, (g) => g), // y
    ...arrow(0x60a5fa, (g) => g.rotateX(Math.PI / 2)), // z
  );
  return group;
}

export class Education {
  // exclude: objek scene utama yang tidak ikut wireframe dan papan catur UV (langit, ikon minimap, gizmo, ...).
  // labelsBefore: elemen HTML yang harus tetap di atas label (HUD).
  constructor({ scene, container, labelsBefore = null, exclude = [], dayNight, lightPool }) {
    this.scene = scene;
    this.exclude = new Set(exclude);
    this.wired = new Set(); // material yang sedang dijadikan wireframe
    for (const tool of EDU_TOOLS) this[tool] = false;

    this.helperScene = new THREE.Scene();
    this.helperScene.name = 'Alat bantu edukasi';
    this.axesGroup = buildAxes();
    this.selectionHelpers = new SelectionHelpers();
    this.lightHelpers = new LightHelpers(dayNight, lightPool);
    this.tourHelper = new TourHelper();
    this.tourSource = null; // TourPath yang sedang digambar
    this.uvChecker = new UvChecker();
    this.labels = new Labels(container, labelsBefore);
    this.labelCount = 0;
    this.passCalls = 0; // draw call pass alat bantu pada frame terakhir
    this.helperScene.add(
      this.axesGroup,
      ...this.selectionHelpers.meshes,
      ...this.lightHelpers.meshes,
      ...this.tourHelper.meshes,
    );
    this.syncVisibility();
  }

  get active() {
    return EDU_TOOLS.some((tool) => this[tool]);
  }

  // Mode Edukasi (G): alat bawaan mode menyala, atau semua alat padam.
  setActive(on) {
    for (const tool of EDU_TOOLS) this.set(tool, on && MODE_TOOLS.has(tool));
  }

  set(tool, on) {
    on = !!on;
    if (tool === 'wireframe') this.setWireframe(on);
    else if (tool === 'uv') this.setUv(on);
    else this[tool] = on;
    this.syncVisibility();
  }

  syncVisibility() {
    this.axesGroup.visible = this.axes;
    const [normals, boxes] = this.selectionHelpers.meshes;
    normals.visible = this.normals;
    boxes.visible = this.bounds;
    const [lights, frustum] = this.lightHelpers.meshes;
    lights.visible = this.lights;
    frustum.visible = this.frustum;
    this.tourHelper.lines.mesh.visible = this.tour;
    this.helpersVisible = this.axes || this.normals || this.bounds || this.lights || this.frustum || this.tour;
  }

  // material.wireframe hanya mengganti daftar indeks dan jenis primitif saat menggambar, jadi shader
  // (cahaya, gelombang laut, goyangan pohon) tetap sama dan tidak perlu dikompilasi ulang.
  setWireframe(on) {
    this.wireframe = on;
    this.wired.clear();
    const visit = (object) => {
      if (this.exclude.has(object)) return;
      if (object.isMesh) {
        for (const m of Array.isArray(object.material) ? object.material : [object.material]) {
          m.wireframe = on;
          if (on) this.wired.add(m);
        }
        if (on) object.onBeforeShadow = solidShadow;
        else if (object.onBeforeShadow === solidShadow) delete object.onBeforeShadow; // kembali ke milik prototipe
      }
      for (const child of object.children) visit(child);
    };
    visit(this.scene);
  }

  // Dipanggil App di sekitar pass minimap: solid = true menggambar segitiga penuh untuk sementara.
  setSolid(solid) {
    if (!this.wireframe) return;
    for (const m of this.wired) m.wireframe = !solid;
  }

  setUv(on) {
    this.uv = on;
    this.uvChecker.restore();
    if (on) this.uvChecker.apply(this.scene, this.exclude);
  }

  // Pulau baru (dan pulau pertama): mercusuar dan tengah pulau baru, materialnya baru.
  setIsland(island) {
    this.lightHelpers.setIsland(island);
    if (this.wireframe) this.setWireframe(true);
    if (this.uv) this.setUv(true);
  }

  // Dipanggil setiap frame sebelum render, setelah semua objek dan kamera bergerak.
  // view: { selection (interaction/Selection.js), tour (TourPath), camera, width, height }
  update({ selection, tour, camera, width, height }) {
    this.selectionHelpers.update(selection.current, { normals: this.normals, bounds: this.bounds });
    this.lightHelpers.update(this.lights, this.frustum);
    if (this.tour && tour && tour !== this.tourSource) {
      this.tourSource = tour;
      this.tourHelper.setTour(tour);
    }
    const entries = this.lightHelpers.labels;
    if (this.tour) entries.push(...this.tourHelper.labels);
    if (entries.length || this.labelCount) this.labels.update(entries, camera, width, height);
    this.labelCount = entries.length;
  }

  // Pass kedua: garis bantu digambar di atas gambar pulau dengan buffer kedalaman yang sama.
  // Angka draw call dan segitiga dikembalikan ke nilai sebelum pass ini (statistik hanya untuk isi pulau).
  render(gl, camera) {
    if (!this.helpersVisible) {
      this.passCalls = 0;
      return;
    }
    const r = gl.info.render;
    const { calls, triangles, lines, points } = r;
    const autoClear = gl.autoClear;
    gl.autoClear = false;
    gl.render(this.helperScene, camera);
    gl.autoClear = autoClear;
    this.passCalls = r.calls - calls; // dicatat terpisah untuk chip statistik
    Object.assign(r, { calls, triangles, lines, points });
  }

  // Satu gambar di balik layar pembuka supaya program shader garis tebal siap sebelum G pertama ditekan.
  warmUp(gl, camera) {
    const saved = [];
    this.helperScene.traverse((o) => saved.push([o, o.visible]));
    const batches = [this.selectionHelpers.normals, this.selectionHelpers.boxes, this.lightHelpers.lines, this.lightHelpers.frustum, this.tourHelper.lines];
    const empty = batches.filter((b) => b.count === 0);
    for (const b of empty) {
      b.begin();
      b.push(0, -50, 0, 0, -49, 0, new THREE.Color(1, 1, 1)); // ruas pendek di bawah laut
      b.end();
    }
    for (const [o] of saved) o.visible = true;
    this.helpersVisible = true;
    this.render(gl, camera);
    for (const [o, visible] of saved) o.visible = visible;
    for (const b of empty) b.clear();
    this.syncVisibility();
  }

  // Ringkasan objek terpilih untuk panel info: jumlah mesh, vertex, segitiga, normal, dan ukuran kotak.
  infoFor(current) {
    this.selectionHelpers.track(current);
    return this.selectionHelpers.info;
  }
}
