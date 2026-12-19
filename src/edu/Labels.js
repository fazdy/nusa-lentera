import * as THREE from 'three';

// Label teks untuk helper Mode Edukasi: elemen HTML yang diletakkan di titik 3D pada layar.
//
// Titik dunia p dibawa ke ruang kamera (V·p). Titik dengan z ≥ −near ada di belakang kamera dan tidak
// diberi label. Sisanya diproyeksikan ke NDC (P·V·p dibagi w), lalu ke piksel layar:
//   x = (ndc.x + 1)/2 · lebar        y = (1 − ndc.y)/2 · tinggi
// Elemen hanya digeser dengan transform (tanpa menghitung ulang tata letak halaman), dan hanya bila
// posisinya berubah paling sedikit setengah piksel. Label yang menimpa label sebelumnya disembunyikan,
// jadi urutan entri menentukan prioritas.

const MARGIN = 1.05; // label sedikit di luar tepi layar masih boleh tampil sebagian
const LIFT = 6; // px, jarak bawah label ke titiknya (sama dengan top: −6px di styles.css)
const GAP = 3; // px, jarak minimum antarlabel
const _v = new THREE.Vector3();

export class Labels {
  // before: elemen yang menjadi batas atas lapisan label (HUD dan panel tetap di atas label).
  constructor(container, before = null) {
    this.root = document.createElement('div');
    this.root.className = 'edu-labels';
    container.insertBefore(this.root, before);
    this.items = [];
    this.placed = []; // kotak label yang sudah tampil pada frame ini: [kiri, atas, kanan, bawah]
  }

  // entries: [{ position: Vector3, text, color: THREE.Color }]
  update(entries, camera, width, height) {
    camera.updateMatrixWorld(); // pose kamera frame ini, bukan frame sebelumnya
    const placed = this.placed;
    placed.length = 0;
    entries.forEach((entry, i) => {
      const item = this.items[i] ?? this.create();
      if (item.text !== entry.text) {
        item.text = entry.text;
        item.el.textContent = entry.text;
        item.width = 0; // diukur lagi saat tampil
      }
      const color = `#${entry.color.getHexString()}`;
      if (item.color !== color) {
        item.color = color;
        item.el.style.borderColor = color;
      }
      _v.copy(entry.position).applyMatrix4(camera.matrixWorldInverse);
      let visible = _v.z < -camera.near;
      if (visible) {
        _v.applyMatrix4(camera.projectionMatrix); // P·V·p lalu dibagi w (applyMatrix4 membagi dengan w)
        visible = Math.abs(_v.x) < MARGIN && Math.abs(_v.y) < MARGIN;
      }
      const x = ((_v.x + 1) / 2) * width;
      const y = ((1 - _v.y) / 2) * height;
      if (visible) {
        if (!item.width) {
          this.show(item, true);
          item.width = item.el.offsetWidth; // satu kali per teks baru
          item.height = item.el.offsetHeight;
        }
        const box = [x - item.width / 2 - GAP, y - LIFT - item.height - GAP, x + item.width / 2 + GAP, y - LIFT + GAP];
        if (placed.some((p) => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1])) visible = false;
        else placed.push(box);
      }
      this.show(item, visible);
      if (!visible) return;
      if (Math.abs(x - item.x) < 0.5 && Math.abs(y - item.y) < 0.5) return;
      item.x = x;
      item.y = y;
      item.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    });
    for (let i = entries.length; i < this.items.length; i++) this.show(this.items[i], false);
  }

  create() {
    const el = document.createElement('div');
    el.className = 'edu-label';
    this.root.appendChild(el);
    const item = { el, text: null, color: null, x: NaN, y: NaN, width: 0, height: 0, visible: true };
    this.items.push(item);
    return item;
  }

  show(item, visible) {
    if (item.visible === visible) return;
    item.visible = visible;
    item.el.classList.toggle('hidden', !visible);
  }

  clear() {
    for (const item of this.items) this.show(item, false);
  }
}
