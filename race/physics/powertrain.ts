import type { BmwModelId } from '../vehicle/roster.ts';
import type { VehicleState } from '../vehicle/state.ts';

// Simulation calibrations. Ratios include a separate differential reduction.
// drive is the fraction of engine torque sent to the front axle.
export const engines = {
  m5: {
    idle: 790,
    limit: 7050,
    final: 3.15,
    ratios: [5, 3.2, 2.14, 1.72, 1.31, 1, 0.82, 0.64],
    drive: 0.32,
    torque: 1.06,
    shift: 0.12,
  },
  m4: {
    idle: 825,
    limit: 7200,
    final: 3.15,
    ratios: [5, 3.2, 2.14, 1.72, 1.31, 1, 0.82, 0.64],
    drive: 0,
    torque: 1,
    shift: 0.115,
  },
  z4: {
    idle: 1250,
    limit: 8500,
    final: 3.91,
    ratios: [3.1, 2.19, 1.68, 1.35, 1.12, 0.96],
    drive: 0,
    torque: 1.08,
    shift: 0.075,
  },
  gtr: {
    idle: 1200,
    limit: 8200,
    final: 3.73,
    ratios: [3.24, 2.2, 1.69, 1.34, 1.12, 0.94],
    drive: 0,
    torque: 1.04,
    shift: 0.085,
  },
  m3: {
    idle: 870,
    limit: 7550,
    final: 3.23,
    ratios: [4.23, 2.51, 1.67, 1.23, 1, 0.83],
    drive: 0,
    torque: 0.84,
    shift: 0.225,
  },
  e30: {
    idle: 950,
    limit: 7250,
    final: 3.73,
    ratios: [3.72, 2.4, 1.77, 1.26, 1],
    drive: 0,
    torque: 0.71,
    shift: 0.255,
  },
};

export class Powertrain {
  model: BmwModelId = 'm4';
  private shiftTime = 0;
  private demand = 0;
  private reverseHold = 0;
  private reverse = false;

  reset() {
    this.reverse = false;
    this.demand = this.shiftTime = this.reverseHold = 0;
  }

  // Return wheel thrust relative to the selected tune's low-speed acceleration.
  step(
    s: VehicleState,
    throttle: number,
    brake: number,
    radius: number,
    grounded: boolean,
    dt: number,
    allowReverse = true,
  ) {
    const { ratios, final, limit, idle, torque, shift } = engines[this.model];
    const speed = Math.abs(s.speed);
    const wheelRpm = (speed * 60) / (2 * Math.PI * radius);
    const shaft = wheelRpm * final;
    if (throttle || s.speed > 0.6) this.reverse = false;
    if (allowReverse && !throttle && brake && speed < 0.45) {
      this.reverseHold += dt;
      if (this.reverseHold >= 0.26) this.reverse = true;
    } else this.reverseHold = 0;

    // Filter pedal chatter before changing gear. A momentary lift between
    // corners should keep the motor in the power band.
    this.demand +=
      (throttle - this.demand) * (1 - Math.exp(-dt / (throttle > this.demand ? 0.18 : 0.86)));
    this.shiftTime = Math.max(0, this.shiftTime - dt);
    let index = Math.max(0, Math.min(s.gear - 1, ratios.length - 1));
    if (this.reverse) index = 0;
    else if (grounded && !this.shiftTime && s.speed > 0) {
      const shiftAt = limit * (0.7 + 0.27 * this.demand);
      if (index + 1 < ratios.length && shaft * ratios[index] > shiftAt) {
        index++;
        this.shiftTime = shift;
      } else if (index && shaft * ratios[index - 1] < limit * (0.43 + 0.25 * this.demand)) {
        index--;
        this.shiftTime = shift;
      }
    }
    s.gear = this.reverse ? -1 : index + 1;
    const ratio = this.reverse ? 3.8 : ratios[index];
    const load = this.reverse ? brake : throttle;
    const locked = shaft * ratio;
    const target = grounded ? Math.max(idle + load * 1680, locked) : idle + load * (limit - idle);
    s.rpm +=
      (Math.min(limit, target) - s.rpm) * (1 - Math.exp(-dt / (this.shiftTime ? 0.067 : 0.09)));
    if (this.reverse) return -brake * 0.42 * Math.max(0, 1 - speed / 13);
    const revs = s.rpm / limit;
    const torqueCurve = 0.99 - 0.58 * (revs - 0.62) ** 2;
    // A converter / clutch slips on launch. In higher gears available
    // tractive force falls with the mechanical advantage at the axle.
    const leverage = Math.min(1.04, ratio * final * 0.131);
    const shiftCut = this.shiftTime > 0 ? 0.14 : 1;
    const coast = speed > 2 ? 0.095 * revs * Math.sign(s.speed) * (1 - load) : 0;
    return torque * (load * torqueCurve * leverage * shiftCut - coast);
  }
}

export function wheelSteer(steer: number, lateral: number, wheelbase: number) {
  const tan = Math.tan(steer);
  return Math.atan(tan / (1 - (lateral * tan) / wheelbase));
}
