import * as THREE from 'three';
export const INTRO_SECONDS = 7.5;
export const LIGHTS_SECONDS = 3.6;
export function startLightCount(remaining: number) {
  return Math.max(0, Math.min(5, Math.floor((LIGHTS_SECONDS - remaining) / 0.52) + 1));
}
export function introShot(elapsed: number, car: THREE.Vector3, yaw: number) {
  const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)),
    r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const position = car.clone(),
    target = car.clone();
  let fov = 42,
    label = 'ALPINE GRAND PRIX',
    sub = 'BMW M MOTORSPORT · ROUND 01';
  if (elapsed < 3.1) {
    const t = THREE.MathUtils.smoothstep(elapsed, 0, 3.1);
    position.addScaledVector(r, 15 - t * 4).addScaledVector(f, 42 - t * 14);
    position.y += 11 - t * 2;
    target.addScaledVector(f, 7);
    target.y += 2;
    fov = 59;
  } else if (elapsed < 5.6) {
    const t = THREE.MathUtils.smoothstep(elapsed, 3.1, 5.6);
    position.addScaledVector(f, 6.8 - t * 0.9).addScaledVector(r, -3.5 + t * 1.1);
    position.y += 0.85;
    target.addScaledVector(f, 1);
    target.y += 0.65;
    fov = 35;
    label = 'BMW M MOTORSPORT';
    sub = 'PRECISION. POWER. NO HOLDING BACK.';
  } else {
    const t = THREE.MathUtils.smoothstep(elapsed, 5.6, INTRO_SECONDS);
    position.addScaledVector(f, -10 + t * 3.2).addScaledVector(r, 2 * (1 - t));
    position.y += 4 - t * 1.85;
    target.addScaledVector(f, 3.5);
    target.y += 0.75;
    fov = 54;
    label = 'TWELVE DRIVERS. ONE FINISH LINE.';
    sub = 'M DRIVE / STANDING START';
  }
  return { position, target, fov, label, sub };
}
