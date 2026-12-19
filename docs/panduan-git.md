# Panduan Git, GitHub, dan GitHub Pages

Panduan ini berisi perintah yang Anda jalankan sendiri (keputusan K8) untuk mengunggah Nusa Lentera ke GitHub dan,
bila mau, menerbitkannya sebagai situs di GitHub Pages. Semua perintah dijalankan di Terminal dari folder proyek.

Ganti `USERNAME` dengan nama pengguna GitHub Anda. Nama repositori yang dipakai di contoh: `nusa-lentera`.

## 1. Sebelum mulai

1. Pastikan Git terpasang. Di MacBook ini sudah ada Git 2.48.1.

   ```bash
   git --version
   ```

2. Atur identitas penulis commit. Cukup sekali per komputer. Email harus sama dengan email akun GitHub, atau pakai
   alamat `…@users.noreply.github.com` dari GitHub › Settings › Emails bila email Anda tidak ingin tampil di riwayat
   commit.

   ```bash
   git config --global user.name "Faizal Aldy Armiriawan"
   ```

   ```bash
   git config --global user.email "EMAIL_ANDA"
   ```

3. Periksa identitas di program: `index.html` (baris `<p class="start-author">`) dan `package.json` (`author`) sudah
   berisi "Faizal Aldy Armiriawan" dan NRP 5025231266. README dan LICENSE juga memakai nama itu.

4. Pastikan program masih bisa di-build:

   ```bash
   npm run build
   ```

## 2. Membuat repositori di GitHub

1. Buka <https://github.com/new>.
2. Repository name: `nusa-lentera`. Description boleh diisi "Eksplorasi desa pesisir Nusantara 3D interaktif
   (Final Project Grafika Komputer)".
3. Pilih **Public**. GitHub Pages gratis hanya untuk repositori publik.
4. **Jangan** centang "Add a README file", ".gitignore", atau "license". Ketiganya sudah ada di proyek, dan
   repositori yang tidak kosong membuat push pertama ditolak.
5. Klik **Create repository**.

## 3. Commit dan push pertama

Masuk ke folder proyek:

```bash
cd ~/Documents/Grafkom/FP-Nusa-Lentera
```

Buat repositori Git lokal dengan cabang utama bernama `main`:

```bash
git init -b main
```

Tandai semua berkas. `.gitignore` sudah mengecualikan `node_modules/`, `dist/`, `.DS_Store`, log, dan rekaman video:

```bash
git add .
```

Periksa daftar berkas yang akan di-commit:

```bash
git status
```

Yang seharusnya muncul: `.github/`, `.gitignore`, `LICENSE`, `PANDUAN-KODE.md`, `README.md`, `docs/`, `index.html`,
`package-lock.json`, `package.json`, `public/`, `src/`, dan `vite.config.js`. Bila `node_modules` atau `dist` ikut
muncul, jangan lanjut; periksa `.gitignore` dulu. Ukuran total yang diunggah ±5,6 MB (sebagian besar screenshot).

Buat commit:

```bash
git commit -m "Nusa Lentera: Final Project Grafika Komputer"
```

Hubungkan dengan repositori GitHub, lalu kirim:

```bash
git remote add origin https://github.com/USERNAME/nusa-lentera.git
```

```bash
git push -u origin main
```

Saat diminta login: GitHub tidak menerima kata sandi akun di Terminal. Pilih salah satu:

- **GitHub CLI** (paling mudah): pasang dari <https://cli.github.com/>, jalankan `gh auth login`, pilih HTTPS, lalu
  ulangi `git push -u origin main`.
- **Personal access token**: buat di GitHub › Settings › Developer settings › Personal access tokens, beri akses
  `repo`, lalu tempelkan token itu saat Terminal meminta password. macOS menyimpannya di Keychain.

Setelah push berhasil, buka `https://github.com/USERNAME/nusa-lentera`. README dan gambar pulau tampil di halaman depan.

### Bila ingin riwayat commit per bagian

Sebagian dosen melihat riwayat commit. Sebagai ganti satu commit besar di atas, Anda bisa membuat beberapa commit
berurutan. Jalankan pasangan perintah ini satu per satu setelah `git init -b main`, lalu lanjutkan dengan
`git remote add` dan `git push` seperti di atas.

```bash
git add .gitignore package.json package-lock.json vite.config.js index.html public src/main.js src/config.js src/App.js src/core && git commit -m "Kerangka proyek, renderer, loop, dan kamera"
```

```bash
git add src/world src/shaders src/utils && git commit -m "Pulau prosedural, laut, langit, siklus siang-malam, dan shader"
```

```bash
git add src/objects src/physics src/fx && git commit -m "Objek desa, karakter, fisika, dan partikel"
```

```bash
git add src/interaction src/edu src/ui && git commit -m "Interaksi, Mode Edukasi, dan antarmuka"
```

```bash
git add README.md PANDUAN-KODE.md LICENSE docs .github && git commit -m "Dokumentasi, hasil uji, dan penerbitan GitHub Pages"
```

Terakhir, pastikan tidak ada yang tertinggal (`git status` harus menulis "nothing to commit, working tree clean").

## 4. Menerbitkan di GitHub Pages

Workflow `.github/workflows/deploy-pages.yml` sudah disiapkan. Isinya: memasang Node.js 22, `npm ci`,
`npm run build`, lalu menerbitkan folder `dist`. `vite.config.js` memakai `base: './'`, jadi situs berjalan di
subfolder `/nusa-lentera/` tanpa perubahan.

1. Di repositori GitHub, buka **Settings › Pages**.
2. Pada **Build and deployment › Source**, pilih **GitHub Actions**.
3. Buka tab **Actions**. Workflow "Terbitkan ke GitHub Pages" berjalan otomatis setiap push ke `main`. Push pertama
   mungkin gagal di langkah "Siapkan GitHub Pages" karena Pages belum diaktifkan saat itu. Setelah langkah 2, buka
   run yang gagal lalu klik **Re-run all jobs**, atau pilih workflow itu dan klik **Run workflow**.
4. Tunggu sampai kedua job (build dan deploy) hijau, ±1–2 menit.
5. Situs tersedia di `https://USERNAME.github.io/nusa-lentera/`. Alamatnya juga tampil di Settings › Pages dan di
   ringkasan run.

Setelah situs jalan, tambahkan tautannya di README, misalnya di bawah kalimat "Dibangun dengan three.js …":

```markdown
**Coba langsung:** <https://USERNAME.github.io/nusa-lentera/>
```

Lalu commit dan push perubahan itu (bagian 5).

Catatan: versi actions di workflow (`checkout@v5`, `setup-node@v5`, `configure-pages@v5`,
`upload-pages-artifact@v4`, `deploy-pages@v4`) adalah versi yang dipakai dokumentasi GitHub. Bila GitHub
menampilkan peringatan versi usang, naikkan angka versinya sesuai halaman rilis setiap action.

## 5. Memperbarui setelah ada perubahan

```bash
git status
```

```bash
git add .
```

```bash
git commit -m "Jelaskan perubahan secara singkat"
```

```bash
git push
```

Setiap push ke `main` membangun dan menerbitkan ulang situs secara otomatis.

## 6. Berkas yang tidak masuk repositori

| Berkas | Alasan | Tempatnya |
|---|---|---|
| `node_modules/` | Dibuat ulang dengan `npm install` | Lokal |
| `dist/` | Hasil build; dibuat ulang oleh workflow | Lokal dan GitHub Pages |
| Video demo (`.mp4`, `.mov`, `.webm`) | Ukurannya besar | YouTube atau Google Drive; tautannya bisa ditambahkan di README |
| PPT presentasi | Boleh dimasukkan ke `docs/` bila ingin ikut dikumpulkan | Sesuai ketentuan pengumpulan |

## 7. Masalah yang mungkin muncul

| Gejala | Penyebab dan solusi |
|---|---|
| `! [rejected] main -> main (fetch first)` | Repositori GitHub sudah berisi berkas (misalnya README dibuat dari web). Jalankan `git pull --rebase origin main`, selesaikan konflik bila ada, lalu `git push`. |
| `remote origin already exists` | `git remote add` sudah pernah dijalankan. Ganti alamatnya dengan `git remote set-url origin https://github.com/USERNAME/nusa-lentera.git`. |
| `Authentication failed` | Kata sandi akun tidak diterima. Pakai `gh auth login` atau personal access token (bagian 3). |
| Situs Pages 404 | Source belum "GitHub Actions", workflow belum hijau, atau alamatnya kurang garis miring di akhir. Tunggu 1–2 menit setelah deploy. |
| Situs tampil tetapi layar hitam | Buka console browser (Cmd+Option+J). Bila ada pesan WebGL, browser atau GPU tidak mendukung WebGL 2; coba Chrome terbaru. |
| Job build gagal di `npm ci` | `package-lock.json` tidak cocok dengan `package.json`. Jalankan `npm install` di komputer, commit `package-lock.json`, lalu push. |
| `.DS_Store` ikut ter-commit | Sudah dicegah `.gitignore`. Bila terlanjur: `git rm --cached .DS_Store`, lalu commit. |
