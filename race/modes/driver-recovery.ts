import type { DriveInput, VehicleState } from '../vehicle/state.ts';
const memory = new WeakMap<VehicleState, { stuck: number; reverse: number }>();
/** Recover a blocked AI through the same reverse/steering inputs available to a player. */
export function recoverDriver(state: VehicleState, command: DriveInput, dt = 1 / 60): DriveInput {
  let m = memory.get(state);
  if (!m) {
    m = { stuck: 0, reverse: 0 };
    memory.set(state, m);
  }
  if (Math.abs(state.speed) < 2 && command.throttle > 0.2) m.stuck += dt;
  else m.stuck = 0;
  if (m.stuck > 2.2) {
    m.reverse = 1.8;
    m.stuck = 0;
  }
  if (m.reverse > 0) {
    m.reverse -= dt;
    return { throttle: 0, brake: 1, steer: -command.steer, handbrake: false, nitro: false };
  }
  return command;
}

export function resetDriver(state: VehicleState) {
  memory.delete(state);
}
