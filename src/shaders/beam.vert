// Vertex shader kerucut sorot mercusuar.
uniform float uLength;

varying float vAlong;   // 0 di sumber cahaya, 1 di ujung kerucut
varying vec3 vNormalW;
varying vec3 vViewDir;

void main() {
  vAlong = position.z / uLength;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
