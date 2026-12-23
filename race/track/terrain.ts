import { gorgeDepth } from './sections.ts';
import * as THREE from 'three';
import type { Track } from './path.ts';
import { STUNT_GAP } from './stunt-layout.ts';
export interface TerrainOptions {
  /** Hills (alpine/jungle) or a level city ground just under the road. */
  relief?: 'hills' | 'jungle' | 'flat' | 'pass';
  segments?: number;
  /** Nearest shortcut centreline: terrain is pressed below it. */
  carve?: (x: number, z: number) => { distance: number; y: number };
  carveWidth?: number;
}
export function terrainBase(x: number, z: number, relief: TerrainOptions['relief'] = 'hills') {
  if (relief === 'jungle')
    return (
      -6 +
      Math.sin(x * 0.006) * 9 +
      Math.cos(z * 0.0047) * 7 +
      Math.sin(x * 0.019 + z * 0.013) * 2.5
    );
  return -2 + Math.sin(x * 0.004) * 4 + Math.cos(z * 0.005) * 3;
}
/** Ground height at any point: the same rule the terrain vertices use. */
export function groundHeight(track: Track, x: number, z: number, options: TerrainOptions = {}) {
  const relief = options.relief ?? 'hills',
    q = track.nearest(x, z);
  if (relief === 'pass') {
    const cut = track.offroad ? gorgeDepth(q.distance) : 0;
    const drop =
      track.offroad && q.offset > 0
        ? THREE.MathUtils.smoothstep(q.distance, 845, 1125) *
          (1 - THREE.MathUtils.smoothstep(q.distance, 2240, 2460))
        : 0;
    const shelf = q.p.y - 1.35 - cut - drop * 72 * THREE.MathUtils.smoothstep(q.error, 13, 52);
    const basin = -34 + Math.sin(x * 0.011 + z * 0.004) * 12 + Math.cos(z * 0.017) * 8;
    const ridge = Math.max(
      0,
      Math.sin(x * 0.009 - z * 0.006) + 0.6 * Math.cos(z * 0.013 + x * 0.004),
    );
    return THREE.MathUtils.lerp(
      shelf,
      basin + ridge * (72 - drop * 39) - cut * 0.5,
      THREE.MathUtils.smoothstep(q.error, 32, 117),
    );
  }
  if (relief === 'hills') {
    const rise = THREE.MathUtils.smoothstep(q.error, 29, 163);
    return (
      q.p.y -
      0.6 +
      rise *
        (19 +
          16 * Math.sin(0.018 * x + 0.47 * Math.sin(0.012 * z)) +
          10 * Math.cos(0.023 * z + 0.004 * x) +
          5 * Math.sin(0.059 * z + 0.046 * x))
    );
  }
  let y =
    relief === 'flat'
      ? q.p.y - 0.1
      : THREE.MathUtils.lerp(
          q.p.y - 0.55,
          terrainBase(x, z, relief),
          THREE.MathUtils.smoothstep(q.error, 20, 100),
        );
  if (options.carve) {
    const c = options.carve(x, z),
      half = (options.carveWidth ?? 10) / 2;
    // Fully below the shortcut across its width, easing back to natural ground 22 m out.
    const t = THREE.MathUtils.smoothstep(c.distance, half + 3, half + 22);
    y = THREE.MathUtils.lerp(Math.min(y, c.y - 0.4), y, t);
  }
  return y;
}
/** The same terrain triangles support rendering and rigid-body landings beyond the barriers. */
export function terrainGeometry(track: Track, options: TerrainOptions = {}) {
  const segments = options.segments ?? 128;
  const ground = new THREE.PlaneGeometry(2300, 2300, segments, segments);
  ground.rotateX(-Math.PI / 2);
  const p = ground.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(track, p.getX(i), p.getZ(i), options));
  if (STUNT_GAP.end > STUNT_GAP.start) {
    const gap = track.at((STUNT_GAP.start + STUNT_GAP.end) / 2),
      index = ground.index!,
      kept: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const corners = [0, 1, 2].map((j) => {
        const k = index.getX(i + j),
          d = new THREE.Vector3(p.getX(k), 0, p.getZ(k)).sub(
            new THREE.Vector3(gap.p.x, 0, gap.p.z),
          );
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
  }
  ground.computeVertexNormals();
  return ground;
}
