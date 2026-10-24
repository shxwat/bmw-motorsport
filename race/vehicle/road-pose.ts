import * as THREE from 'three';
import type { Track } from '../track/path.ts';
export interface Contact {
  x: number;
  y: number;
  z: number;
}
export function roadPose(
  track: Track,
  x: number,
  z: number,
  yaw: number,
  contacts: Contact[],
  hint?: number,
) {
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  const heights = contacts.map((c) =>
    track.heightAt(x - c.x * cos - c.z * sin, z + c.x * sin - c.z * cos, hint),
  );
  const front = contacts.map((c, i) => ({ c, h: heights[i] })).filter((v) => v.c.z > 0);
  const back = contacts.map((c, i) => ({ c, h: heights[i] })).filter((v) => v.c.z < 0);
  const left = contacts.map((c, i) => ({ c, h: heights[i] })).filter((v) => v.c.x < 0);
  const right = contacts.map((c, i) => ({ c, h: heights[i] })).filter((v) => v.c.x > 0);
  const avg = (a: typeof front, key: 'h' | 'x' | 'z') =>
    a.reduce((s, v) => s + (key === 'h' ? v.h : v.c[key]), 0) / a.length;
  const pitch = (avg(front, 'h') - avg(back, 'h')) / (avg(front, 'z') - avg(back, 'z'));
  const roll = (avg(right, 'h') - avg(left, 'h')) / (avg(right, 'x') - avg(left, 'x'));
  const forward = new THREE.Vector3(-sin, pitch, -cos).normalize();
  let side = new THREE.Vector3(-cos, roll, sin).normalize();
  const up = new THREE.Vector3().crossVectors(forward, side).normalize();
  side = new THREE.Vector3().crossVectors(up, forward).normalize();
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(side, up, forward),
  );
  // Lift by the highest wheel contact: no wheel is allowed to penetrate the road.
  let y = -Infinity;
  const rotated = contacts.map((c) => new THREE.Vector3(c.x, c.y, c.z).applyQuaternion(quaternion));
  rotated.forEach((v) => {
    y = Math.max(y, track.heightAt(x + v.x, z + v.z, hint) - v.y);
  });
  y += 0.008;
  return { position: new THREE.Vector3(x, y, z), quaternion, up };
}
export function interpolateHeading(from: number, to: number, alpha: number) {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * alpha;
}
