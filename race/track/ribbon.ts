import * as THREE from 'three';
import { inRoadGap } from './stunt-layout.ts';
import { ROAD_HALF, type Track } from './path.ts';
/** The visual mesh and collision mesh share these exact sampled triangles. */
export function roadRibbon(track: Track, inner: number, outer: number, height = 0) {
  const vertices: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= track.samples.length; i++) {
    const q = track.samples[i % track.samples.length];
    for (const r of [inner, outer]) {
      vertices.push(q.p.x + q.right.x * r, q.p.y + height, q.p.z + q.right.z * r);
      uvs.push((r + ROAD_HALF) / (ROAD_HALF * 2), (i * track.length) / track.samples.length / 32);
    }
    if (i < track.samples.length && !inRoadGap(((i + 0.5) * track.length) / track.samples.length)) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
