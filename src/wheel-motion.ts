import * as THREE from 'three';

/** Recover the authored camber/toe from the thin, circular brake disc. */
export function wheelFrame(tyre: THREE.Vector3[], disc: THREE.Vector3[]) {
  const tyreCenter = new THREE.Box3().setFromPoints(tyre).getCenter(new THREE.Vector3());
  const axis = new THREE.Vector3(1, 0, 0);
  let center = tyreCenter.clone();
  if (disc.length > 8) {
    const mean = disc.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(disc.length);
    let yy = 0,
      zz = 0,
      yz = 0,
      xy = 0,
      xz = 0;
    for (const p of disc) {
      const x = p.x - mean.x,
        y = p.y - mean.y,
        z = p.z - mean.z;
      yy += y * y;
      zz += z * z;
      yz += y * z;
      xy += x * y;
      xz += x * z;
    }
    const det = yy * zz - yz * yz;
    if (det > 1e-12) {
      axis.set(1, -(xy * zz - xz * yz) / det, -(xz * yy - xy * yz) / det).normalize();
    }
    const align = new THREE.Quaternion().setFromUnitVectors(axis, new THREE.Vector3(1, 0, 0));
    center = new THREE.Box3()
      .setFromPoints(tyre.map((p) => p.clone().applyQuaternion(align)))
      .getCenter(new THREE.Vector3())
      .applyQuaternion(align.invert());
  }
  const radius = Math.max(
    ...tyre.map((p) => {
      const d = p.clone().sub(center);
      return d.addScaledVector(axis, -d.dot(axis)).length();
    }),
  );
  return { center, axis, radius };
}
const steerQuaternion = new THREE.Quaternion(),
  rollQuaternion = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0),
  axle = new THREE.Vector3();
/** Spin about the baked axle, then steer the entire wheel; preserve camber. */
export function setWheelMotion(wheel: THREE.Object3D, angle: number, steer = 0) {
  axle.fromArray(wheel.userData.rollAxis || [1, 0, 0]);
  rollQuaternion.setFromAxisAngle(axle, angle);
  steerQuaternion.setFromAxisAngle(up, steer);
  wheel.quaternion.copy(steerQuaternion).multiply(rollQuaternion);
}
export function advanceWheel(wheel: THREE.Object3D, distance: number, steer = 0) {
  const angle =
    ((wheel.userData.rollAngle || 0) + distance / (wheel.userData.rollingRadius || 0.35)) %
    (Math.PI * 2);
  wheel.userData.rollAngle = angle;
  setWheelMotion(wheel, angle, steer);
}
export function resetWheel(wheel: THREE.Object3D) {
  wheel.userData.rollAngle = 0;
  setWheelMotion(wheel, 0);
}
