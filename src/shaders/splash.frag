// Fragment shader cipratan: cincin tipis di tanah dan lima percik kecil yang terlempar lalu jatuh (parabola).

varying float vLife; // 0 = tetes baru pecah, 1 = percik sudah jatuh
varying float vAlpha;
varying float vSeed;
varying vec3 vColor;

void main() {
  vec2 p = vec2(gl_PointCoord.x * 2.0 - 1.0, 1.0 - gl_PointCoord.y); // x: −1..1, y: 0 di tanah, 1 di atas

  // Cincin air yang melebar, dipipihkan karena dilihat dari samping.
  float ring = length((p - vec2(0.0, 0.09)) * vec2(1.0, 4.5));
  float a = 0.55 * smoothstep(0.16, 0.0, abs(ring - 0.15 - 0.6 * vLife)) * (1.0 - vLife);

  for (int i = 0; i < 5; i++) {
    vec2 rnd = fract(sin(vec2(vSeed, vSeed + 3.7) + float(i) * vec2(12.9, 78.2)) * 43758.5453);
    float s = (float(i) - 2.0) * 0.4 + (rnd.x - 0.5) * 0.35;                       // arah percik
    vec2 c = vec2(s * (0.25 + 0.9 * vLife), (0.35 + 0.6 * rnd.y) * 4.0 * vLife * (1.0 - vLife) + 0.06);
    a += smoothstep(0.1, 0.02, length((p - c) * vec2(1.0, 0.75)));                 // percik sedikit memanjang
  }
  a = min(a, 1.0) * vAlpha * (1.0 - vLife * vLife);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
