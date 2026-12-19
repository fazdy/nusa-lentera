// Masukan keyboard dan pointer (mouse, sentuh, pena).
//
// Keyboard: menyimpan tombol yang sedang ditekan (untuk gerak karakter) dan menjalankan aksi sekali
// tekan (misalnya N, P, E, L, 1–3). Kode tombol memakai KeyboardEvent.code (posisi fisik tombol),
// jadi tidak bergantung pada tata letak keyboard.
//
// Pointer: posisi terakhir (piksel dan NDC) dan deteksi "tap". Tekan-lepas yang singkat tanpa geseran
// berarti klik atau ketuk untuk memilih objek; tekanan yang digeser dipakai OrbitControls untuk memutar
// kamera, jadi memutar kamera tidak ikut memilih objek. Dua jari sekaligus (cubit) juga bukan tap.
//
// Modal: selama layar pembuka atau bantuan tampil, tombol permainan ditahan dan hanya tombol milik
// lapisan itu yang diproses (setModal). Penjaga tidak ikut berjalan saat pengguna membaca bantuan.

// Cadangan bila event.code kosong (keyboard virtual dan event sintetis): kode diturunkan dari event.key.
const KEY_TO_CODE = { '.': 'Period', ',': 'Comma', '>': 'Period', '<': 'Comma', ' ': 'Space' };

const TAP_MOVE = 6; // geseran maksimum (piksel) agar masih dianggap klik
const TAP_TIME = 500; // lama tekan maksimum (ms)

// Hanya kolom ketik yang menahan tombol pintasan. Kotak centang tidak, agar WASD tetap jalan
// walaupun fokus tertinggal di panel GUI.
const TEXT_INPUTS = new Set(['text', 'number', 'search', 'email', 'password', 'url', 'tel']);

function codeOf(event) {
  if (event.code) return event.code;
  const key = event.key ?? '';
  if (KEY_TO_CODE[key]) return KEY_TO_CODE[key];
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  return key; // ArrowUp, Escape, Enter, dan sejenisnya bernama sama dengan code-nya
}

// Tombol dan kotak centang panel GUI yang sedang fokus ikut "diklik" saat Spasi dilepas, walaupun
// keydown-nya sudah dicegah. Karena itu fokusnya dilepas lebih dulu bila tombol permainan ditekan.
function releaseFocus(el) {
  if (!el || typeof el.blur !== 'function') return;
  if (el.tagName === 'BUTTON' || (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio'))) el.blur();
}

function isTyping(event) {
  const el = event.target;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return el.tagName === 'INPUT' && TEXT_INPUTS.has((el.type || 'text').toLowerCase());
}

export class Input {
  constructor() {
    this.down = new Set();
    this.actions = new Map(); // code → { fn, repeat }
    this.modal = null; // Map code → fn selama layar pembuka atau bantuan tampil

    this.onKeyDown = (event) => {
      // Tombol diabaikan selama kursor berada di kolom input panel GUI.
      if (isTyping(event) || event.metaKey || event.ctrlKey || event.altKey) return;
      const code = codeOf(event);
      if (this.modal) {
        // Tombol lain (Tab, Enter, Esc, panah) dibiarkan ke browser: pindah fokus, menutup, dan menggulir.
        const fn = this.modal.get(code);
        if (!fn) return;
        event.preventDefault();
        if (!event.repeat) fn(event);
        return;
      }
      this.down.add(code);
      const action = this.actions.get(code);
      if (!action) return;
      releaseFocus(event.target); // mis. Spasi untuk melompat tidak ikut menekan tombol GUI yang fokus
      event.preventDefault();
      if (event.repeat && !action.repeat) return;
      action.fn(event);
    };
    this.onKeyUp = (event) => this.down.delete(codeOf(event));
    this.onBlur = () => this.down.clear(); // jendela kehilangan fokus: anggap semua tombol dilepas

    // Fase capture: lil-gui menghentikan propagasi keydown/keyup dari elemennya (stopPropagation), jadi
    // listener biasa di window tidak menerima tombol yang ditekan saat fokus ada di panel GUI. Dengan capture,
    // Input menerimanya lebih dulu: tombol dilepas dari daftar "ditekan" dan Spasi tidak menekan tombol GUI.
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);

    // Pointer
    this.element = null;
    this.pointer = { x: 0, y: 0, ndc: { x: 0, y: 0 }, type: 'mouse' };
    this.activePointers = new Set();
    this.press = null; // tekanan yang masih mungkin menjadi tap
    this.downHandlers = [];
    this.tapHandlers = [];
    this.touchSeen = false; // pernah disentuh jari: tampilkan kontrol sentuh

    this.onPointerDown = (event) => {
      this.track(event);
      // Klik di kanvas melepas fokus dari panel GUI, jadi tombol pintasan langsung berfungsi lagi.
      const focused = document.activeElement;
      if (focused && focused !== document.body && typeof focused.blur === 'function') focused.blur();
      this.activePointers.add(event.pointerId);
      if (event.pointerType === 'touch') this.touchSeen = true;
      this.press =
        this.activePointers.size === 1
          ? { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(), moved: 0, button: event.button, consumed: false }
          : null; // jari kedua: cubit atau geser, bukan tap
      const info = this.describe(event);
      for (const fn of this.downHandlers) if (fn(info) === true && this.press) this.press.consumed = true;
    };
    this.onPointerMove = (event) => {
      this.track(event);
      const p = this.press;
      if (p && event.pointerId === p.id) p.moved = Math.max(p.moved, Math.hypot(event.clientX - p.x, event.clientY - p.y));
    };
    this.onPointerUp = (event) => {
      this.track(event);
      this.activePointers.delete(event.pointerId);
      const p = this.press;
      if (!p || event.pointerId !== p.id) return;
      this.press = null;
      const quick = performance.now() - p.time < TAP_TIME;
      if (p.consumed || p.button !== 0 || p.moved >= TAP_MOVE || !quick) return;
      const info = this.describe(event);
      for (const fn of this.tapHandlers) fn(info);
    };
    this.onPointerCancel = (event) => {
      this.activePointers.delete(event.pointerId);
      if (this.press && event.pointerId === this.press.id) this.press = null;
    };
  }

  // repeat: true → aksi diulang selama tombol ditahan (auto-repeat sistem operasi).
  on(code, fn, { repeat = false } = {}) {
    this.actions.set(code, { fn, repeat });
  }

  isDown(code) {
    return this.down.has(code);
  }

  // actions: { KeyH: fn, ... } → mode modal; null → kembali ke tombol permainan.
  // Tombol dan tekanan yang sedang berlangsung dilupakan, karena pelepasannya bisa terjadi di atas lapisan modal.
  setModal(actions) {
    this.modal = actions ? new Map(Object.entries(actions)) : null;
    this.down.clear();
    this.activePointers.clear();
    this.press = null;
  }

  // Pointer pada kanvas. Dipasang sebelum TransformControls dibuat, sehingga App sempat bereaksi
  // (misalnya keluar dari tur) sebelum gizmo menangani tekanan yang sama.
  attachPointer(element) {
    this.element = element;
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointercancel', this.onPointerCancel);
  }

  // fn(info) dipanggil saat pointer ditekan; kembalikan true untuk "memakai" tekanan itu (bukan tap).
  onPointerDownAt(fn) {
    this.downHandlers.push(fn);
  }

  // fn(info) dipanggil saat klik atau ketuk tanpa geseran.
  onTap(fn) {
    this.tapHandlers.push(fn);
  }

  // Tekanan yang sedang berlangsung sudah dipakai modul lain (mis. pegangan gizmo): bukan tap.
  consumePress() {
    if (this.press) this.press.consumed = true;
  }

  // Posisi pointer dalam piksel dan dalam NDC (normalized device coordinates, −1..1, y ke atas).
  track(event) {
    const p = this.pointer;
    p.x = event.clientX;
    p.y = event.clientY;
    p.type = event.pointerType || 'mouse';
    if (!this.element) return;
    const rect = this.element.getBoundingClientRect();
    p.ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    p.ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  describe(event) {
    return { x: this.pointer.x, y: this.pointer.y, ndc: { ...this.pointer.ndc }, pointerType: this.pointer.type, button: event.button };
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur);
    if (this.element) {
      this.element.removeEventListener('pointerdown', this.onPointerDown);
      this.element.removeEventListener('pointermove', this.onPointerMove);
      this.element.removeEventListener('pointerup', this.onPointerUp);
      this.element.removeEventListener('pointercancel', this.onPointerCancel);
    }
  }
}
