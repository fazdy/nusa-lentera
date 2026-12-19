// Ikon SVG sederhana untuk HUD dan bantuan. Digambar sendiri (tanpa berkas atau font ikon), jadi bentuknya
// sama di semua sistem operasi. Warna mengikuti teks di sekitarnya (currentColor) kecuali ikon peta.

const svg = (body) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;

const ray = (angle, r0, r1) => {
  const a = (angle * Math.PI) / 180;
  const p = (r) => `${(12 + Math.cos(a) * r).toFixed(1)} ${(12 - Math.sin(a) * r).toFixed(1)}`;
  return `M${p(r0)}L${p(r1)}`;
};
const rays = (angles, r0, r1) =>
  `<path d="${angles.map((a) => ray(a, r0, r1)).join('')}" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`;

export const ICONS = {
  // Matahari penuh: Pagi, Siang, Sore
  matahari: svg(`<circle cx="12" cy="12" r="4.8" fill="currentColor"/>${rays([0, 45, 90, 135, 180, 225, 270, 315], 7.6, 10.4)}`),
  // Matahari di cakrawala: Fajar dan Senja
  cakrawala: svg(
    `<g transform="translate(0 4)"><path d="M6 12a6 6 0 0 1 12 0z" fill="currentColor"/>${rays([25, 57, 90, 123, 155], 8.6, 11.2)}</g>` +
      '<path d="M2.5 19.4h19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ),
  // Bulan sabit: Malam
  bulan: svg('<path d="M20.2 14.6A8.6 8.6 0 1 1 9.6 3.8a7 7 0 0 0 10.6 10.8z" fill="currentColor"/>'),
  jeda: svg('<path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>'),

  // Ikon minimap dan sorotan, untuk keterangan di bantuan. Warna dan bentuknya sama dengan ui/Minimap.js.
  penjaga: svg('<path d="M12 2.6 19 20.4 12 16.4 5 20.4z" fill="#ff8a1f" stroke="#1b2433" stroke-width="1.8" stroke-linejoin="round"/>'),
  pandang: svg('<path d="M12 21 2.8 7.6a15.6 15.6 0 0 1 18.4 0z" fill="#ffffff" fill-opacity="0.5"/>'),
  menyala: svg('<circle cx="12" cy="12" r="6.5" fill="#ffc23d" stroke="#1b2433" stroke-width="2.6"/>'),
  padam: svg('<circle cx="12" cy="12" r="6.5" fill="#c4ccd9" stroke="#1b2433" stroke-width="2.6"/>'),
  cincin: svg('<ellipse cx="12" cy="13" rx="9.4" ry="5" fill="none" stroke="#ffc23d" stroke-width="2.6"/>'),
  sumbu: svg(
    '<g fill="none" stroke-width="2.4" stroke-linecap="round"><path d="M9 15 20.5 15" stroke="#f87171"/><path d="M9 15V3.5" stroke="#4ade80"/><path d="M9 15 3 21" stroke="#60a5fa"/></g>',
  ),
};

// Fase hari (DayNight.phase) → ikon.
export const PHASE_ICON = {
  Fajar: ICONS.cakrawala,
  Pagi: ICONS.matahari,
  Siang: ICONS.matahari,
  Sore: ICONS.matahari,
  Senja: ICONS.cakrawala,
  Malam: ICONS.bulan,
};
