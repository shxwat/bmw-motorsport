/** SI units. A planar bicycle model with speed-dependent grip and rear slip. */
export interface DriveInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  nitro?: boolean;
}
export interface VehicleState {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  steer: number;
  speed: number;
  slip: number;
  acceleration: number;
  rpm: number;
  gear: number;
  nitro: number;
  boost: number;
  boostLocked: boolean;
  damage: number;
  wrecked: number;
}
export interface Tune {
  id: string;
  name: string;
  power: string;
  drive: string;
  acceleration: number;
  topSpeed: number;
  grip: number;
  description: string;
}
export const TUNES: Tune[] = [
  {
    id: 'competition',
    name: 'M5 Competition',
    power: '617',
    drive: 'M xDrive',
    acceleration: 10.4,
    topSpeed: 84,
    grip: 18.5,
    description: 'The all-rounder. Planted, precise, brutally quick.',
  },
  {
    id: 'clubsport',
    name: 'M5 Clubsport',
    power: '680',
    drive: 'Track setup',
    acceleration: 11.3,
    topSpeed: 88,
    grip: 21,
    description: 'A fictional circuit tune. More grip. Later braking.',
  },
  {
    id: 'drift',
    name: 'M5 Drift Works',
    power: '720',
    drive: 'Rear-drive tune',
    acceleration: 11.8,
    topSpeed: 90,
    grip: 15,
    description: 'A fictional drift tune. Loose rear. Big commitment.',
  },
];
export function makeVehicle(x = 0, z = 0, yaw = 0): VehicleState {
  return {
    x,
    z,
    yaw,
    vx: 0,
    vz: 0,
    steer: 0,
    speed: 0,
    slip: 0,
    acceleration: 0,
    rpm: 850,
    gear: 1,
    nitro: 1,
    boost: 0,
    boostLocked: false,
    damage: 0,
    wrecked: 0,
  };
}
export function stepVehicle(
  s: VehicleState,
  input: DriveInput,
  tune: Tune,
  dt: number,
  offroad = false,
) {
  s.wrecked = Math.max(0, s.wrecked - dt);
  if (!input.nitro && s.nitro > 0.12) s.boostLocked = false;
  const boosting =
    !!input.nitro &&
    !s.boostLocked &&
    s.nitro > 0.005 &&
    s.wrecked === 0 &&
    input.brake === 0 &&
    s.speed >= -1;
  s.nitro = Math.max(
    0,
    Math.min(1, s.nitro + (boosting ? -0.235 : 0.065 + (s.slip > 1.5 ? 0.045 : 0)) * dt),
  );
  if (s.nitro <= 0.005) s.boostLocked = true;
  s.boost += (Number(boosting) - s.boost) * (1 - Math.exp(-12 * dt));
  const throttle = s.wrecked > 0 ? 0 : Math.max(input.throttle, boosting ? 1 : 0);
  const fx = -Math.sin(s.yaw),
    fz = -Math.cos(s.yaw),
    rx = Math.cos(s.yaw),
    rz = -Math.sin(s.yaw);
  let forward = s.vx * fx + s.vz * fz,
    lateral = s.vx * rx + s.vz * rz;
  const oldSpeed = forward,
    speed = Math.abs(forward);
  const steeringLimit = 0.63 / (1 + speed * 0.014);
  const requested = (s.wrecked > 0 ? 0 : input.steer) * steeringLimit;
  const response = input.steer === 0 ? 12 : 9;
  s.steer += (requested - s.steer) * (1 - Math.exp(-response * dt));
  const braking = input.brake * (forward > 0.35 ? 17 : 0);
  const reverse = input.brake && forward <= 0.35 && input.throttle === 0 ? -4 : 0;
  const topSpeed = tune.topSpeed * (1 + s.boost * 0.28);
  const thrust =
    (throttle * tune.acceleration * (1 - s.damage * 0.22) + s.boost * 18) *
    Math.max(0, 1 - Math.pow(Math.max(0, forward) / topSpeed, 1.8));
  const resistance = (0.2 + forward * forward * 0.0011) * Math.sign(forward);
  forward += (thrust - braking + reverse - resistance) * dt;
  if (input.brake && oldSpeed > 0 && forward < 0) forward = 0;
  if (s.wrecked > 0) forward *= Math.exp(-3 * dt);
  if (offroad) forward *= Math.exp(-0.55 * dt);
  forward = Math.max(-9, forward);
  const grip = tune.grip * (offroad ? 0.65 : 1) * (input.handbrake ? 0.7 : 1);
  const requestedYaw = (forward / 2.98) * Math.tan(s.steer);
  const maxYaw = grip / Math.max(5, Math.abs(forward));
  let yawRate = maxYaw * Math.tanh(requestedYaw / maxYaw);
  // Progressive corner drag makes keyboard cornering forgiving instead of a sudden grip wall.
  const demand = Math.abs(requestedYaw) * Math.abs(forward);
  if (demand > grip) forward *= Math.exp(-Math.min(0.7, (demand / grip - 1) * 0.18) * dt);
  if (input.handbrake && speed > 6) {
    yawRate *= 1.4;
    forward *= Math.exp(-0.32 * dt);
  }
  const dyaw = yawRate * dt;
  // Rotate the existing momentum into the new body frame, then apply tyre grip.
  const newLateral = lateral * Math.cos(dyaw) + forward * Math.sin(dyaw);
  forward = forward * Math.cos(dyaw) - lateral * Math.sin(dyaw);
  lateral = newLateral * Math.exp(-(input.handbrake ? 1.25 : tune.id === 'drift' ? 6 : 12) * dt);
  s.yaw += dyaw;
  s.vx = -Math.sin(s.yaw) * forward + Math.cos(s.yaw) * lateral;
  s.vz = -Math.cos(s.yaw) * forward - Math.sin(s.yaw) * lateral;
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  s.speed = forward;
  s.slip = Math.abs(lateral);
  const rawAcceleration = (forward - oldSpeed) / dt;
  s.acceleration += (rawAcceleration - s.acceleration) * (1 - Math.exp(-8 * dt));
  const thresholds = [0, 15, 26, 38, 51, 65, 80, 95];
  const gear = Math.min(
    7,
    Math.max(
      1,
      thresholds.findIndex((v) => v > Math.abs(forward)),
    ),
  );
  s.gear = forward < -0.4 ? -1 : gear;
  s.rpm = 850 + Math.min(1, Math.abs(forward) / (thresholds[gear] || 95)) * 6000;
}
export function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return '—';
  const m = Math.floor(seconds / 60);
  return `${String(m).padStart(2, '0')}:${(seconds % 60).toFixed(2).padStart(5, '0')}`;
}
export class LapProgress {
  progress = 0;
  last = 0;
  laps = 0;
  length: number;
  constructor(length: number, start: number) {
    this.length = length;
    this.last = start;
  }
  update(distance: number) {
    let delta = distance - this.last;
    if (delta > this.length / 2) delta -= this.length;
    if (delta < -this.length / 2) delta += this.length;
    this.last = distance;
    // Track signed distance so reversing and oscillating across the line cannot earn laps.
    this.progress += delta;
    const complete = Math.floor(Math.max(0, this.progress) / this.length);
    const crossed = complete > this.laps;
    if (crossed) this.laps = complete;
    return crossed;
  }
}

/** Normal closing speed drives crash severity; grazing contacts do not count as head-on crashes. */
export function registerCrash(s: VehicleState, closingSpeed: number) {
  if (closingSpeed < 3) return false;
  s.damage = Math.min(1, s.damage + Math.min(0.55, Math.pow((closingSpeed - 3) / 40, 1.6) * 0.6));
  s.nitro *= Math.max(0.3, 1 - closingSpeed * 0.013);
  if (closingSpeed > 23) s.wrecked = Math.max(s.wrecked, 1.6);
  return true;
}
