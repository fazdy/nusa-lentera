import * as THREE from 'three';
import {
  woodTexture,
  roofTileTexture,
  bambooWeaveTexture,
  stoneTexture,
  lighthouseStripeTexture,
  sailTexture,
} from './Textures.js';

// Material bersama. Dibuat sekali (cache) dan dipakai ulang oleh semua objek,
// sehingga jumlah program shader dan pergantian state GPU tetap sedikit.
// Variasi jenis material sesuai Tahap 4:
//   Standard (PBR: roughness/metalness), Phong (shininess), Lambert (difus saja),
//   Basic (tanpa cahaya, untuk api), dan ShaderMaterial (laut, langit, gong).

const cache = new Map();

function cached(key, build) {
  if (!cache.has(key)) {
    const material = build();
    material.userData.shared = true; // dipakai bersama, tidak dibuang saat Pulau Baru
    cache.set(key, material);
  }
  return cache.get(key);
}

export const Materials = {
  // Kayu terang untuk tiang, rangka, dan kincir.
  wood: () =>
    cached('wood', () => new THREE.MeshStandardMaterial({ name: 'Kayu', map: woodTexture(), roughness: 0.82 })),

  // Kayu gelap (pintu, kusen): tekstur sama, diberi warna pengali lebih gelap.
  darkWood: () =>
    cached(
      'darkWood',
      () => new THREE.MeshStandardMaterial({ name: 'KayuGelap', map: woodTexture(), color: 0x6e4b33, roughness: 0.75 }),
    ),

  // Dinding anyaman bambu (gedek).
  wall: () =>
    cached('wall', () => new THREE.MeshStandardMaterial({ name: 'Gedek', map: bambooWeaveTexture(), roughness: 0.92 })),

  // Genteng; DoubleSide agar sisi bawah atap tampak dari teras.
  roof: () =>
    cached(
      'roof',
      () =>
        new THREE.MeshStandardMaterial({
          name: 'Genteng',
          map: roofTileTexture(),
          roughness: 0.7,
          side: THREE.DoubleSide,
        }),
    ),

  stone: () =>
    cached('stone', () => new THREE.MeshStandardMaterial({ name: 'Batu', map: stoneTexture(), roughness: 0.95 })),

  // Jendela: gelap di siang hari, menyala jingga saat malam (emissiveIntensity diatur DayNight).
  window: () =>
    cached(
      'window',
      () =>
        new THREE.MeshStandardMaterial({
          name: 'Jendela',
          color: 0x2a2018,
          emissive: 0xffa94d,
          emissiveIntensity: 0,
          roughness: 0.4,
        }),
    ),

  lighthouse: () =>
    cached(
      'lighthouse',
      () => new THREE.MeshStandardMaterial({ name: 'BelangMercusuar', map: lighthouseStripeTexture(), roughness: 0.55 }),
    ),

  // Logam bercat merah (atap mercusuar): metalness tinggi → kilau logam.
  redMetal: () =>
    cached(
      'redMetal',
      () => new THREE.MeshStandardMaterial({ name: 'LogamMerah', color: 0x8f2420, roughness: 0.35, metalness: 0.7 }),
    ),

  // Logam gelap untuk pagar dan rangka.
  darkMetal: () =>
    cached(
      'darkMetal',
      () => new THREE.MeshStandardMaterial({ name: 'LogamGelap', color: 0x2f3438, roughness: 0.45, metalness: 0.8 }),
    ),

  // Kaca ruang lampu mercusuar: transparan.
  glass: () =>
    cached(
      'glass',
      () =>
        new THREE.MeshStandardMaterial({
          name: 'Kaca',
          color: 0xcfeaff,
          roughness: 0.05,
          metalness: 0.1,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
        }),
    ),

  // Kain layar dan bilah kincir: Lambert (difus saja, kain tidak berkilau).
  cloth: () =>
    cached(
      'cloth',
      () => new THREE.MeshLambertMaterial({ name: 'KainLayar', map: sailTexture(), side: THREE.DoubleSide }),
    ),

  // Bambu mengilap: Phong dengan shininess sedang, warna dari atribut vertex.
  bamboo: () =>
    cached(
      'bamboo',
      () =>
        new THREE.MeshPhongMaterial({
          name: 'Bambu',
          vertexColors: true,
          shininess: 40,
          specular: 0x443322,
        }),
    ),

  // Bagian berwarna polos yang digabung (perahu, karakter): warna dari atribut vertex.
  painted: () =>
    cached(
      'painted',
      () => new THREE.MeshStandardMaterial({ name: 'Cat', vertexColors: true, roughness: 0.7 }),
    ),

  // Sama seperti painted tetapi dua sisi (lambung perahu yang terbuka).
  paintedDouble: () =>
    cached(
      'paintedDouble',
      () =>
        new THREE.MeshStandardMaterial({ name: 'CatDuaSisi', vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }),
    ),

  // Api: MeshBasicMaterial tidak dipengaruhi cahaya; toneMapped false agar tetap terang.
  flame: () =>
    cached(
      'flame',
      () => new THREE.MeshBasicMaterial({ name: 'Api', color: 0xffb347, toneMapped: false }),
    ),
};
