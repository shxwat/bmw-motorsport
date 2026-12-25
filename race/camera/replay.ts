import * as THREE from 'three';
import type { ReplayBuffer } from '../modes/replay.ts';
import type { Track } from '../track/path.ts';

export const shots = ['Trackside', 'Chase', 'Front'] as const;

/** Fixed trackside cuts look through the bend. Moving shots use the road frame
 * so a slide, pitch change or barrel roll cannot flip the spectator camera. */
export function replayCamera() {
  const camera = new THREE.PerspectiveCamera(42, 1, 0.12, 2900);
  const target = new THREE.Vector3();
  return (
    track: Track,
    barrier: number,
    buffer: ReplayBuffer,
    seconds: number,
    car: THREE.Object3D,
    aspect: number,
    shot: number,
    finish = false,
  ) => {
    camera.aspect = aspect;
    const portrait = aspect < 1;
    const d = buffer.station(seconds);
    const road = track.at(d);
    target.copy(car.position);
    target.y += 0.73;
    const side = car.position.clone().sub(road.p).dot(road.right) > 0 ? -1 : 1;
    if (shot === 0 && !finish) {
      // Place one camera per cut, then pan to follow the subject as it passes.
      const cut = Math.floor(seconds / 2.5);
      const station = buffer.station(Math.min(buffer.duration, cut * 2.5 + 1.36));
      const fixed = track.at(station);
      const next = track.at(station + 22);
      const edge = next.t.dot(fixed.right) > 0.01 ? -1 : 1;
      camera.position.copy(fixed.p).addScaledVector(fixed.right, edge * (barrier - 1.25));
      camera.position.y += cut % 2 ? 2.05 : 3.15;
      const distance = target.distanceTo(camera.position);
      camera.fov = THREE.MathUtils.clamp(
        THREE.MathUtils.radToDeg(2 * Math.atan((portrait ? 8.7 : 4.75) / distance)),
        portrait ? 20 : 11,
        68,
      );
    } else {
      // Fixed side for the moving cameras avoids a flicker across lane zero.
      const front = finish || shot === 2;
      camera.position
        .copy(car.position)
        .addScaledVector(road.t, front ? 6.38 : -6.5)
        .addScaledVector(road.right, finish ? side * 3.86 : front ? -2.5 : 2.2);
      camera.position.y += front ? 1.48 : 2.35;
      const q = track.nearest(camera.position.x, camera.position.z, road.index);
      const offset = THREE.MathUtils.clamp(q.offset, -barrier + 0.85, barrier - 0.85);
      camera.position.addScaledVector(q.right, offset - q.offset);
      camera.position.y = Math.max(q.p.y + 1.2, camera.position.y);
      camera.fov = finish ? THREE.MathUtils.clamp(57 / aspect, 30, 67) : portrait ? 68 : 42;
      if (!front) target.addScaledVector(road.t, 2.5);
    }
    camera.lookAt(target);
    if (finish && !portrait && aspect >= 1.24) {
      // Keep the finish photo clear of the timing tower.
      camera.setViewOffset(aspect, 1, aspect * 0.224, 0, aspect, 1);
    } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    return camera;
  };
}
