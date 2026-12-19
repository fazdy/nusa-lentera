import { ICONS } from './icons.js';

// Overlay bantuan (tombol H, tombol Bantuan di HUD, atau di layar pembuka): tabel kontrol, tujuan misi,
// dan arti ikon.
//
// Memakai elemen <dialog> bawaan browser dengan showModal():
//   - tampil di "top layer", jadi selalu di atas HUD, panel GUI, dan layar pembuka;
//   - elemen di belakangnya tidak bisa diklik atau difokus (inert), dan Esc menutupnya;
//   - fokus keyboard kembali ke elemen semula setelah ditutup.
// Selama bantuan terbuka, App menahan tombol permainan (Input.setModal), jam, dan tur.

const k = (...keys) => keys.map((key) => `<kbd>${key}</kbd>`).join('');

// [keyboard dan mouse, layar sentuh, fungsi]
const CONTROLS = [
  {
    title: 'Kamera',
    rows: [
      ['Seret tombol kiri', 'Seret satu jari', 'Memutar kamera'],
      ['Scroll', 'Cubit dua jari', 'Zoom'],
      ['Seret tombol kanan', 'Geser dua jari', 'Menggeser kamera (Mode Jelajah)'],
      [k('C'), 'Ketuk “Kamera”', 'Ganti mode: Jelajah → Penjaga → Tur'],
      [k('Esc'), 'Ketuk layar', 'Keluar dari tur, atau membatalkan pilihan objek'],
    ],
  },
  {
    title: 'Objek',
    rows: [
      ['Klik objek', 'Ketuk objek', 'Info, posisi, rotasi, skala, dan matriks 4×4'],
      [`${k('1')} ${k('2')} ${k('3')}`, 'Tombol di panel info', 'Gizmo geser, putar, skala pada objek terpilih'],
    ],
  },
  {
    title: 'Penjaga Lentera (Mode Penjaga)',
    rows: [
      [`${k('W', 'A', 'S', 'D')} atau panah`, 'Joystick', 'Berjalan'],
      [k('Shift'), 'Joystick sampai tepi', 'Berlari'],
      [k('Spasi'), 'Tombol Lompat', 'Melompat'],
      [k('E'), 'Tombol E', 'Menyalakan lentera terdekat (kurang dari 2,5 m)'],
      [k('L'), 'Tombol L', 'Melempar kelapa ke arah pandangan'],
    ],
  },
  {
    title: 'Waktu dan tampilan',
    rows: [
      [`${k(',')} ${k('.')}`, 'Pengaturan › Waktu', 'Mundur atau maju satu jam'],
      [k('N'), 'Pengaturan › Waktu', 'Menjeda jam'],
      [k('P'), 'Pengaturan › Waktu', 'Menjeda semua animasi'],
      [k('R'), 'Pengaturan › Cuaca', 'Menurunkan atau menghentikan hujan'],
      [k('M'), 'Pengaturan › Kamera', 'Menampilkan atau menyembunyikan minimap'],
      [k('G'), 'Pengaturan › Edukasi', 'Mode Edukasi: wireframe, vektor normal, kotak pembatas, helper lampu, frustum bayangan, statistik, matriks MVP'],
      [k('H'), 'Tombol Bantuan', 'Membuka atau menutup bantuan ini'],
    ],
  },
];

const LEGEND = [
  ['penjaga', 'Penjaga Lentera dan arah hadapnya (minimap)'],
  ['pandang', 'Posisi dan arah pandang kamera (minimap)'],
  ['menyala', 'Lentera yang sudah menyala (minimap)'],
  ['padam', 'Lentera yang belum menyala (minimap)'],
  ['cincin', 'Objek yang sedang dipilih'],
  ['sumbu', 'Sumbu gizmo: x merah, y hijau, z biru'],
  ['matahari', 'Pagi, siang, dan sore'],
  ['cakrawala', 'Fajar dan senja'],
  ['bulan', 'Malam'],
  ['jeda', 'Jam sedang dijeda'],
];

function template() {
  const groups = CONTROLS.map(
    ({ title, rows }) => `
      <tbody>
        <tr class="help-group"><th colspan="3" scope="rowgroup">${title}</th></tr>
        ${rows.map(([keys, touch, text]) => `<tr><td class="help-keys">${keys}</td><td class="help-touch">${touch}</td><td>${text}</td></tr>`).join('')}
      </tbody>`,
  ).join('');
  const legend = LEGEND.map(([icon, text]) => `<li>${ICONS[icon]}<span>${text}</span></li>`).join('');
  return `
    <div class="help-box">
      <header class="help-head">
        <h2 id="help-title">Bantuan</h2>
        <button type="button" class="help-close" aria-label="Tutup bantuan">Tutup <kbd>H</kbd></button>
      </header>
      <div class="help-body">
        <section class="help-controls">
          <table>
            <thead><tr><th scope="col" class="help-keys">Keyboard dan mouse</th><th scope="col" class="help-touch">Layar sentuh</th><th scope="col">Fungsi</th></tr></thead>
            ${groups}
          </table>
        </section>
        <section class="help-side">
          <h3>Tujuan misi</h3>
          <ol class="help-mission">
            <li>Masuk Mode Penjaga dengan <span class="for-mouse">${k('C')}</span><span class="for-touch">mengetuk “Kamera”</span>.</li>
            <li>Cari 8 lentera lewat titik abu-abu di minimap.</li>
            <li>Dekati lentera, lalu <span class="for-mouse">tekan ${k('E')}</span><span class="for-touch">ketuk tombol E</span>.</li>
            <li>Setelah kedelapan lentera menyala, mercusuar kembali bersinar dan kembang api dimulai.</li>
          </ol>
          <h3>Arti ikon</h3>
          <ul class="help-legend">${legend}</ul>
          <p class="help-tip">Panel <strong>Pengaturan</strong> di kanan atas mengatur waktu, cahaya, cuaca, material Phong, dan performa. Grup Reset mengembalikan semuanya.</p>
        </section>
      </div>
    </div>`;
}

export class Help {
  // onToggle(visible) dipanggil setiap kali bantuan dibuka atau ditutup, lewat cara apa pun.
  constructor({ onToggle }) {
    this.onToggle = onToggle;
    const dialog = document.createElement('dialog');
    dialog.className = 'help';
    dialog.setAttribute('aria-labelledby', 'help-title');
    dialog.innerHTML = template();
    document.body.append(dialog);
    this.dialog = dialog;

    dialog.querySelector('.help-close').addEventListener('click', () => this.hide());
    // Klik di luar kotak (backdrop) menutup bantuan. Kotak isi menutupi seluruh dialog, jadi target berupa
    // dialog itu sendiri berarti klik jatuh di backdrop.
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => (pressedOutside = event.target === dialog));
    dialog.addEventListener('click', (event) => {
      if (pressedOutside && event.target === dialog) this.hide();
    });
    dialog.addEventListener('close', () => this.onToggle(false));
  }

  get visible() {
    return this.dialog.open;
  }

  show() {
    if (this.dialog.open) return;
    this.dialog.showModal();
    this.dialog.querySelector('.help-body').scrollTop = 0;
    this.onToggle(true);
  }

  hide() {
    if (this.dialog.open) this.dialog.close(); // memicu event 'close'
  }
}
