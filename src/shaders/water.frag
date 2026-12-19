// Fragment shader laut: normal per piksel, pantulan langit (Fresnel),
// kilau matahari dan bulan (Blinn-Phong), warna dangkal–dalam, buih pantai, riak hujan, dan
// pantulan kembang api.

uniform float uTime;
uniform float uWaveScale;
uniform float uRain;         // derasnya hujan 0..1
uniform vec4 uWaves[4];
uniform sampler2D uHeightTex;
uniform vec4 uHeightInfo;
uniform vec2 uHeightRange;
uniform sampler2D uNoiseTex; // noise prosedural: RG = kemiringan riak, B = pola buih

uniform vec3 uSunDir;
uniform vec3 uSunColor;    // warna × intensitas matahari
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;   // warna × intensitas bulan
uniform vec3 uAmbient;     // cahaya sekitar dari langit
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uFoamColor;
uniform vec3 uBurstPos[2];   // dua ledakan kembang api yang paling terang
uniform vec3 uBurstColor[2]; // warna × terang, hitam = tidak ada

varying vec3 vWorldPos;

#include <fog_pars_fragment>

float seabed(vec2 xz) {
  vec2 uv = ((xz + uHeightInfo.x) / uHeightInfo.y + 0.5) / uHeightInfo.z;
  return texture2D(uHeightTex, uv).r * uHeightRange.y + uHeightRange.x;
}

// Kemiringan riak kecil: dua lapis tekstur noise yang digeser ke arah berbeda
// (teknik "normal map bergerak"). Hanya 2 kali baca tekstur per piksel.
vec2 rippleSlope(vec2 xz) {
  vec2 a = texture2D(uNoiseTex, xz * 0.045 + vec2(0.012, 0.007) * uTime).rg * 2.0 - 1.0;
  vec2 b = texture2D(uNoiseTex, xz * 0.12 + vec2(-0.010, 0.015) * uTime).rg * 2.0 - 1.0;
  return a + 0.6 * b;
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Riak tetes hujan. Permukaan dibagi sel bujur sangkar; di setiap sel satu tetes jatuh berulang di titik acak.
// Cincin riaknya melebar seiring umur tetes sambil melemah. Hasilnya kemiringan tambahan untuk normal.
vec2 rainRipple(vec2 p) {
  vec2 cell = floor(p);
  vec2 rnd = hash22(cell);
  float clock = uTime * (0.8 + 0.5 * rnd.x) + rnd.y * 9.0;
  float life = fract(clock);
  vec2 center = 0.5 + (hash22(cell + mod(floor(clock), 97.0) * 3.7) - 0.5) * 0.36;
  vec2 d = fract(p) - center;
  float r = length(d);
  float ring = r - 0.03 - life * 0.28;
  float wave = sin(ring * 60.0) * exp(-ring * ring * 700.0) * (1.0 - life);
  return d / max(r, 0.001) * wave;
}

vec3 surfaceNormal(vec2 xz, float atten, float detail, float dist) {
  // Turunan analitik gelombang besar: ∂h/∂x dan ∂h/∂z.
  vec2 grad = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 w = uWaves[i];
    float omega = sqrt(9.81 * w.w);
    grad += w.z * w.w * cos(w.w * dot(w.xy, xz) - omega * uTime) * w.xy;
  }
  grad *= uWaveScale * atten;

  // Riak kecil ditambahkan pada kemiringan gelombang besar.
  grad += rippleSlope(xz) * 0.22 * detail * (0.6 + 0.4 * uWaveScale);

  // Riak hujan hanya dihitung di dekat kamera; dari jauh cincinnya lebih kecil dari satu piksel.
  if (uRain > 0.0 && dist < 45.0) {
    vec2 rings = rainRipple(xz * 1.3) + rainRipple(xz * 2.3 + 5.2);
    grad += rings * uRain * 0.75 * (1.0 - smoothstep(14.0, 45.0, dist));
  }

  return normalize(vec3(-grad.x, 1.0, -grad.y));
}

void main() {
  float depth = max(vWorldPos.y - seabed(vWorldPos.xz), 0.0);
  float dist = length(cameraPosition - vWorldPos);
  float detail = 1.0 - smoothstep(35.0, 160.0, dist); // riak memudar di kejauhan agar tidak berkilau kasar
  float atten = smoothstep(0.0, 2.5, depth);

  vec3 N = surfaceNormal(vWorldPos.xz, atten, detail, dist);
  vec3 V = normalize(cameraPosition - vWorldPos);

  // Fresnel (pendekatan Schlick): makin miring sudut pandang, makin banyak langit terpantul.
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);

  vec3 R = reflect(-V, N);
  vec3 skyColor = mix(uSkyHorizon, uSkyZenith, pow(clamp(R.y, 0.0, 1.0), 0.5));

  // Badan air: toska di perairan dangkal, biru tua di laut dalam.
  vec3 body = mix(uShallowColor, uDeepColor, smoothstep(0.5, 7.0, depth));
  vec3 light = uAmbient
             + uSunColor * (0.3 + 0.7 * max(dot(N, uSunDir), 0.0))
             + uMoonColor * max(dot(N, uMoonDir), 0.0);
  vec3 color = mix(body * light, skyColor, fresnel);

  // Kilau specular Blinn-Phong: H = normalize(L + V), intensitas = (N·H)^shininess.
  vec3 Hs = normalize(uSunDir + V);
  color += uSunColor * pow(max(dot(N, Hs), 0.0), 260.0) * 2.5 * step(0.0, uSunDir.y);
  vec3 Hm = normalize(uMoonDir + V);
  color += uMoonColor * pow(max(dot(N, Hm), 0.0), 180.0) * 3.0 * step(0.0, uMoonDir.y);

  // Pantulan kembang api: sumbernya berada di satu titik, jadi arah L dihitung untuk setiap piksel.
  for (int i = 0; i < 2; i++) {
    if (dot(uBurstColor[i], vec3(1.0)) < 0.001) continue;
    vec3 L = normalize(uBurstPos[i] - vWorldPos);
    color += uBurstColor[i] * pow(max(dot(N, normalize(L + V)), 0.0), 70.0) * 1.5;
  }

  // Buih di garis pantai yang berdenyut seperti ombak datang.
  float foamBand = 1.0 - smoothstep(0.0, 0.55, depth);
  float foamNoise = texture2D(uNoiseTex, vWorldPos.xz * 0.09 + vec2(uTime * 0.02, 0.0)).b;
  float pulse = 0.5 + 0.5 * sin(uTime * 1.7 - depth * 9.0);
  float foam = foamBand * smoothstep(0.45, 0.8, foamNoise * 0.7 + pulse * 0.5);
  color = mix(color, uFoamColor * (uAmbient + uSunColor + uMoonColor), foam * 0.9);

  // Perairan dangkal tembus pandang sehingga pasir di bawahnya terlihat.
  float alpha = mix(0.3, 1.0, smoothstep(0.0, 5.0, depth));
  alpha = max(alpha, foam);

  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
