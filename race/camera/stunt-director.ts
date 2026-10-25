import * as THREE from 'three';
import type { StuntTracker } from '../modes/stunts.ts';
import { RAMPS } from '../track/stunt-layout.ts';

type ShotName =
  | 'launch-tracking'
  | 'barrel-profile'
  | 'front-quarter'
  | 'barrel-chase'
  | 'gap-reveal'
  | 'telephoto-flyby';
interface Shot {
  name: ShotName;
  from: [number, number, number];
  to: [number, number, number];
  lens: number;
  fixed?: boolean;
}
// Coordinates are lateral / height / longitudinal in the takeoff frame.
// Each ramp has its own film language. Repeated attempts use another shot.
const SHOTS: Shot[] = [
  { name: 'launch-tracking', from: [2.5, 0.9, -7.8], to: [4.7, 1.7, -7], lens: 48 },
  { name: 'barrel-profile', from: [8.5, 1.6, -2.8], to: [8, 2.8, 1.6], lens: 46 },
  { name: 'front-quarter', from: [-5.2, 1.5, 8.5], to: [-6.6, 2.6, 7.2], lens: 43 },
  { name: 'barrel-chase', from: [-5.4, 2.6, -7.5], to: [-7.1, 2.1, -4.5], lens: 47 },
  { name: 'gap-reveal', from: [7.5, 4.3, -10.5], to: [10.5, 6.4, -11.5], lens: 45 },
  { name: 'telephoto-flyby', from: [-9, 2.1, 4.5], to: [-9, 2.4, 4.5], lens: 43, fixed: true },
];

/** A separate, horizon-stable film camera never overwrites the chase spring. */
export function createStuntDirector() {
  const camera = new THREE.PerspectiveCamera();
  const position = new THREE.Vector3(),
    look = new THREE.Vector3();
  const center = new THREE.Vector3(),
    right = new THREE.Vector3();
  const origin = new THREE.Vector3(),
    offset = new THREE.Vector3();
  const attempts = new Map<string, number>();
  let takeoff = -1,
    shot: Shot | undefined,
    name = 'chase',
    trafficLift = 0;
  return {
    get shot() {
      return name;
    },
    reset() {
      takeoff = -1;
      shot = undefined;
      name = 'chase';
      trafficLift = 0;
      attempts.clear();
    },
    update(
      chase: THREE.PerspectiveCamera,
      car: THREE.Object3D,
      stunt: StuntTracker,
      rivals: { root: THREE.Object3D }[] = [],
      dt = 1 / 60,
    ) {
      if (stunt.cinematicRemaining <= 0 || !stunt.ramp) {
        name = 'chase';
        return chase;
      }
      center.set(0, 0.5, 0).applyQuaternion(car.quaternion).add(car.position);
      center.y += 0.12;
      if (takeoff !== stunt.takeoffs) {
        takeoff = stunt.takeoffs;
        const repeat = attempts.get(stunt.ramp.id) || 0;
        attempts.set(stunt.ramp.id, repeat + 1);
        const primary = Math.max(
          0,
          RAMPS.findIndex((r) => r.id === stunt.ramp!.id),
        );
        // Barrel shots stay high enough to show the silhouette instead of the undertray.
        const index =
          stunt.ramp.kind === 'barrel'
            ? (primary + (repeat % 2) * 2) % 4
            : (primary + repeat * 2) % SHOTS.length;
        shot = SHOTS[index];
        origin.copy(center);
        trafficLift = 0;
      }
      name = shot!.name;
      const progress = THREE.MathUtils.clamp(1 - stunt.cinematicRemaining / 1.2, 0, 1);
      const eased = THREE.MathUtils.smootherstep(progress, 0, 1);
      offset.fromArray(shot!.from).lerp(new THREE.Vector3().fromArray(shot!.to), eased);
      // A positive roll points the roof toward negative local X. Film that
      // side of either kicker, rather than presenting the plain undertray.
      if (stunt.ramp.kind === 'barrel') offset.x = -Math.sign(stunt.ramp.bank) * Math.abs(offset.x);
      const forward = stunt.launchForward;
      right.set(forward.z, 0, -forward.x);
      position
        .copy(shot!.fixed ? origin : center)
        .addScaledVector(right, offset.x)
        .addScaledVector(forward, offset.z);
      position.y += offset.y;
      position.y = Math.max(
        position.y,
        center.y + 0.35,
        stunt.track.heightAt(position.x, position.z) + 0.8,
      );
      look.copy(center).addScaledVector(forward, shot!.name === 'gap-reveal' ? 2 : 0.25);
      // Crane above foreground traffic instead of putting a rival's cabin
      // between the lens and the hero car. Keep the lift damped through a pass.
      const dx = look.x - position.x,
        dz = look.z - position.z;
      const lengthSq = dx * dx + dz * dz;
      let lift = 0;
      for (const { root } of rivals) {
        if (!root.visible || lengthSq < 1) continue;
        const t =
          ((root.position.x - position.x) * dx + (root.position.z - position.z) * dz) / lengthSq;
        if (t < 0 || t > 0.9) continue;
        const lateral = Math.hypot(
          root.position.x - position.x - dx * t,
          root.position.z - position.z - dz * t,
        );
        if (lateral > 2.3) continue;
        const clearance = root.position.y + 1.85;
        const height = THREE.MathUtils.lerp(position.y, look.y, t);
        lift = Math.max(lift, Math.min(5, (clearance - height) / (1 - t)));
      }
      trafficLift = THREE.MathUtils.damp(trafficLift, lift, 18, dt);
      position.y += trafficLift;
      camera.copy(chase);
      camera.position.copy(position);
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      const mix =
        THREE.MathUtils.smootherstep(stunt.cinematicRemaining, 0, 0.38) *
        THREE.MathUtils.smootherstep(progress, 0, 0.14);
      camera.position.lerp(chase.position, 1 - mix);
      camera.quaternion.slerp(chase.quaternion, 1 - mix);
      camera.fov = THREE.MathUtils.lerp(chase.fov, shot!.lens, mix);
      camera.updateProjectionMatrix();
      return camera;
    },
  };
}
