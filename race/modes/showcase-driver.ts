import { recoverDriver } from './driver-recovery.ts';
import type { Track } from '../track/path.ts';
import type { VehicleState, DriveInput } from '../vehicle/state.ts';
/** Pure pursuit in road space. Positive lane offsets lie to the driver's right. */
export function steerToLine(track: Track, s: VehicleState, distance: number, lane: number) {
  const target = track.at(distance + 8 + Math.abs(s.speed) * 0.3);
  const desired = Math.atan2(
    -(target.p.x + target.right.x * lane - s.x),
    -(target.p.z + target.right.z * lane - s.z),
  );
  const error = Math.atan2(Math.sin(desired - s.yaw), Math.cos(desired - s.yaw));
  return Math.max(
    -1,
    Math.min(
      1,
      Math.atan2(2 * 2.98 * Math.sin(error), 8 + Math.abs(s.speed) * 0.3) /
        (0.58 / (1 + Math.abs(s.speed) * 0.019)),
    ),
  );
}
/** Used by the visible hot-lap showcase and the circuit driving regression. */
export function showcaseInput(
  track: Track,
  s: VehicleState,
  distance: number,
  lane = 0,
  pace = 1,
): DriveInput {
  let curvature = 0;
  for (const d of [0, 15, 35, 55])
    curvature = Math.max(curvature, track.tangentAngle(distance + d, distance + d + 15) / 15);
  const speed = Math.min(44, Math.sqrt(6 / Math.max(0.002, curvature))) * pace;
  return {
    throttle: s.speed < speed ? 1 : 0,
    brake: s.speed > speed + 1 ? 0.65 : 0,
    steer: steerToLine(track, s, distance, lane),
    handbrake: false,
  };
}
/** Arcade showcase uses nitro only while the next 110 metres remain straight. */
export function arcadeShowcaseInput(track: Track, s: VehicleState, distance: number): DriveInput {
  const drive = showcaseInput(track, s, distance);
  // The underpass landing zone ends before a tight bend: approach at a safe launch speed.
  if (distance > 2750 && distance < 2925)
    return recoverDriver(s, {
      ...drive,
      throttle: s.speed < 47 ? 1 : 0,
      brake: s.speed > 49 ? 0.65 : 0,
      nitro: false,
    });
  const straight = [0, 25, 50, 75, 100].every(
    (d) => track.tangentAngle(distance + d, distance + d + 15) / 15 < 0.003,
  );
  const charged = s.boost > 0.2 ? s.nitro > 0.02 : s.nitro > 0.45;
  if (straight && charged && s.speed > 18 && s.speed < 64 && !s.boostLocked && s.wrecked === 0)
    return recoverDriver(s, { ...drive, throttle: 1, brake: 0, nitro: true });
  return recoverDriver(s, { ...drive, nitro: false });
}
