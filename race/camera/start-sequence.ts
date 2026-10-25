import * as THREE from 'three';
/** A short swoop around the player's car, straight into the chase view. */
export const INTRO_SECONDS = 2.6;
/** Three beats: 3, 2, 1, then GO. */
export const LIGHTS_SECONDS = 3;
export const COUNTDOWN_BEATS = 3;
export function startLightCount(remaining: number) {
  return Math.max(0, Math.min(COUNTDOWN_BEATS, Math.floor(LIGHTS_SECONDS - remaining) + 1));
}
/** Throttle pressed within this many seconds before GO earns a perfect launch. */
export const PERFECT_START_WINDOW = 0.6;
export function launchResult(pressedAtRemaining: number | null) {
  if (pressedAtRemaining === null) return 'none';
  return pressedAtRemaining <= PERFECT_START_WINDOW ? 'perfect' : 'wheelspin';
}
export function introShot(elapsed: number, car: THREE.Vector3, yaw: number) {
  const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)),
    r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  // Orbit from a low front three-quarter to exactly the chase camera's snap position.
  const t = THREE.MathUtils.smootherstep(Math.min(elapsed, INTRO_SECONDS), 0, INTRO_SECONDS);
  const angle = THREE.MathUtils.lerp(0.75, Math.PI, t),
    radius = THREE.MathUtils.lerp(7.2, 6.15, t);
  const position = car
    .clone()
    .addScaledVector(f, Math.cos(angle) * radius)
    .addScaledVector(r, Math.sin(angle) * radius);
  position.y += THREE.MathUtils.lerp(0.95, 1.85, t);
  const target = car.clone().addScaledVector(f, THREE.MathUtils.lerp(0, 3.5, t));
  target.y += THREE.MathUtils.lerp(0.55, 0.7, t);
  return {
    position,
    target,
    fov: THREE.MathUtils.lerp(38, 58, t),
    label: '',
    sub: '',
  };
}
