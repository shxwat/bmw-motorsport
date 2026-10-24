import * as THREE from 'three';
import type { PhysicsCar } from '../physics/engine.ts';
import type { Track } from '../track/path.ts';
import { RAMPS, type RampSpec } from '../track/stunt-layout.ts';
import { rewardNitro } from '../vehicle/nitro.ts';
export class StuntTracker {
  readonly track: Track;
  readonly launchForward = new THREE.Vector3();
  readonly milestones: string[] = [];
  onEvent?: (stage: string) => void;
  phase = 'idle';
  score = 0;
  airtime = 0;
  rotation = 0;
  perfect = false;
  landings = 0;
  cinematicRemaining = 0;
  landingFlash = 0;
  active = false;
  lastGrounded = 4;
  landingWait = 0;
  ramp?: RampSpec;
  constructor(track: Track) {
    this.track = track;
  }
  reset() {
    this.score = this.airtime = this.rotation = this.landings = 0;
    this.phase = 'idle';
    this.cinematicRemaining = this.landingFlash = this.landingWait = 0;
    this.active = false;
    this.lastGrounded = 4;
    this.perfect = false;
    this.milestones.length = 0;
  }
  emit(stage: string) {
    this.phase = stage;
    if (!this.milestones.includes(stage)) this.milestones.push(stage);
    this.onEvent?.(stage);
  }
  step(car: PhysicsCar, dt: number) {
    const q = this.track.nearest(car.state.x, car.state.z);
    if (!this.active && this.lastGrounded > 0 && car.grounded === 0 && car.velocity.y > 1) {
      const ramp = RAMPS.find(
        (r) =>
          q.distance >= r.distance + r.length - 6 &&
          q.distance < r.distance + r.length + 30 &&
          Math.abs(q.offset - r.lane) < r.width / 2 + 1,
      );
      if (ramp) {
        this.ramp = ramp;
        this.active = true;
        this.airtime = this.rotation = this.landingWait = 0;
        this.perfect = false;
        this.cinematicRemaining = 1.2;
        this.launchForward.set(0, 0, 1).applyQuaternion(car.current.rotation).setY(0).normalize();
        if (ramp.kind === 'barrel') {
          car.airTrick = true;
          car.body.applyTorqueImpulse(
            this.launchForward.clone().multiplyScalar(Math.sign(ramp.bank) * 8500),
            true,
          );
        }
        this.emit('ramp-takeoff');
      }
    }
    if (this.active) {
      this.airtime += dt;
      const spin = new THREE.Vector3().copy(car.body.angvel()).dot(this.launchForward);
      this.rotation += Math.abs(spin) * dt;
      if (this.airtime > 0.12 && this.phase === 'ramp-takeoff') this.emit('airborne');
      if (car.grounded > 0 && this.airtime > 0.2) this.landingWait += dt;
      if (this.landingWait > 0 && (car.grounded === 4 || this.landingWait > 0.2)) {
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(car.current.rotation);
        this.perfect = car.grounded === 4 && up.y > Math.cos(THREE.MathUtils.degToRad(15));
        this.score +=
          Math.round(this.airtime * 350) +
          Math.floor(this.rotation / (Math.PI * 2)) * 900 +
          (this.perfect ? 500 : 100);
        rewardNitro(car.state, this.perfect ? 0.45 : 0.16);
        this.landings++;
        this.active = false;
        car.airTrick = false;
        this.landingFlash = 1.7;
        this.cinematicRemaining = Math.min(this.cinematicRemaining, 0.25);
        this.emit('landing');
      }
    }
    this.lastGrounded = car.grounded;
  }
  visual(dt: number) {
    this.cinematicRemaining = Math.max(0, this.cinematicRemaining - dt);
    this.landingFlash = Math.max(0, this.landingFlash - dt);
    if (!this.active && this.landingFlash === 0) this.phase = 'idle';
  }
  get timeScale() {
    return this.cinematicRemaining > 0 ? 0.25 : 1;
  }
}
