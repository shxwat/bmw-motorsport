import type { Track } from '../../race/track/path.ts';
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH, type ContactBody } from './legacy-collision.ts';
export const BARRIER_INNER = 12.55;
export interface WallImpact {
  x: number;
  z: number;
  nx: number;
  nz: number;
  speed: number;
}
/** Resolve the perimeter, including bumpers and diagonal corners, against the actual curved wall. */
export function resolveTrackBarrier(
  track: Track,
  body: ContactBody,
  hint?: number,
): WallImpact | null {
  const centre = track.nearest(body.x, body.z, hint);
  if (centre.error < BARRIER_INNER - Math.hypot(CAR_HALF_LENGTH, CAR_HALF_WIDTH) - 0.08)
    return null;
  let impact: WallImpact | null = null;
  for (let iteration = 0; iteration < 8; iteration++) {
    const fx = -Math.sin(body.yaw),
      fz = -Math.cos(body.yaw),
      rx = Math.cos(body.yaw),
      rz = -Math.sin(body.yaw);
    let deepest = 0,
      nx = 0,
      nz = 0,
      px = 0,
      pz = 0;
    for (const longitudinal of [-CAR_HALF_LENGTH, 0, CAR_HALF_LENGTH])
      for (const lateral of [-CAR_HALF_WIDTH, 0, CAR_HALF_WIDTH]) {
        if (longitudinal === 0 && lateral === 0) continue;
        const x = body.x + fx * longitudinal + rx * lateral,
          z = body.z + fz * longitudinal + rz * lateral;
        const q = track.nearest(x, z, hint),
          penetration = Math.abs(q.offset) - BARRIER_INNER;
        if (penetration > deepest) {
          deepest = penetration;
          const side = Math.sign(q.offset);
          nx = q.right.x * side;
          nz = q.right.z * side;
          px = x - nx * penetration;
          pz = z - nz * penetration;
        }
      }
    if (deepest <= 0.0001) break;
    body.x -= nx * (deepest + 0.012);
    body.z -= nz * (deepest + 0.012);
    const outward = body.vx * nx + body.vz * nz;
    if (outward > 0) {
      body.vx -= nx * outward * 1.12;
      body.vz -= nz * outward * 1.12;
      if (outward > 2) {
        body.vx *= 0.96;
        body.vz *= 0.96;
      }
      if (!impact || outward > impact.speed) impact = { x: px, z: pz, nx, nz, speed: outward };
    }
  }
  return impact;
}
