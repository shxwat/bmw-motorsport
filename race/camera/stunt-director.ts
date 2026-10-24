import * as THREE from 'three';
import type { StuntTracker } from '../modes/stunts.ts';
/** A separate camera leaves chase spring state intact through the cinematic cut. */
export function createStuntDirector() {
  const camera = new THREE.PerspectiveCamera(),
    position = new THREE.Vector3(),
    look = new THREE.Vector3(),
    center = new THREE.Vector3();
  return {
    update(chase: THREE.PerspectiveCamera, car: THREE.Object3D, stunt: StuntTracker) {
      if (stunt.cinematicRemaining <= 0) return chase;
      const progress = 1 - stunt.cinematicRemaining / 1.2,
        angle = -0.5 + progress * 1.65;
      center.set(0, 0.65, 0).applyQuaternion(car.quaternion).add(car.position);
      const radius = stunt.ramp?.kind === 'barrel' ? 7.8 : 6;
      const forward = stunt.launchForward,
        right = new THREE.Vector3(forward.z, 0, -forward.x);
      position
        .copy(center)
        .addScaledVector(forward, -Math.cos(angle) * radius)
        .addScaledVector(right, Math.sin(angle) * radius);
      position.y += 1.7 + Math.sin(progress * Math.PI) * 1.2;
      look.copy(center);
      camera.copy(chase);
      camera.position.copy(position);
      camera.lookAt(look);
      camera.fov = 53;
      const mix = THREE.MathUtils.smoothstep(stunt.cinematicRemaining, 0, 0.32);
      camera.position.lerp(chase.position, 1 - mix);
      camera.quaternion.slerp(chase.quaternion, 1 - mix);
      camera.fov = THREE.MathUtils.lerp(chase.fov, 53, mix);
      camera.updateProjectionMatrix();
      return camera;
    },
  };
}
