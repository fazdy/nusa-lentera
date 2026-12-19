// Fragment shader kunang-kunang: inti kuning terang di dalam halo hijau kekuningan (blending aditif).

varying float vGlow;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float halo = (1.0 - r2) * (1.0 - r2);
  float core = exp(-r2 * 30.0);
  vec3 color = mix(vec3(0.34, 0.75, 0.06), vec3(1.0, 0.95, 0.4), core);
  gl_FragColor = vec4(color, vGlow * min(1.0, 0.42 * halo + core));
  #include <colorspace_fragment>
}
