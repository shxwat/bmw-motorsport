import * as THREE from 'three';
import { structures, atOffset } from '../landscape.ts';
import { surfaceMaterial } from '../pbr.ts';
import { venueLabel } from '../venue.ts';
import type { ThemeContext } from './jungle.ts';

export function raceFacilities({ scene, track, random, ground }: ThemeContext) {
  const batch = structures(scene);
  const steel = new THREE.MeshStandardMaterial({
    color: 0x647277,
    metalness: 0.73,
    roughness: 0.46,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x1c2329,
    metalness: 0.43,
    roughness: 0.63,
  });
  const lights = new THREE.MeshStandardMaterial({ color: 0xdde4dd, metalness: 0.3 });
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.8, 5.9, 6.1) });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x38555f,
    roughness: 0.13,
    metalness: 0.71,
  });
  const orange = new THREE.MeshStandardMaterial({ color: 0xe95415 });
  const cement = surfaceMaterial('dirty_concrete', {
    worldTile: 2.8,
    metalness: 0,
    color: 0xe5e3db,
  });
  const at = (d: number, x: number, y: number) => atOffset(track, d, x, y);
  const panels = [
    ['ALPINE    /    MOTORSPORT PARK', '#122129', '#f5f6ef'],
    ['M    D R I V E', '#eeeee9', '#151c26'],
    ['GRAND PRIX', '#9a211c', '#ffffff'],
  ].map(
    ([title, bg, fg]) => new THREE.MeshBasicMaterial({ map: venueLabel(title, bg, fg, 1024, 132) }),
  );
  for (const [idx, d] of [204, 682, 1462, 2124, 3050].entries()) {
    const q = track.at(d),
      yaw = Math.atan2(-q.t.x, -q.t.z);
    for (const s of [-1, 1]) {
      for (const delta of [-1, 1]) {
        batch.beam(steel, at(d + delta, s * 21.7, -0.8), at(d + delta, s * 21.7, 8.5), 0.37);
        if (s > 0)
          batch.beam(steel, at(d + delta, s * 21.7, 8.28), at(d + delta, -s * 21.7, 8.28), 0.27);
      }
      for (let i = 0; i < 4; i++)
        batch.beam(
          steel,
          at(d + (i % 2 ? 1 : -1), s * 21.7, 2 * i),
          at(d + (i % 2 ? -1 : 1), s * 21.7, 2 * i + 2),
          0.15,
        );
    }
    batch.box(dark, at(d, 0, 7.16), 44.2, 2.37, 2.34, yaw);
    for (const x of [-14, 0, 14])
      batch.box(
        panels[(idx + (x === 0 ? 1 : 0)) % 3],
        at(d - 1.205, x, 7.16),
        13.98,
        2.05,
        0.09,
        yaw,
      );
    for (let j = -20; j <= 20; j += 4)
      batch.box(steel, at(d - 1.31, j, 8.4), 0.12, 0.12, 0.76, yaw);
  }
  // Sector fencing, marshal stations and stadium lighting.
  for (let d = 172; d < track.length - 130; d += 83) {
    const q = track.at(d),
      s = q.t.dot(track.at(d + 56).right) > 0 ? 1 : -1;
    const yaw = Math.atan2(q.t.x, q.t.z);
    const x = s * 25;
    const pos = at(d, x, 0);
    if (track.nearest(pos.x, pos.z).error < 23) continue;
    batch.beam(steel, at(d, x, -1), at(d, x, 15), 0.27);
    batch.box(dark, at(d, x, 15), 3.1, 1.5, 0.35, yaw);
    for (let i = -2; i <= 2; i++)
      for (const h of [14.66, 15.32])
        batch.box(lamp, at(d - 0.22, x + i * 0.59, h), 0.49, 0.51, 0.14, yaw);
    if (random() < 0.53) {
      batch.box(cement, at(d + 5, x, 1), 3.6, 3.7, 6, yaw);
      batch.box(glass, at(d + 5, x, 3.62), 3.6, 1.55, 6, yaw);
      batch.box(lights, at(d + 5, x, 4.52), 4.17, 0.32, 6.37, yaw);
      batch.box(orange, at(d + 5, x - s * 1.87, 2.56), 0.22, 0.47, 5.94, yaw);
    }
    for (let j = 0; j < 5; j++) {
      const z = d + j * 5;
      batch.box(
        panels[Math.floor(d / 83) % 3],
        at(z, s * 20.32, 1.12),
        4.95,
        1.37,
        0.17,
        Math.atan2(-s * track.at(z).right.x, -s * track.at(z).right.z),
      );
    }
  }
  // Parked transporters sit in the paddock behind the pit garages.
  for (let j = 0; j < 14; j++) {
    const x = 48,
      z = -j * 12;
    const y = ground(x, z);
    batch.box(j % 3 ? lights : dark, new THREE.Vector3(x, y + 2.16, z), 12, 3.2, 2.7);
    batch.box(glass, new THREE.Vector3(x - 7.42, y + 1.93, z), 2.7, 2.88, 2.63);
    for (const wheel of [-7, -4, 4, 5])
      batch.box(dark, new THREE.Vector3(x + wheel, y + 0.44, z), 0.85, 0.89, 2.75);
  }
  batch.flush();
}
