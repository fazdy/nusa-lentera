// Titik masuk aplikasi Nusa Lentera.
//
// Layar pembuka sudah tampil dari index.html. App (beserta three.js) diimpor secara dinamis, jadi layar
// pembuka tidak menunggu unduhan ±800 kB dan kegagalan memuat bisa ditampilkan sebagai pesan.
import { StartScreen } from './ui/StartScreen.js';

const startScreen = new StartScreen();

async function boot() {
  const { App } = await import('./App.js');
  const app = new App(document.getElementById('app'), startScreen);
  // Disimpan di window agar mudah diperiksa lewat console saat debugging.
  window.nusaLentera = app;
  await app.load((fraction, label) => startScreen.setProgress(fraction, label));
  startScreen.ready({ onStart: () => app.start(), onHelp: () => app.help.show() });
}

boot().catch((error) => startScreen.fail(error));
