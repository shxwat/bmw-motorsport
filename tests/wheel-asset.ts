import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import * as THREE from 'three';

/** Decode only tyre/disc geometry from the shipped GLB, including its node transforms. */
export async function loadWheelAsset() {
  const decoderPath = new URL('../public/draco/draco_decoder.js', import.meta.url);
  const context = {
    console,
    process,
    Buffer,
    setTimeout,
    clearTimeout,
    require: createRequire(decoderPath),
    __filename: decoderPath.pathname,
    __dirname: new URL('.', decoderPath).pathname,
  };
  vm.createContext(context);
  vm.runInContext(readFileSync(decoderPath, 'utf8'), context);
  const draco = await context.DracoDecoderModule();
  const buffer = readFileSync(new URL('../public/car.glb', import.meta.url)),
    length = buffer.readUInt32LE(12);
  const gltf = JSON.parse(buffer.subarray(20, 20 + length).toString()),
    binary = buffer.subarray(28 + length);
  const nodes = gltf.nodes.map((n) => {
    const o = new THREE.Object3D();
    if (n.matrix) o.matrix.fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale);
    else {
      if (n.translation) o.position.fromArray(n.translation);
      if (n.rotation) o.quaternion.fromArray(n.rotation);
      if (n.scale) o.scale.fromArray(n.scale);
    }
    return o;
  });
  gltf.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])));
  nodes[0].updateMatrixWorld(true);
  const tyre: THREE.Vector3[] = [],
    disc: THREE.Vector3[] = [];
  for (const [index, mesh] of gltf.meshes.entries()) {
    if (!/EXT_Tyre|Brake_Disk/.test(mesh.name)) continue;
    const ext = mesh.primitives[0].extensions.KHR_draco_mesh_compression,
      view = gltf.bufferViews[ext.bufferView];
    const data = binary.subarray(view.byteOffset, view.byteOffset + view.byteLength);
    const decoder = new draco.Decoder(),
      input = new draco.DecoderBuffer(),
      decoded = new draco.Mesh(),
      values = new draco.DracoFloat32Array();
    try {
      input.Init(new Int8Array(data), data.length);
      const status = decoder.DecodeBufferToMesh(input, decoded);
      if (!status.ok()) throw new Error(status.error_msg());
      decoder.GetAttributeFloatForAllPoints(
        decoded,
        decoder.GetAttributeByUniqueId(decoded, ext.attributes.POSITION),
        values,
      );
      const node = nodes[gltf.nodes.findIndex((n) => n.mesh === index)],
        target = mesh.name.includes('Tyre') ? tyre : disc;
      for (let i = 0; i < values.size(); i += 3)
        target.push(
          new THREE.Vector3(
            values.GetValue(i),
            values.GetValue(i + 1),
            values.GetValue(i + 2),
          ).applyMatrix4(node.matrixWorld),
        );
    } finally {
      [values, decoded, input, decoder].forEach((value) => draco.destroy(value));
    }
  }
  return [-1, 1].flatMap((x) =>
    [-1, 1].map((z) => ({
      tyre: tyre.filter((p) => Math.sign(p.x) === x && Math.sign(p.z) === z),
      disc: disc.filter((p) => Math.sign(p.x) === x && Math.sign(p.z) === z),
    })),
  );
}
