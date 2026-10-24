import * as THREE from 'three';
/** Tileable aggregate height produces real tangent-space normals and independent roughness. */
export function asphaltMaps(size = 256) {
  const height = new Float32Array(size * size),
    normal = new Uint8Array(size * size * 4),
    rough = new Uint8Array(size * size * 4);
  let seed = 201;
  for (let i = 0; i < height.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    height[i] = seed / 4294967296;
  }
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 0.8,
        dy = (at(x, y + 1) - at(x, y - 1)) * 0.8;
      const n = new THREE.Vector3(-dx, -dy, 1).normalize(),
        i = (y * size + x) * 4;
      normal.set(
        [
          Math.round((n.x * 0.5 + 0.5) * 255),
          Math.round((n.y * 0.5 + 0.5) * 255),
          Math.round((n.z * 0.5 + 0.5) * 255),
          255,
        ],
        i,
      );
      const r = Math.round(185 + at(x, y) * 60);
      rough.set([r, r, r, 255], i);
    }
  const make = (pixels: Uint8Array) => {
    const t = new THREE.DataTexture(new Uint8Array(pixels), size, size);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  return { normalMap: make(normal), roughnessMap: make(rough) };
}
