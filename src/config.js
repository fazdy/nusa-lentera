// Konstanta global Nusa Lentera.
// Semua angka "ajaib" dikumpulkan di sini agar mudah disetel dan dijelaskan.
// Satuan panjang: meter. Satuan waktu: detik. Sudut: radian, kecuali disebut lain.

export const CONFIG = {
  // Seed bawaan pembangkit pulau prosedural. Seed sama → pulau sama.
  seed: 2026,

  render: {
    maxPixelRatio: 1.5, // layar Retina 2.0 terlalu berat untuk Iris Plus 645
    minPixelRatio: 0.75, // batas bawah penurunan resolusi otomatis
    exposure: 1.0, // eksposur tone mapping ACES
    shadowMapSize: 2048, // 1024 hanya menambah ±2 FPS di 1440×820, tetapi tepi bayangan dua kali lebih kasar
  },

  // Resolusi otomatis (core/AutoResolution.js): pixel ratio turun bila FPS rendah, naik lagi bila longgar.
  autoResolution: {
    window: 2, // s, FPS dirata-ratakan per jendela ini
    lowFps: 30, // dua jendela berturut-turut di bawah ini → pixel ratio turun satu langkah
    highFps: 55, // di atas ini (dekat batas 60 Hz layar) resolusi boleh naik lagi
    step: 0.25, // langkah pixel ratio
    minGain: 0.1, // penurunan yang menambah FPS kurang dari 10 % dibatalkan (bebannya bukan jumlah piksel)
    raiseAfter: 20, // s, lama FPS harus tinggi sebelum resolusi naik
    failWindow: 30, // s, turun lagi dalam selang ini setelah naik = kenaikan gagal → tunggu dua kali lebih lama
    maxRaiseWait: 320, // s, batas waktu tunggu kenaikan
    settle: 3, // s, jeda setelah perubahan resolusi sebelum mulai mengukur lagi
    stall: 0.25, // s, frame selama ini (Pulau Baru, tab disembunyikan) tidak ikut dirata-ratakan
  },

  // Mode Hemat (panel Performa): pilihan untuk laptop yang panas atau baterai yang hampir habis.
  saver: {
    pixelRatio: 1, // batas pixel ratio selama Mode Hemat
    rainDensity: 0.5, // bagian tetes dan cipratan hujan yang tetap digambar
  },

  camera: {
    fov: 55, // sudut pandang vertikal (derajat)
    near: 0.1, // bidang potong dekat
    far: 1000, // bidang potong jauh
    openingTour: true, // aplikasi dibuka dengan satu putaran Mode Tur, lalu masuk Mode Jelajah
  },

  particles: {
    rain: 8000, // tetes hujan (instance, posisi dihitung di vertex shader)
    rainSplashes: 900, // cipratan hujan di tanah (titik, dihitung di vertex shader)
    fireflies: 200, // kunang-kunang (titik, gerak dan kedipnya dihitung di vertex shader)
  },

  loop: {
    maxDt: 0.05, // dt dibatasi 50 ms supaya simulasi tidak melompat saat frame tersendat
  },

  time: {
    startHour: 16, // jam saat aplikasi dibuka (sore, ±2,5 menit sebelum malam)
    speed: 1, // jam permainan per menit nyata: 1 → satu hari penuh dalam 24 menit
  },
};
