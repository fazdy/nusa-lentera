// Vertex shader cipratan hujan di tanah. Setiap titik berulang terus: sekali siklus = satu tetes yang pecah
// di lokasi acak baru. Lokasi dan umurnya dihitung dari waktu, tanpa data dari CPU.

attribute vec4 aSeed; // x: benih lokasi, y: fase, z: lama siklus, w: ukuran

uniform float uTime;
uniform vec3 uCenter;
uniform float uArea;        // lebar daerah cipratan di sekitar kamera (m)
uniform sampler2D uGround;  // ketinggian pulau (float), sama dengan Terrain.heights
uniform vec4 uHeightInfo;   // (setengah ukuran, ukuran sel, jumlah vertex per sisi, -)
uniform float uScale;
uniform float uOpacity;
uniform vec3 uColor;

varying float vLife;
varying float vAlpha;
varying float vSeed; // membedakan bentuk setiap cipratan
varying vec3 vColor;

#include <nusa_local_light>

vec2 hash21(float n) {
  return fract(sin(vec2(n, n + 17.31)) * vec2(43758.5453, 22578.1459));
}

// Kembaran Terrain.heightAt: interpolasi pada segitiga grid yang sama dengan mesh pulau.
float groundHeight(vec2 xz) {
  vec2 g = (xz + uHeightInfo.x) / uHeightInfo.y;
  ivec2 i = ivec2(floor(g));
  int last = int(uHeightInfo.z) - 1;
  if (i.x < 0 || i.y < 0 || i.x >= last || i.y >= last) return -8.0;
  vec2 t = g - vec2(i);
  float a = texelFetch(uGround, i, 0).r;
  float b = texelFetch(uGround, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uGround, i + ivec2(0, 1), 0).r;
  float d = texelFetch(uGround, i + ivec2(1, 1), 0).r;
  return t.x + t.y <= 1.0 ? a + (b - a) * t.x + (c - a) * t.y : d + (c - d) * (1.0 - t.x) + (b - d) * (1.0 - t.y);
}

void main() {
  float clock = uTime / aSeed.z + aSeed.y;
  vLife = fract(clock);
  vec2 xz = hash21(aSeed.x + mod(floor(clock), 512.0) * 1.618) * uArea;
  xz = uCenter.xz + mod(xz - uCenter.xz + 0.5 * uArea, uArea) - 0.5 * uArea; // tetap terhadap dunia

  float h = groundHeight(xz);
  float size = 0.1 + 0.1 * aSeed.w; // lebar cipratan (m)
  vec4 mv = viewMatrix * vec4(xz.x, h + size * 0.5, xz.y, 1.0);
  float dist = max(-mv.z, 0.1);
  vec2 rel = abs(xz - uCenter.xz) / (0.5 * uArea);

  vSeed = aSeed.x + floor(clock);
  vAlpha = uOpacity * (1.0 - smoothstep(0.7, 1.0, max(rel.x, rel.y))) * smoothstep(0.6, 1.6, dist);
  vColor = uColor + localLight(vec3(xz.x, h + 0.1, xz.y));
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(size * uScale / dist, 90.0);
  // Di laut riaknya digambar shader laut, dan titik yang terlalu kecil tidak terlihat.
  if (h < 0.08 || gl_PointSize < 1.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
