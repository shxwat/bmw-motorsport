import * as THREE from 'three';
import type { Track } from './path.ts';
import { RAMPS, STUNT_GAP, type RampSpec } from './stunt-layout.ts';
export function rampGeometry(track: Track, ramp: RampSpec) {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24,
      q = track.at(ramp.distance + u * ramp.length);
    for (const x of [-ramp.width / 2, ramp.width / 2]) {
      const p = q.p.clone().addScaledVector(q.right, ramp.lane + x);
      p.y += 0.018 + ramp.height * u * u + ramp.bank * x * u * u;
      positions.push(...p.toArray());
      uv.push(x / ramp.width + 0.5, u * 3);
    }
    if (i < 24) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const topCount = indices.length;
  for (const side of [-1, 1])
    for (let i = 0; i < 24; i++) {
      const base = positions.length / 3;
      for (const j of [i, i + 1]) {
        const u = j / 24,
          q = track.at(ramp.distance + u * ramp.length),
          x = (side * ramp.width) / 2;
        const p = q.p.clone().addScaledVector(q.right, ramp.lane + x);
        positions.push(
          p.x,
          p.y,
          p.z,
          p.x,
          p.y + 0.018 + ramp.height * u * u + ramp.bank * x * u * u,
          p.z,
        );
        uv.push(u, 0, u, 1);
      }
      if (side > 0) indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      else indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  const g = new THREE.BufferGeometry();
  g.addGroup(0, topCount, 0);
  g.addGroup(topCount, indices.length - topCount, 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
export function createStuntFeatures(scene: THREE.Scene, track: Track) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#353c43';
  ctx.fillRect(0, 0, 256, 512);
  // Anti-slip steel plate: restrained chevrons, bolted seams and rubber deposits.
  let seed = 71;
  for (let i = 0; i < 6500; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const x = seed % 256;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const y = seed % 512;
    ctx.fillStyle = i % 2 ? '#78818a33' : '#080b0f44';
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  for (let y = 0; y < 512; y += 64) {
    ctx.strokeStyle = '#111820';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    for (const x of [8, 248]) {
      ctx.fillStyle = '#a5adb3';
      ctx.beginPath();
      ctx.arc(x, y + 8, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const x of [0, 242]) {
    ctx.fillStyle = '#d6b145';
    ctx.fillRect(x, 0, 14, 512);
    ctx.fillStyle = '#101820';
    for (let y = -16; y < 512; y += 34) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 14, y + 14);
      ctx.lineTo(x + 14, y + 29);
      ctx.lineTo(x, y + 15);
      ctx.fill();
    }
  }
  ctx.strokeStyle = '#e1e7e7';
  ctx.lineWidth = 8;
  for (let y = 120; y < 512; y += 160) {
    ctx.beginPath();
    ctx.moveTo(84, y + 38);
    ctx.lineTo(128, y);
    ctx.lineTo(172, y + 38);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff0b';
  ctx.fillRect(55, 0, 37, 512);
  ctx.fillRect(164, 0, 37, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.75, metalness: 0.65 });
  const structural: { a: THREE.Vector3; b: THREE.Vector3; width: number }[] = [];
  const steel = new THREE.MeshStandardMaterial({
    color: 0x28323c,
    metalness: 0.82,
    roughness: 0.48,
  });
  for (const ramp of RAMPS) {
    const mesh = new THREE.Mesh(rampGeometry(track, ramp), [mat, steel]);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.name = ramp.id;
    scene.add(mesh);
    for (const side of [-1, 1]) {
      const points = Array.from({ length: 25 }, (_, i) => {
        const u = i / 24,
          q = track.at(ramp.distance + u * ramp.length);
        const x = (side * ramp.width) / 2;
        const p = q.p.clone().addScaledVector(q.right, ramp.lane + x);
        p.y += 0.05 + ramp.height * u * u + ramp.bank * x * u * u;
        return p;
      });
      const edge = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.045, 4, false),
        new THREE.MeshStandardMaterial({ color: 0xc1c9cc, metalness: 0.7, roughness: 0.35 }),
      );

      scene.add(edge);
    }
    for (const side of [-1, 1]) {
      for (let j = 2; j <= 8; j++) {
        const u = j / 8,
          prev = (j - 1) / 8,
          x = side * (ramp.width / 2 + 0.035);
        const q = track.at(ramp.distance + u * ramp.length),
          p = track.at(ramp.distance + prev * ramp.length);
        const foot = q.p.clone().addScaledVector(q.right, ramp.lane + x);
        const top = foot.clone();
        top.y += ramp.height * u * u + ramp.bank * x * u * u;
        const last = p.p.clone().addScaledVector(p.right, ramp.lane + x);
        last.y += 0.07 + ramp.height * prev * prev + ramp.bank * x * prev * prev;
        if (top.y - foot.y > 0.12) {
          structural.push({ a: foot, b: top, width: 0.1 });
          structural.push({ a: foot.clone(), b: last, width: 0.075 });
        }
        structural.push({ a: top, b: last, width: 0.12 });
      }
    }
    const q = track.at(ramp.distance - 8);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 2.3, 0.25),
      new THREE.MeshStandardMaterial({ color: 0xd5bd60, metalness: 0.4, roughness: 0.6 }),
    );
    sign.position.copy(q.p).addScaledVector(q.right, ramp.lane - ramp.width / 2 - 0.5);
    sign.position.y += 1.15;

    scene.add(sign);
  }
  const braces = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), steel, structural.length);
  const dummy = new THREE.Object3D(),
    up = new THREE.Vector3(0, 1, 0),
    delta = new THREE.Vector3();
  structural.forEach(({ a, b, width }, i) => {
    delta.subVectors(b, a);
    dummy.position.copy(a).add(b).multiplyScalar(0.5);
    dummy.quaternion.setFromUnitVectors(up, delta.clone().normalize());
    dummy.scale.set(width, delta.length(), width);
    dummy.updateMatrix();
    braces.setMatrixAt(i, dummy.matrix);
  });
  braces.castShadow = true;
  braces.receiveShadow = true;
  braces.computeBoundingSphere();
  scene.add(braces);
  const q = track.at((STUNT_GAP.start + STUNT_GAP.end) / 2),
    yaw = Math.atan2(q.t.x, q.t.z);
  const underpass = new THREE.Group();
  underpass.position.copy(q.p);
  underpass.rotation.y = yaw;
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(64, 0.5, 64),
    new THREE.MeshStandardMaterial({ color: 0x101d25, roughness: 0.9 }),
  );
  floor.position.y = -6;
  floor.receiveShadow = true;
  underpass.add(floor);
  for (const z of [-14, 14]) {
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.7, 1),
      new THREE.MeshStandardMaterial({ color: 0x293e49, metalness: 0.5, roughness: 0.55 }),
    );
    beam.position.set(0, -1.6, z);
    underpass.add(beam);
  }
  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(30, 0.06, 0.3),
    new THREE.MeshBasicMaterial({ color: 0x23bdff, toneMapped: false }),
  );
  strip.position.set(0, -4, 0);
  strip.layers.enable(1);
  underpass.add(strip);
  scene.add(underpass);
}
