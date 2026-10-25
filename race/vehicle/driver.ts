import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const helmet = new THREE.MeshStandardMaterial({ color: 0xdce4e7, roughness: 0.3, metalness: 0.15 });
const visor = new THREE.MeshStandardMaterial({ color: 0x080f17, roughness: 0.16, metalness: 0.5 });
const suit = new THREE.MeshStandardMaterial({ color: 0x151e29, roughness: 0.95 });
const harness = new THREE.MeshStandardMaterial({ color: 0xb71e2a, roughness: 0.85 });
const templates = new Map<number, THREE.Group>();
// Cars face +Z, so +X is the left-hand side: every BMW here is left-hand drive.
const SEAT_X = 0.33;

/** Seated helmet, shoulders, arms and harness, batched into four shared cabin draws. */
export function addRaceDriver(root: THREE.Object3D, lowRoof = false) {
  const key = lowRoof ? 1 : 0;
  if (!templates.has(key)) {
    const group = new THREE.Group();
    group.name = 'RaceDriver';
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      if (!buckets.has(material)) buckets.set(material, []);
      buckets.get(material)!.push(geometry);
    };
    const y = lowRoof ? -0.08 : 0;
    add(
      new THREE.SphereGeometry(0.135, 20, 14).scale(0.91, 1, 1).translate(SEAT_X, 0.94 + y, -0.23),
      helmet,
    );
    add(
      new THREE.SphereGeometry(0.137, 18, 6, 0.35, Math.PI - 0.7, 1.05, 0.65).translate(
        SEAT_X,
        0.94 + y,
        -0.23,
      ),
      visor,
    );
    add(
      new THREE.SphereGeometry(1, 12, 10)
        .scale(0.2, 0.26, 0.105)
        .translate(SEAT_X, 0.65 + y, -0.27),
      suit,
    );
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Vector3(SEAT_X + side * 0.16, 0.76 + y, -0.21);
      const hand = new THREE.Vector3(SEAT_X + side * 0.12, 0.67 + y, 0.12);
      const direction = hand.clone().sub(shoulder);
      const arm = new THREE.CylinderGeometry(0.045, 0.04, direction.length(), 8);
      arm.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          direction.clone().normalize(),
        ),
      );
      arm.translate(...shoulder.add(hand).multiplyScalar(0.5).toArray());
      add(arm, suit);
      add(new THREE.SphereGeometry(0.047, 8, 6).translate(...hand.toArray()), visor);
      add(
        new THREE.BoxGeometry(0.035, 0.32, 0.025)
          .rotateX(-0.17)
          .translate(SEAT_X + side * 0.105, 0.64 + y, -0.158),
        harness,
      );
    }
    for (const [material, geometries] of buckets) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries)!, material);
      mesh.name = `Driver_${material.uuid}`;
      group.add(mesh);
      geometries.forEach((geometry) => geometry.dispose());
    }
    templates.set(key, group);
  }
  (root.getObjectByName('BodyShellAssembly') || root).add(templates.get(key)!.clone(true));
}
