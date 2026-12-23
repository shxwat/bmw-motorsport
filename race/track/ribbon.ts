import * as THREE from 'three';
import { inRoadGap } from './stunt-layout.ts';
import { ROAD_HALF, type Track } from './path.ts';
/** The visual mesh and collision mesh share these exact sampled triangles. */
export function roadRibbon(track: Track, inner: number, outer: number, height = 0) {
  const vertices: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const across = [inner, ...track.lanes.filter((r) => inner < r && r < outer), outer],
    stride = across.length;
  for (let i = 0; i <= track.samples.length; i++) {
    const q = track.samples[i % track.samples.length];
    for (const r of across) {
      vertices.push(q.p.x + q.right.x * r, track.bedHeight(q, r) + height, q.p.z + q.right.z * r);
      uvs.push((r + ROAD_HALF) / (ROAD_HALF * 2), (i * track.length) / track.samples.length / 32);
    }
    if (i < track.samples.length && !inRoadGap(((i + 0.5) * track.length) / track.samples.length)) {
      for (let j = 0; j < stride - 1; j++) {
        const k = i * stride + j;
        indices.push(k, k + 1, k + stride, k + 1, k + stride + 1, k + stride);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Bake signed curvature and braking zones once, at the same stations as the
 * collision surface. Positive values move the racing line towards the right. */
export function addRoadWear(geometry: THREE.BufferGeometry, track: Track) {
  const count = track.samples.length;
  const stride = geometry.getAttribute('position').count / (count + 1);
  const values = new Float32Array((count + 1) * stride * 2);
  const steps = (distance: number) => Math.round((distance * count) / track.length);
  const span = steps(26),
    approach = steps(68);
  const bend = track.samples.map(({ right }, i) => {
    const a = track.samples[(i + count - span) % count].t;
    const b = track.samples[(i + span) % count].t;
    return Math.tanh((b.dot(right) - a.dot(right)) * 2);
  });
  for (let i = 0; i <= count; i++) {
    const ahead = bend[(i + approach) % count],
      behind = bend[(i + count - approach) % count];
    const apex = bend[i % count];
    const line = THREE.MathUtils.clamp(apex - 0.56 * ahead - 0.44 * behind, -1, 1);
    const braking = Math.max(0, Math.abs(ahead) - 0.45 * Math.abs(apex));
    for (let j = 0; j < stride; j++) {
      const k = 2 * (i * stride + j);
      values[k] = line;
      values[k + 1] = braking;
    }
  }
  geometry.setAttribute('roadWear', new THREE.BufferAttribute(values, 2));
}
