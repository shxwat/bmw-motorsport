import * as THREE from 'three';
import type { Track } from '../track/path.ts';
import type { VehicleState } from '../vehicle/legacy-model.ts';
import { solveCarContacts, type ContactBody } from '../physics/legacy-collision.ts';
import { resolveTrackBarrier } from '../physics/legacy-barriers.ts';
import type { CollisionEvent } from '../physics/legacy-collision.ts';
import { planTraffic } from './traffic.ts';
export interface RivalMotion {
  distance: number;
  lane: number;
  speed: number;
  laneVelocity: number;
  headingOffset: number;
  yaw: number;
  previousDistance: number;
  previousLane: number;
  previousYaw: number;
  aiTimer: number;
  targetLane: number;
  targetSpeed: number;
}
/** Invert the actual lane-offset render curve, rather than snapping to its centreline. */
function projectContact(track: Track, body: ContactBody, r: RivalMotion) {
  for (let iteration = 0; iteration < 5; iteration++) {
    const q = track.at(r.distance),
      x = q.p.x + q.right.x * r.lane,
      z = q.p.z + q.right.z * r.lane;
    const ex = body.x - x,
      ez = body.z - z;
    if (Math.hypot(ex, ez) < 1e-7) break;
    const a = track.at(r.distance - 0.05),
      b = track.at(r.distance + 0.05);
    const dx = (b.p.x + b.right.x * r.lane - a.p.x - a.right.x * r.lane) / 0.1;
    const dz = (b.p.z + b.right.z * r.lane - a.p.z - a.right.z * r.lane) / 0.1;
    const det = dx * q.right.z - dz * q.right.x;
    if (Math.abs(det) < 0.1) break;
    r.distance += THREE.MathUtils.clamp((ex * q.right.z - ez * q.right.x) / det, -8, 8);
    r.lane += (dx * ez - dz * ex) / det;
  }
}
/** AI proposes motion, then every car participates in the same physical contact solve. */
export function stepRaceField(
  track: Track,
  player: VehicleState,
  playerDistance: number,
  rivals: RivalMotion[],
  dt: number,
  onImpact?: (event: CollisionEvent) => void,
) {
  const playerRoad = track.nearest(player.x, player.z, track.at(playerDistance).index);
  const hints = [playerRoad.index];
  const trafficCars = rivals.map((r, id) => ({
    id,
    distance: r.distance,
    lane: r.lane,
    speed: r.speed,
  }));
  const bodies: ContactBody[] = [player];
  for (const [id, r] of rivals.entries()) {
    r.previousDistance = r.distance;
    r.previousLane = r.lane;
    r.previousYaw = r.yaw;
    r.aiTimer += dt;
    if (r.aiTimer > 0.1) {
      r.aiTimer = 0;
      let turn = 0;
      for (const d of [0, 25, 50])
        turn = Math.max(
          turn,
          track.at(r.distance + d).t.angleTo(track.at(r.distance + d + 18).t) / 18,
        );
      const traffic = planTraffic(
        trafficCars[id],
        trafficCars,
        { distance: playerDistance, lane: playerRoad.offset },
        track.length,
      );
      r.targetLane = traffic.targetLane;
      r.targetSpeed = Math.min(
        traffic.speedLimit,
        Math.min(43, Math.sqrt(7 / Math.max(0.001, turn))) * [1, 0.95, 0.91][id],
      );
    }
    const desiredLaneVelocity = THREE.MathUtils.clamp((r.targetLane - r.lane) * 2.2, -2.2, 2.2);
    r.laneVelocity = THREE.MathUtils.damp(r.laneVelocity, desiredLaneVelocity, 8, dt);
    r.lane += r.laneVelocity * dt;
    r.speed += THREE.MathUtils.clamp(r.targetSpeed - r.speed, -12 * dt, 8 * dt);
    r.distance += r.speed * dt;
    const q = track.at(r.distance),
      heading = -Math.atan2(r.laneVelocity, Math.max(5, r.speed));
    r.headingOffset = THREE.MathUtils.damp(r.headingOffset, heading, 6, dt);
    r.yaw = Math.atan2(-q.t.x, -q.t.z) + r.headingOffset;
    const length = Math.hypot(q.t.x, q.t.z),
      fx = q.t.x / length,
      fz = q.t.z / length;
    hints.push(q.index);
    bodies.push({
      x: q.p.x + q.right.x * r.lane,
      z: q.p.z + q.right.z * r.lane,
      yaw: r.yaw,
      vx: fx * r.speed + q.right.x * r.laneVelocity,
      vz: fz * r.speed + q.right.z * r.laneVelocity,
    });
  }
  const proposed = bodies.map((b) => ({ x: b.x, z: b.z }));
  const hits = solveCarContacts(
    bodies,
    (body, index) => {
      const wall = resolveTrackBarrier(track, body, hints[index]);
      if (wall && wall.speed > 1) onImpact?.({ a: index, b: -1, ...wall });
    },
    onImpact,
  );
  player.speed = -Math.sin(player.yaw) * player.vx - Math.cos(player.yaw) * player.vz;
  for (const [i, r] of rivals.entries()) {
    const body = bodies[i + 1];
    if (Math.hypot(body.x - proposed[i + 1].x, body.z - proposed[i + 1].z) > 1e-8)
      projectContact(track, body, r);
    const q = track.at(r.distance),
      length = Math.hypot(q.t.x, q.t.z);
    r.speed = Math.max(0, (body.vx * q.t.x + body.vz * q.t.z) / length);
    r.laneVelocity = THREE.MathUtils.clamp(body.vx * q.right.x + body.vz * q.right.z, -4.5, 4.5);
  }
  return hits;
}
