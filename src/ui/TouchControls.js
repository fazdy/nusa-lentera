// Kontrol sentuh untuk Mode Penjaga (tablet atau ponsel).
//
// Memutar dan zoom kamera dengan jari sudah ditangani OrbitControls di kanvas: satu jari memutar,
// dua jari mencubit untuk zoom (dan menggeser di Mode Jelajah). Modul ini menambahkan:
//   - joystick virtual di kiri bawah: vektor (x ke kanan, y maju) dengan panjang 0..1;
//   - tombol E (nyalakan lentera), L (lempar kelapa), dan Lompat di kanan, di atas minimap.
// Kontrol ini hanya tampil bila perangkat memakai layar sentuh dan kamera berada di Mode Penjaga.
//
// Event pointer joystick dan tombol dihentikan di sini (stopPropagation). Alasannya, saat satu jari
// memutar kamera, OrbitControls mendengarkan pointermove di document. Tanpa penghentian itu,
// jari yang memegang joystick ikut terbaca sebagai jari pemutar kamera.

const BUTTONS = [
  { action: 'ignite', key: 'E', label: 'Nyalakan' },
  { action: 'throw', key: 'L', label: 'Lempar' },
  { action: 'jump', key: '⤒', label: 'Lompat' },
];

export class TouchControls {
  constructor(container, handlers = {}) {
    this.handlers = handlers;
    this.visible = false;
    this.vector = { x: 0, y: 0 }; // dibaca KeeperControl setiap frame
    this.pointerId = null;
    this.center = { x: 0, y: 0 };
    this.radius = 1;

    this.root = document.createElement('div');
    this.root.className = 'touch-ui';

    this.stick = document.createElement('div');
    this.stick.className = 'touch-stick';
    this.stick.title = 'Geser untuk berjalan, dorong sampai tepi untuk berlari';
    this.knob = document.createElement('div');
    this.knob.className = 'touch-knob';
    this.stick.append(this.knob);

    this.buttonBar = document.createElement('div');
    this.buttonBar.className = 'touch-buttons';
    for (const { action, key, label } of BUTTONS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'touch-btn';
      button.tabIndex = -1; // tidak mengambil fokus keyboard
      button.innerHTML = `<span class="touch-key">${key}</span><span class="touch-label">${label}</span>`;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault(); // tanpa fokus, seleksi teks, atau event mouse tiruan
        event.stopPropagation();
        button.classList.add('pressed');
        this.handlers[action]?.();
      });
      const release = (event) => {
        event.stopPropagation();
        button.classList.remove('pressed');
      };
      for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, release);
      button.addEventListener('pointermove', (event) => event.stopPropagation());
      button.addEventListener('contextmenu', (event) => event.preventDefault());
      this.buttonBar.append(button);
    }

    this.root.append(this.stick, this.buttonBar);
    container.appendChild(this.root);

    this.onStickDown = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.pointerId !== null) return; // joystick sudah dipegang jari lain
      this.pointerId = event.pointerId;
      try {
        this.stick.setPointerCapture(event.pointerId); // jari boleh keluar dari lingkaran
      } catch {
        // event sintetis (pengujian) tidak bisa di-capture
      }
      const rect = this.stick.getBoundingClientRect();
      this.center.x = rect.left + rect.width / 2;
      this.center.y = rect.top + rect.height / 2;
      this.radius = rect.width / 2;
      this.stick.classList.add('active');
      this.moveStick(event);
    };
    this.onStickMove = (event) => {
      event.stopPropagation();
      if (event.pointerId === this.pointerId) this.moveStick(event);
    };
    this.onStickUp = (event) => {
      event.stopPropagation();
      if (event.pointerId === this.pointerId) this.releaseStick();
    };
    this.stick.addEventListener('pointerdown', this.onStickDown);
    this.stick.addEventListener('pointermove', this.onStickMove);
    this.stick.addEventListener('pointerup', this.onStickUp);
    this.stick.addEventListener('pointercancel', this.onStickUp);
    this.stick.addEventListener('lostpointercapture', this.onStickUp);
    this.stick.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  // Simpangan jari dari pusat lingkaran, dibatasi sejauh jari-jari: vektor dengan panjang 0..1.
  moveStick(event) {
    let dx = event.clientX - this.center.x;
    let dy = event.clientY - this.center.y;
    const len = Math.hypot(dx, dy);
    if (len > this.radius) {
      dx *= this.radius / len;
      dy *= this.radius / len;
    }
    this.vector.x = dx / this.radius;
    this.vector.y = -dy / this.radius; // layar: y ke bawah; joystick: y = maju
    this.knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  }

  releaseStick() {
    this.pointerId = null;
    this.vector.x = 0;
    this.vector.y = 0;
    this.knob.style.transform = '';
    this.stick.classList.remove('active');
  }

  setVisible(visible) {
    if (visible === this.visible) return;
    this.visible = visible;
    this.root.classList.toggle('show', visible);
    document.body.classList.toggle('touch-active', visible); // panel info naik di atas joystick
    if (!visible) this.releaseStick();
  }

  // Jarak deretan tombol dari tepi bawah: tepat di atas minimap (atau dekat tepi bila minimap disembunyikan).
  setButtonOffset(px) {
    if (px === this.buttonOffset) return;
    this.buttonOffset = px;
    this.buttonBar.style.bottom = `${px}px`;
  }

  dispose() {
    document.body.classList.remove('touch-active');
    this.root.remove();
  }
}
