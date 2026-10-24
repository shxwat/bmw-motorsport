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
  ctx.fillStyle = '#15272e';
  ctx.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 112) {
    ctx.strokeStyle = '#48d4e9';
    ctx.lineWidth = 21;
    ctx.beginPath();
    ctx.moveTo(18, y + 72);
    ctx.lineTo(128, y + 8);
    ctx.lineTo(238, y + 72);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.52, metalness: 0.55 });
  for (const ramp of RAMPS) {
    const mesh = new THREE.Mesh(rampGeometry(track, ramp), [
      mat,
      new THREE.MeshStandardMaterial({ color: 0x263d48, metalness: 0.7, roughness: 0.45 }),
    ]);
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
        new THREE.MeshBasicMaterial({ color: 0x34dcff, toneMapped: false }),
      );
      edge.layers.enable(1);
      scene.add(edge);
    }
    const q = track.at(ramp.distance - 8);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 2.3, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x55dff1, emissive: 0x1f92c7, emissiveIntensity: 2 }),
    );
    sign.position.copy(q.p).addScaledVector(q.right, ramp.lane - ramp.width / 2 - 0.5);
    sign.position.y += 1.15;
    sign.layers.enable(1);
    scene.add(sign);
  }
  const q = track.at((STUNT_GAP.start + STUNT_GAP.end) / 2),
    yaw = Math.atan2(q.t.x, q.t.z);
  const underpass = new THREE.Group();
  underpass.position.copy(q.p);
  underpass.rotation.y = yaw;
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(34, 0.5, STUNT_GAP.end - STUNT_GAP.start + 8),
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
