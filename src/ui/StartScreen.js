// Layar pembuka: judul, ringkasan kontrol, progres pembangunan pulau, dan tombol Mulai.
//
// Markup-nya ada di index.html supaya langsung tampil. Modul ini hanya mengatur keadaannya:
//   memuat  → bilah progres berjalan, tombol nonaktif, kanvas belum terlihat (body.loading)
//   siap    → pulau tampil hidup di belakang judul, tombol Mulai aktif dan mendapat fokus
//   mulai   → layar memudar, HUD dan panel muncul (body.before-start dilepas)
//   gagal   → pesan yang bisa dipahami, misalnya bila browser tidak mendukung WebGL 2

export class StartScreen {
  constructor(root = document.getElementById('start-screen')) {
    this.root = root;
    this.card = root.querySelector('.start-card');
    this.bar = root.querySelector('.start-progress');
    this.fill = root.querySelector('.start-progress-fill');
    this.status = root.querySelector('.start-status');
    this.button = root.querySelector('.start-button');
    this.helpButton = root.querySelector('.start-help');

    // Klik di luar tombol tidak memindahkan fokus, jadi Enter atau Spasi tetap menekan tombol Mulai.
    root.addEventListener('mousedown', (event) => {
      if (!event.target.closest('button')) event.preventDefault();
    });
  }

  // fraction 0..1. Bilah memakai transform (bukan width) karena animasinya dijalankan compositor,
  // sehingga tetap mulus saat JavaScript sedang sibuk membangun pulau.
  setProgress(fraction, label) {
    const f = Math.min(1, Math.max(0, fraction));
    this.fill.style.transform = `scaleX(${f.toFixed(3)})`;
    this.bar.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    if (label) this.status.textContent = `${label}… ${Math.round(f * 100)}%`;
  }

  // Semua siap: pulau ditampilkan di belakang judul dan tombol diaktifkan.
  ready({ onStart, onHelp }) {
    this.setProgress(1);
    this.status.textContent = 'Pulau siap dijelajahi.';
    document.body.classList.remove('loading');
    this.root.classList.add('ready');
    this.button.disabled = false;
    this.helpButton.disabled = false;
    this.button.addEventListener('click', onStart);
    this.helpButton.addEventListener('click', onHelp);
    this.focus();
  }

  focus() {
    this.button.focus({ preventScroll: true });
  }

  hide() {
    this.button.blur();
    this.helpButton.blur();
    document.body.classList.remove('before-start');
    this.root.classList.add('leaving');
    // Dibuang dari tata letak setelah memudar agar tidak menerima klik atau fokus.
    setTimeout(() => (this.root.hidden = true), 700);
  }

  fail(error) {
    console.error(error);
    const message = String(error?.message ?? error);
    let advice = 'Aplikasi gagal dimuat. Muat ulang halaman. Bila tetap gagal, periksa pesan di console browser.';
    if (/context loss/i.test(message)) {
      advice = 'Browser menahan WebGL karena GPU baru saja terputus. Tunggu beberapa menit lalu muat ulang, atau tutup browser dan buka lagi.';
    } else if (/webgl/i.test(message)) {
      advice = 'WebGL 2 tidak tersedia. Pakai Chrome, Edge, Firefox, atau Safari versi terbaru dan pastikan akselerasi perangkat keras aktif.';
    }
    this.root.classList.add('failed');
    this.status.textContent = advice;
  }

  // Pergeseran (piksel CSS) agar pulau berada di tengah area yang tidak tertutup kartu judul:
  // ke kanan bila kartu di sisi kiri, ke atas bila kartu memenuhi lebar layar (ponsel).
  sceneOffset(width, height) {
    const r = this.card.getBoundingClientRect();
    if (r.right < width * 0.68) return { x: r.right / 2, y: 0 };
    return { x: 0, y: (height - r.top) * 0.4 }; // sedikit di bawah tengah agar puncak mercusuar tidak terpotong
  }
}
