import { paved } from './sections.ts';
import * as THREE from 'three';
import { GRAVEL_EDGE, PASS_HALF, RALLY_HALF, ROAD_HALF, type Track } from './path.ts';
import type { CircuitDef, ShortcutSpec, SurfaceZone } from './circuits.ts';
export type SurfaceKind = 'mud' | 'water' | 'dirt' | 'broken';
export interface ShortcutPath {
  spec: ShortcutSpec;
  curve: THREE.CatmullRomCurve3;
  /** Evenly spaced centre points with a horizontal right vector, every ~2 m. */
  samples: { p: THREE.Vector3; t: THREE.Vector3; right: THREE.Vector3 }[];
  length: number;
}
const UP = new THREE.Vector3(0, 1, 0);
function shortcutPath(track: Track, spec: ShortcutSpec): ShortcutPath {
  const lateral = (distance: number, lane: number) => {
    const q = track.at(distance);
    return q.p.clone().addScaledVector(q.right, spec.side * lane);
  };
  const a = track.at(spec.from).p.y,
    b = track.at(spec.to).p.y;
  const control = [
    lateral(spec.from, ROAD_HALF - 7),
    lateral(spec.from + 28, ROAD_HALF + 9),
    ...spec.via.map(
      ([x, z], i) =>
        new THREE.Vector3(x, THREE.MathUtils.lerp(a, b, (i + 1) / (spec.via.length + 1)), z),
    ),
    lateral(spec.to - 28, ROAD_HALF + 9),
    lateral(spec.to, ROAD_HALF - 7),
  ];
  // Heights ease between both junctions; the ground is carved to suit, never the reverse.
  control.forEach(
    (p, i) =>
      (p.y = THREE.MathUtils.lerp(
        a,
        b,
        THREE.MathUtils.smoothstep(i / (control.length - 1), 0, 1),
      )),
  );
  control[0].y = a;
  control[1].y = track.at(spec.from + 28).p.y;
  control[control.length - 2].y = track.at(spec.to - 28).p.y;
  control[control.length - 1].y = b;
  const curve = new THREE.CatmullRomCurve3(control, false, 'centripetal');
  curve.arcLengthDivisions = 600;
  const length = curve.getLength(),
    count = Math.ceil(length / 2);
  const samples = Array.from({ length: count + 1 }, (_, i) => {
    const p = curve.getPointAt(i / count),
      t = curve
        .getTangentAt(i / count)
        .setY(0)
        .normalize();
    return { p, t, right: new THREE.Vector3().crossVectors(t, UP).normalize() };
  });
  return { spec, curve, samples, length };
}
/**
 * Ribbon along a shortcut; visual and collision share it. With `slope`, the parts beyond the
 * drivable width become verges falling away at that gradient, so the edge never floats.
 */
export function shortcutRibbon(
  path: ShortcutPath,
  inner: number,
  outer: number,
  height = 0,
  slope = 0,
) {
  const half = path.spec.width / 2;
  const across =
    slope && inner < -half && outer > half ? [inner, -half, half, outer] : [inner, outer];
  const columns = across.length;
  const vertices: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  let travelled = 0;
  path.samples.forEach((s, i) => {
    if (i) travelled += s.p.distanceTo(path.samples[i - 1].p);
    for (const r of across) {
      const drop = slope * Math.max(0, Math.abs(r) - half);
      vertices.push(s.p.x + s.right.x * r, s.p.y + height - drop, s.p.z + s.right.z * r);
      uvs.push((r - inner) / 4, travelled / 4);
    }
    if (i < path.samples.length - 1)
      for (let c = 0; c < columns - 1; c++) {
        const k = i * columns + c;
        indices.push(k, k + 1, k + columns, k + 1, k + columns + 1, k + columns);
      }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
/** Everything about the active circuit that geometry, physics and rules need to agree on. */
export function createCircuitRuntime(def: CircuitDef, track: Track) {
  const shortcuts = def.shortcuts.map((s) => shortcutPath(track, s));
  // Main-track barrier gaps where a shortcut crosses the run-off band.
  const openings: { side: number; start: number; end: number }[] = [];
  for (const path of shortcuts) {
    // Full searches: a shortcut's nearest circuit point jumps between distant sections.
    for (const s of path.samples) {
      const q = track.nearest(s.p.x, s.p.z);
      const edge = Math.abs(q.offset);
      if (edge > ROAD_HALF - 2 && edge < GRAVEL_EDGE + path.spec.width) {
        const margin = path.spec.width / 2 + 4;
        openings.push({
          side: Math.sign(q.offset),
          start: q.distance - margin,
          end: q.distance + margin,
        });
      }
    }
  }
  const wrap = (d: number) => ((d % track.length) + track.length) % track.length;
  function barrierOpen(distance: number, side: number) {
    const d = wrap(distance);
    return openings.some((o) => o.side === side && d >= o.start && d <= o.end);
  }
  /** The shortcut under (x, z), once clear of the main road; the junction belongs to the road. */
  function onShortcut(x: number, z: number, margin = 3) {
    if (!shortcuts.length || Math.abs(track.nearest(x, z).offset) < ROAD_HALF + 1) return undefined;
    for (const path of shortcuts) {
      const half = path.spec.width / 2 + margin;
      for (const s of path.samples)
        if (
          Math.abs(s.p.x - x) < half &&
          Math.abs(s.p.z - z) < half &&
          Math.hypot(s.p.x - x, s.p.z - z) < half
        )
          return path;
    }
  }
  /** Distance and height of the nearest shortcut centreline, for carving terrain. */
  function shortcutGround(x: number, z: number) {
    let best = Infinity,
      y = 0;
    for (const path of shortcuts)
      for (const s of path.samples) {
        const d = (s.p.x - x) ** 2 + (s.p.z - z) ** 2;
        if (d < best) {
          best = d;
          y = s.p.y;
        }
      }
    return { distance: Math.sqrt(best), y };
  }
  function zoneAt(distance: number, offset: number): SurfaceZone | undefined {
    const d = wrap(distance);
    return def.zones.find(
      (zone) => d >= zone.start && d <= zone.end && Math.abs(offset - zone.lane) <= zone.width / 2,
    );
  }
  const edge = def.ramps.length
    ? ROAD_HALF
    : def.theme === 'rally'
      ? RALLY_HALF
      : def.theme === 'pass'
        ? PASS_HALF
        : def.theme === 'city'
          ? 8.8
          : 8.25;
  function surfaceOnRoad(distance: number, offset: number): SurfaceKind | undefined {
    if (
      (def.theme === 'pass' || (def.theme === 'alpine' && !def.ramps.length)) &&
      Math.abs(offset) > edge
    )
      return 'dirt';
    const zone = zoneAt(distance, offset);
    if (zone) return zone.kind;
    if (def.theme === 'rally')
      return paved(distance) ? undefined : Math.abs(offset) > edge ? 'mud' : 'dirt';
    return undefined;
  }
  function surfaceAt(x: number, z: number, hint?: number): SurfaceKind | undefined {
    const shortcut = onShortcut(x, z, 0);
    if (shortcut) return shortcut.spec.surface === 'dirt' ? 'dirt' : undefined;
    const q = track.nearest(x, z, hint);
    return surfaceOnRoad(q.distance, q.offset);
  }
  return {
    def,
    edge,
    // The outer face of the playable road, shared with the rigid barrier.
    barrier:
      def.theme === 'city' ? 10.5 : def.theme === 'pass' || def.theme === 'rally' ? 11.8 : 20.6,
    track,
    shortcuts,
    openings,
    barrierOpen,
    onShortcut,
    shortcutGround,
    zoneAt,
    surfaceAt,
    surfaceOnRoad,
  };
}
export type CircuitRuntime = ReturnType<typeof createCircuitRuntime>;
