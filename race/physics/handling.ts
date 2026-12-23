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

/** Map on/off controls to a progressive steering rack and hydraulic brake pressure. */
export class DriverControls {
  private lock = 0;
  private pressure = 0;
  private pedal = 0;
  reset() {
    this.lock = this.pressure = this.pedal = 0;
  }
  step(raw: DriveInput, speed: number, dt: number): DriveInput {
    const release = raw.steer === 0 || raw.steer * this.lock < 0;
    this.lock = MathUtils.damp(this.lock, raw.steer, release ? 26 : 12, dt);
    this.pressure = MathUtils.damp(this.pressure, raw.brake, raw.brake ? 22 : 38, dt);
    if (this.pressure < 0.015) this.pressure = 0;
    this.pedal = raw.brake
      ? 0
      : MathUtils.damp(this.pedal, raw.throttle, raw.throttle ? 16 : 32, dt);
    if (this.pedal < 0.01) this.pedal = 0;
    const progressive = MathUtils.smoothstep(Math.abs(speed), 7, 32) * 0.5;
    return {
      ...raw,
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
  sliding: boolean,
) {
  const requested = (input * 0.58) / (1 + speed * 0.019);
  const limit = Math.atan2(base * grip, speed * speed) + 0.005 / (1 + (speed / 42) ** 2);
  const max = sliding ? Math.max(0.16, limit) : limit;
  const knee = max * 0.72;
  const amount = Math.abs(requested);
  if (amount <= knee) return requested;
  return Math.sign(requested) * (knee + (max - knee) * Math.tanh((amount - knee) / (max - knee)));
}
