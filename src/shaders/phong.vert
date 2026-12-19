// Vertex shader Phong buatan sendiri (Lecture 6–7).
// Posisi diubah dengan urutan MVP: gl_Position = Projection · View · Model · posisi.
// Normal diubah ke ruang dunia dengan matriks (M⁻¹)ᵀ agar tetap tegak lurus
// permukaan walaupun objek diskalakan tidak seragam lewat gizmo.

varying vec3 vNormalW;
varying vec3 vPosW;

#include <fog_pars_vertex>

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vPosW = worldPos.xyz;
  mat3 normalMatrixW = transpose(inverse(mat3(modelMatrix)));
  vNormalW = normalize(normalMatrixW * normal);

  vec4 mvPosition = viewMatrix * worldPos;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
