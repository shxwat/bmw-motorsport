import * as THREE from 'three';

/** Recover whole tyre islands from a material shared with the body, without cutting fenders. */
export function wheelIslands(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position');
  const count = position.count / 3;
  const parents = Int32Array.from({ length: count }, (_, i) => i);
  const vertices = new Map<string, number>();
  function find(i: number): number {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  }
  for (let triangle = 0; triangle < count; triangle++) {
    for (let k = 0; k < 3; k++) {
      const i = triangle * 3 + k;
      const key = `${Math.round(position.getX(i) * 10000)},${Math.round(position.getY(i) * 10000)},${Math.round(position.getZ(i) * 10000)}`;
      const previous = vertices.get(key);
      if (previous === undefined) vertices.set(key, triangle);
      else parents[find(triangle)] = find(previous);
    }
  }
  const bounds = new Map<number, THREE.Box3>();
  const point = new THREE.Vector3();
  for (let triangle = 0; triangle < count; triangle++) {
    const root = find(triangle);
    let box = bounds.get(root);
    if (!box) {
      box = new THREE.Box3();
      bounds.set(root, box);
    }
    for (let k = 0; k < 3; k++)
      box.expandByPoint(point.fromBufferAttribute(position, triangle * 3 + k));
  }
  const slots = new Map<number, number>(),
    size = new THREE.Vector3(),
    center = new THREE.Vector3();
  bounds.forEach((box, id) => {
    box.getSize(size);
    box.getCenter(center);
    if (
      size.y > 0.4 &&
      size.y < 0.95 &&
      size.z > 0.4 &&
      size.z < 0.95 &&
      size.x < 0.62 &&
      size.y / size.z > 0.85 &&
      size.y / size.z < 1.15 &&
      Math.abs(center.x) > 0.65 &&
      Math.abs(center.z) > 0.8 &&
      center.y < 0.5
    ) {
      slots.set(id, (center.z > 0 ? 0 : 2) + (center.x > 0 ? 1 : 0));
    }
  });
  return Int8Array.from({ length: count }, (_, i) => slots.get(find(i)) ?? -1);
}
