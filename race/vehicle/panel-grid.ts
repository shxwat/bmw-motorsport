import * as THREE from 'three';
/** Index rest-mesh vertices in the same metric used by the impact falloff. */
export function panelGrid(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const cell = 0.6,
    min = new THREE.Vector3(Infinity, Infinity, Infinity),
    max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < position.count; i++) {
    const p = new THREE.Vector3(position.getX(i), position.getY(i) * 0.65, position.getZ(i))
      .divideScalar(cell)
      .floor();
    min.min(p);
    max.max(p);
  }
  const nx = max.x - min.x + 1,
    ny = max.y - min.y + 1,
    nz = max.z - min.z + 1,
    buckets = new Map<number, number[]>();
  for (let i = 0; i < position.count; i++) {
    const x = Math.floor(position.getX(i) / cell) - min.x,
      y = Math.floor((position.getY(i) * 0.65) / cell) - min.y,
      z = Math.floor(position.getZ(i) / cell) - min.z,
      key = x + nx * (y + ny * z);
    let values = buckets.get(key);
    if (!values) {
      values = [];
      buckets.set(key, values);
    }
    values.push(i);
  }
  const cells = new Map([...buckets].map(([key, indices]) => [key, new Uint32Array(indices)]));
  return {
    query(point: THREE.Vector3, radius: number, visit: (index: number) => void) {
      const x0 = Math.max(0, Math.floor((point.x - radius) / cell) - min.x),
        x1 = Math.min(nx - 1, Math.floor((point.x + radius) / cell) - min.x);
      const y0 = Math.max(0, Math.floor((point.y * 0.65 - radius) / cell) - min.y),
        y1 = Math.min(ny - 1, Math.floor((point.y * 0.65 + radius) / cell) - min.y);
      const z0 = Math.max(0, Math.floor((point.z - radius) / cell) - min.z),
        z1 = Math.min(nz - 1, Math.floor((point.z + radius) / cell) - min.z);
      for (let z = z0; z <= z1; z++)
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const vertices = cells.get(x + nx * (y + ny * z));
            if (vertices) for (const index of vertices) visit(index);
          }
    },
  };
}
export function updateDentedNormals(
  panel: { full: THREE.BufferGeometry; original: Float32Array; normals: Float32Array },
  faces: Set<number>,
) {
  // Near and distant meshes share normal buffers. The reduced triangle list
  // skips vertices, so rebuilding from it would zero out nearby paint shading.
  const geometry = panel.full,
    position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal');
  if (geometry.index) {
    geometry.computeVertexNormals();
    for (let i = 0; i < position.count; i++) {
      const k = i * 3;
      if (
        (position.getX(i) - panel.original[k]) ** 2 +
          (position.getY(i) - panel.original[k + 1]) ** 2 +
          (position.getZ(i) - panel.original[k + 2]) ** 2 <
        1e-12
      )
        normal.setXYZ(i, panel.normals[k], panel.normals[k + 1], panel.normals[k + 2]);
    }
    normal.needsUpdate = true;
    return;
  }
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (const start of faces) {
    a.fromBufferAttribute(position, start);
    b.fromBufferAttribute(position, start + 1);
    c.fromBufferAttribute(position, start + 2);
    n.crossVectors(b.sub(a), c.sub(a)).normalize();
    if (n.lengthSq() < 0.5) continue;
    for (let i = start; i < start + 3; i++) {
      const k = i * 3,
        changed =
          (position.getX(i) - panel.original[k]) ** 2 +
            (position.getY(i) - panel.original[k + 1]) ** 2 +
            (position.getZ(i) - panel.original[k + 2]) ** 2 >
          1e-12;
      normal.setXYZ(
        i,
        changed ? n.x : panel.normals[k],
        changed ? n.y : panel.normals[k + 1],
        changed ? n.z : panel.normals[k + 2],
      );
    }
  }
  normal.needsUpdate = true;
}
