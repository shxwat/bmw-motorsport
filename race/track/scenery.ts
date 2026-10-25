import * as THREE from 'three';
import { BARRIER_OFFSET, type Track } from './path.ts';
import { surfaceMaterial } from './pbr.ts';
/** Original arcade-racing venue: concrete underpasses and circuit direction boards. */
export function createArcadeScenery(track: Track, scene: THREE.Scene) {
  const concrete = surfaceMaterial('concrete_wall_008', { worldTile: 3.2, color: 0xb9bcb8 });
  const steel = new THREE.MeshStandardMaterial({
    color: 0x253341,
    metalness: 0.72,
    roughness: 0.35,
  });
  const cyan = new THREE.MeshStandardMaterial({
    color: 0xf2ead4,
    emissive: 0xffe6bb,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  function box(
    group: THREE.Group,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
  ) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }
  for (const distance of [620, 1650, 2780]) {
    if (track.at(distance - 12).t.angleTo(track.at(distance + 12).t) > 0.2) continue;
    const q = track.at(distance),
      group = new THREE.Group();
    group.position.copy(q.p);
    group.rotation.y = Math.atan2(q.t.x, q.t.z);
    scene.add(group);
    for (const side of [-1, 1]) {
      box(group, side * (BARRIER_OFFSET + 2), 4.2, 0, 1.4, 8.4, 19, concrete);
      box(group, side * (BARRIER_OFFSET + 1.2), 5.8, 0, 0.18, 0.13, 19, cyan);
      box(group, side * (BARRIER_OFFSET + 2.8), 5.2, 0, 0.55, 10.4, 2.4, steel);
    }
    box(group, 0, 8.4, 0, BARRIER_OFFSET * 2 + 6, 1, 22, concrete);
    box(group, 0, 9.2, 0, 70, 0.55, 21, concrete);
    box(group, 0, 9.8, -10.3, 70, 0.85, 0.22, steel);
    box(group, 0, 9.8, 10.3, 70, 0.85, 0.22, steel);
    for (const side of [-1, 1])
      box(group, 0, 7.85, side * 8.3, BARRIER_OFFSET * 2 + 1, 0.075, 0.2, cyan);
  }
  const arrowCanvas = document.createElement('canvas');
  arrowCanvas.width = 512;
  arrowCanvas.height = 128;
  const ac = arrowCanvas.getContext('2d')!;
  ac.fillStyle = '#101923';
  ac.fillRect(0, 0, 512, 128);
  ac.fillStyle = '#f1eee4';
  for (let x = 20; x < 512; x += 95) {
    ac.beginPath();
    ac.moveTo(x, 15);
    ac.lineTo(x + 40, 64);
    ac.lineTo(x, 113);
    ac.lineTo(x + 27, 113);
    ac.lineTo(x + 67, 64);
    ac.lineTo(x + 27, 15);
    ac.fill();
  }
  const arrowMap = new THREE.CanvasTexture(arrowCanvas);
  arrowMap.colorSpace = THREE.SRGBColorSpace;
  const signs = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(12, 1.6),
    new THREE.MeshBasicMaterial({ map: arrowMap, side: THREE.DoubleSide }),
    24,
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 24; i++) {
    const d = 210 + i * 125,
      q = track.at(d),
      next = track.at(d + 30),
      side = q.t.x * next.t.z - q.t.z * next.t.x > 0 ? -1 : 1;
    dummy.position.copy(q.p).addScaledVector(q.right, side * (BARRIER_OFFSET + 0.35));
    dummy.position.y += 2.8;
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, Math.atan2(q.t.x, q.t.z) + Math.PI / 2, 0);
    dummy.updateMatrix();
    signs.setMatrixAt(i, dummy.matrix);
  }
  scene.add(signs);
}
