// Vertex shader laut (bonus Shader Programming).
// Permukaan digeser naik-turun oleh jumlah 4 gelombang sinus berarah:
//   h(x, z, t) = Σ A_i · sin(k_i (D_i · p) − ω_i t),   ω_i = √(g · k_i)  (dispersi air dalam)
// Rumus yang sama dihitung di CPU (Water.waveHeight) untuk perahu dan kelapa.

uniform float uTime;
uniform float uWaveScale;
uniform vec4 uWaves[4];        // (arah x, arah z, amplitudo A, bilangan gelombang k = 2π/L)
uniform sampler2D uHeightTex;  // ketinggian dasar laut dari Terrain
uniform vec4 uHeightInfo;      // (setengah ukuran, ukuran sel, jumlah vertex per sisi, -)
uniform vec2 uHeightRange;     // (tinggi minimum, rentang) untuk mendekode tekstur 8-bit

varying vec3 vWorldPos;

#include <fog_pars_vertex>

float seabed(vec2 xz) {
  vec2 uv = ((xz + uHeightInfo.x) / uHeightInfo.y + 0.5) / uHeightInfo.z;
  return texture2D(uHeightTex, uv).r * uHeightRange.y + uHeightRange.x;
}

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);

  // Gelombang mengecil di perairan dangkal supaya tidak menembus pantai.
  float depth = max(-seabed(worldPos.xz), 0.0);
  float atten = smoothstep(0.0, 2.5, depth);

  float h = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 w = uWaves[i];
    float omega = sqrt(9.81 * w.w);
    h += w.z * sin(w.w * dot(w.xy, worldPos.xz) - omega * uTime);
  }
  worldPos.y += h * uWaveScale * atten;

  vWorldPos = worldPos.xyz;
  vec4 mvPosition = viewMatrix * worldPos;
  gl_Position = projectionMatrix * mvPosition; // MVP: Projection · View · Model · posisi
  #include <fog_vertex>
}
