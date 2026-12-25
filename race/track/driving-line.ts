import * as THREE from 'three';
import type { Track } from './path.ts';
import { racePlan } from '../modes/racing-line.ts';

// Paint a short run of road markings in a single draw. Each arrow belongs to
// a fixed spot on the circuit so the line cannot slide forward with the car.
export function createDrivingLine(scene: THREE.Scene, track: Track, wet: boolean) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-0.62, 0, -0.88, 0, 0, 0.28, 0.62, 0, -0.88, 0.62, 0, -0.12, 0, 0, 1.08, -0.62, 0, -0.12],
      3,
    ),
  );
  geometry.setIndex([0, 1, 5, 5, 1, 4, 1, 2, 3, 1, 3, 4]);
  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.61,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  });
  const markers = new THREE.InstancedMesh(geometry, material, 44);
  markers.visible = false;
  markers.frustumCulled = false;
  scene.add(markers);
  const clear = new THREE.Color(0x52efc2),
    lift = new THREE.Color(0xffbc50),
    brake = new THREE.Color(0xff4a26);
  const step = track.length / Math.round(track.length / 4);
  const dot = new THREE.Object3D();
  let first = -1,
    lastSpeed = -1;
  return {
    setVisible(visible: boolean) {
      markers.visible = visible;
      first = -1;
    },
    update(distance: number, speed: number, grip: number) {
      if (!markers.visible) return;
      const start = Math.floor(distance / step) + 2;
      const moved = first !== start;
      if (!moved && Math.abs(speed - lastSpeed) < 0.7) return;
      first = start;
      lastSpeed = speed;
      for (let i = 0; i < markers.count; i++) {
        const d = (start + i) * step;
        const plan = racePlan(track, d, wet);
        if (moved) {
          const q = track.at(d);
          dot.position.copy(q.p).addScaledVector(q.right, plan.lane);
          dot.position.y = track.heightAt(dot.position.x, dot.position.z, q.index) + 0.062;
          const future = track.at(d + 1.75);
          const next = future.p.addScaledVector(future.right, racePlan(track, d + 1.75, wet).lane);
          dot.up.crossVectors(q.right, q.t).normalize();
          dot.lookAt(next.x, next.y + 0.062, next.z);
          dot.updateMatrix();
          markers.setMatrixAt(i, dot.matrix);
        }
        // The same wet / gravel braking envelope as the field uses. Anticipate
        // acceleration on the approach without marking every corner as red.
        const reach = Math.sqrt(speed * speed + 2 * 2.5 * (d - distance));
        const target = plan.speed * Math.sqrt(grip);
        markers.setColorAt(
          i,
          speed > target + 1.5 ? brake : reach > target || plan.braking > 2 ? lift : clear,
        );
      }
      if (moved) markers.instanceMatrix.needsUpdate = true;
      if (markers.instanceColor) markers.instanceColor.needsUpdate = true;
    },
  };
}
