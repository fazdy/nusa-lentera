import { ICONS, PHASE_ICON } from './icons.js';

// HUD (heads-up display): elemen HTML di atas kanvas.
//
//   kiri atas    → nama aplikasi, jam dan fase hari, mode kamera, FPS, progres misi lentera, statistik renderer
//                  (Mode Edukasi), pesan singkat
//   tengah bawah → pesan besar saat misi selesai, petunjuk kontekstual ("Tekan E ..."), dan tombol Bantuan
//
// App memanggil update() setiap frame, tetapi DOM hanya ditulis bila teksnya berubah. Menulis DOM membuat
// browser menghitung ulang tata letak, jadi 60 kali per detik tanpa perubahan hanya membuang waktu CPU.

const LOW_FPS = 30; // di bawah target performa: angka FPS berubah warna
const FPS_TITLE = 'Frame per detik, rata-rata 0,5 detik terakhir';

function el(tag, className, html) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

// Tombol di HUD. Fokus dilepas setelah diklik agar Spasi tidak menekannya lagi saat bermain.
function button(className, html, title, onClick) {
  const node = el('button', className, html);
  node.type = 'button';
  node.title = title;
  node.addEventListener('click', (event) => {
    node.blur();
    onClick(event);
  });
  return node;
}

export class Hud {
  constructor(container) {
    this.onModeClick = null; // diisi App: fn(event)
    this.onHelpClick = null;
    this.root = el('div', 'hud');
    this.cache = new Map(); // elemen → teks terakhir

    // ---------- Kiri atas ----------
    const top = el('div', 'hud-top');
    const bar = el('div', 'hud-bar');
    bar.append(el('div', 'hud-chip hud-brand', 'Nusa Lentera'));

    this.clockChip = el('div', 'hud-chip hud-clock', '<span class="hud-phase-icon"></span><strong></strong> <span class="hud-phase"></span>');
    this.phaseIcon = this.clockChip.querySelector('.hud-phase-icon');
    this.clockValue = this.clockChip.querySelector('strong');
    this.phaseValue = this.clockChip.querySelector('.hud-phase');

    this.modeChip = button(
      'hud-chip hud-mode',
      'Kamera: <strong>–</strong> <kbd>C</kbd>',
      'Klik atau ketuk untuk mengganti mode kamera (C)',
      (event) => this.onModeClick?.(event),
    );
    this.modeName = this.modeChip.querySelector('strong');

    this.fpsChip = el('div', 'hud-chip hud-fps', '<strong>–</strong> FPS<span class="hud-saver">Hemat</span>');
    this.fpsChip.title = FPS_TITLE;
    this.fpsValue = this.fpsChip.querySelector('strong');
    bar.append(this.clockChip, this.modeChip, this.fpsChip, this.helpButton('hud-help-top'));

    this.progressChip = el('div', 'hud-chip hud-progress', 'Lentera <strong>0/8</strong><span class="hud-cells"></span>');
    this.progressChip.title = 'Lentera yang sudah menyala';
    this.progressValue = this.progressChip.querySelector('strong');
    this.cells = this.progressChip.querySelector('.hud-cells');

    // Statistik renderer (Mode Edukasi): isi renderer.info untuk satu frame pulau.
    this.statsChip = el('div', 'hud-chip hud-stats');
    this.statsChip.title =
      'renderer.info untuk satu frame pulau (pass utama dan minimap), diperbarui 2 kali per detik. ' +
      'Draw call = perintah gambar ke GPU; program = pasangan vertex dan fragment shader yang sudah dikompilasi. ' +
      'Dengan wireframe setiap segitiga digambar sebagai 3 garis (gl.LINES).';
    this.statsChip.append(el('div', 'hud-stats-title', '<span>Renderer</span> <span>per frame</span>'));
    this.statsValues = {};
    for (const [key, label] of [
      ['calls', 'Draw call'],
      ['programs', 'Program'],
      ['triangles', 'Segitiga'],
      ['geometries', 'Geometri'],
      ['lines', 'Garis'],
      ['textures', 'Tekstur'],
      ['points', 'Titik'],
      ['helperCalls', 'Alat bantu'],
    ]) {
      const value = el('strong');
      this.statsValues[key] = value;
      const item = el('span', 'hud-stat', label);
      item.append(value);
      this.statsChip.append(item);
    }
    this.statsValues.helperCalls.title = 'Draw call pass alat bantu (garis tebal, grid, sumbu), tidak termasuk angka draw call di atas';

    this.toastEl = el('div', 'hud-toast');
    this.toastEl.setAttribute('role', 'status'); // dibacakan pembaca layar
    // Chip statistik di samping chip Lentera, jadi tidak tertutup panel info di kiri bawah.
    const row = el('div', 'hud-row');
    row.append(this.progressChip, this.statsChip);
    top.append(bar, row, this.toastEl);

    // ---------- Tengah bawah ----------
    const bottom = el('div', 'hud-bottom');
    // Pesan besar diletakkan di bawah, bukan di tengah layar: saat pesan "misi selesai" muncul, mercusuar
    // baru saja menyala dan tidak boleh tertutup.
    this.bannerEl = el('div', 'hud-banner', '<div class="hud-banner-title"></div><div class="hud-banner-sub"></div>');
    this.bannerTitle = this.bannerEl.querySelector('.hud-banner-title');
    this.bannerSub = this.bannerEl.querySelector('.hud-banner-sub');
    this.promptEl = el('div', 'hud-prompt');
    this.promptText = null;
    bottom.append(this.bannerEl, this.promptEl, this.helpButton('hud-help-bottom'));

    this.root.append(top, bottom);
    container.appendChild(this.root);
    this.toastTimer = 0;
    this.bannerTimer = 0;
  }

  // Dua tombol Bantuan: di tengah bawah (layar lebar) dan di baris atas (layar sempit, karena bagian bawah
  // dipakai joystick dan minimap). CSS hanya menampilkan salah satunya.
  helpButton(className) {
    return button(
      `hud-chip hud-help ${className}`,
      '<kbd>H</kbd> Bantuan',
      'Tabel kontrol, misi, dan arti ikon (H)',
      () => this.onHelpClick?.(),
    );
  }

  setText(node, text) {
    if (this.cache.get(node) === text) return;
    this.cache.set(node, text);
    node.textContent = text;
  }

  // Dipanggil setiap frame. note: keterangan cuaca di belakang fase hari ("Sore · hujan").
  // timePaused: jam berhenti karena N atau P.
  update({ clock, phase, note, fps, timePaused }) {
    this.setText(this.clockValue, clock);
    this.setText(this.phaseValue, note ? `${phase} · ${note}` : phase);
    const icon = timePaused ? 'jeda' : phase;
    if (icon !== this.iconName) {
      this.iconName = icon;
      this.phaseIcon.innerHTML = timePaused ? ICONS.jeda : PHASE_ICON[phase];
      this.clockChip.title = timePaused ? 'Waktu sedang dijeda' : 'Jam dan fase hari di pulau';
    }
    const value = Math.round(fps);
    this.setText(this.fpsValue, String(value));
    const low = value < LOW_FPS;
    if (low !== this.lowFps) {
      this.lowFps = low;
      this.fpsChip.classList.toggle('low', low);
    }
  }

  setMode(label) {
    this.setText(this.modeName, label);
  }

  // Penanda "Hemat" di chip FPS selama Mode Hemat menyala (panel Performa).
  setSaver(on) {
    this.fpsChip.classList.toggle('saver', on);
    this.fpsChip.title = on ? `${FPS_TITLE}. Mode Hemat menyala.` : FPS_TITLE;
  }

  setProgress(count, total) {
    this.setText(this.progressValue, `${count}/${total}`);
    this.progressChip.classList.toggle('done', total > 0 && count === total);
    while (this.cells.childElementCount < total) this.cells.append(el('i'));
    while (this.cells.childElementCount > total) this.cells.lastElementChild.remove();
    [...this.cells.children].forEach((cell, i) => cell.classList.toggle('lit', i < count));
  }

  // Chip statistik renderer. stats: App.frameStats, atau null untuk menyembunyikannya.
  setStats(stats) {
    const show = !!stats;
    if (show !== this.statsShown) {
      this.statsShown = show;
      this.statsChip.classList.toggle('show', show);
      document.body.classList.toggle('edu-stats', show); // panel info menyisakan tempat untuk chip ini
    }
    if (!stats) return;
    for (const [key, node] of Object.entries(this.statsValues)) {
      const v = stats[key];
      this.setText(node, key === 'helperCalls' ? `+${v}` : v.toLocaleString('id-ID'));
    }
  }

  // Pesan singkat di kiri atas, hilang sendiri setelah beberapa detik.
  // polite: pesan sampingan (resolusi otomatis) tidak menimpa pesan yang sedang tampil, tetapi menunggu
  // sampai pesan itu selesai. Yang menunggu hanya satu, yang terbaru.
  toast(text, ms = 3600, { polite = false } = {}) {
    if (polite && this.toastEl.classList.contains('show')) {
      this.queued = { text, ms };
      return;
    }
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.endToast(), ms);
  }

  endToast() {
    const next = this.queued;
    this.queued = null;
    if (next) this.toast(next.text, next.ms);
    else this.toastEl.classList.remove('show');
  }

  // text = null menyembunyikan petunjuk. Dipanggil setiap frame.
  setPrompt(text) {
    if (text === this.promptText) return;
    this.promptText = text;
    if (text) this.promptEl.textContent = text;
    this.promptEl.classList.toggle('show', !!text);
  }

  banner(title, subtitle, ms = 6000) {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = subtitle;
    this.bannerEl.classList.add('show');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => this.bannerEl.classList.remove('show'), ms);
  }
}
