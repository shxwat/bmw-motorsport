import * as THREE from 'three';
import type { SurfaceZone } from '../track/circuits.ts';
import type { Track } from '../track/path.ts';
import type { VehicleState, DriveInput } from '../vehicle/state.ts';
import { racePlan } from './racing-line.ts';
import { showcaseInput, steerToLine } from './showcase-driver.ts';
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
  private demand = 0;
  private nitroCooldown = 0;
  fixedLine = false;
  targetLane: number;
  private readonly wet: boolean;
  private readonly zones: readonly SurfaceZone[];
  constructor(
    id: number,
    lane: number,
    skill = 1,
    zones: readonly SurfaceZone[] = [],
    wet = false,
  ) {
    this.zones = zones;
    this.wet = wet;
    this.id = id;
    this.skill = skill;
    this.preferredLane = [-8.8, -5.2, -1.75, 1.75, 5.2, 8.8][id % 6];
    this.lane = this.targetLane = lane;
  }
  reset(lane: number) {
    this.lane = this.targetLane = lane;
    this.decision = 0;
    this.demand = this.nitroCooldown = 0;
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
    const plan = racePlan(track, q.distance + Math.max(0, state.speed) * 0.13, this.wet);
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
      this.decision = 0.16 + this.id * 0.004;
      // Stay in the grid slot until moving, then use the outside of the turn
      // on entry and the inside at the apex. Keep different lines in traffic.
      const packed = ahead.some((o) => o.gap > -13 && o.gap < 28);
      const preferred = packed
        ? Math.sign(q.offset || this.preferredLane) * 3.4
        : this.preferredLane * 0.23;
      this.targetLane =
        distance < -25
          ? q.offset
          : this.fixedLine || RAMPS.length
            ? this.preferredLane
            : preferred + plan.lane * (packed ? 0.44 : 1);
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
      if (!this.fixedLine) {
        const blocker = ahead.find(
          (o) =>
            o.gap > 0 &&
            o.gap < 32 &&
            Math.abs(o.lane - q.offset) < 2.55 &&
            (o.speed < state.speed + 1.5 || o.gap < 13),
        );
        const safe = (lane: number) =>
          !ahead.some((o) => {
            const closing = Math.max(0, state.speed - o.speed);
            if (o.gap <= -8 || o.gap >= Math.min(38, 18 + closing)) return false;
            // The swept corridor matters while two cars are alongside.
            const projection =
              o.gap < 7
                ? THREE.MathUtils.clamp(o.lane, Math.min(q.offset, lane), Math.max(q.offset, lane))
                : lane;
            return Math.abs(projection - o.lane) < 2.65;
          });
        if (blocker || !safe(this.targetLane)) {
          let best = q.offset,
            score = Infinity;
          for (const lane of [-5.7, -2, 2, 5.7]) {
            if (!safe(lane) || Math.abs(lane - q.offset) > 5.1) continue;
            const cost =
              Math.abs(lane - q.offset) +
              0.36 * Math.abs(lane - this.lane) +
              0.25 * Math.abs(lane - this.targetLane);
            if (cost < score) {
              best = lane;
              score = cost;
            }
          }
          this.targetLane = best;
        }
        for (const o of ahead) {
          if (Math.abs(o.gap) > 6.4 || Math.abs(o.lane - q.offset) > 3.15) continue;
          const side = Math.sign(q.offset - o.lane);
          if (side && (this.targetLane - o.lane) * side < 2.9)
            this.targetLane = o.lane + side * 2.9;
        }
      }
    }
    if (!RAMPS.length) this.targetLane = THREE.MathUtils.clamp(this.targetLane, -6.12, 6.12);
    this.targetLane = safeRampLane(q.distance, this.targetLane, this.fixedLine);
    const delta = this.targetLane - this.lane;
    this.lane += THREE.MathUtils.clamp(delta * (1 - Math.exp(-2.5 * dt)), -4.4 * dt, 4.4 * dt);
    for (const o of ahead) {
      if (o.gap <= 0 || o.gap >= 46 || Math.abs(o.lane - q.offset) > 2.42) continue;
      // Allow the follower to close in from a distance without firing the
      // brakes at a binary threshold when the car in front lifts.
      const spacing = 5.5 + Math.max(0, state.speed) * 0.16;
      const closing = Math.max(0, o.gap - spacing);
      const limit = Math.sqrt(Math.max(0, o.speed) ** 2 + 2 * 6.6 * closing);
      speedLimit = Math.min(speedLimit, Math.max(0, limit + Math.min(0, o.gap - spacing) * 1.4));
    }
    const underpass = RAMPS.length > 0 && q.distance > 2750 && q.distance < 2925;
    if (underpass) speedLimit = Math.min(speedLimit, 48);
    let drive: DriveInput;
    if (RAMPS.length) {
      // The airborne route has calibrated ramp entry speeds and landing distances.
      drive = showcaseInput(track, state, q.distance, this.lane, pace);
      if (state.speed > speedLimit + 0.5) {
        drive.throttle = 0;
        drive.brake = 0.8;
      }
    } else {
      const target = Math.min(plan.speed * pace, speedLimit);
      const error = target - state.speed;
      const decel = plan.braking * pace * pace;
      const request = THREE.MathUtils.clamp(error * 2.95 - decel, -10, 6);
      // Keep the foot on one pedal through small changes in the speed
      // estimate. Cut power immediately for a closing gap or emergency.
      const emergency = state.speed > speedLimit + 3;
      this.demand = emergency
        ? request
        : THREE.MathUtils.damp(this.demand, request, request < 0 ? 15 : 10, dt);
      const accel = this.demand;
      drive = {
        throttle: THREE.MathUtils.clamp((accel + 1.1) / 4.6, 0, 1),
        brake: THREE.MathUtils.clamp((-accel - 1.45) / 8.2, 0, 1),
        steer: steerToLine(track, state, q.distance, this.lane),
        handbrake: false,
      };
    }
    const straight = plan.straight && plan.braking < 0.3;
    const charged = state.boost > 0.2 ? state.nitro > 0.025 : state.nitro > 0.45;
    this.nitroCooldown = Math.max(0, this.nitroCooldown - dt);
    drive.nitro =
      !this.nitroCooldown &&
      !underpass &&
      straight &&
      charged &&
      !state.boostLocked &&
      state.speed > 16 &&
      state.speed < Math.min(64, plan.speed * pace - 1.8) &&
      drive.brake === 0 &&
      speedLimit > state.speed + 3 &&
      (playerDistance - distance > 5 || state.nitro > 0.8);
    if (!drive.nitro && state.boost > 0.18) this.nitroCooldown = 0.85;
    return recoverDriver(state, drive, dt);
  }
}
