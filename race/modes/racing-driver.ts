import * as THREE from 'three';
import type { SurfaceZone } from '../track/circuits.ts';
import type { Track } from '../track/path.ts';
import type { VehicleState, DriveInput } from '../vehicle/state.ts';
import { showcaseInput } from './showcase-driver.ts';
import { RAMPS } from '../track/stunt-layout.ts';
import { recoverDriver } from './driver-recovery.ts';
export interface RaceTraffic {
  id: number;
  distance: number;
  lane: number;
  speed: number;
}
export function signedRaceGap(a: number, b: number, length: number) {
  return ((((a - b + length / 2) % length) + length) % length) - length / 2;
}
export function rubberBandPace(playerDistance: number, ownDistance: number, skill = 1) {
  return skill * THREE.MathUtils.clamp(1 + (playerDistance - ownDistance) / 600, 0.9, 1.1);
}
/** A wheel pair must be wholly on a ramp or wholly clear of its side wall. */
export function safeRampLane(distance: number, lane: number, focus = false) {
  for (const ramp of RAMPS) {
    if (distance < ramp.distance - 60 || distance > ramp.distance + ramp.length + 30) continue;
    if (focus) return ramp.lane;
    const lateral = Math.abs(lane - ramp.lane),
      half = ramp.width / 2;
    if (lateral < half - 1.2 || lateral > half + 1.2) continue;
    if (ramp.lane === 0) return THREE.MathUtils.clamp(lane, -half + 1.3, half - 1.3);
    return Math.sign(ramp.lane) * (Math.abs(ramp.lane) - half - 1.3);
  }
  return lane;
}
export class RacingDriver {
  readonly id: number;
  readonly skill: number;
  preferredLane: number;
  lane: number;
  decision = 0;
  private readonly ahead: { gap: number; lane: number; speed: number }[] = [];
  fixedLine = false;
  targetLane: number;
  private readonly zones: readonly SurfaceZone[];
  constructor(id: number, lane: number, skill = 1, zones: readonly SurfaceZone[] = []) {
    this.zones = zones;
    this.id = id;
    this.skill = skill;
    this.preferredLane = [-8.8, -5.2, -1.75, 1.75, 5.2, 8.8][id % 6];
    this.lane = this.targetLane = lane;
  }
  reset(lane: number) {
    this.lane = this.targetLane = lane;
    this.decision = 0;
  }
  command(
    track: Track,
    state: VehicleState,
    distance: number,
    playerDistance: number,
    traffic: RaceTraffic[],
    dt: number,
  ): DriveInput {
    const q = track.nearest(state.x, state.z),
      pace = rubberBandPace(playerDistance, distance, this.skill);
    this.decision -= dt;
    let speedLimit = Infinity;
    const ahead = this.ahead;
    let count = 0;
    for (const other of traffic) {
      if (other.id === this.id) continue;
      const entry = ahead[count] || (ahead[count] = { gap: 0, lane: 0, speed: 0 });
      entry.gap = signedRaceGap(other.distance, distance, track.length);
      entry.lane = other.lane;
      entry.speed = other.speed;
      count++;
    }
    ahead.length = count;
    if (this.decision <= 0) {
      this.decision = 0.25;
      const turn = track
        .at(q.distance + 30)
        .t.clone()
        .cross(q.t).y;
      this.targetLane =
        distance < 100 ? q.offset : THREE.MathUtils.clamp(this.preferredLane + turn * 5, -10, 10);
      if (track.offroad) {
        this.targetLane = THREE.MathUtils.clamp(this.targetLane, -6.8, 6.8);
        const mud = this.zones.find(
          (z) => z.kind === 'mud' && q.distance >= z.start - 68 && q.distance < z.end,
        );
        if (mud) {
          const dry = -Math.sign(mud.lane) * (this.id % 2 ? 4 : 7.3);
          if (!ahead.some((o) => o.gap > -9 && o.gap < 23 && Math.abs(o.lane - dry) < 2.6))
            this.targetLane = dry;
        }
      }
      const blocker = ahead.find(
        (o) => o.gap > 0 && o.gap < 29 && Math.abs(o.lane - q.offset) < 2.5,
      );
      if (blocker && !this.fixedLine) {
        const lanes = [-8.8, -5.2, -1.75, 1.75, 5.2, 8.8].sort(
          (a, b) => Math.abs(a - q.offset) - Math.abs(b - q.offset),
        );
        const free = lanes.find(
          (lane) => !ahead.some((o) => o.gap > -12 && o.gap < 30 && Math.abs(o.lane - lane) < 2.5),
        );
        if (free !== undefined) this.targetLane = free;
      }
    }
    if (!RAMPS.length) this.targetLane = THREE.MathUtils.clamp(this.targetLane, -6.6, 6.6);
    this.targetLane = safeRampLane(q.distance, this.targetLane, this.fixedLine);
    this.lane = THREE.MathUtils.damp(this.lane, this.targetLane, 1.8, dt);
    for (const o of ahead)
      if (o.gap > 0 && o.gap < 22 && Math.abs(o.lane - q.offset) < 2.25)
        speedLimit = Math.min(speedLimit, Math.max(0, o.speed + (o.gap - 7) * 1.1));
    const drive = showcaseInput(
      track,
      state,
      q.distance,
      this.lane,
      track.offroad ? pace * 0.93 : pace,
    );
    const underpass = RAMPS.length > 0 && q.distance > 2750 && q.distance < 2925;
    if (underpass) speedLimit = Math.min(speedLimit, 48);
    if (state.speed > speedLimit + 0.5) {
      drive.throttle = 0;
      drive.brake = 0.8;
    }
    const straight = [0, 25, 50, 75].every(
      (d) => track.tangentAngle(q.distance + d, q.distance + d + 15) / 15 < 0.0035,
    );
    const charged = state.boost > 0.2 ? state.nitro > 0.025 : state.nitro > 0.45;
    drive.nitro =
      !underpass &&
      straight &&
      charged &&
      !state.boostLocked &&
      state.speed > 16 &&
      state.speed < 64 &&
      drive.brake === 0 &&
      speedLimit > state.speed + 3 &&
      (playerDistance - distance > 5 || state.nitro > 0.8);
    return recoverDriver(state, drive, dt);
  }
}
