// Vertex shader hujan (bonus Shader Programming dan Particle System).
//
// Satu tetes = satu instance berupa segi empat tipis (4 vertex). Posisinya tidak disimpan di CPU, melainkan
// dihitung di sini dari benih acak dan perpindahan sejak hujan mulai:
//   p = benih · kotak + perpindahan(t)
// lalu dibungkus (mod) ke dalam kotak di depan kamera. Tetes yang keluar dari satu sisi kotak muncul lagi di
// sisi seberang. Posisi tetes tetap terhadap dunia, jadi hujan tidak ikut terseret saat kamera bergerak.
//
// Panjang goresan mengikuti rumus motion blur: panjang = kecepatan × lama bukaan rana (uExposure).

attribute vec4 aSeed; // xyz: posisi awal 0..1 di dalam kotak, w: variasi ukuran tetes

uniform vec3 uCenter;    // pusat kotak hujan
uniform vec3 uBox;       // ukuran kotak (m)
uniform vec3 uShift;     // perpindahan (m): x dan z terbawa angin, y jatuh (negatif)
uniform vec3 uVelocity;  // kecepatan tetes (m/s)
uniform float uExposure; // lama bukaan rana semu (s)
uniform float uWidth;    // lebar goresan (m)
uniform float uScale;    // piksel per meter pada jarak 1 m
uniform float uOpacity;
uniform vec3 uColor;     // cahaya langit yang dibiaskan tetes

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

#include <nusa_local_light>

void main() {
  float k = 0.8 + 0.4 * aSeed.w; // tetes besar jatuh lebih cepat
  vec3 p = aSeed.xyz * uBox + vec3(uShift.x, uShift.y * k, uShift.z);
  p = uCenter + mod(p - uCenter + 0.5 * uBox, uBox) - 0.5 * uBox;
  vec3 tail = p - vec3(uVelocity.x, uVelocity.y * k, uVelocity.z) * uExposure;

  // Segi empat selalu menghadap kamera: sisi lebarnya tegak lurus goresan dan garis pandang.
  vec3 a = (viewMatrix * vec4(p, 1.0)).xyz;
  vec3 b = (viewMatrix * vec4(tail, 1.0)).xyz;
  vec3 mid = mix(a, b, position.y); // position.y: 0 = kepala tetes, 1 = ekor
  vec3 side = cross(b - a, mid);
  float len = length(side);
  side = len > 1e-5 ? side / len : vec3(1.0, 0.0, 0.0);

  // Goresan yang lebih sempit dari 1,4 piksel ditebalkan tetapi dibuat lebih transparan, supaya hujan di
  // kejauhan tidak berkedip karena aliasing.
  float dist = max(-mid.z, 0.01);
  float px = uWidth * uScale / dist;
  float thin = min(1.0, px / 1.4);
  mid += side * position.x * 0.5 * uWidth / thin;

  // Memudar di tepi kotak (tetes tidak muncul mendadak) dan di depan mata kamera.
  vec3 rel = abs(p - uCenter) / (0.5 * uBox);
  float edge = 1.0 - smoothstep(0.7, 1.0, max(rel.x, max(rel.y, rel.z)));
  vAlpha = uOpacity * thin * edge * smoothstep(0.5, 1.8, dist);
  vColor = uColor + localLight(p);
  vUv = position.xy;

  gl_Position = projectionMatrix * vec4(mid, 1.0);
  if (vAlpha < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // di luar clip space: tidak dirasterisasi
}
