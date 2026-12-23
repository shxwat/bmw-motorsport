import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

// Keep the original attributes, including mutable dent colours and normals.
// Only the triangle list changes. Reuse it across clones of each model.
const simplified = new WeakMap<THREE.BufferAttribute, THREE.BufferAttribute>();
export async function prepareDetail(root: THREE.Object3D) {
  const swaps: { mesh: THREE.Mesh; full: THREE.BufferGeometry; far: THREE.BufferGeometry }[] = [];
  const driver = root.getObjectByName('RaceDriver');
  // At race distance the discs, small badges and calipers are subpixel
  // behind the spokes. Keep the wheel rim and tyre silhouettes intact.
  const inserts: THREE.Mesh[] = [];
  let distant = false;
  if (MeshoptSimplifier.supported) {
    await MeshoptSimplifier.ready;
    root.traverseVisible((mesh) => {
      if (!(mesh instanceof THREE.Mesh) || Array.isArray(mesh.material)) return;
      if (
        /BRAKEDISC|CALIPER|Brake_Disc|Logo_Plane|Meshpart7Mtl|Meshpart8Mtl/i.test(
          mesh.material.name,
        )
      )
        inserts.push(mesh);
      const full = mesh.geometry as THREE.BufferGeometry;
      const p = full.getAttribute('position');
      const count = full.index?.count ?? p.count;
      if (
        count < 3600 ||
        !(p instanceof THREE.BufferAttribute) ||
        !(p.array instanceof Float32Array) ||
        full.groups.length > 1
      )
        return;
      let reduced = simplified.get(p);
      if (!reduced) {
        const indices = full.index
          ? new Uint32Array(full.index.array)
          : Uint32Array.from({ length: count }, (_, i) => i);
        const [result] = MeshoptSimplifier.simplifySloppy(
          indices,
          p.array,
          3,
          null,
          3 * Math.floor((count * 0.23) / 3),
          0.012,
        );
        if (!result.length || result.length > count * 0.85) return;
        reduced = new THREE.BufferAttribute(result, 1);
        simplified.set(p, reduced);
      }
      const far = new THREE.BufferGeometry();
      far.attributes = { ...full.attributes };
      far.boundingSphere = full.boundingSphere;
      far.setIndex(reduced);
      swaps.push({ mesh, full, far });
    });
  }
  return (distance: number, threshold: number) => {
    const next = distance > threshold + (distant ? -3 : 3);
    if (next === distant) return;
    distant = next;
    for (const insert of inserts) insert.visible = !next;
    if (driver) driver.visible = !next;
    for (const { mesh, full, far } of swaps) mesh.geometry = next ? far : full;
  };
}
