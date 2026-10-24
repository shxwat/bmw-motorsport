import * as THREE from 'three';
import type { Track } from './path.ts';
import { surfaceTexture } from './textures.ts';
/** Original arcade-racing venue: concrete underpasses, lit chevrons and a distant skyline. */
export function createArcadeScenery(track: Track, scene: THREE.Scene) {
  const concrete = new THREE.MeshStandardMaterial({ color: 0x737d7b, roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({
    color: 0x253341,
    metalness: 0.72,
    roughness: 0.35,
  });
  const cyan = new THREE.MeshStandardMaterial({
    color: 0x47d9f2,
    emissive: 0x17a9dc,
    emissiveIntensity: 2.1,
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
      box(group, side * 15.6, 4.2, 0, 1.4, 8.4, 19, concrete);
      box(group, side * 14.8, 5.8, 0, 0.18, 0.13, 19, cyan);
      box(group, side * 16.4, 5.2, 0, 0.55, 10.4, 2.4, steel);
    }
    box(group, 0, 8.4, 0, 33, 1, 22, concrete);
    box(group, 0, 9.2, 0, 70, 0.55, 21, concrete);
    box(group, 0, 9.8, -10.3, 70, 0.85, 0.22, steel);
    box(group, 0, 9.8, 10.3, 70, 0.85, 0.22, steel);
    for (const side of [-1, 1]) box(group, 0, 7.85, side * 8.3, 29, 0.075, 0.2, cyan);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#23343e';
  ctx.fillRect(0, 0, 256, 512);
  let seed = 937;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 8; y < 512; y += 16)
    for (let x = 5; x < 256; x += 13) {
      ctx.fillStyle = random() > 0.88 ? '#98a6a3' : random() > 0.5 ? '#4d626b' : '#304952';
      ctx.fillRect(x, y, 9, 11);
    }
  const windows = new THREE.CanvasTexture(canvas);
  windows.colorSpace = THREE.SRGBColorSpace;
  windows.anisotropy = 8;
  const buildings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      map: windows,
      color: 0x8a9eaa,
      roughness: 0.34,
      metalness: 0.45,
    }),
    32,
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 32; i++) {
    let x = 0,
      z = 0;
    for (let tries = 0; tries < 100; tries++) {
      x = 130 + random() * 430;
      z = -320 - random() * 360;
      if (track.nearest(x, z).error > 55) break;
    }
    const h = 30 + random() * 100;
    dummy.position.set(x, h / 2 - 2, z);
    dummy.scale.set(15 + random() * 30, h, 15 + random() * 25);
    dummy.updateMatrix();
    buildings.setMatrixAt(i, dummy.matrix);
  }
  scene.add(buildings);
  const stone = surfaceTexture('rock');
  stone.repeat.set(3, 6);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x817967,
    map: stone,
    bumpMap: stone,
    bumpScale: 0.65,
    roughness: 1,
  });
  for (const distance of [980, 1280, 2110, 2370]) {
    const q = track.at(distance);
    const centre = q.p.clone().addScaledVector(q.right, -78);
    if (track.nearest(centre.x, centre.z).error < 62) continue;
    const geo = new THREE.CylinderGeometry(22, 42, 1, 15, 12, false),
      pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      const rough = 1 + 0.13 * Math.sin(x * 0.39 + z * 0.13) * Math.cos(z * 0.35 - y * 10);
      pos.setXYZ(i, x * rough, y, z * rough);
    }
    geo.computeVertexNormals();
    const cliff = new THREE.Mesh(geo, rockMat);
    cliff.position.copy(q.p).addScaledVector(q.right, -78);
    cliff.position.y += 24;
    cliff.scale.set(1, 65, 1.6);
    scene.add(cliff);
  }
  const arrowCanvas = document.createElement('canvas');
  arrowCanvas.width = 512;
  arrowCanvas.height = 128;
  const ac = arrowCanvas.getContext('2d')!;
  ac.fillStyle = '#101923';
  ac.fillRect(0, 0, 512, 128);
  ac.fillStyle = '#5dd9e7';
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
  for (let i = 0; i < 24; i++) {
    const d = 210 + i * 125,
      q = track.at(d),
      next = track.at(d + 30),
      side = q.t.x * next.t.z - q.t.z * next.t.x > 0 ? -1 : 1;
    dummy.position.copy(q.p).addScaledVector(q.right, side * 13.1);
    dummy.position.y += 2.8;
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, Math.atan2(q.t.x, q.t.z) + Math.PI / 2, 0);
    dummy.updateMatrix();
    signs.setMatrixAt(i, dummy.matrix);
  }
  scene.add(signs);
}
