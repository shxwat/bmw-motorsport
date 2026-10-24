import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
/** Race-only batching. The studio source keeps its original editable parts. */
export function batchCarBody(root: THREE.Object3D) {
  const body =
    root.getObjectByName('BodyShellAssembly') ||
    root.children.find((c) => c.name !== 'WheelsAssembly')!;
  if (!body) return;
  root.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(body.matrixWorld).invert();
  const buckets = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>();
  const interior =
    /(?:^|_)int_|interior|leather|speaker|radio|stiches|steer_|gauge|(?:^|_)engine(?:_|$)|interplastic|insterument/i;
  body.traverseVisible((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
    if (
      !/carpaint|ext_body|int_leather2|int_seat|int_black|int_roof|int_topleather/i.test(
        obj.name,
      ) &&
      interior.test(obj.name)
    ) {
      obj.visible = false;
      return;
    }
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    for (const name of Object.keys(g.attributes))
      if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv)
      g.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2),
      );
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, obj.matrixWorld));
    let b = buckets.get(obj.material);
    if (!b) {
      b = { geos: [], meshes: [] };
      buckets.set(obj.material, b);
    }
    b.geos.push(g);
    b.meshes.push(obj);
  });
  for (const [material, b] of buckets) {
    const geometry = mergeGeometries(b.geos);
    if (!geometry) continue;
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `RaceBatch_${material.name || material.type}`;
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    body.add(mesh);
    b.meshes.forEach((m) => m.removeFromParent());
    b.geos.forEach((g) => g.dispose());
  }
}
