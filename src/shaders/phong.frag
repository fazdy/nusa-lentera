// Fragment shader Phong buatan sendiri, mengikuti rumus Lecture 7:
//   I = ka·ia + Σ ( kd·(L·N)·id + ks·(R·V)^α·is ),   R = 2(L·N)N − L
// ka, kd, ks, dan α (shininess) diatur dari panel "Material Phong".
// α besar (100–200) → kilau kecil dan tajam seperti logam; α kecil (5–10) → kilau lebar seperti plastik.
// Setiap lampu dikirim sebagai intensitas I (warna × intensitas). Difus memakai id = I/π agar
// setara dengan BRDF Lambert pada material three.js lain; spekular memakai is = I.

uniform vec3 uColor;          // reflektansi permukaan (perunggu)
uniform float uKa;
uniform float uKd;
uniform float uKs;
uniform float uShininess;     // α
uniform vec3 uAmbientLight;   // ia
uniform vec3 uSunDir;
uniform vec3 uSunColor;       // id = is untuk matahari
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uPointPos[2];    // dua lentera terdekat
uniform vec3 uPointColor[2];
uniform float uPointRange;

varying vec3 vNormalW;
varying vec3 vPosW;

#include <fog_pars_fragment>

const float INV_PI = 0.3183098861837907; // ShaderMaterial tidak menyertakan chunk <common>

vec3 phongTerm(vec3 N, vec3 V, vec3 L, vec3 I) {
  vec3 id = I * INV_PI;
  vec3 is = I;
  float NdotL = max(dot(N, L), 0.0);
  vec3 R = reflect(-L, N); // R = 2(L·N)N − L
  float RdotV = max(dot(R, V), 0.0);
  float specular = NdotL > 0.0 ? pow(RdotV, uShininess) : 0.0;
  return uKd * NdotL * id * uColor + uKs * specular * is;
}

void main() {
  vec3 N = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 V = normalize(cameraPosition - vPosW);

  vec3 color = uKa * uAmbientLight * uColor; // komponen ambient
  color += phongTerm(N, V, uSunDir, uSunColor);
  color += phongTerm(N, V, uMoonDir, uMoonColor);
  for (int i = 0; i < 2; i++) {
    vec3 toLight = uPointPos[i] - vPosW;
    float d = length(toLight);
    // Peluruhan sama dengan three.js (decay = 2): 1/d² dikali batas jarak yang halus.
    float cutoff = clamp(1.0 - pow(d / uPointRange, 4.0), 0.0, 1.0);
    float attenuation = cutoff * cutoff / max(d * d, 0.01);
    color += phongTerm(N, V, toLight / max(d, 0.0001), uPointColor[i] * attenuation);
  }

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
