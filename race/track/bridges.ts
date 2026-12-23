import * as THREE from 'three';
import { structures, atOffset } from './landscape.ts';
import { SPANS } from './sections.ts';
import { surfaceMaterial } from './pbr.ts';
import type { Track } from './path.ts';

export function crossings(scene: THREE.Scene, track: Track, boundary: number) {
  const batch = structures(scene);
  const iron = surfaceMaterial('metal_plate', { worldTile: 3, metalness: 0.53, color: 0x72818a });
  const oxide = surfaceMaterial('dirty_concrete', {
    worldTile: 3,
    metalness: 0.28,
    color: 0xb34723,
  });
  const cement = surfaceMaterial('dirty_concrete', { worldTile: 5, metalness: 0, color: 0xddd7ce });
  const wire = new THREE.MeshStandardMaterial({ color: 0x46545b, metalness: 0.52, roughness: 0.5 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xdcd7c1, roughness: 0.86 });
  const r = boundary + 0.46;
  const at = (d: number, x: number, y: number) => atOffset(track, d, x, y);
  for (const { start, end, kind } of SPANS) {
    const cable = kind === 'cable';
    for (let d: number = start; d <= end; d += 8) {
      const side = (s: number, y: number, delta = 0) => at(d + delta, r * s, y);
      const portal = !cable || d === start + 16 || d === end - 16;
      const height = cable ? 27 : 8.6;
      if (portal) {
        batch.beam(cable ? cement : oxide, side(-1, height), side(1, height), 0.54, 0.58);
        for (const s of [-1, 1]) {
          batch.beam(iron, side(s, height - 2), at(d, (r - 2) * s, height), 0.27);
          batch.beam(
            cable ? cement : oxide,
            side(s, cable ? -90 : -1.4),
            side(s, height + 0.28),
            cable ? 1.42 : 0.49,
          );
        }
      }
      if (d === start || d === end)
        batch.beam(iron, at(d, -boundary, 0.014), at(d, boundary, 0.014), 0.06, 0.09);
      if (d === end) continue;
      // Edge markings and expansion joints pick out the transition to the bridge.
      for (const s of [-1, 1]) {
        for (let j = 0; j < 8; j += 2)
          batch.beam(
            paint,
            at(d + j, 9.85 * s, 0.027),
            at(d + j + 2, 9.85 * s, 0.027),
            0.15,
            0.018,
          );
      }
      batch.beam(paint, at(d, 0, 0.025), at(d + 3, 0, 0.025), 0.14, 0.02);
      batch.beam(iron, side(-1, -0.83), side(1, -0.83), 0.44, 1.14);
      for (const s of [-1, 1]) {
        batch.beam(cement, side(s, -0.42), side(s, -0.42, 8), 0.78, 1);
        batch.beam(iron, side(s, -1.28), side(s, -1.28, 8), 0.52, 1);
        if (!cable) {
          batch.beam(oxide, side(s, height), side(s, height, 8), 0.61, 0.65);
          batch.beam(oxide, side(s, 0.6), side(s, height, 8), 0.39);
          batch.beam(iron, side(s, height), side(-s, height, 8), 0.15);
        } else {
          const tower = d < start + 48 ? start + 16 : end - 16;
          for (const delta of [0, 2, 4, 6]) {
            if (d + delta === tower) continue;
            batch.beam(wire, at(tower, r * s, height - 1), side(s, 0.45, delta), 0.105);
          }
        }
      }
    }
  }
  batch.flush();
}
