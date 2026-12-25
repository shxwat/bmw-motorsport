/** SI units shared by physics, controls and HUD. Pose is owned by the rigid body. */
export interface DriveInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  nitro?: boolean;
  /** Human pedals hold the brakes until released. AI can request reverse directly. */
  brakeToStop?: boolean;
  digitalSteer?: boolean;
  /** A physical stick already supplies a continuous steering demand. */
  analog?: boolean;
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
  draft?: number;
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
    draft: 0,
    boostLocked: false,
    damage: 0,
    wrecked: 0,
  };
}
export function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return '—';
  const hundredths = Math.max(0, Math.round(seconds * 100));
  const minutes = Math.floor(hundredths / 6000);
  const rest = (hundredths % 6000) / 100;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(2).padStart(5, '0')}`;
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
