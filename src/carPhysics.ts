import * as THREE from 'three';

/**
 * Arcade-drift vehicle model.
 *
 * Not a tyre-slip simulation. Velocity is split into longitudinal and lateral
 * components in the car's own frame; the engine and brakes act on the
 * longitudinal part, and lateral grip is what bleeds sideways motion away.
 * Turning down that grip is what makes the car slide, which is why the
 * handbrake and off-track surfaces both work by attacking the same number —
 * it gives a car that drifts on demand and still holds a line when you want
 * it to, without needing a per-wheel model to tune.
 */

export type CarInput = {
  throttle: number;   // 0..1
  brake: number;      // 0..1
  steer: number;      // -1..1, positive = left
  handbrake: boolean;
};

export type CarState = {
  position: THREE.Vector3;
  /** Yaw in radians, measured from +Z toward +X (the model's nose is +Z). */
  heading: number;
  /** World-space velocity, y always 0. */
  velocity: THREE.Vector3;
  yawRate: number;
  /** Sideways speed in the car's own frame — how sideways it currently is. */
  lateralSpeed: number;
  /** Signed slip angle in radians. */
  slipAngle: number;
  speed: number;
};

export type CarTuning = {
  enginePower: number;
  brakeForce: number;
  drag: number;
  rollingResistance: number;
  maxYawRate: number;
  yawResponse: number;
  gripOnTrack: number;
  gripOffTrack: number;
  handbrakeGrip: number;
  reverseFactor: number;
};

// Tuned against the closed-form equilibria rather than by eye:
//   top speed solves  enginePower = drag·v² + rollingResistance·v
//   steady slip angle ≈ maxYawRate / grip
// giving ~197 km/h flat out.
//
// Grip is set for a concrete skid pad, which is both what the car drives on
// now and looser than asphalt. At 6.5 a committed throttle-and-steer alone
// reaches ~16° of slip — past the 12.6° drift threshold, so the car can be
// drifted on power without always reaching for the handbrake, but not so far
// past it that it goes anywhere on its own. The handbrake still gives a full
// ~86° slide on top.
export const DEFAULT_TUNING: CarTuning = {
  enginePower: 14,
  brakeForce: 26,
  drag: 0.00317,
  rollingResistance: 0.08,
  maxYawRate: 1.7,
  yawResponse: 7.0,
  gripOnTrack: 6.5,
  gripOffTrack: 2.6,
  handbrakeGrip: 0.7,
  reverseFactor: 0.3,
};

export function createCarState(position: THREE.Vector3, heading: number): CarState {
  return {
    position: position.clone(),
    heading,
    velocity: new THREE.Vector3(),
    yawRate: 0,
    lateralSpeed: 0,
    slipAngle: 0,
    speed: 0,
  };
}

const forward = new THREE.Vector3();
const right = new THREE.Vector3();

/**
 * Advances the car one step. `grip` is supplied by the caller so the driving
 * scene can decide it from the surface (on-track vs runoff) — physics doesn't
 * need to know the track exists.
 */
export function stepCar(
  state: CarState,
  input: CarInput,
  dt: number,
  tuning: CarTuning,
  onTrack: boolean
): void {
  // Clamp dt: a long frame (tab regains focus, GC pause) would otherwise
  // integrate a huge step and fling the car off the map.
  const step = Math.min(dt, 1 / 30);

  // Decompose against the *current* heading, and recompose against the same
  // basis before the heading is updated. Rebuilding velocity from the new
  // heading (the obvious way to write this) drags the velocity vector round
  // with the car, which is infinite grip by construction — the car can then
  // never slide, and measured slip stayed near 1° no matter the input.
  // Keeping the basis fixed across the step means a heading change leaves the
  // velocity pointing where it was, and that mismatch *is* the slip.
  forward.set(Math.sin(state.heading), 0, Math.cos(state.heading));
  right.set(Math.cos(state.heading), 0, -Math.sin(state.heading));

  let vLong = state.velocity.dot(forward);
  let vLat = state.velocity.dot(right);

  // --- Longitudinal ---------------------------------------------------
  vLong += input.throttle * tuning.enginePower * step;

  if (input.brake > 0) {
    if (vLong > 0.2) {
      vLong -= input.brake * tuning.brakeForce * step;
      if (vLong < 0) vLong = 0;
    } else {
      // Held brake at a standstill reverses, at reduced authority.
      vLong -= input.brake * tuning.enginePower * tuning.reverseFactor * step;
    }
  }

  vLong -= (tuning.drag * vLong * Math.abs(vLong) + tuning.rollingResistance * vLong) * step;

  // --- Lateral grip ---------------------------------------------------
  let grip = onTrack ? tuning.gripOnTrack : tuning.gripOffTrack;
  if (input.handbrake) grip = Math.min(grip, tuning.handbrakeGrip);
  // Power-on oversteer: hard throttle mid-corner loosens the rear.
  grip -= input.throttle * 1.1;
  grip = Math.max(0.4, grip);

  vLat -= vLat * grip * step;

  state.velocity.copy(forward).multiplyScalar(vLong).addScaledVector(right, vLat);
  state.position.addScaledVector(state.velocity, step);
  state.position.y = 0;

  // --- Yaw (after the velocity is settled, so it doesn't rotate with us) ---
  // Authority builds with speed so the car doesn't pirouette at a crawl, then
  // tapers off again at high speed so fast corners need commitment.
  const absLong = Math.abs(vLong);
  const speedFactor = THREE.MathUtils.clamp(absLong / 9, 0, 1)
    * (1 - 0.45 * THREE.MathUtils.clamp((absLong - 26) / 34, 0, 1));
  const dirSign = vLong < -0.5 ? -1 : 1; // steering inverts in reverse
  const targetYawRate = input.steer * tuning.maxYawRate * speedFactor * dirSign;
  state.yawRate = THREE.MathUtils.lerp(
    state.yawRate, targetYawRate, Math.min(1, tuning.yawResponse * step)
  );
  state.heading += state.yawRate * step;

  state.lateralSpeed = vLat;
  state.speed = state.velocity.length();
  state.slipAngle = Math.atan2(vLat, Math.max(0.5, Math.abs(vLong)));
}

/** Speed in km/h, for the HUD. */
export function speedKmh(state: CarState): number {
  return state.speed * 3.6;
}

/**
 * Fake gearbox. There's no real drivetrain, so gear is read off speed bands
 * purely so the HUD has something honest-looking to show.
 */
export function gearFor(state: CarState): number {
  const kmh = speedKmh(state);
  if (kmh < 1) return 0;
  const bands = [32, 62, 96, 132, 176];
  let gear = 1;
  for (const b of bands) if (kmh > b) gear++;
  return Math.min(gear, 6);
}

/** True when the car is sliding enough to smoke and lay rubber. */
export function isDrifting(state: CarState): boolean {
  return Math.abs(state.slipAngle) > 0.22 && state.speed > 6;
}
