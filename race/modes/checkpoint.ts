import type { PhysicsCar } from '../physics/engine.ts';
import { BARRIER_OFFSET, type Track } from '../track/path.ts';
import { RAMPS, STUNT_GAP } from '../track/stunt-layout.ts';
import type { LapProgress } from '../vehicle/state.ts';
export function safeCheckpoint(distance: number) {
  if (distance >= STUNT_GAP.start - 2 && distance <= STUNT_GAP.end + 2)
    return RAMPS.find((r) => r.kind === 'gap')!.distance - 12;
  const ramp = RAMPS.find(
    (r) => distance >= r.distance - 2 && distance <= r.distance + r.length + 4,
  );
  return ramp ? ramp.distance - 12 : distance;
}
export function moveProgressToCheckpoint(progress: LapProgress, distance: number) {
  let delta = distance - progress.last;
  if (delta > progress.length / 2) delta -= progress.length;
  if (delta < -progress.length / 2) delta += progress.length;
  progress.progress += Math.min(0, delta);
  progress.last = distance;
}
export class CheckpointRecovery {
  outsideTime = 0;
  stationaryTime = 0;
  /** Legal ground beyond the barriers, such as a shortcut. */
  allowOutside?: (x: number, z: number) => boolean;
  reset() {
    this.outsideTime = this.stationaryTime = 0;
  }
  update(car: PhysicsCar, track: Track, dt: number, attempting = false) {
    const q = track.nearest(car.state.x, car.state.z);
    const outside =
      Math.abs(q.offset) > (car.engine.runtime?.barrier ?? BARRIER_OFFSET) + 0.6 &&
      !this.allowOutside?.(car.state.x, car.state.z);
    this.outsideTime = outside ? this.outsideTime + dt : 0;
    this.stationaryTime = attempting && car.velocity.length() < 1.5 ? this.stationaryTime + dt : 0;
    if (car.current.position.y < q.p.y - 12 || this.outsideTime > 4 || this.stationaryTime > 8) {
      this.reset();
      return safeCheckpoint(q.distance);
    }
    return null;
  }
}
export function restoreCheckpoint(car: PhysicsCar, distance: number) {
  const nitro = car.state.nitro,
    damage = car.state.damage,
    score = car.stunt.score,
    landings = car.stunt.landings,
    milestones = [...car.stunt.milestones];
  car.reset(distance, 0);
  car.state.nitro = nitro;
  car.state.damage = damage;
  car.stunt.score = score;
  car.stunt.landings = landings;
  car.stunt.milestones.push(...milestones);
}
