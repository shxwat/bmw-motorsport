import type { VehicleState } from '../vehicle/legacy-model.ts';
// Includes the full 4.97 m body and mirrors, plus a small contact skin.
export const CAR_HALF_LENGTH = 2.51,
  CAR_HALF_WIDTH = 1.07;
export interface ContactBody {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  inverseMass?: number;
}
export interface CarContact {
  nx: number;
  nz: number;
  depth: number;
}
export interface CollisionEvent {
  a: number;
  b: number;
  x: number;
  z: number;
  nx: number;
  nz: number;
  speed: number;
}
/** Four-axis SAT for the same oriented footprint used by every driver. */
export function carContact(
  a: Pick<ContactBody, 'x' | 'z' | 'yaw'>,
  b: Pick<ContactBody, 'x' | 'z' | 'yaw'>,
): CarContact | null {
  const af = { x: -Math.sin(a.yaw), z: -Math.cos(a.yaw) },
    ar = { x: Math.cos(a.yaw), z: -Math.sin(a.yaw) };
  const bf = { x: -Math.sin(b.yaw), z: -Math.cos(b.yaw) },
    br = { x: Math.cos(b.yaw), z: -Math.sin(b.yaw) };
  const dx = a.x - b.x,
    dz = a.z - b.z;
  let depth = Infinity,
    nx = 0,
    nz = 0;
  for (const axis of [af, ar, bf, br]) {
    const radiusA =
      CAR_HALF_LENGTH * Math.abs(af.x * axis.x + af.z * axis.z) +
      CAR_HALF_WIDTH * Math.abs(ar.x * axis.x + ar.z * axis.z);
    const radiusB =
      CAR_HALF_LENGTH * Math.abs(bf.x * axis.x + bf.z * axis.z) +
      CAR_HALF_WIDTH * Math.abs(br.x * axis.x + br.z * axis.z);
    const projection = dx * axis.x + dz * axis.z,
      overlap = radiusA + radiusB - Math.abs(projection);
    if (overlap <= 0) return null;
    if (overlap < depth) {
      depth = overlap;
      const sign = projection < 0 ? -1 : 1;
      nx = axis.x * sign;
      nz = axis.z * sign;
    }
  }
  return { nx, nz, depth };
}
function separate(a: ContactBody, b: ContactBody, contact: CarContact) {
  const ma = a.inverseMass ?? 1,
    mb = b.inverseMass ?? 1,
    total = ma + mb;
  if (total === 0) return;
  const { nx, nz, depth } = contact,
    correction = (depth + 0.006) / total;
  a.x += nx * correction * ma;
  a.z += nz * correction * ma;
  b.x -= nx * correction * mb;
  b.z -= nz * correction * mb;
  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (closing < 0) {
    const impulse = (-closing * 1.025) / total;
    a.vx += nx * impulse * ma;
    a.vz += nz * impulse * ma;
    b.vx -= nx * impulse * mb;
    b.vz -= nz * impulse * mb;
  }
}
/** Resolve the entire field together; repeat so a correction cannot embed a third car. */
export function solveCarContacts(
  bodies: ContactBody[],
  constrain?: (body: ContactBody, index: number) => void,
  onContact?: (event: CollisionEvent) => void,
) {
  let contacts = 0;
  for (let iteration = 0; iteration < 64; iteration++) {
    bodies.forEach((body, index) => constrain?.(body, index));
    let hit = false;
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i],
          b = bodies[j];
        if (Math.hypot(a.x - b.x, a.z - b.z) > 6) continue;
        const contact = carContact(a, b);
        if (!contact) continue;
        const speed = -((a.vx - b.vx) * contact.nx + (a.vz - b.vz) * contact.nz);
        if (speed > 1)
          onContact?.({
            a: i,
            b: j,
            x: (a.x + b.x) / 2,
            z: (a.z + b.z) / 2,
            nx: contact.nx,
            nz: contact.nz,
            speed,
          });
        separate(a, b, contact);
        hit = true;
        contacts++;
      }
    if (!hit) break;
  }
  return contacts;
}
/** Compatibility for callers colliding with a fixed obstacle. */
export function resolveCarContact(
  s: VehicleState,
  rival: { x: number; z: number; yaw: number; speed: number },
) {
  const other = {
    ...rival,
    vx: -Math.sin(rival.yaw) * rival.speed,
    vz: -Math.cos(rival.yaw) * rival.speed,
    inverseMass: 0,
  };
  const contact = carContact(s, other);
  if (!contact) return false;
  separate(s, other, contact);
  s.speed = -Math.sin(s.yaw) * s.vx - Math.cos(s.yaw) * s.vz;
  return true;
}
