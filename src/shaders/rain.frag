// Fragment shader hujan: goresan dengan tepi lembut, terang di kepala tetes dan memudar ke ekor.

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
  float across = 1.0 - vUv.x * vUv.x;
  float along = smoothstep(0.0, 0.1, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
  gl_FragColor = vec4(vColor, vAlpha * across * along);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
