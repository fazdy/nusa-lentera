import * as THREE from 'three';

// Penggerak karakter: berjalan, berlari, melompat, dan menapak di permukaan pulau.
// Pengendalinya bisa patroli otomatis (objects/Patrol.js) atau pemain (Mode Penjaga, Tahap 7);
// keduanya cukup mengisi arah gerak lewat setWish() dan memanggil jump().
//
// Integrasi Euler semi-implisit per frame:
//   v ← v + a·dt      (kecepatan diperbarui lebih dulu)
//   p ← p + v·dt      (posisi memakai kecepatan yang baru)
// Kecepatan horizontal mendekati kecepatan yang diinginkan secara eksponensial (percepatan halus),
// sedangkan kecepatan vertikal hanya dipengaruhi gravitasi selama karakter di udara.
//
// Tumbukan sederhana (Tahap 8). Karakter dianggap lingkaran berjari-jari 0,3 m di bidang xz:
//   • bangunan (userData.collider): kotak berorientasi (OBB 2D) atau lingkaran, dibaca dari matriks dunia
//     objek setiap frame, jadi tetap benar setelah objek digeser, diputar, atau diskalakan dengan gizmo;
//   • batang pohon dan batu: lingkaran tetap (Island.staticColliders);
//   • laut dalam: karakter tidak bisa melangkah ke tempat yang dasarnya lebih dalam dari 0,55 m.
// Penyelesaiannya "dorong keluar": bila tumpang tindih sedalam d dengan normal kontak n, posisi digeser
// p ← p + d·n dan komponen kecepatan yang menuju penghalang dibuang, v ← v − (v·n)n bila v·n < 0.
// Sisa kecepatan sejajar dinding membuat karakter meluncur di sepanjang penghalang.

export const GRAVITY = 9.81; // m/s²

export const MOTOR = {
  walkSpeed: 1.6, // m/s, kecepatan jalan orang dewasa
  runSpeed: 5.0, // m/s
  jumpSpeed: 4.2, // m/s → tinggi lompatan v²/(2g) ≈ 0,9 m, lama di udara 2v/g ≈ 0,86 s
  groundAccel: 10, // laju penyesuaian kecepatan saat menapak (1/s)
  airAccel: 2, // kendali di udara lebih lemah
  turnRate: 10, // laju putar badan menghadap arah gerak (1/s)
  snapDown: 0.4, // turunan tanah hingga 40 cm per frame tetap diikuti (tidak dianggap jatuh)
  radius: 0.3, // jari-jari tumbukan karakter (m)
  deepWater: -0.55, // dasar laut lebih dalam dari ini tidak bisa dimasuki (m)
};

// Selisih sudut dibungkus ke (−π, π] agar badan berputar lewat jalur terpendek.
function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export class CharacterMotor {
  constructor(object, terrain) {
    this.object = object; // Group karakter: position dan rotation.y diatur di sini
    this.terrain = terrain;
    this.velocity = new THREE.Vector3();
    this.wish = new THREE.Vector2(); // arah gerak yang diinginkan (x, z), panjang 0..1
    this.running = false;
    this.grounded = true;
    this.justLanded = false; // true tepat pada frame karakter mendarat
    this.faceTarget = null; // Vector2: titik yang dihadap saat berdiri diam
    this.colliders = []; // Object3D dengan userData.collider (rumah, gong, lentera, mercusuar, kincir)
    this.circles = []; // lingkaran {x, z, r} batang pohon dan batu
    this.blocked = false; // true bila frame ini tertahan penghalang atau laut dalam
  }

  setTerrain(terrain) {
    this.terrain = terrain;
  }

  setObstacles(colliders, circles) {
    this.colliders = colliders;
    this.circles = circles;
  }

  // Menaruh karakter di titik tertentu dan menghentikan semua gerak.
  reset(position, yaw = 0) {
    this.object.position.copy(position);
    this.object.position.y = this.terrain.heightAt(position.x, position.z);
    this.object.rotation.y = yaw;
    this.velocity.set(0, 0, 0);
    this.wish.set(0, 0);
    this.grounded = true;
    this.justLanded = false;
    this.faceTarget = null;
  }

  // x, z: arah gerak di bidang datar (tidak harus satuan; panjangnya dibatasi 1). running: berlari.
  setWish(x, z, running = false) {
    this.wish.set(x, z);
    if (this.wish.lengthSq() > 1) this.wish.normalize();
    this.running = running;
  }

  stop() {
    this.wish.set(0, 0);
  }

  jump() {
    if (!this.grounded) return false;
    this.velocity.y = MOTOR.jumpSpeed;
    this.grounded = false;
    return true;
  }

  // Kecepatan horizontal (m/s), dipakai untuk memilih animasi diam, jalan, atau lari.
  get speed() {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  update(dt) {
    this.justLanded = false;
    if (dt <= 0) return;
    const p = this.object.position;
    const v = this.velocity;

    // Percepatan horizontal menuju kecepatan yang diinginkan.
    const maxSpeed = this.running ? MOTOR.runSpeed : MOTOR.walkSpeed;
    const k = 1 - Math.exp(-(this.grounded ? MOTOR.groundAccel : MOTOR.airAccel) * dt);
    v.x += (this.wish.x * maxSpeed - v.x) * k;
    v.z += (this.wish.y * maxSpeed - v.z) * k;
    if (!this.grounded) v.y -= GRAVITY * dt; // gravitasi hanya bekerja saat di udara

    const oldX = p.x;
    const oldZ = p.z;
    p.x += v.x * dt;
    p.y += v.y * dt;
    p.z += v.z * dt;
    this.blocked = false;
    this.keepOutOfDeepWater(oldX, oldZ);
    this.resolveCollisions();

    // Menapak di permukaan pulau.
    const ground = this.terrain.heightAt(p.x, p.z);
    if (this.grounded) {
      if (p.y - ground > MOTOR.snapDown) {
        this.grounded = false; // melangkah melewati tepi yang curam: mulai jatuh
      } else {
        p.y = ground; // naik-turun mengikuti lereng
        v.y = 0;
      }
    } else if (p.y <= ground && v.y <= 0) {
      p.y = ground;
      v.y = 0;
      this.grounded = true;
      this.justLanded = true;
    }

    // Badan berputar menghadap arah gerak; saat diam boleh menghadap titik tertentu (misalnya lentera).
    // Saat tertahan dinding, badan tetap menghadap arah yang diinginkan pemain (bukan arah meluncur).
    // rotation.y = atan2(vx, vz) karena karakter menghadap +z pada sudut 0.
    let targetYaw = null;
    if (this.blocked && this.wish.lengthSq() > 0.01) targetYaw = Math.atan2(this.wish.x, this.wish.y);
    else if (this.speed > 0.3) targetYaw = Math.atan2(v.x, v.z);
    else if (this.faceTarget) targetYaw = Math.atan2(this.faceTarget.x - p.x, this.faceTarget.y - p.z);
    if (targetYaw !== null) {
      const yaw = this.object.rotation.y;
      this.object.rotation.y = wrapAngle(yaw + wrapAngle(targetYaw - yaw) * (1 - Math.exp(-MOTOR.turnRate * dt)));
    }
  }

  // Laut dalam: langkah yang berakhir di dasar laut lebih dalam dari batas dibatalkan per sumbu, jadi
  // karakter tetap bisa menyusuri garis pantai (bergerak sejajar pantai) tetapi tidak menjauh ke laut.
  keepOutOfDeepWater(oldX, oldZ) {
    const T = this.terrain;
    const p = this.object.position;
    const v = this.velocity;
    const deep = MOTOR.deepWater;
    const h = T.heightAt(p.x, p.z);
    if (h >= deep) return;
    // Sudah terlanjur di laut dalam (mis. terdorong penghalang): boleh bergerak ke arah yang lebih dangkal.
    if (h >= T.heightAt(oldX, oldZ)) return;
    this.blocked = true;
    if (T.heightAt(p.x, oldZ) >= deep) {
      p.z = oldZ; // gerak x saja masih aman
      v.z = 0;
    } else if (T.heightAt(oldX, p.z) >= deep) {
      p.x = oldX; // gerak z saja masih aman
      v.x = 0;
    } else {
      p.x = oldX;
      p.z = oldZ;
      v.x = 0;
      v.z = 0;
    }
  }

  // Dorong keluar dari lingkaran dan kotak penghalang (lihat penjelasan di awal berkas).
  resolveCollisions() {
    const p = this.object.position;
    const R = MOTOR.radius;
    for (const c of this.circles) this.pushFromCircle(c.x, c.z, c.r + R);

    for (const object of this.colliders) {
      const collider = object.userData.collider;
      const e = object.matrixWorld.elements; // kolom 0 = sumbu x lokal, kolom 2 = sumbu z lokal, kolom 3 = posisi
      const ox = e[12];
      const oz = e[14];
      if (e[13] > p.y + 1.8) continue; // objek diangkat gizmo di atas kepala: tidak menghalangi
      const sx = Math.hypot(e[0], e[1], e[2]);
      const sz = Math.hypot(e[8], e[9], e[10]);
      if (collider.type === 'circle') {
        this.pushFromCircle(ox, oz, collider.r * Math.max(sx, sz) + R);
        continue;
      }
      // Kotak berorientasi: sumbu lokal x dan z diproyeksikan ke bidang datar (cukup untuk objek tegak).
      const axLen = Math.hypot(e[0], e[2]) || 1;
      const azLen = Math.hypot(e[8], e[10]) || 1;
      const ax = e[0] / axLen;
      const axz = e[2] / axLen;
      const az = e[8] / azLen;
      const azz = e[10] / azLen;
      const hx = collider.hx * sx;
      const hz = collider.hz * sz;
      const dx = p.x - ox;
      const dz = p.z - oz;
      if (Math.abs(dx) > hx + hz + R && Math.abs(dz) > hx + hz + R) continue; // jelas jauh
      const lx = dx * ax + dz * axz; // posisi karakter dalam koordinat kotak
      const lz = dx * az + dz * azz;
      const cx = Math.max(-hx, Math.min(hx, lx)); // titik terdekat pada kotak
      const cz = Math.max(-hz, Math.min(hz, lz));
      let nx;
      let nz;
      let depth;
      if (cx === lx && cz === lz) {
        // Pusat karakter di dalam kotak: keluar lewat sisi terdekat.
        const px = hx - Math.abs(lx);
        const pz = hz - Math.abs(lz);
        if (px < pz) {
          nx = Math.sign(lx) || 1;
          nz = 0;
          depth = px + R;
        } else {
          nx = 0;
          nz = Math.sign(lz) || 1;
          depth = pz + R;
        }
      } else {
        const ddx = lx - cx;
        const ddz = lz - cz;
        const d = Math.hypot(ddx, ddz);
        if (d >= R) continue;
        nx = ddx / d;
        nz = ddz / d;
        depth = R - d;
      }
      // Normal kontak kembali ke koordinat dunia.
      this.push(nx * ax + nz * az, nx * axz + nz * azz, depth);
    }
  }

  pushFromCircle(cx, cz, minDistance) {
    const p = this.object.position;
    const dx = p.x - cx;
    const dz = p.z - cz;
    if (Math.abs(dx) >= minDistance || Math.abs(dz) >= minDistance) return;
    const d2 = dx * dx + dz * dz;
    if (d2 >= minDistance * minDistance) return;
    const d = Math.sqrt(d2);
    if (d < 1e-6) {
      this.push(1, 0, minDistance);
      return;
    }
    this.push(dx / d, dz / d, minDistance - d);
  }

  // p ← p + depth·n, lalu komponen kecepatan yang menuju penghalang dibuang.
  push(nx, nz, depth) {
    const p = this.object.position;
    const v = this.velocity;
    const len = Math.hypot(nx, nz) || 1;
    nx /= len;
    nz /= len;
    p.x += nx * depth;
    p.z += nz * depth;
    const vn = v.x * nx + v.z * nz;
    if (vn < 0) {
      v.x -= vn * nx;
      v.z -= vn * nz;
    }
    this.blocked = true;
  }
}
