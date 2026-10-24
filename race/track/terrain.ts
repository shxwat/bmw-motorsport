import * as THREE from 'three';
import type { Track } from './path.ts';
import { STUNT_GAP } from './stunt-layout.ts';
/** The same terrain triangles support rendering and rigid-body landings beyond the barriers. */
export function terrainGeometry(track: Track) {
  const ground = new THREE.PlaneGeometry(2300, 2300, 128, 128);
  ground.rotateX(-Math.PI / 2);
  const p = ground.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      q = track.nearest(x, z);
    const base = -2 + Math.sin(x * 0.004) * 4 + Math.cos(z * 0.005) * 3;
    p.setY(
      i,
      THREE.MathUtils.lerp(q.p.y - 0.55, base, THREE.MathUtils.smoothstep(q.error, 20, 100)),
    );
  }
  const gap = track.at((STUNT_GAP.start + STUNT_GAP.end) / 2),
    index = ground.index!,
    kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const corners = [0, 1, 2].map((j) => {
      const k = index.getX(i + j),
        d = new THREE.Vector3(p.getX(k), 0, p.getZ(k)).sub(new THREE.Vector3(gap.p.x, 0, gap.p.z));
      return new THREE.Vector2(d.dot(gap.right), d.dot(gap.t));
    });
    // Conservatively remove intersecting terrain cells around the excavated underpass.
    const minX = Math.min(...corners.map((v) => v.x)),
      maxX = Math.max(...corners.map((v) => v.x)),
      minZ = Math.min(...corners.map((v) => v.y)),
      maxZ = Math.max(...corners.map((v) => v.y));
    if (maxX >= -20 && minX <= 20 && maxZ >= -14.1 && minZ <= 14.1) continue;
    kept.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  }
  ground.setIndex(kept);
  ground.computeVertexNormals();
  return ground;
}
