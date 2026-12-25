import { MathUtils } from 'three';
import type { BmwModelId } from '../vehicle/roster.ts';
import type { DriveInput } from '../vehicle/state.ts';

// Game calibrations in kg. The engine curves already describe acceleration per unit mass.
export const raceMass: Record<BmwModelId, number> = {
  m5: 1890,
  m4: 1730,
  m3: 1460,
  e30: 1220,
  z4: 1240,
  gtr: 1320,
};

// Effective dry coefficients for the raycast solver, including the differences
// between road tyres, older chassis and the two race cars. Game tuning only.
export const tyreFriction: Record<BmwModelId, number> = {
  m5: 1.42,
  m4: 1.46,
  m3: 1.34,
  e30: 1.28,
  z4: 1.67,
  gtr: 1.62,
};

/** Map on/off controls to a progressive steering rack and hydraulic brake pressure. */
export class DriverControls {
  response: 'balanced' | 'smooth' | 'direct' = 'balanced';
  private lock = 0;
  private pressure = 0;
  private pedal = 0;
  private brakeToStop = false;
  private braking = false;
  preload() {
    this.pedal = 1;
  }
  reset() {
    this.braking = this.brakeToStop = false;
    this.lock = this.pressure = this.pedal = 0;
  }
  step(raw: DriveInput, speed: number, dt: number): DriveInput {
    const rate = this.response === 'smooth' ? 4.2 : this.response === 'direct' ? 8.3 : 5.5;
    const reversing = raw.steer * this.lock < 0;
    // Return to centre quickly, but only use the time remaining after
    // crossing centre to build lock in the other direction.
    const toCenter = reversing ? Math.log1p(Math.abs(this.lock / raw.steer)) / 25 : 0;
    const fast = MathUtils.smoothstep(Math.abs(speed), 6, 32);
    if (reversing) this.lock = toCenter <= dt ? 0 : MathUtils.damp(this.lock, raw.steer, 25, dt);
    // Slow build-up gives short taps a fine range. Keep a faster return
    // spring so lifting a key does not commit the car to the whole corner.
    if (toCenter < dt)
      this.lock = MathUtils.damp(
        this.lock,
        raw.steer,
        raw.steer ? (raw.analog ? rate * 3.35 : rate) : 15 + 4 * fast,
        dt - toCenter,
      );
    if (!raw.steer && Math.abs(this.lock) < 0.001) this.lock = 0;
    // Latch the intent at pedal-down. Holding S at a light should keep the
    // car stationary even if the transmission has already downshifted.
    if (raw.brake && !this.braking) this.brakeToStop = speed > 0.5;
    this.braking = raw.brake > 0;
    this.pressure = MathUtils.damp(
      this.pressure,
      raw.brake,
      raw.brake ? 13 : raw.throttle ? 50 : 26,
      dt,
    );
    if (this.pressure < 0.015) this.pressure = 0;
    // Rapier gives the brakes priority. Do not wind up the throttle while
    // residual pressure is blocking drive, then dump it all in one frame.
    this.pedal = this.pressure
      ? 0
      : MathUtils.damp(this.pedal, raw.throttle, raw.throttle ? 11 : 22, dt);
    if (this.pedal < 0.01) this.pedal = 0;
    const progressive = raw.analog ? 0.29 : 0.6;
    return {
      ...raw,
      ...(this.pressure && this.brakeToStop ? { brakeToStop: true } : {}),
      ...(this.lock ? { digitalSteer: true } : {}),
      steer: this.lock * (1 - progressive + progressive * Math.abs(this.lock)),
      throttle: this.pedal,
      brake: this.pressure,
    };
  }
}

/** Keep the geometric bicycle steering demand within reach of the tyres at speed.
 * Preserve small corrections and leave more lock available for countersteering. */
export function rackAngle(
  input: number,
  speed: number,
  base: number,
  grip: number,
  handbrake: boolean,
  digital = false,
  countersteer = 0,
) {
  const requested = (input * 0.58) / (1 + speed * 0.019);
  const limit = Math.atan2(base * grip, speed * speed) + 0.005 / (1 + (speed / 42) ** 2);
  // A small slide needs a small correction. Opening the full drift range
  // at a fixed slip threshold can throw the car back the opposite way.
  const max = handbrake ? Math.max(0.16, limit) : limit + Math.min(0.14, countersteer);
  // A key drives a fraction of the available rack, not a request for
  // parking lock clipped to the speed limit. Keep AI wheel angles geometric.
  if (digital) return input * Math.min(0.58 / (1 + speed * 0.019), max);
  const knee = max * 0.72;
  const amount = Math.abs(requested);
  if (amount <= knee) return requested;
  return Math.sign(requested) * (knee + (max - knee) * Math.tanh((amount - knee) / (max - knee)));
}
