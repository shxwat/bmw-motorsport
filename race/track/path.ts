import * as THREE from 'three';
export const ROAD_HALF = 16;
export const SHOULDER_EDGE = ROAD_HALF + 2.3;
export const BARRIER_OFFSET = ROAD_HALF + 4.6;
export const ESCAPE_EDGE = BARRIER_OFFSET - 0.3;
export const GRAVEL_EDGE = BARRIER_OFFSET + 6.2;
const UP = new THREE.Vector3(0, 1, 0);
export interface RoadPoint {
  p: THREE.Vector3;
  t: THREE.Vector3;
  right: THREE.Vector3;
  distance: number;
  index: number;
}
export function makeTrack() {
  const points = [
    [0, 2, 0],
    [0, 2, -320],
    [90, 3, -460],
    [260, 5, -430],
    [330, 6, -270],
    [270, 5, -170],
    [390, 4, -75],
    [480, 3, 85],
    [400, 2, 250],
    [230, 2, 290],
    [130, 3, 205],
    [20, 4, 280],
    [-130, 4, 245],
    [-260, 3, 110],
    [-280, 2, -80],
    [-190, 2, -180],
    [-110, 2, -90],
    [-110, 2, 190],
    [0, 2, 200],
  ];
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...(p as [number, number, number]))),
    true,
    'catmullrom',
    0.5,
  );
  curve.arcLengthDivisions = 4000;
  const length = curve.getLength(),
    count = 1200,
    spacing = length / count;
  const samples: RoadPoint[] = Array.from({ length: count }, (_, i) => {
    const t = curve.getTangentAt(i / count).normalize();
    return {
      p: curve.getPointAt(i / count),
      t,
      right: new THREE.Vector3().crossVectors(t, UP).normalize(),
      distance: i * spacing,
      index: i,
    };
  });
  const wrap = (i: number) => ((i % count) + count) % count;
  function interpolate(index: number, alpha: number): RoadPoint {
    const a = samples[wrap(index)],
      b = samples[wrap(index + 1)];
    const t = a.t.clone().lerp(b.t, alpha).normalize();
    return {
      p: a.p.clone().lerp(b.p, alpha),
      t,
      right: a.right.clone().lerp(b.right, alpha).normalize(),
      distance: ((((index + alpha) * spacing) % length) + length) % length,
      index: wrap(index),
    };
  }
  function at(distance: number) {
    const s = (((distance % length) + length) % length) / spacing;
    return interpolate(Math.floor(s), s % 1);
  }
  const tangentA = new THREE.Vector3(),
    tangentB = new THREE.Vector3();
  function tangentAt(distance: number, target: THREE.Vector3) {
    const s = (((distance % length) + length) % length) / spacing;
    const i = Math.floor(s);
    return target
      .copy(samples[wrap(i)].t)
      .lerp(samples[wrap(i + 1)].t, s % 1)
      .normalize();
  }
  // Steering look-ahead only needs tangents; avoid allocating two full RoadPoints per query.
  function tangentAngle(a: number, b: number) {
    return tangentAt(a, tangentA).angleTo(tangentAt(b, tangentB));
  }
  // Project onto a continuous segment, never snap to a sampled point.
  function nearest(x: number, z: number, hint?: number) {
    let min = Infinity,
      best = 0,
      alpha = 0;
    const radius = hint === undefined ? count : 20;
    const start = hint === undefined ? 0 : hint - radius;
    const end = hint === undefined ? count : hint + radius + 1;
    for (let j = start; j < end; j++) {
      const i = wrap(j),
        a = samples[i].p,
        b = samples[wrap(i + 1)].p;
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const u = THREE.MathUtils.clamp(
        ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz),
        0,
        1,
      );
      const d = (x - a.x - dx * u) ** 2 + (z - a.z - dz * u) ** 2;
      if (d < min) {
        min = d;
        best = i;
        alpha = u;
      }
    }
    const q = interpolate(best, alpha);
    return {
      ...q,
      offset: (x - q.p.x) * q.right.x + (z - q.p.z) * q.right.z,
      error: Math.sqrt(min),
    };
  }
  function heightAt(x: number, z: number, hint?: number) {
    const q = nearest(x, z, hint);
    let fallback = q.p.y,
      bestPenalty = Infinity;
    // Curved cross sections are not perpendicular to every chord. Test adjacent
    // quads rather than switching extrapolated triangle planes at a sample seam.
    for (const offset of [0, -1, 1, -2, 2]) {
      const a = samples[wrap(q.index + offset)],
        b = samples[wrap(q.index + offset + 1)];
      const ax = a.p.x - a.right.x * ROAD_HALF,
        az = a.p.z - a.right.z * ROAD_HALF;
      const bx = a.p.x + a.right.x * ROAD_HALF,
        bz = a.p.z + a.right.z * ROAD_HALF;
      const cx = b.p.x - b.right.x * ROAD_HALF,
        cz = b.p.z - b.right.z * ROAD_HALF;
      const dx = b.p.x + b.right.x * ROAD_HALF,
        dz = b.p.z + b.right.z * ROAD_HALF;
      const triangles = [
        [ax, az, a.p.y, bx, bz, a.p.y, cx, cz, b.p.y],
        [bx, bz, a.p.y, dx, dz, b.p.y, cx, cz, b.p.y],
      ];
      for (const v of triangles) {
        const det = (v[4] - v[7]) * (v[0] - v[6]) + (v[6] - v[3]) * (v[1] - v[7]);
        const u = ((v[4] - v[7]) * (x - v[6]) + (v[6] - v[3]) * (z - v[7])) / det;
        const w = ((v[7] - v[1]) * (x - v[6]) + (v[0] - v[6]) * (z - v[7])) / det;
        const r = 1 - u - w,
          y = u * v[2] + w * v[5] + r * v[8];
        const penalty = Math.max(0, -u) + Math.max(0, -w) + Math.max(0, -r);
        if (penalty < 1e-7) return y;
        if (penalty < bestPenalty) {
          bestPenalty = penalty;
          fallback = y;
        }
      }
    }
    return fallback;
  }
  return { curve, length, samples, at, nearest, heightAt, tangentAngle };
}
export type Track = ReturnType<typeof makeTrack>;
