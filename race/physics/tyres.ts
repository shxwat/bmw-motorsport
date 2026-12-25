import { MathUtils } from 'three';

/** Slip at the contact patch, measured in the wheel's own frame. Both reversing
 * and rolling forwards have zero slip if the hub travels along the tyre. */
export function contactSlip(forward: number, lateral: number, steering: number) {
  const cos = Math.cos(steering);
  const sin = Math.sin(steering);
  const along = forward * cos + lateral * sin;
  const across = lateral * cos - forward * sin;
  // The lower bound prevents an ill-conditioned angle when parking.
  return Math.atan2(across, Math.max(3.5, Math.abs(along)));
}

// Rapier solves the contact impulse and caps it by the available normal force.
// Use a compliant sidewall, then ease past the peak instead of snapping from
// full grip to a fixed sliding coefficient at a particular body velocity.
export function slideFraction(angle: number, loose: boolean) {
  return MathUtils.smoothstep(Math.abs(angle), loose ? 0.13 : 0.085, loose ? 0.34 : 0.26);
}

export function corneringStiffness(
  speed: number,
  normalLoad: number,
  slide: number,
  rear: boolean,
) {
  const load = MathUtils.clamp(normalLoad, 0.35, 1.65);
  const moving = MathUtils.smoothstep(speed, 4, 22);
  const rate = (rear ? 1.13 : 1.04) * (0.77 + 0.23 * load) * (1 - 0.32 * slide);
  return MathUtils.lerp(1.5, rate, moving);
}
