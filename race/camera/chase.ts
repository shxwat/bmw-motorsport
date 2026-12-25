import * as THREE from 'three';
import { BARRIER_OFFSET, type Track, type RoadPoint } from '../track/path.ts';
import type { VehicleState } from '../vehicle/state.ts';
import { interpolateHeading } from '../vehicle/road-pose.ts';
import { springFollow, speedFov } from './spring.ts';
import { introShot } from './start-sequence.ts';
interface CameraFrame {
  mode: string;
  introTime: number;
  car: THREE.Object3D;
  yaw: number;
  state: VehicleState;
  view: number;
  rivals: { root: THREE.Object3D }[];
  road: RoadPoint;
  impact: number;
  timeScale?: number;
  /** 1 while the car is airborne: the chase camera eases back and up for a wider view. */
  air?: number;
  lateralG?: number;
  verticalSpeed?: number;
  motion?: boolean;
}
/** Velocity-fed spring camera; physical chassis pose remains the anchor. */
export function createRaceCamera(
  camera: THREE.PerspectiveCamera,
  track: Track,
  barrier = BARRIER_OFFSET,
) {
  const $ = (id: string) => document.getElementById(id)!;
  const cameraLook = new THREE.Vector3(),
    cameraForward = new THREE.Vector3(0, 0, -1);
  const velocity = new THREE.Vector3(),
    targetVelocity = new THREE.Vector3();
  const springPosition = new THREE.Vector3(),
    forward = new THREE.Vector3(),
    desired = new THREE.Vector3(),
    look = new THREE.Vector3();
  let cameraYaw = 0,
    elapsed = 0,
    airBlend = 0,
    lean = 0,
    surge = 0,
    grade = 0,
    viewIndex = 0;
  function snap(car: THREE.Object3D, state: VehicleState) {
    cameraYaw = state.yaw;
    airBlend = lean = surge = grade = 0;
    viewIndex = 0;
    velocity.set(0, 0, 0);
    camera.fov = 58;
    camera.updateProjectionMatrix();
    const f = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    camera.position
      .copy(car.position)
      .addScaledVector(f, -6.15)
      .add(new THREE.Vector3(0, 1.85, 0));
    springPosition.copy(camera.position);
    cameraLook.copy(car.position).addScaledVector(f, 3.5);
    cameraLook.y += 0.7;
    camera.lookAt(cameraLook);
  }

  return {
    snap,
    update(frame: CameraFrame, dt: number) {
      const { mode, introTime, car, yaw, state, view, rivals, road } = frame;
      const motion = frame.motion !== false;
      const speed = Math.abs(state.speed);
      const rush = THREE.MathUtils.smoothstep(speed, 3, 41);
      // A narrow phone needs a longer boom to fit the rear axle.
      const portrait = 1 - THREE.MathUtils.smoothstep(camera.aspect, 0.55, 1.25);
      elapsed += dt;
      let impact = frame.impact;
      if (mode === 'intro') {
        const shot = introShot(introTime, car.position, yaw);
        camera.position.copy(shot.position);
        springPosition.copy(camera.position);
        cameraLook.copy(shot.target);
        camera.lookAt(shot.target);
        camera.fov = shot.fov;
        camera.updateProjectionMatrix();
        if (shot.label && $('intro-title').textContent !== shot.label)
          $('intro-title').textContent = shot.label;
      } else {
        // Keep a little of the travel direction in a slide. At normal slip the
        // body leads the shot, so a brief steering correction reads immediately.
        const headingYaw = Math.atan2(-state.vx, -state.vz);
        const drift = state.speed > 6 ? THREE.MathUtils.smoothstep(state.slip, 0.6, 5) : 0;
        const headingTarget = interpolateHeading(yaw, headingYaw, 0.38 * drift);
        cameraYaw = interpolateHeading(cameraYaw, headingTarget, 1 - Math.exp(-13 * dt));
        cameraForward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
        forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
        // Ease into the actual corner load, including slides with opposite lock.
        lean = THREE.MathUtils.damp(
          lean,
          THREE.MathUtils.clamp(frame.lateralG ?? 0, -1.5, 1.5),
          6,
          dt,
        );
        surge = THREE.MathUtils.damp(
          surge,
          THREE.MathUtils.clamp(state.acceleration / 9.81, -1.25, 1.25),
          7,
          dt,
        );
        // Project the grade onto the car's heading when sideways or facing back uphill.
        const heading = forward.x * road.t.x + forward.z * road.t.z;
        const slope = THREE.MathUtils.clamp(road.t.y * heading, -0.28, 0.28);
        grade = THREE.MathUtils.damp(grade, slope, 8, dt);
        desired.copy(car.position);
        look.copy(car.position);
        if (view === 3) {
          desired.addScaledVector(forward, -2.25);
          desired.y += 1.45 - 2.25 * grade;
          look.addScaledVector(forward, -28);
          look.y += 0.45 - 28 * grade;
        } else if (view === 1) {
          desired.addScaledVector(forward, 0.74);
          desired.y += 1.13 + (motion ? 0.025 * surge : 0);
          look.addScaledVector(forward, 45);
          look.y += -0.35 + grade * 45;
        } else if (view === 2) {
          desired
            .addScaledVector(cameraForward, -6.1)
            .addScaledVector(new THREE.Vector3(cameraForward.z, 0, -cameraForward.x), 4.5);
          desired.y += 1.65;
          look.addScaledVector(forward, 2);
          look.y += 0.65;
        } else {
          airBlend = THREE.MathUtils.damp(airBlend, frame.air ?? 0, frame.air ? 2.2 : 4, dt);
          const setback =
            6.15 -
            0.99 * rush +
            2.35 * portrait +
            airBlend * 1.39 +
            (motion ? 0.27 * state.boost + 0.115 * surge : 0);
          desired.addScaledVector(cameraForward, -setback);
          desired.y -= grade * setback * (1 - airBlend);
          desired.y -= motion ? surge * 0.09 : 0;
          desired.y += 1.85 - rush * 0.17 + airBlend * 1.05 + 0.54 * portrait;
          const ahead = 3.5 + 2.45 * rush;
          look.addScaledVector(forward, ahead);
          const preview = motion ? THREE.MathUtils.smoothstep(speed, 6, 25) : 0;
          look.x += forward.z * lean * 0.42 * preview;
          look.z -= forward.x * lean * 0.42 * preview;
          look.y += 0.7 + 0.08 * rush + grade * ahead * (1 - airBlend);
        }
        if (view !== 1 && view !== 3) {
          for (const r of rivals) {
            if (!r.root.visible) continue;
            const clearance = r.root.position.y + 1.72;
            if (
              Math.hypot(desired.x - r.root.position.x, desired.z - r.root.position.z) < 3.25 &&
              desired.y < clearance
            )
              desired.y = clearance;
          }
        }
        const cameraRoad = track.nearest(desired.x, desired.z, road.index);
        if (Math.abs(cameraRoad.offset) > barrier - 0.9) {
          const correction = cameraRoad.offset - Math.sign(cameraRoad.offset) * (barrier - 0.9);
          desired.x -= cameraRoad.right.x * correction;
          desired.z -= cameraRoad.right.z * correction;
        }
        desired.y = Math.max(desired.y, track.heightAt(desired.x, desired.z, road.index) + 0.7);
        // Body velocity is in simulation seconds; the camera spring advances in real seconds.
        const scale = frame.timeScale ?? 1;
        targetVelocity.set(
          state.vx * scale,
          (frame.air ? (frame.verticalSpeed ?? 0) : grade * state.speed) * scale,
          state.vz * scale,
        );
        if (view !== viewIndex) {
          viewIndex = view;
          cameraLook.copy(look);
          springPosition.copy(desired);
          velocity.copy(targetVelocity);
        }
        if (view === 1 || view === 3) {
          springPosition.copy(desired);
          velocity.copy(targetVelocity);
        } else
          springFollow(springPosition, velocity, desired, targetVelocity, dt, view === 2 ? 12 : 19);
        // Shake belongs to the rendered pose only, never to the next spring step.
        camera.position.copy(springPosition);
        cameraLook.addScaledVector(targetVelocity, dt);
        cameraLook.lerp(look, 1 - Math.exp(-(view === 1 ? 31 : 18) * dt));
        cameraLook.y = THREE.MathUtils.damp(cameraLook.y, look.y, 16, dt);
        if (view !== 1 && view !== 3) {
          for (const r of rivals) {
            if (
              r.root.visible &&
              Math.hypot(
                camera.position.x - r.root.position.x,
                camera.position.z - r.root.position.z,
              ) < 3.3
            )
              camera.position.y = Math.max(camera.position.y, r.root.position.y + 1.72);
          }
        }
        const shake = motion ? state.boost * 0.006 + impact * 0.105 : 0;
        camera.position.x += Math.sin(elapsed * 83) * shake;
        camera.position.y += Math.sin(elapsed * 107) * shake * 0.65;
        if (motion) camera.position.addScaledVector(forward, -impact * 0.31);
        impact *= Math.exp(-9 * dt);
        camera.lookAt(cameraLook);
        if (motion && view === 0) camera.rotateZ(-lean * 0.016);
        camera.fov = THREE.MathUtils.damp(
          camera.fov,
          view === 1 || view === 3
            ? 71
            : view === 2
              ? 64
              : 58 +
                (motion ? (speedFov(state.speed, state.boost) - 60) * 0.59 + impact * 4 : 2) +
                airBlend * 5,
          7,
          dt,
        );
        camera.updateProjectionMatrix();
      }
      return impact;
    },
  };
}
