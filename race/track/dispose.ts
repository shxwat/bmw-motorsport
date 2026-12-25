import * as THREE from 'three';

// Car models, their contact shadows and the pooled effects are detached first.
// Materials and instanced buffers belonging to the old venue can then be released.
export function disposeVenue(scene: THREE.Scene) {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  scene.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (object instanceof THREE.Light) object.dispose();
    if (
      object instanceof THREE.Mesh ||
      object instanceof THREE.Points ||
      object instanceof THREE.Line
    ) {
      geometries.add(object.geometry);
      if (Array.isArray(object.material)) object.material.forEach((item) => materials.add(item));
      else materials.add(object.material);
    }
    if (object instanceof THREE.Sprite) materials.add(object.material);
  });
  for (const mat of materials) {
    for (const value of Object.values(mat)) if (value instanceof THREE.Texture) textures.add(value);
    if (mat instanceof THREE.ShaderMaterial) {
      for (const uniform of Object.values(mat.uniforms))
        if (uniform.value instanceof THREE.Texture) textures.add(uniform.value);
    }
    mat.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) texture.dispose();
  if (scene.background instanceof THREE.Texture) scene.background.dispose();
  scene.clear();
}
