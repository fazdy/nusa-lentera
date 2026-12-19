// Potongan GLSL bersama: cahaya lentera dan obor yang dihamburkan butir air (dipakai hujan dan cipratannya).
// Didaftarkan sebagai ShaderChunk "nusa_local_light" di fx/Rain.js, lalu disisipkan dengan #include.
uniform vec3 uLightPos[LOCAL_LIGHTS];
uniform vec3 uLightColor[LOCAL_LIGHTS]; // warna × intensitas

vec3 localLight(vec3 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < LOCAL_LIGHTS; i++) {
    vec3 d = uLightPos[i] - p;
    sum += uLightColor[i] / (0.6 + dot(d, d)); // melemah sebanding 1/d²
  }
  return sum * 0.3;
}
