// Vertex shader kubah langit. Bola langit selalu berpusat di kamera,
// jadi posisi vertex (ruang objek) sekaligus menjadi arah pandang.

varying vec3 vDir;

void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
