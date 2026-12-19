import * as THREE from 'three';

// Kendali Penjaga Lentera oleh pemain (Mode Penjaga).
// WASD atau tombol panah menggerakkan Penjaga relatif terhadap kamera:
//   W = menjauhi kamera (arah pandang kamera diproyeksikan ke bidang datar), D = ke kanan layar.
// Dengan f = arah pandang mendatar (satuan) dan r = f × (0, 1, 0) = (−f.z, 0, f.x),
// arah gerak = maju·f + kanan·r, lalu diteruskan ke CharacterMotor.setWish(). Shift = berlari.
// Lompatan (Spasi) dipasang di App sebagai aksi sekali tekan.
//
// Di layar sentuh, joystick virtual (ui/TouchControls.js) memberi vektor (x kanan, y maju) dengan panjang
// 0..1. Panjangnya menentukan kelajuan: di bawah DEADZONE diam, sampai RUN_ZONE berjalan pelan → normal,
// di atas RUN_ZONE berlari. Vektor itu diputar dengan cara yang sama seperti tombol WASD.

const FORWARD = ['KeyW', 'ArrowUp'];
const BACK = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const RUN = ['ShiftLeft', 'ShiftRight', 'Shift'];
const DEADZONE = 0.15; // simpangan joystick yang diabaikan (jari belum benar-benar menggeser)
const RUN_ZONE = 0.85; // simpangan di atas ini: berlari

export class KeeperControl {
  constructor(input, motor, camera) {
    this.input = input;
    this.motor = motor;
    this.camera = camera;
    this._dir = new THREE.Vector3();
    this.stick = null; // vektor joystick sentuh { x, y }, diisi App bila ada kontrol sentuh
  }

  any(codes) {
    return codes.some((code) => this.input.isDown(code));
  }

  update() {
    let forward = (this.any(FORWARD) ? 1 : 0) - (this.any(BACK) ? 1 : 0);
    let right = (this.any(RIGHT) ? 1 : 0) - (this.any(LEFT) ? 1 : 0);
    let run = this.any(RUN);
    // Joystick sentuh, bila keyboard tidak sedang dipakai.
    const s = this.stick;
    if (forward === 0 && right === 0 && s) {
      const m = Math.hypot(s.x, s.y);
      if (m > DEADZONE) {
        run = m > RUN_ZONE;
        const k = run ? 1 : 0.35 + (0.65 * (m - DEADZONE)) / (RUN_ZONE - DEADZONE);
        forward = (s.y / m) * k;
        right = (s.x / m) * k;
      }
    }
    if (forward === 0 && right === 0) {
      this.motor.stop();
      return;
    }
    this.motor.faceTarget = null; // arah hadap kembali mengikuti arah gerak (bukan lentera atau arah lempar)

    this.camera.getWorldDirection(this._dir);
    const len = Math.hypot(this._dir.x, this._dir.z) || 1;
    const fx = this._dir.x / len;
    const fz = this._dir.z / len;
    const x = forward * fx - right * fz;
    const z = forward * fz + right * fx;
    const n = Math.max(1, Math.hypot(x, z)); // tombol diagonal dinormalkan; joystick menyimpan panjangnya
    this.motor.setWish(x / n, z / n, run);
  }
}
