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
  lastAward = 0;
  airtime = 0;
  rotation = 0;
  perfect = false;
  landings = 0;
  takeoffs = 0;
  cinematicRemaining = 0;
  /** Real seconds of the current jump cinematic; slow motion and camera share this clock. */
  cinematicDuration = 1.2;
  landingFlash = 0;
  active = false;
  lastGrounded = 4;
  landingWait = 0;
  ramp?: RampSpec;
  constructor(track: Track) {
    this.track = track;
  }
  reset() {
    this.score = this.airtime = this.rotation = this.landings = this.lastAward = 0;
    this.takeoffs = 0;
    this.phase = 'idle';
    this.ramp = undefined;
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
        this.takeoffs++;
        this.ramp = ramp;
        this.active = true;
        this.airtime = this.rotation = this.landingWait = 0;
        this.perfect = false;
        this.launchForward.set(0, 0, 1).applyQuaternion(car.current.rotation).setY(0).normalize();
        // Cap the launch so a flat-out kicker gives big air without clearing the next corner.
        const cap = ramp.kind === 'gap' ? 7.5 : 6.5,
          launch = car.body.linvel();
        if (launch.y > cap) {
          car.body.setLinvel({ x: launch.x, y: cap, z: launch.z }, true);
          car.velocity.y = cap;
        }
        // Predict the flight: a roll is only attempted when it can finish before touchdown.
        const vy = car.velocity.y,
          drop = Math.max(0.5, ramp.height);
        const flight = (vy + Math.sqrt(vy * vy + 2 * 9.81 * drop)) / 9.81;
        // Real jumps get a film shot; little hops stay in the chase camera.
        this.cinematicDuration = THREE.MathUtils.clamp(flight * 1.5, 1.1, 2.2);
        this.cinematicRemaining = flight > 0.75 ? this.cinematicDuration : 0;
        if (ramp.kind === 'barrel' && flight > 0.7) {
          car.airTrick = true;
          car.rollSign = Math.sign(ramp.bank) || 1;
          car.rollDuration = flight * 0.78;
        }
        this.emit('ramp-takeoff');
      }
    }
    if (this.active) {
      let bodyContact = false;
      if (this.airtime > 0.2)
        for (let i = 0; i < car.body.numColliders(); i++) {
          const collider = car.body.collider(i);
          car.engine.world.contactPairsWith(collider, (other) => {
            if (car.engine.owners.has(other.handle)) return;
            car.engine.world.contactPair(collider, other, (manifold) => {
              if (Math.abs(manifold.normal().y) < 0.45) return;
              for (let j = 0; j < manifold.numContacts(); j++)
                if (
                  (manifold.contactDist(j) ?? 1) <
                  collider.contactSkin() + other.contactSkin() + 0.015
                )
                  bodyContact = true;
            });
          });
        }
      const touching = (car.grounded > 0 || bodyContact) && this.airtime > 0.2;
      if (touching) this.landingWait += dt;
      if (this.landingWait === 0) {
        this.airtime += dt;
        const spin = new THREE.Vector3().copy(car.body.angvel()).dot(this.launchForward);
        this.rotation += Math.abs(spin) * dt;
      }
      if (this.airtime > 0.12 && this.phase === 'ramp-takeoff') this.emit('airborne');
      if (this.landingWait > 0 && (car.grounded === 4 || bodyContact || this.landingWait > 0.2)) {
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(car.current.rotation);
        this.perfect = car.grounded === 4 && up.y > Math.cos(THREE.MathUtils.degToRad(15));
        this.lastAward =
          Math.round(this.airtime * 350) +
          Math.floor(this.rotation / (Math.PI * 2)) * 900 +
          (this.perfect ? 500 : 100);
        this.score += this.lastAward;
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
  /**
   * Eases into slow motion just after takeoff, holds it while the shot plays and is back to
   * full speed before touchdown, so landings stay real-time and steerable.
   */
  get timeScale() {
    if (this.cinematicRemaining <= 0) return 1;
    const p = 1 - this.cinematicRemaining / this.cinematicDuration;
    const slow =
      THREE.MathUtils.smoothstep(p, 0, 0.12) * (1 - THREE.MathUtils.smoothstep(p, 0.6, 0.9));
    return 1 - 0.58 * slow;
  }
}
