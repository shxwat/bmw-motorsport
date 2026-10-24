import * as THREE from 'three';
import type { StuntTracker } from '../modes/stunts.ts';
/** A separate camera leaves chase spring state intact through the cinematic cut. */
export function createStuntDirector() {
  const camera = new THREE.PerspectiveCamera(),
    position = new THREE.Vector3(),
    look = new THREE.Vector3(),
    center = new THREE.Vector3(),
    right = new THREE.Vector3();
  return {
    update(chase: THREE.PerspectiveCamera, car: THREE.Object3D, stunt: StuntTracker) {
      if (stunt.cinematicRemaining <= 0) return chase;
      const progress = 1 - stunt.cinematicRemaining / 1.2;
      const barrel = stunt.ramp?.kind === 'barrel';
      const eased = THREE.MathUtils.smootherstep(progress, 0, 1);
      const side = (stunt.ramp?.bank || 1) < 0 ? -1 : 1;
      const angle = side * (barrel ? 0.72 + eased * 0.74 : -0.48 + eased * 0.95);
      // Recover the interpolated chassis centre from the model's wheel-plane origin.
      center.set(0, 0.5, 0).applyQuaternion(car.quaternion).add(car.position);
      center.y += 0.12;
      const radius = barrel ? 8.2 : 7.2;
      const forward = stunt.launchForward;
      right.set(forward.z, 0, -forward.x);
      position
        .copy(center)
        .addScaledVector(forward, -Math.cos(angle) * radius)
        .addScaledVector(right, Math.sin(angle) * radius);
      position.y += barrel ? -0.8 : 1.05 + Math.sin(progress * Math.PI) * 0.65;
      position.y = Math.max(position.y, stunt.track.nearest(position.x, position.z).p.y + 0.6);
      look.copy(center);
      camera.copy(chase);
      camera.position.copy(position);
      camera.lookAt(look);
      const lens = barrel ? 46 : 49;
      camera.fov = lens;
      const mix =
        THREE.MathUtils.smootherstep(stunt.cinematicRemaining, 0, 0.38) *
        THREE.MathUtils.smootherstep(progress, 0, 0.13);
      camera.position.lerp(chase.position, 1 - mix);
      camera.quaternion.slerp(chase.quaternion, 1 - mix);
      camera.fov = THREE.MathUtils.lerp(chase.fov, lens, mix);
      camera.updateProjectionMatrix();
      return camera;
    },
  };
}
