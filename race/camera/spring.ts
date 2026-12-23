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
  // Target is the current pose, not the start of the interval. Integrate
  // in its moving frame so a dropped frame cannot push the camera forward.
  const decay = Math.exp(-frequency * dt);
  for (const axis of ['x', 'y', 'z'] as const) {
    const error = position[axis] - target[axis] + targetVelocity[axis] * dt;
    const drift = velocity[axis] - targetVelocity[axis] + frequency * error;
    position[axis] = target[axis] + (error + drift * dt) * decay;
    velocity[axis] =
      targetVelocity[axis] + (drift * (1 - frequency * dt) - frequency * error) * decay;
  }
}
export function speedFov(speed: number, boost: number) {
  return 60 + 25 * THREE.MathUtils.clamp(Math.abs(speed) / 75, 0, 1) + boost * 7;
}
