import * as THREE from 'three';
import type { StuntTracker } from '../modes/stunts.ts';
import { RAMPS } from '../track/stunt-layout.ts';

type ShotName =
  | 'front-showcase'
  | 'hero-orbit'
  | 'low-hero'
  | 'side-track'
  | 'drone'
  | 'rear-crane'
  | 'whip-front'
  | 'barrel-front'
  | 'barrel-side';
interface Shot {
  name: ShotName;
  /** Offset (right, up, forward) in the launch frame at the start and end of the shot. */
  from: [number, number, number];
  to: [number, number, number];
  /** Orbit shots sweep this many radians around the car instead of moving in a line. */
  orbit?: [number, number];
  lens: [number, number];
  /** Anchored at the takeoff point instead of riding along with the car. */
  fixed?: boolean;
}
// Every jump gets its own camera language; repeated attempts rotate through the set.
const JUMP_SHOTS: Shot[] = [
  // The car flies straight at the lens, which dollies back toward it.
  { name: 'front-showcase', from: [2.4, 0.7, 15], to: [1.3, 1.7, 8.5], lens: [40, 33] },
  {
    name: 'hero-orbit',
    from: [0, 1.4, 8.5],
    to: [0, 2.6, 8.5],
    orbit: [0.45, 2.75],
    lens: [44, 40],
  },
  // A ground camera beside the landing line: the car passes overhead against the sky.
  { name: 'low-hero', from: [6.5, 0.45, 13], to: [6.5, 0.45, 13], lens: [52, 40], fixed: true },
  { name: 'side-track', from: [10, 1.2, -1.5], to: [10, 2.4, 3], lens: [34, 30] },
  { name: 'drone', from: [2.5, 12, -3], to: [-2.5, 10, 4.5], lens: [56, 50] },
  { name: 'rear-crane', from: [-1.5, 0.8, -9.5], to: [2.2, 4.8, -7.5], lens: [46, 42] },
  { name: 'whip-front', from: [7.5, 1.3, 7], to: [-7.5, 1.9, 7], lens: [44, 40] },
];
// Barrel rolls are filmed from the roof side so the spin reads, never the undertray.
const BARREL_SHOTS: Shot[] = [
  { name: 'barrel-front', from: [4.5, 2.6, 9.5], to: [7, 3.2, 2.5], lens: [44, 40] },
  { name: 'barrel-side', from: [9.5, 2, -2.5], to: [8.5, 3.2, 3], lens: [40, 38] },
];
export const STUNT_SHOT_NAMES = [...JUMP_SHOTS, ...BARREL_SHOTS].map((s) => s.name);

/** A separate, horizon-stable film camera never overwrites the chase spring. */
export function createStuntDirector() {
  const camera = new THREE.PerspectiveCamera();
  const position = new THREE.Vector3(),
    look = new THREE.Vector3();
  const center = new THREE.Vector3(),
    right = new THREE.Vector3();
  const origin = new THREE.Vector3(),
    offset = new THREE.Vector3(),
    end = new THREE.Vector3();
  const attempts = new Map<string, number>();
  let takeoff = -1,
    shot: Shot | undefined,
    name = 'chase',
    trafficLift = 0;
  function pick(stunt: StuntTracker, crowd: number) {
    const ramp = stunt.ramp!,
      repeat = attempts.get(ramp.id) || 0;
    attempts.set(ramp.id, repeat + 1);
    // Order among ramps of the same family keeps every ramp on a circuit distinct.
    const family = RAMPS.filter((r) => (r.kind === 'barrel') === (ramp.kind === 'barrel'));
    const order = Math.max(
      0,
      family.findIndex((r) => r.id === ramp.id),
    );
    if (ramp.kind === 'barrel') return BARREL_SHOTS[(order + repeat) % BARREL_SHOTS.length];
    const choice = JUMP_SHOTS[(order + repeat * 3) % JUMP_SHOTS.length];
    // In a pack, ground-level shots end up filming bumpers; go overhead instead.
    if (crowd >= 2 && choice.name !== 'rear-crane')
      return JUMP_SHOTS.find((s) => s.name === 'drone')!;
    return choice;
  }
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
        const crowd = rivals.filter(
          ({ root }) => root.visible && root.position.distanceTo(center) < 16,
        ).length;
        shot = pick(stunt, crowd);
        origin.copy(center);
        trafficLift = 0;
      }
      name = shot!.name;
      const duration = Math.max(stunt.cinematicDuration, stunt.cinematicRemaining, 0.01);
      const progress = THREE.MathUtils.clamp(1 - stunt.cinematicRemaining / duration, 0, 1);
      const eased = THREE.MathUtils.smootherstep(progress, 0, 1);
      if (shot!.orbit) {
        const angle = THREE.MathUtils.lerp(shot!.orbit[0], shot!.orbit[1], eased),
          radius = shot!.from[2];
        offset.set(
          Math.sin(angle) * radius,
          THREE.MathUtils.lerp(shot!.from[1], shot!.to[1], eased),
          Math.cos(angle) * radius,
        );
      } else offset.fromArray(shot!.from).lerp(end.fromArray(shot!.to), eased);
      // A positive roll points the roof toward negative local X: film that side of the kicker.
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
        shot!.fixed ? 0 : center.y + 0.35,
        stunt.track.heightAt(position.x, position.z) + 0.8,
      );
      look.copy(center);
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
      // A fixed camera never lets the car get closer than 6 m; it slides back instead.
      const gap = position.distanceTo(center);
      if (gap < 6) position.addScaledVector(position.clone().sub(center).normalize(), 6 - gap);
      camera.copy(chase);
      camera.position.copy(position);
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      // Ease in from the chase view and hand back to it before touchdown, never a hard cut.
      const mix =
        THREE.MathUtils.smootherstep(stunt.cinematicRemaining, 0, 0.42) *
        THREE.MathUtils.smootherstep(progress, 0, 0.1);
      camera.position.lerp(chase.position, 1 - mix);
      camera.quaternion.slerp(chase.quaternion, 1 - mix);
      camera.fov = THREE.MathUtils.lerp(
        chase.fov,
        THREE.MathUtils.lerp(shot!.lens[0], shot!.lens[1], eased),
        mix,
      );
      camera.updateProjectionMatrix();
      return camera;
    },
  };
}
