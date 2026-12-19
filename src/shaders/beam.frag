// Fragment shader kerucut sorot: blending aditif, memudar menjauhi sumber dan ke arah tepi.
uniform vec3 uColor;
uniform float uIntensity;

varying float vAlong;
varying vec3 vNormalW;
varying vec3 vViewDir;

void main() {
  float fall = pow(1.0 - clamp(vAlong, 0.0, 1.0), 1.8);          // makin jauh makin redup
  float edge = pow(abs(dot(normalize(vNormalW), vViewDir)), 1.4); // tengah sorot lebih terang
  gl_FragColor = vec4(uColor * uIntensity * fall * edge, 1.0);
  #include <colorspace_fragment>
}
