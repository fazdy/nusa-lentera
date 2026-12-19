import * as THREE from 'three';
import { mulberry32 } from './Random.js';

// Tekstur prosedural yang digambar sendiri di <canvas> lalu dijadikan CanvasTexture.
// Tidak ada berkas gambar yang diunduh. Tekstur disimpan di cache supaya hanya dibuat sekali.

const cache = new Map();
let maxAnisotropy = 1;

// Dipanggil sekali oleh App setelah renderer dibuat.
// Dibatasi 4× karena GPU terintegrasi (Iris Plus) mahal pada anisotropi 16×.
export function setMaxAnisotropy(value) {
  maxAnisotropy = Math.min(value, 4);
}

function cached(key, build) {
  if (!cache.has(key)) cache.set(key, build());
  return cache.get(key);
}

function makeCanvas(width, height = width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

// Mengubah canvas menjadi tekstur berulang (RepeatWrapping) dalam ruang warna sRGB.
function toTexture(canvas, { repeat = [1, 1], srgb = true } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.anisotropy = maxAnisotropy; // tetap tajam saat dilihat miring
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Value noise 2D yang dapat diulang tanpa sambungan (tileable):
// kisi nilai acak dibungkus modulo, lalu diinterpolasi halus (smoothstep).
export function tileableNoise(size, cells, rnd) {
  const lattice = new Float32Array(cells * cells);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rnd();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const sx = tx * tx * (3 - 2 * tx);
      const x1 = (x0 + 1) % cells;
      const y1 = (y0 + 1) % cells;
      const a = lattice[y0 * cells + x0];
      const b = lattice[y0 * cells + x1];
      const c = lattice[y1 * cells + x0];
      const d = lattice[y1 * cells + x1];
      out[y * size + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
  }
  return out;
}

// Gabungan beberapa oktaf value noise (fBm) dengan hasil dinormalisasi ke 0..1.
export function fbmNoise(size, octaves, seed) {
  const rnd = mulberry32(seed);
  const total = new Float32Array(size * size);
  let amplitude = 1;
  let sum = 0;
  for (let o = 0; o < octaves; o++) {
    const layer = tileableNoise(size, 4 << o, rnd);
    for (let i = 0; i < total.length; i++) total[i] += layer[i] * amplitude;
    sum += amplitude;
    amplitude *= 0.5;
  }
  for (let i = 0; i < total.length; i++) total[i] /= sum;
  return total;
}

// Tekstur data laut (bukan warna, jadi tanpa konversi sRGB), dibuat sekali di CPU:
//   R, G = kemiringan (gradien) riak dari noise fBm → dipakai sebagai normal map bergerak
//   B    = pola noise untuk buih pantai
// Mengganti perhitungan noise per piksel di shader, sehingga laut jauh lebih ringan.
export function waterNoiseTexture() {
  return cached('waterNoise', () => {
    const size = 256;
    const height = fbmNoise(size, 5, 21);
    const foam = fbmNoise(size, 4, 22);
    const gx = new Float32Array(size * size);
    const gy = new Float32Array(size * size);
    let maxGrad = 1e-6;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const xp = (x + 1) % size;
        const xm = (x - 1 + size) % size;
        const yp = (y + 1) % size;
        const ym = (y - 1 + size) % size;
        const i = y * size + x;
        gx[i] = (height[y * size + xp] - height[y * size + xm]) * 0.5;
        gy[i] = (height[yp * size + x] - height[ym * size + x]) * 0.5;
        maxGrad = Math.max(maxGrad, Math.abs(gx[i]), Math.abs(gy[i]));
      }
    }
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      data[i * 4] = Math.round((gx[i] / maxGrad) * 127.5 + 127.5);
      data[i * 4 + 1] = Math.round((gy[i] / maxGrad) * 127.5 + 127.5);
      data[i * 4 + 2] = Math.round(foam[i] * 255);
      data[i * 4 + 3] = 255;
    }
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter; // mipmap mencegah kilau kasar di kejauhan
    texture.generateMipmaps = true;
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;
    return texture;
  });
}

// Tekstur detail tanah: bintik abu-abu terang yang dikalikan dengan warna vertex pulau.
export function groundDetailTexture() {
  return cached('groundDetail', () => {
    const size = 256;
    const canvas = makeCanvas(size);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const noise = fbmNoise(size, 5, 11);
    const rnd = mulberry32(12);
    for (let i = 0; i < size * size; i++) {
      // kecerahan 0,80..1,0 ditambah bintik halus acak
      const v = 0.8 + 0.2 * noise[i] + (rnd() - 0.5) * 0.06;
      const c = Math.max(0, Math.min(255, Math.round(v * 255)));
      img.data[i * 4] = c;
      img.data[i * 4 + 1] = c;
      img.data[i * 4 + 2] = c;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return toTexture(canvas);
  });
}

// ---------------------------------------------------------------------------
// Tekstur bahan bangunan dan kain (Tahap 4). Semua digambar dengan Canvas 2D.
// ---------------------------------------------------------------------------

function rgb(r, g, b, a = 1) {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
}

// Papan kayu vertikal dengan serat bergelombang, mata kayu, dan celah antarpapan.
export function woodTexture() {
  return cached('wood', () => {
    const s = 256;
    const canvas = makeCanvas(s);
    const ctx = canvas.getContext('2d');
    const rnd = mulberry32(31);
    const planks = 4;
    const pw = s / planks;
    for (let p = 0; p < planks; p++) {
      const x0 = p * pw;
      const shade = 0.82 + rnd() * 0.3;
      ctx.fillStyle = rgb(158 * shade, 108 * shade, 62 * shade);
      ctx.fillRect(x0, 0, pw, s);
      for (let g = 0; g < 22; g++) {
        const gx = x0 + rnd() * pw;
        const phase = rnd() * Math.PI * 2;
        ctx.strokeStyle = rgb(70, 40, 18, 0.06 + rnd() * 0.16);
        ctx.lineWidth = 0.6 + rnd() * 1.6;
        ctx.beginPath();
        for (let y = 0; y <= s; y += 8) {
          // periode 128 px membagi tinggi tekstur, jadi serat tetap menyambung saat diulang
          const x = gx + Math.sin((y / 128) * Math.PI * 2 + phase) * 2.2;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      if (rnd() < 0.7) {
        const kx = x0 + pw * (0.3 + rnd() * 0.4);
        const ky = 30 + rnd() * (s - 60);
        ctx.fillStyle = rgb(80, 45, 20, 0.55);
        ctx.beginPath();
        ctx.ellipse(kx, ky, 3 + rnd() * 3, 7 + rnd() * 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = rgb(45, 25, 12, 0.9);
      ctx.fillRect(x0, 0, 2, s);
    }
    return toTexture(canvas);
  });
}

// Genteng tanah liat: baris genteng berujung bundar, tiap baris bergeser setengah genteng.
export function roofTileTexture() {
  return cached('roofTile', () => {
    const s = 256;
    const canvas = makeCanvas(s);
    const ctx = canvas.getContext('2d');
    const rnd = mulberry32(41);
    ctx.fillStyle = '#5e2614';
    ctx.fillRect(0, 0, s, s);
    const rows = 8;
    const cols = 6;
    const th = s / rows;
    const tw = s / cols;
    for (let r = 0; r < rows; r++) {
      const y = r * th;
      const offset = (r % 2) * (tw / 2);
      for (let c = -1; c <= cols; c++) {
        const x = c * tw + offset;
        const shade = 0.85 + rnd() * 0.25;
        const grad = ctx.createLinearGradient(0, y, 0, y + th);
        grad.addColorStop(0, rgb(150 * shade, 62 * shade, 35 * shade));
        grad.addColorStop(1, rgb(196 * shade, 92 * shade, 52 * shade));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(x + 1.5, y);
        ctx.lineTo(x + tw - 1.5, y);
        ctx.lineTo(x + tw - 1.5, y + th - 9);
        ctx.quadraticCurveTo(x + tw / 2, y + th + 3, x + 1.5, y + th - 9);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = rgb(240, 170, 120, 0.18); // pantulan tipis di punggung genteng
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + tw * 0.5, y + 3);
        ctx.lineTo(x + tw * 0.5, y + th - 8);
        ctx.stroke();
      }
    }
    return toTexture(canvas);
  });
}

// Gedek: anyaman bambu untuk dinding rumah (pola kepar silang).
export function bambooWeaveTexture() {
  return cached('bambooWeave', () => {
    const s = 128;
    const canvas = makeCanvas(s);
    const ctx = canvas.getContext('2d');
    const rnd = mulberry32(51);
    const cell = 16;
    const n = s / cell;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = i * cell;
        const y = j * cell;
        const horizontal = (Math.floor(i / 2) + j) % 2 === 0;
        const shade = 0.88 + rnd() * 0.18;
        const grad = horizontal
          ? ctx.createLinearGradient(0, y, 0, y + cell)
          : ctx.createLinearGradient(x, 0, x + cell, 0);
        grad.addColorStop(0, rgb(176 * shade, 140 * shade, 88 * shade));
        grad.addColorStop(0.5, rgb(222 * shade, 192 * shade, 136 * shade));
        grad.addColorStop(1, rgb(170 * shade, 132 * shade, 80 * shade));
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, cell, cell);
        ctx.strokeStyle = rgb(110, 80, 45, 0.35);
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      }
    }
    return toTexture(canvas);
  });
}

// Pasangan batu alam untuk alas rumah (bebatur), umpak, dan dasar mercusuar.
export function stoneTexture() {
  return cached('stone', () => {
    const s = 256;
    const canvas = makeCanvas(s);
    const ctx = canvas.getContext('2d');
    const rnd = mulberry32(61);
    ctx.fillStyle = '#4b463f'; // adukan (mortar)
    ctx.fillRect(0, 0, s, s);
    const rows = 5;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * 40;
      while (x < s) {
        const w = 34 + rnd() * 46;
        const shade = 0.75 + rnd() * 0.35;
        const tone = rnd();
        ctx.fillStyle = rgb((128 + tone * 20) * shade, (122 + tone * 8) * shade, 112 * shade);
        // digambar dua kali (x dan x ± s) agar tepi kiri-kanan menyambung
        for (const dx of [0, s, -s]) {
          ctx.beginPath();
          ctx.roundRect(x + dx + 2, r * rh + 2, w - 4, rh - 4, 6);
          ctx.fill();
        }
        x += w;
      }
    }
    const img = ctx.getImageData(0, 0, s, s);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (rnd() - 0.5) * 22;
      img.data[i] += v;
      img.data[i + 1] += v;
      img.data[i + 2] += v;
    }
    ctx.putImageData(img, 0, 0);
    return toTexture(canvas);
  });
}

// Belang merah–putih mercusuar. Satu tekstur = satu pasang belang; UV geometri menentukan jumlah belang.
export function lighthouseStripeTexture() {
  return cached('lighthouseStripe', () => {
    const canvas = makeCanvas(64, 128);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#b8322a';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#f1ede4';
    ctx.fillRect(0, 64, 64, 64);
    const rnd = mulberry32(71);
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rgb(60, 50, 40, rnd() * 0.06); // noda cuaca
      ctx.fillRect(rnd() * 64, rnd() * 128, 1 + rnd() * 3, 2 + rnd() * 8);
    }
    return toTexture(canvas);
  });
}

// Kain layar bergaris warna-warni khas jukung Bali.
export function sailTexture() {
  return cached('sail', () => {
    const canvas = makeCanvas(128);
    const ctx = canvas.getContext('2d');
    const colors = ['#d62828', '#f7c948', '#f4f1de', '#1d6fa3', '#f7c948', '#d62828'];
    const w = 128 / colors.length;
    colors.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(i * w, 0, w + 1, 128);
    });
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < 128; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y);
      ctx.stroke();
    }
    return toTexture(canvas);
  });
}

// Lurik: kain tenun bergaris khas Jawa, untuk baju karakter.
export function lurikTexture() {
  return cached('lurik', () => {
    const canvas = makeCanvas(128);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#4a3527';
    ctx.fillRect(0, 0, 128, 128);
    const stripes = [
      [0, 3, '#1c140e'],
      [6, 2, '#a67c52'],
      [12, 6, '#2b1d14'],
      [22, 2, '#c49a6c'],
      [30, 3, '#1c140e'],
      [40, 1, '#d4b483'],
    ];
    for (let rep = 0; rep < 128; rep += 48) {
      for (const [x, w, c] of stripes) {
        ctx.fillStyle = c;
        ctx.fillRect(rep + x, 0, w, 128);
      }
    }
    return toTexture(canvas);
  });
}

// Batik kawung: empat elips mengelilingi titik pusat, motif klasik Jawa, untuk kain sarung.
export function kawungTexture() {
  return cached('kawung', () => {
    const s = 128;
    const canvas = makeCanvas(s);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(0, 0, s, s);
    const cell = 32;
    for (let y = 0; y < s; y += cell) {
      for (let x = 0; x < s; x += cell) {
        const cx = x + cell / 2;
        const cy = y + cell / 2;
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + Math.PI / 4;
          ctx.save();
          ctx.translate(cx + Math.cos(a) * 7.5, cy + Math.sin(a) * 7.5);
          ctx.rotate(a);
          ctx.fillStyle = '#c8955a';
          ctx.beginPath();
          ctx.ellipse(0, 0, 7, 4.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#5a3520';
          ctx.beginPath();
          ctx.ellipse(0, 0, 2.2, 1.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#e3c08d';
        ctx.beginPath();
        ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return toTexture(canvas);
  });
}

// Gradasi radial putih → transparan untuk pendar lentera, percikan, dan kunang-kunang.
export function glowTexture() {
  return cached('glow', () => {
    const s = 128;
    const canvas = makeCanvas(s);
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.2, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    const texture = toTexture(canvas);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    return texture;
  });
}

// Papan catur UV untuk Mode Edukasi (edu/UvChecker.js). 8 × 8 kotak bernama A1–H8: huruf = kolom (u, kiri → kanan),
// angka = baris (v, bawah → atas, karena flipY membalik baris canvas). Merah bertambah searah u dan hijau searah v,
// jadi arah, ulangan (repeat), dan regangan pemetaan UV terbaca langsung di permukaan objek.
export function uvCheckerTexture() {
  return cached('uvChecker', () => {
    const s = 512;
    const n = 8;
    const cell = s / n;
    const canvas = makeCanvas(s);
    const ctx = canvas.getContext('2d');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(cell * 0.36)}px sans-serif`;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const u = (i + 0.5) / n;
        const v = 1 - (j + 0.5) / n; // baris canvas paling atas = v terbesar
        const k = (i + j) % 2 === 0 ? 1 : 0.62;
        ctx.fillStyle = rgb((50 + 190 * u) * k, (50 + 190 * v) * k, 150 * k);
        ctx.fillRect(i * cell, j * cell, cell, cell);
        ctx.fillStyle = k === 1 ? '#10151f' : '#f8fafc';
        ctx.fillText(`${'ABCDEFGH'[i]}${n - j}`, (i + 0.5) * cell, (j + 0.5) * cell);
      }
    }
    ctx.strokeStyle = 'rgba(8, 12, 20, 0.85)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, s - 3, s - 3); // tepi tekstur: sambungan ulangan terlihat sebagai garis gelap
    return toTexture(canvas);
  });
}
