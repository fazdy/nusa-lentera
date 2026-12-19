import * as THREE from 'three';

// Panel info objek terpilih (kiri bawah): nama, deskripsi budaya, teknik grafika, posisi–rotasi–skala,
// dan matriks model 4×4 yang ikut berubah saat objek digeser, diputar, atau diskalakan dengan gizmo.
//
// Matriks three.js disimpan column-major (elements[kolom·4 + baris]); di sini ditampilkan per baris
// seperti di buku: kolom 1–3 = sumbu x, y, z lokal (rotasi × skala), kolom 4 = translasi.
//
// Rotasi ditampilkan sebagai sudut Euler urutan YXZ (yaw dulu). Untuk objek tegak yang hanya diputar
// pada sumbu y hasilnya (0, θ, 0) dengan θ di (−180°, 180°]. Dengan urutan XYZ, sudut yang sama bisa
// muncul sebagai (−180°, 180° − θ, −180°) yang setara tetapi membingungkan.
//
// Mode Edukasi (alat "Matriks MVP") menambahkan tab M, V, P, dan P·V·M serta perjalanan titik pivot objek
// p = (0, 0, 0, 1) melalui pipeline: dunia = M·p, kamera = V·M·p, clip = P·V·M·p, NDC = clip ÷ w, lalu
// piksel layar x = (NDC.x + 1)/2 · lebar dan y = (1 − NDC.y)/2 · tinggi. Inilah perhitungan vertex shader
// (gl_Position = P·V·M·p) dan tahap rasterisasi sesudahnya.

const UPDATE_INTERVAL = 0.1; // s, pembaruan teks paling sering 10 kali per detik

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _mvp = new THREE.Matrix4();
const _world = new THREE.Vector4();
const _view = new THREE.Vector4();
const _clip = new THREE.Vector4();

const MATRIX_TABS = [
  ['M', 'M', 'Matriks model M (lokal → dunia)'],
  ['V', 'V', 'Matriks view V (dunia → kamera)'],
  ['P', 'P', 'Matriks proyeksi P (kamera → clip)'],
  ['PVM', 'P·V·M', 'P·V·M (lokal → clip), dipakai vertex shader'],
];
const MODEL_TITLE = 'Matriks model 4×4 (lokal → dunia)';

// Angka bulat dengan pemisah ribuan.
const count = (v) => v.toLocaleString('id-ID');

// Angka dengan tanda minus tipografis; −0,00 ditulis 0,00.
function fmt(v, digits = 2) {
  const r = Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v;
  return (r < 0 ? '−' : '') + Math.abs(r).toFixed(digits);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class InfoPanel {
  // handlers: { onGizmo(mode), onReset(), onClose(), extra(selection) → string | null,
  //             edu() → { mvp, geometry, camera, width, height, info } (Mode Edukasi) }
  constructor(container, handlers) {
    this.handlers = handlers;
    this.selection = null;
    this.timer = 0;
    this.gizmoMode = null;
    this.matrixTab = 'M';

    const root = el('div', 'info-panel hidden');
    const head = el('div', 'info-head');
    const titles = el('div');
    this.titleEl = el('div', 'info-title');
    this.subEl = el('div', 'info-sub');
    titles.append(this.titleEl, this.subEl);
    const close = el('button', 'info-close', '×');
    close.title = 'Tutup (Esc)';
    close.setAttribute('aria-label', 'Tutup panel info');
    close.addEventListener('click', () => {
      close.blur();
      handlers.onClose();
    });
    head.append(titles, close);

    this.descEl = el('p', 'info-desc');
    const tech = el('details', 'info-tech');
    tech.append(el('summary', null, 'Teknik grafika'));
    this.techEl = el('p');
    tech.append(this.techEl);
    this.extraEl = el('div', 'info-extra');

    // Tabel posisi, rotasi (derajat), dan skala lokal.
    const table = el('table', 'info-trs');
    this.trsCells = {};
    for (const [key, label, hint] of [
      ['p', 'Posisi', 'Translasi di ruang dunia (m)'],
      ['r', 'Rotasi', 'Sudut Euler (derajat), urutan Y → X → Z'],
      ['s', 'Skala', 'Faktor skala sumbu x, y, z'],
    ]) {
      const row = el('tr');
      const th = el('th', null, label);
      th.title = hint;
      row.append(th);
      this.trsCells[key] = ['x', 'y', 'z'].map((axis) => {
        const cell = el('td');
        cell.dataset.axis = axis;
        row.append(cell);
        return cell;
      });
      table.append(row);
    }

    // Tab matriks (Mode Edukasi): M, V, P, P·V·M.
    this.tabsEl = el('div', 'info-tabs hidden');
    this.tabButtons = {};
    for (const [key, label, title] of MATRIX_TABS) {
      const b = el('button', null, label);
      b.type = 'button';
      b.title = title;
      b.addEventListener('click', () => {
        b.blur();
        this.matrixTab = key;
        this.update(0, true);
      });
      this.tabButtons[key] = b;
      this.tabsEl.append(b);
    }
    this.matrixTitle = el('div', 'info-matrix-title', MODEL_TITLE);
    this.matrixEl = el('pre', 'info-matrix');
    this.pipelineEl = this.buildPipeline();
    this.geometryEl = el('div', 'info-geometry hidden');

    // Tombol gizmo: sama dengan tombol 1, 2, 3 di keyboard.
    this.actions = el('div', 'info-actions');
    this.modeButtons = {};
    for (const [mode, label, key] of [['translate', 'Geser', '1'], ['rotate', 'Putar', '2'], ['scale', 'Skala', '3']]) {
      const b = el('button');
      b.innerHTML = `${label} <kbd>${key}</kbd>`;
      b.addEventListener('click', () => {
        b.blur();
        handlers.onGizmo(mode);
      });
      this.modeButtons[mode] = b;
      this.actions.append(b);
    }
    const reset = el('button', 'info-reset', 'Reset');
    reset.title = 'Kembalikan posisi, rotasi, dan skala awal';
    reset.addEventListener('click', () => {
      reset.blur();
      handlers.onReset();
    });
    this.actions.append(reset);
    this.noteEl = el('div', 'info-note');

    root.append(head, this.descEl, tech, this.extraEl, table, this.tabsEl, this.matrixTitle, this.matrixEl, this.pipelineEl, this.geometryEl, this.actions, this.noteEl);
    container.appendChild(root);
    this.root = root;
  }

  // Tabel perjalanan titik pivot: baris dunia, kamera, clip, NDC, dan layar; kolom x, y, z, w.
  buildPipeline() {
    const box = el('div', 'info-pipeline hidden');
    box.append(el('div', 'info-matrix-title', 'Titik pivot p = (0, 0, 0, 1) melewati pipeline'));
    const table = el('table', 'info-trs info-pipe');
    const head = el('tr');
    for (const label of ['', 'x', 'y', 'z', 'w']) {
      const th = el('th', null, label);
      if (label && label !== 'w') th.dataset.axis = label;
      head.append(th);
    }
    table.append(head);
    this.pipeCells = {};
    for (const [key, label, hint] of [
      ['world', 'Dunia', 'M·p: posisi pivot di ruang dunia (m)'],
      ['view', 'Kamera', 'V·M·p: ruang kamera; kamera menghadap −z, jadi z < 0 berarti di depan kamera'],
      ['clip', 'Clip', 'P·V·M·p: ruang clip; w = jarak ke kamera sepanjang arah pandang'],
      ['ndc', 'NDC', 'clip ÷ w: di dalam layar bila x dan y di antara −1 dan 1'],
      ['screen', 'Layar', 'Piksel CSS dari kiri atas kanvas'],
    ]) {
      const row = el('tr');
      const th = el('th', null, label);
      th.title = hint;
      row.append(th);
      this.pipeCells[key] = [0, 1, 2, 3].map(() => {
        const cell = el('td');
        row.append(cell);
        return cell;
      });
      table.append(row);
    }
    this.pipeNote = el('div', 'info-pipe-note');
    box.append(table, this.pipeNote);
    return box;
  }

  // selection: objek Selection (interaction/Selection.js) yang sedang memegang pilihan.
  show(selection) {
    this.selection = selection;
    const c = selection.current;
    this.titleEl.textContent = c.info.title;
    if (c.instanceId !== null) {
      this.subEl.textContent = `${c.object.name} · instance ${c.instanceId + 1} dari ${c.object.count}`;
    } else {
      this.subEl.textContent = c.object.name !== c.info.title ? c.object.name : '';
    }
    this.descEl.textContent = c.info.description;
    this.techEl.textContent = c.info.technique;
    const transformable = selection.transformable;
    this.actions.classList.toggle('hidden', !transformable);
    this.noteEl.textContent = transformable
      ? ''
      : c.instanceId !== null
        ? 'Instance InstancedMesh: matriksnya hanya tersimpan di buffer instance, jadi tanpa gizmo.'
        : 'Objek ini digerakkan program (bukan gizmo).';
    this.noteEl.classList.toggle('hidden', transformable);
    this.root.classList.remove('hidden');
    document.body.classList.add('info-open'); // petunjuk di tengah bawah bergeser agar tidak tertutup
    this.update(0, true);
  }

  hide() {
    this.selection = null;
    this.root.classList.add('hidden');
    document.body.classList.remove('info-open');
  }

  get visible() {
    return this.selection !== null;
  }

  setGizmoMode(mode) {
    this.gizmoMode = mode;
    for (const [m, b] of Object.entries(this.modeButtons)) b.classList.toggle('active', m === mode);
  }

  update(dt, force = false) {
    if (!this.selection || !this.selection.current) return;
    this.timer += dt;
    if (!force && this.timer < UPDATE_INTERVAL) return;
    this.timer = 0;

    const m = this.selection.worldMatrix(_m);
    m.decompose(_p, _q, _s);
    _e.setFromQuaternion(_q, 'YXZ');
    const deg = THREE.MathUtils.radToDeg;
    const values = {
      p: [_p.x, _p.y, _p.z].map((v) => fmt(v)),
      r: [_e.x, _e.y, _e.z].map((v) => `${fmt(deg(v), 1)}°`),
      s: [_s.x, _s.y, _s.z].map((v) => fmt(v)),
    };
    for (const key of ['p', 'r', 's']) {
      this.trsCells[key].forEach((cell, i) => {
        if (cell.textContent !== values[key][i]) cell.textContent = values[key][i];
      });
    }

    const edu = this.handlers.edu ? this.handlers.edu() : null;
    const mvp = !!edu?.mvp;
    this.tabsEl.classList.toggle('hidden', !mvp);
    this.pipelineEl.classList.toggle('hidden', !mvp);
    const tab = mvp ? this.matrixTab : 'M';
    let shown = m;
    if (mvp) {
      const { camera } = edu;
      camera.updateMatrixWorld(); // pose kamera frame ini (matrixWorldInverse = V)
      if (tab === 'V') shown = camera.matrixWorldInverse;
      else if (tab === 'P') shown = camera.projectionMatrix;
      else if (tab === 'PVM') shown = _mvp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(m);
      this.updatePipeline(m, edu);
      for (const [key, b] of Object.entries(this.tabButtons)) b.classList.toggle('active', key === tab);
    }
    const title = mvp ? MATRIX_TABS.find(([key]) => key === tab)[2] : MODEL_TITLE;
    if (this.matrixTitle.textContent !== title) this.matrixTitle.textContent = title;
    const e = shown.elements;
    // Matriks proyeksi berisi angka kecil (−0,002) dan besar (−1,00), jadi tiga angka desimal.
    const digits = tab === 'P' || tab === 'PVM' ? 3 : 2;
    const rows = [0, 1, 2, 3].map((row) => [0, 1, 2, 3].map((col) => fmt(e[col * 4 + row], digits).padStart(7)).join(' '));
    const text = rows.join('\n');
    if (this.matrixEl.textContent !== text) this.matrixEl.textContent = text;

    this.updateGeometry(edu);
    const extra = this.handlers.extra ? this.handlers.extra(this.selection) : null;
    this.extraEl.textContent = extra ?? '';
    this.extraEl.classList.toggle('hidden', !extra);
  }

  // p = (0, 0, 0, 1) → dunia → kamera → clip → NDC → piksel layar.
  updatePipeline(m, { camera, width, height }) {
    _world.set(0, 0, 0, 1).applyMatrix4(m);
    _view.copy(_world).applyMatrix4(camera.matrixWorldInverse);
    _clip.copy(_view).applyMatrix4(camera.projectionMatrix);
    const w = _clip.w;
    const ndc = [_clip.x / w, _clip.y / w, _clip.z / w];
    const screen = [((ndc[0] + 1) / 2) * width, ((1 - ndc[1]) / 2) * height];
    const front = _view.z < 0;
    const inside = front && Math.abs(ndc[0]) <= 1 && Math.abs(ndc[1]) <= 1 && Math.abs(ndc[2]) <= 1;
    const rows = {
      world: [_world.x, _world.y, _world.z].map((v) => fmt(v)),
      view: [_view.x, _view.y, _view.z].map((v) => fmt(v)),
      clip: [_clip.x, _clip.y, _clip.z, _clip.w].map((v) => fmt(v)),
      ndc: front ? ndc.map((v) => fmt(v, 3)) : ['–', '–', '–'],
      screen: front ? screen.map((v) => fmt(v, 0)) : ['–', '–'],
    };
    for (const [key, cells] of Object.entries(this.pipeCells)) {
      cells.forEach((cell, i) => {
        const text = rows[key][i] ?? '';
        if (cell.textContent !== text) cell.textContent = text;
      });
    }
    const note = !front
      ? 'z kamera ≥ 0: pivot di belakang kamera, dibuang saat clipping.'
      : inside
        ? 'NDC di dalam kubus [−1, 1]: pivot tampil di layar.'
        : 'NDC di luar [−1, 1]: pivot di luar layar.';
    if (this.pipeNote.textContent !== note) this.pipeNote.textContent = note;
  }

  // Jumlah mesh, vertex, dan segitiga objek terpilih, serta ukuran kotak pembatasnya (Mode Edukasi).
  updateGeometry(edu) {
    const info = edu?.geometry ? edu.info : null;
    this.geometryEl.classList.toggle('hidden', !info);
    if (!info) return;
    const lines = [`${count(info.meshes)} mesh · ${count(info.vertices)} vertex · ${count(info.triangles)} segitiga`];
    if (edu.normals && info.normals) {
      lines.push(`Vektor normal: ${count(info.normals)}${info.stride > 1 ? ` (1 dari ${info.stride} vertex)` : ' (setiap vertex)'}`);
    }
    if (edu.bounds && info.bounded) {
      const size = (v) => `${fmt(v.x)} × ${fmt(v.y)} × ${fmt(v.z)} m`;
      lines.push(`OBB ${size(info.obb)}`, `AABB ${size(info.aabb)}`);
    }
    const text = lines.join('\n');
    if (this.geometryEl.textContent !== text) this.geometryEl.textContent = text;
  }
}
