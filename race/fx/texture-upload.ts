import * as THREE from 'three';
export function nextFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}
export async function uploadTexturesGradually(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Object3D,
) {
  const textures = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const materials = (o as THREE.Mesh).material;
    if (!materials) return;
    for (const m of Array.isArray(materials) ? materials : [materials])
      for (const value of Object.values(m))
        if (value instanceof THREE.Texture && value.image) textures.add(value);
  });
  let budget = performance.now();
  for (const texture of textures) {
    renderer.initTexture(texture);
    if (performance.now() - budget > 10) {
      await nextFrame();
      budget = performance.now();
    }
  }
}
