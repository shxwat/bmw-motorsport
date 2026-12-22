import type { DriveInput, VehicleState } from './state.ts';
export function rewardNitro(state: VehicleState, amount: number) {
  state.nitro = Math.min(1, state.nitro + Math.max(0, amount));
}
export function updateNitro(s: VehicleState, input: DriveInput, dt: number, grounded: number) {
  if (!input.nitro && s.nitro > 0.12) s.boostLocked = false;
  const boosting = !!input.nitro && !s.boostLocked && s.nitro > 0.005 && !s.wrecked && !input.brake;
  const drifting = grounded >= 2 && Math.abs(s.speed) > 9 && (s.slip > 1.5 || input.handbrake);
  s.nitro = Math.max(
    0,
    Math.min(1, s.nitro + (boosting ? -0.235 : 0.018 + (drifting ? 0.11 : 0)) * dt),
  );
  if (s.nitro <= 0.005) s.boostLocked = true;
  s.boost += (Number(boosting) - s.boost) * (1 - Math.exp(-12 * dt));
  return boosting;
}

/** A single leading car supplies the wake. Distances measured centre to centre in metres. */
export function wakeStrength(
  ahead: number,
  side: number,
  height: number,
  alignment: number,
  speed: number,
  leaderSpeed: number,
) {
  if (
    ahead < 5 ||
    ahead >= 32 ||
    height > 1.4 ||
    alignment < 0.93 ||
    speed < 16 ||
    leaderSpeed < 14
  )
    return 0;
  const width = 1.55 + ahead * 0.025;
  return (
    Math.max(0, 1 - side / width) * Math.min(1, (32 - ahead) / 20) * Math.min(1, (speed - 16) / 12)
  );
}
