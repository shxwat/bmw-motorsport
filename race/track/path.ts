import { TARMAC } from './sections.ts';
import * as THREE from 'three';
export const ROAD_HALF = 16;
export const RALLY_HALF = 10.5;
export const PASS_HALF = 8.45;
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
/**
 * Street-circuit helper: straight boulevards between corner vertices, each corner replaced by a
 * circular fillet of the given radius, sampled densely enough for the spline to follow exactly.
 */
export function filletLoop(corners: [number, number, number][], radius: number, step = 8) {
  const out: [number, number, number][] = [];
  const n = corners.length;
  const arcs = corners.map((c, i) => {
    const prev = corners[(i + n - 1) % n],
      next = corners[(i + 1) % n];
    const a = new THREE.Vector2(prev[0] - c[0], prev[2] - c[2]).normalize(),
      b = new THREE.Vector2(next[0] - c[0], next[2] - c[2]).normalize();
    const theta = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
    const t = radius / Math.tan(theta / 2);
    const start = new THREE.Vector2(c[0], c[2]).addScaledVector(a, t),
      end = new THREE.Vector2(c[0], c[2]).addScaledVector(b, t);
    const bisector = a.clone().add(b).normalize();
    const center = new THREE.Vector2(c[0], c[2]).addScaledVector(
      bisector,
      radius / Math.sin(theta / 2),
    );
    return { start, end, center, y: c[1] };
  });
  arcs.forEach((arc, i) => {
    const a0 = Math.atan2(arc.start.y - arc.center.y, arc.start.x - arc.center.x);
    let a1 = Math.atan2(arc.end.y - arc.center.y, arc.end.x - arc.center.x);
    if (a1 - a0 > Math.PI) a1 -= Math.PI * 2;
    if (a1 - a0 < -Math.PI) a1 += Math.PI * 2;
    const steps = Math.max(3, Math.ceil((Math.abs(a1 - a0) * radius) / step));
    for (let k = 0; k <= steps; k++) {
      const angle = a0 + ((a1 - a0) * k) / steps;
      out.push([
        arc.center.x + Math.cos(angle) * radius,
        arc.y,
        arc.center.y + Math.sin(angle) * radius,
      ]);
    }
    const next = arcs[(i + 1) % n],
      length = arc.end.distanceTo(next.start),
      count = Math.floor(length / (step * 4));
    for (let k = 1; k < count; k++) {
      const p = arc.end.clone().lerp(next.start, k / count);
      out.push([p.x, THREE.MathUtils.lerp(arc.y, next.y, k / count), p.y]);
    }
  });
  return out;
}
/** Insert `start` on the nearest segment and rotate the loop so the circuit begins there. */
export function startLoopAt(points: [number, number, number][], start: [number, number, number]) {
  let best = 0,
    min = Infinity;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const dx = q[0] - p[0],
      dz = q[2] - p[2];
    const u = THREE.MathUtils.clamp(
      ((start[0] - p[0]) * dx + (start[2] - p[2]) * dz) / (dx * dx + dz * dz),
      0,
      1,
    );
    const d = Math.hypot(p[0] + dx * u - start[0], p[2] + dz * u - start[2]);
    if (d < min) {
      min = d;
      best = i;
    }
  });
  return [start, ...points.slice(best + 1), ...points.slice(0, best + 1)];
}
export const ALPINE_POINTS: [number, number, number][] = [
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
export function makeTrack(points: [number, number, number][] = ALPINE_POINTS, offroad = false) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
    true,
    'catmullrom',
    0.5,
  );
  curve.arcLengthDivisions = 4000;
  const length = curve.getLength(),
    count = offroad ? 2400 : 1200,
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
  // Cross sections are shared by the rendered road, the collision mesh and
  // ground queries. Ease out the corrugations at the grid and lap seam.
  const lanes = offroad
    ? [
        -ROAD_HALF,
        -RALLY_HALF,
        -8,
        -6,
        -4.3,
        -3.5,
        -2.7,
        0,
        2.7,
        3.5,
        4.3,
        6,
        8,
        RALLY_HALF,
        ROAD_HALF,
      ]
    : [-ROAD_HALF, ROAD_HALF];
  const bed = offroad
    ? samples.map(({ distance: d, p }) => {
        let strength = THREE.MathUtils.smoothstep(Math.min(d, length - d), 10, 39);
        for (const [start, end] of TARMAC)
          strength *= THREE.MathUtils.smoothstep(Math.max(start - d, d - end), 0, 10);
        p.y +=
          strength * (0.038 * Math.sin(d * 0.27) + 0.021 * Math.sin(d * 0.42 + Math.sin(d * 0.04)));
        return lanes.map((r) => {
          const rut = Math.abs(Math.abs(r) - 3.5);
          const groove = Math.abs(rut - 0.8) < 0.2 ? -0.046 : 0;
          return (
            p.y +
            strength *
              (groove * (0.75 + 0.25 * Math.cos(d * 0.13)) +
                0.015 * Math.sin(d * 0.53 + 2 * r) +
                0.018 * Math.cos(0.24 * d + r)) *
              (1 - THREE.MathUtils.smoothstep(Math.abs(r), 10, 16))
          );
        });
      })
    : undefined;
  const bedHeight = (q: RoadPoint, r: number) => {
    if (!bed || Math.abs(r) >= ROAD_HALF) return q.p.y;
    const k = lanes.findIndex((lane) => lane >= r);
    return THREE.MathUtils.lerp(
      bed[q.index][k - 1],
      bed[q.index][k],
      (r - lanes[k - 1]) / (lanes[k] - lanes[k - 1]),
    );
  };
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
  // Consecutive segments grouped in blocks with a bounding circle. An unhinted query tests the
  // most promising block first, then skips every block that cannot beat the best segment.
  const BLOCK = 16,
    blocks: { x: number; z: number; r: number; start: number }[] = [];
  for (let start = 0; start < count; start += BLOCK) {
    let x = 0,
      z = 0,
      n = 0;
    for (let i = start; i <= Math.min(start + BLOCK, count); i++) {
      x += samples[wrap(i)].p.x;
      z += samples[wrap(i)].p.z;
      n++;
    }
    x /= n;
    z /= n;
    let r = 0;
    for (let i = start; i <= Math.min(start + BLOCK, count); i++)
      r = Math.max(r, Math.hypot(samples[wrap(i)].p.x - x, samples[wrap(i)].p.z - z));
    blocks.push({ x, z, r, start });
  }
  // Project onto a continuous segment, never snap to a sampled point.
  function nearest(x: number, z: number, hint?: number) {
    let min = Infinity,
      best = 0,
      alpha = 0;
    const test = (i: number) => {
      const a = samples[i].p,
        b = samples[wrap(i + 1)].p;
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const u = THREE.MathUtils.clamp(
        ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz),
        0,
        1,
      );
      const d = (x - a.x - dx * u) ** 2 + (z - a.z - dz * u) ** 2;
      // Ties go to the lower index, as a sequential scan would choose.
      if (d < min || (d === min && i < best)) {
        min = d;
        best = i;
        alpha = u;
      }
    };
    if (hint === undefined) {
      const bound = (b: (typeof blocks)[number]) =>
        Math.max(0, Math.hypot(x - b.x, z - b.z) - b.r) ** 2;
      let first = 0;
      for (let k = 1; k < blocks.length; k++)
        if (bound(blocks[k]) < bound(blocks[first])) first = k;
      const run = (b: (typeof blocks)[number]) => {
        for (let i = b.start; i < Math.min(b.start + BLOCK, count); i++) test(i);
      };
      run(blocks[first]);
      for (let k = 0; k < blocks.length; k++)
        if (k !== first && bound(blocks[k]) <= min) run(blocks[k]);
    }
    const radius = 20;
    const start = hint === undefined ? 0 : hint - radius;
    const end = hint === undefined ? 0 : hint + radius + 1;
    for (let j = start; j < end; j++) {
      test(wrap(j));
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
    const rightIndex = offroad
      ? Math.max(
          1,
          lanes.findIndex((r) => r >= Math.min(ROAD_HALF, q.offset)),
        )
      : 1;
    const left = lanes[rightIndex - 1],
      right = lanes[rightIndex];
    let fallback = q.p.y,
      bestPenalty = Infinity;
    // Curved cross sections are not perpendicular to every chord. Test adjacent
    // quads rather than switching extrapolated triangle planes at a sample seam.
    for (const offset of [0, -1, 1, -2, 2]) {
      const a = samples[wrap(q.index + offset)],
        b = samples[wrap(q.index + offset + 1)];
      const ax = a.p.x + a.right.x * left,
        az = a.p.z + a.right.z * left;
      const bx = a.p.x + a.right.x * right,
        bz = a.p.z + a.right.z * right;
      const cx = b.p.x + b.right.x * left,
        cz = b.p.z + b.right.z * left;
      const dx = b.p.x + b.right.x * right,
        dz = b.p.z + b.right.z * right;
      const ay = bedHeight(a, left),
        by = bedHeight(a, right),
        cy = bedHeight(b, left),
        dy = bedHeight(b, right);
      const triangles = [
        [ax, az, ay, bx, bz, by, cx, cz, cy],
        [bx, bz, by, dx, dz, dy, cx, cz, cy],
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
  return { curve, length, samples, at, nearest, heightAt, tangentAngle, offroad, lanes, bedHeight };
}
export type Track = ReturnType<typeof makeTrack>;
