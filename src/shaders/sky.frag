// Fragment shader langit: gradasi horizon–zenit, pendar dan piringan matahari,
// bulan, bintang prosedural yang berkelip, serta lapisan awan mendung saat hujan.
// Material ini tidak memakai tone mapping supaya warna horizon tampil persis
// sama dengan warna kabut (FogExp2), sehingga laut menyatu mulus dengan langit.

uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uGlow;      // kekuatan pendar matahari
uniform float uSunVisible;
uniform vec3 uMoonDir;
uniform float uMoonVisible;
uniform float uStars;   // 0 = siang, 1 = malam penuh bintang
uniform float uTime;
uniform float uOvercast;     // 0 = cerah, 1 = tertutup awan hujan
uniform sampler2D uNoiseTex; // noise prosedural yang sama dengan laut (kanal B)
uniform vec2 uCloudShift;

varying vec3 vDir;

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;

  // Gradasi: pangkat < 1 membuat pita warna horizon lebih lebar.
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.45));

  // Pendar matahari (hamburan sederhana) dan piringannya.
  float sunCos = dot(d, uSunDir);
  float glow = pow(max(sunCos, 0.0), 6.0) * 0.28 + pow(max(sunCos, 0.0), 64.0) * 0.5;
  col += uSunColor * glow * uGlow * (1.0 - 0.5 * clamp(h, 0.0, 1.0));
  float sunDisc = smoothstep(0.99935, 0.9997, sunCos);
  col += uSunColor * sunDisc * 3.0 * uSunVisible;

  // Bulan: piringan pucat dengan pendar tipis.
  float moonCos = dot(d, uMoonDir);
  float moonDisc = smoothstep(0.99925, 0.9996, moonCos);
  col = mix(col, vec3(0.92, 0.94, 1.0), moonDisc * uMoonVisible);
  col += vec3(0.35, 0.45, 0.7) * pow(max(moonCos, 0.0), 48.0) * 0.25 * uMoonVisible;

  // Bintang: arah langit dibagi sel 3D; sebagian kecil sel berisi satu bintang.
  if (uStars > 0.001 && h > 0.0) {
    vec3 p = d * 130.0;
    vec3 cell = floor(p);
    float rnd = hash13(cell);
    vec3 offset = (hash33(cell) - 0.5) * 0.6;
    float dist = length(fract(p) - 0.5 - offset);
    float star = smoothstep(0.14, 0.0, dist) * step(0.972, rnd);
    float twinkle = 0.55 + 0.45 * sin(uTime * (1.5 + rnd * 4.0) + rnd * 60.0);
    float brightness = (0.5 + 0.5 * fract(rnd * 17.0)) * twinkle;
    col += vec3(star * brightness * uStars * smoothstep(0.0, 0.2, h) * (1.0 - moonDisc));
  }

  // Mendung: langit-langit awan yang datar dan luas. Arah pandang diproyeksikan ke bidang itu (d.xz / d.y),
  // jadi pola awan makin rapat ke cakrawala. Dua lapis noise digeser dengan laju berbeda.
  if (uOvercast > 0.001 && h > 0.0) {
    vec2 uv = d.xz / (h + 0.18) * 0.2;
    float n = 0.65 * texture2D(uNoiseTex, uv + uCloudShift).b + 0.35 * texture2D(uNoiseTex, uv * 2.7 + uCloudShift * 1.7).b;
    vec3 cover = uHorizon * mix(0.6, 1.15, smoothstep(0.25, 0.75, n));
    col = mix(col, cover, uOvercast * smoothstep(0.0, 0.22, h));
  }

  // Di bawah cakrawala: warna horizon (sama dengan kabut).
  col = mix(col, uHorizon, 1.0 - smoothstep(-0.02, 0.0, h));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
