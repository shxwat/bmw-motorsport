import * as THREE from 'three';
/** A critically damped spring with velocity feed-forward: no speed-dependent follow gap. */
export function springFollow(
  position: THREE.Vector3,
  velocity: THREE.Vector3,
  target: THREE.Vector3,
  targetVelocity: THREE.Vector3,
  dt: number,
  frequency = 10,
) {
  const steps = Math.max(1, Math.ceil(dt * 120)),
    h = dt / steps;
  for (let i = 0; i < steps; i++) {
    velocity.x +=
      ((target.x - position.x) * frequency * frequency -
        2 * frequency * (velocity.x - targetVelocity.x)) *
      h;
    velocity.y +=
      ((target.y - position.y) * frequency * frequency -
        2 * frequency * (velocity.y - targetVelocity.y)) *
      h;
    velocity.z +=
      ((target.z - position.z) * frequency * frequency -
        2 * frequency * (velocity.z - targetVelocity.z)) *
      h;
    position.addScaledVector(velocity, h);
  }
}
export function speedFov(speed: number, boost: number) {
  return 60 + 25 * THREE.MathUtils.clamp(Math.abs(speed) / 75, 0, 1) + boost * 7;
}
