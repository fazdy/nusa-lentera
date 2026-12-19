import { defineConfig } from 'vite';

// Konfigurasi Vite untuk Nusa Lentera.
export default defineConfig({
  // Path relatif supaya hasil build tetap jalan di subfolder GitHub Pages
  // (https://<username>.github.io/<nama-repo>/) maupun dibuka lewat `npm run preview`.
  base: './',
  server: {
    port: 5173,
    strictPort: true, // gagal jelas bila port 5173 dipakai, bukan pindah port diam-diam
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
  build: {
    // Three.js berukuran sekitar 700 kB setelah diperkecil, jadi batas peringatan dinaikkan.
    chunkSizeWarningLimit: 1500,
  },
});
