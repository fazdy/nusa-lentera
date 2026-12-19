// Vertex shader kunang-kunang. Atribut position berisi tempat tinggalnya (dekat semak, pohon, atau jalan);
// gerak, kedip, dan sikap menghindar dari Penjaga dihitung di sini dari waktu.

attribute vec4 aSeed;  // xyz: fase gerak per sumbu (0..1), w: jari-jari jelajah (m)
attribute vec2 aBlink; // x: laju kedip (kali per detik), y: fase kedip

uniform float uTime;
uniform float uAmount;     // 0 = tidak terlihat (siang atau hujan), 1 = penuh
uniform float uScale;      // piksel per meter pada jarak 1 m
uniform float uFogDensity;
uniform vec3 uKeeper;      // posisi dada Penjaga

varying float vGlow;

void main() {
  // Lintasan Lissajous: jumlah dua sinus per sumbu dengan frekuensi berbeda, sehingga pola geraknya
  // tidak terlihat berulang.
  vec3 ph = aSeed.xyz * 6.2832;
  vec3 wander = vec3(
    sin(uTime * 0.41 + ph.x) + 0.5 * sin(uTime * 0.97 + ph.y),
    0.5 * sin(uTime * 0.53 + ph.z) + 0.25 * sin(uTime * 1.31 + ph.x),
    cos(uTime * 0.37 + ph.y) + 0.5 * sin(uTime * 1.07 + ph.z)
  );
  vec3 p = position + wander * aSeed.w;

  // Menyingkir ke samping dan ke atas saat Penjaga mendekat.
  vec3 away = p - uKeeper;
  float near = 1.0 - smoothstep(0.5, 3.2, length(away));
  away.y = 0.5 * abs(away.y) + 0.4;
  p += normalize(away) * 1.5 * near;

  // Kedip: menyala cepat, padam perlahan, lalu gelap sampai siklus berikutnya.
  float c = fract(uTime * aBlink.x + aBlink.y);
  float flash = smoothstep(0.0, 0.1, c) * (1.0 - smoothstep(0.2, 0.65, c));

  vec4 mv = viewMatrix * vec4(p, 1.0);
  float dist = max(-mv.z, 0.1);
  float fog = uFogDensity * dist;
  vGlow = uAmount * (0.1 + 0.9 * flash) * exp(-fog * fog);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(0.46 * (0.55 + 0.45 * flash) * uScale / dist, 3.0, 72.0);
  if (vGlow < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
