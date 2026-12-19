// Layer three.js: setiap objek membawa bitmask layer, dan kamera hanya menggambar objek yang
// layer-nya beririsan dengan layer kamera (object.layers.test(camera.layers)).
//
//   WORLD (0)     → dilihat kamera utama dan kamera minimap: medan, laut, rumah, mercusuar, vegetasi, lampu
//   MAP_ICON (1)  → hanya kamera minimap: penanda Penjaga, kerucut pandang kamera, titik lentera
//   MAIN_ONLY (2) → hanya kamera utama: langit, awan, burung, karakter, lentera, gong, kerucut sorot
//
// Lampu sengaja dibiarkan di WORLD supaya kedua kamera melihat lampu yang sama. Bila jumlah lampu
// berbeda antarkamera, setiap material berganti program shader dua kali per frame.
// Catatan Raycaster (Tahap 8): raycaster.layers perlu mengaktifkan MAIN_ONLY agar lentera, gong,
// dan karakter tetap bisa diklik.

export const LAYERS = {
  WORLD: 0,
  MAP_ICON: 1,
  MAIN_ONLY: 2,
};

function setDeep(object, layer) {
  object.traverse((o) => {
    if (o.isMesh || o.isPoints || o.isLine || o.isSprite) o.layers.set(layer);
  });
  return object;
}

// Objek hanya tampil di kamera utama (tidak digambar ulang di minimap).
export function mainOnly(object) {
  return setDeep(object, LAYERS.MAIN_ONLY);
}

// Objek hanya tampil di minimap.
export function mapOnly(object) {
  return setDeep(object, LAYERS.MAP_ICON);
}
