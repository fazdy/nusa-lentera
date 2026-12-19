import { uvCheckerTexture } from '../utils/Textures.js';

// Tampilan tekstur UV: peta warna (map) setiap material diganti papan catur bernomor A1–H8.
//
// Tekstur dipetakan ke permukaan lewat koordinat UV per vertex. Fragment shader mengambil warna di
// uv′ = T·uv, dengan T = matriks transformasi tekstur (repeat, offset, rotasi). Dengan papan catur, cara
// pemetaan itu terlihat langsung: kotak yang meregang berarti UV meregang, dan kotak yang berulang
// menunjukkan RepeatWrapping (belang mercusuar diulang 5 kali ke atas).
//
// Setiap tekstur asli mendapat salinan papan catur dengan repeat, offset, rotasi, dan wrapping yang sama.
// Salinan berbagi gambar yang sama (Texture.source), jadi gambarnya hanya diunggah sekali ke GPU.
// Material yang sudah punya map tetap punya map, jadi shader tidak perlu dikompilasi ulang. Material tanpa
// map (warna vertex, ShaderMaterial laut dan langit) tidak diubah.

export class UvChecker {
  constructor() {
    this.base = uvCheckerTexture();
    this.originals = new Map(); // material → map aslinya
    this.copies = new Map(); // tekstur asli → salinan papan catur
  }

  copyFor(texture) {
    let copy = this.copies.get(texture);
    if (!copy) {
      copy = this.base.clone();
      copy.repeat.copy(texture.repeat);
      copy.offset.copy(texture.offset);
      copy.center.copy(texture.center);
      copy.rotation = texture.rotation;
      copy.wrapS = texture.wrapS;
      copy.wrapT = texture.wrapT;
      copy.channel = texture.channel;
      copy.matrixAutoUpdate = texture.matrixAutoUpdate;
      if (!texture.matrixAutoUpdate) copy.matrix.copy(texture.matrix);
      this.copies.set(texture, copy);
    }
    return copy;
  }

  // Memasang papan catur pada semua mesh di root kecuali yang ada di skip (Set objek).
  apply(root, skip) {
    const visit = (object) => {
      if (skip.has(object)) return;
      if (object.isMesh) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (!material.map || material.isShaderMaterial || this.originals.has(material)) continue;
          this.originals.set(material, material.map);
          material.map = this.copyFor(material.map);
        }
      }
      for (const child of object.children) visit(child);
    };
    visit(root);
  }

  // Mengembalikan semua tekstur asli dan membuang salinan papan catur.
  restore() {
    for (const [material, map] of this.originals) material.map = map;
    this.originals.clear();
    for (const copy of this.copies.values()) copy.dispose();
    this.copies.clear();
  }
}
