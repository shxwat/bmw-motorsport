import * as THREE from 'three';
import { ROAD_HALF, type Track } from './path.ts';
import { RAMPS, STUNT_GAP, type RampSpec } from './stunt-layout.ts';
import { surfaceMaterial } from './pbr.ts';
import { waterMaterial } from './zones.ts';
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
      uv.push((x + ramp.width / 2) / 1.6, (u * ramp.length) / 1.6);
    }
    if (i < 24) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const topCount = indices.length;
  // Side skirts slope out at ~40°: a wheel that clips the edge rides up instead of hitting a wall.
  for (const side of [-1, 1])
    for (let i = 0; i < 24; i++) {
      const base = positions.length / 3;
      for (const j of [i, i + 1]) {
        const u = j / 24,
          q = track.at(ramp.distance + u * ramp.length),
          x = (side * ramp.width) / 2;
        const top = ramp.height * u * u + ramp.bank * x * u * u;
        const p = q.p.clone().addScaledVector(q.right, ramp.lane + x),
          foot = q.p.clone().addScaledVector(q.right, ramp.lane + x + side * top * 1.2);
        positions.push(foot.x, foot.y, foot.z, p.x, p.y + 0.018 + top, p.z);
        uv.push((u * ramp.length) / 2.4, 0, (u * ramp.length) / 2.4, 0.45);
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
export function createStuntFeatures(
  scene: THREE.Scene,
  track: Track,
  theme: 'alpine' | 'jungle' | 'city' | 'pass' = 'alpine',
) {
  const mat = surfaceMaterial('metal_plate', { color: 0xc9ced2, roughness: 1 });
  const overlay = new THREE.MeshStandardMaterial({
    map: deckPaint(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    roughness: 0.6,
    metalness: 0.1,
  });
  const structural: { a: THREE.Vector3; b: THREE.Vector3; width: number }[] = [];
  const steel = surfaceMaterial('rusty_metal_02', { color: 0x4a5258, worldTile: 2.5 });
  // Stunt-yellow skirts: painted steel with honest rust coming through.
  const skirt = surfaceMaterial('rusty_metal_02', { color: 0xf0c419 });
  for (const ramp of RAMPS) {
    const mesh = new THREE.Mesh(rampGeometry(track, ramp), [mat, skirt]);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.name = ramp.id;
    scene.add(mesh);
    const paint = new THREE.Mesh(deckOverlay(track, ramp), overlay);
    paint.receiveShadow = true;
    scene.add(paint);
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
        new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: 0.6, roughness: 0.4 }),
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
    // Kicker lip: a heavy round bar across the launch edge.
    const end = track.at(ramp.distance + ramp.length),
      lipCenter = end.p.clone().addScaledVector(end.right, ramp.lane);
    lipCenter.y += ramp.height + 0.03;
    const lip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, ramp.width, 10),
      new THREE.MeshStandardMaterial({ color: 0xf2c318, metalness: 0.5, roughness: 0.45 }),
    );
    lip.position.copy(lipCenter);
    lip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.right);
    lip.castShadow = true;
    scene.add(lip);
    scene.add(rampSign(track, ramp));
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
  if (STUNT_GAP.end <= STUNT_GAP.start) return undefined;
  const q = track.at((STUNT_GAP.start + STUNT_GAP.end) / 2),
    yaw = Math.atan2(q.t.x, q.t.z);
  const underpass = new THREE.Group();
  underpass.position.copy(q.p);
  underpass.rotation.y = yaw;
  scene.add(underpass);
  if (theme !== 'alpine') {
    // A river gorge (jungle) or a concrete canal (city) under the leap.
    const water = waterMaterial(0.92);
    water.material.color.set(theme === 'jungle' ? 0x2a4a3a : 0x23364a);
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 30).rotateX(-Math.PI / 2),
      water.material,
    );
    surface.position.y = -4.4;
    underpass.add(surface);
    const bed = new THREE.Mesh(
      new THREE.BoxGeometry(64, 0.5, 64),
      theme === 'jungle'
        ? surfaceMaterial('mossy_rock', { worldTile: 5, metalness: 0, color: 0x6f7563 })
        : surfaceMaterial('dirty_concrete', { worldTile: 4, metalness: 0, color: 0x6c6f74 }),
    );
    bed.position.y = -6;
    underpass.add(bed);
    const wallMaterial =
      theme === 'jungle'
        ? surfaceMaterial('mossy_rock', { worldTile: 6, metalness: 0 })
        : surfaceMaterial('dirty_concrete', { worldTile: 3, metalness: 0, color: 0xb9b6ae });
    // Banks along both sides of the channel, flush with the road edges of the gap.
    for (const z of [-14.6, 14.6]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 7, 1.2), wallMaterial);
      wall.position.set(0, -3, z);
      wall.receiveShadow = true;
      underpass.add(wall);
    }
    return water;
  }
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(64, 0.5, 64),
    surfaceMaterial('concrete_wall_008', { color: 0x777c80, worldTile: 4 }),
  );
  floor.position.y = -6;
  floor.receiveShadow = true;
  underpass.add(floor);
  for (const z of [-14, 14]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(34, 0.7, 1), steel);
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
  return undefined;
}
/** Ramp-specific roasts on yellow construction boards, facing the approach. */
export const RAMP_SIGNS: Record<string, string> = {
  'AIR GATE': 'INSURANCE VOID BEYOND THIS POINT',
  'ROLL LINE': 'MUMMY IS NOT WATCHING',
  'SKY BRIDGE': 'NASA IS TAKING NOTES',
  SIDEWINDER: 'HOLD MY CHAI',
  'UNDERPASS LEAP': 'IF YOU CAN READ THIS, FLOOR IT',
  'FINAL FLIGHT': 'NO REFUNDS. NO REGRETS.',
  'GORGE LEAP': 'THE CROCODILES ARE HUNGRY',
  'CANOPY KICK': 'WELCOME TO THE JUNGLE. GOOD LUCK.',
  'SKY CANOPY': 'MONKEYS RATE YOU 2/10',
  'MUD KICKER': 'CAR WASH NOT INCLUDED',
  'TEMPLE ROLL': 'THE GODS ARE WATCHING. NO PRESSURE.',
  'VINE ROLL': 'TARZAN DID THIS WITHOUT A CAR',
  'TRUCK JUMP': 'DRIVER IS ON CHAI BREAK',
  'BOULEVARD ROLL': 'SPEED CAMERA AHEAD. SMILE.',
  'METRO HOP': 'MIND THE GAP',
  'PLAZA ROLL': 'PIGEONS HAVE RIGHT OF WAY',
  'CANAL LEAP': 'NO SWIMMING. FLYING IS FINE.',
  'FINAL SEND': 'TELL MY MOM I WAS FAST',
};
function rampSign(track: Track, ramp: RampSpec) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f5c400';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = '#111';
  for (let x = -60; x < 1100; x += 70) {
    for (const y of [0, 470]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 35, y);
      ctx.lineTo(x + 77, y + 42);
      ctx.lineTo(x + 42, y + 42);
      ctx.fill();
    }
  }
  ctx.textAlign = 'center';
  ctx.font = '800 46px Arial, sans-serif';
  ctx.fillText(`⚠  ${ramp.id}  ⚠`, 512, 112);
  const words = (RAMP_SIGNS[ramp.id] || 'SEND IT').split(' '),
    lines: string[] = [];
  ctx.font = 'italic 900 92px "Arial Black", Arial, sans-serif';
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last && ctx.measureText(`${last} ${w}`).width < 900)
      lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  const size = lines.length > 2 ? 78 : 92;
  ctx.font = `italic 900 ${size}px "Arial Black", Arial, sans-serif`;
  lines.forEach((line, i) =>
    ctx.fillText(line, 512, 262 + (i - (lines.length - 1) / 2) * (size + 8)),
  );
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const group = new THREE.Group();
  const q = track.at(ramp.distance - 14),
    side = ramp.lane <= 0 ? -1 : 1;
  // On the verge between kerb and barrier: readable, but never inside the driving line.
  group.position.copy(q.p).addScaledVector(q.right, side * (ROAD_HALF + 2.4));
  group.rotation.y = Math.atan2(q.t.x, q.t.z) + Math.PI - side * 0.35;
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 2.1),
    new THREE.MeshStandardMaterial({ map, roughness: 0.55 }),
  );
  board.position.y = 2.35;
  const back = new THREE.Mesh(
    new THREE.BoxGeometry(4.3, 2.2, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x2a2d30, metalness: 0.6, roughness: 0.5 }),
  );
  back.position.set(0, 2.35, -0.06);
  back.castShadow = true;
  group.add(board, back);
  for (const x of [-1.6, 1.6]) {
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 3.4, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x8b9296, metalness: 0.8, roughness: 0.4 }),
    );
    post.position.set(x, 1.6, -0.12);
    group.add(post);
  }
  return group;
}
/** Painted deck: hazard edges, white chevrons and tyre rubber, alpha elsewhere. */
function deckPaint() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  for (const x of [0, 236]) {
    ctx.fillStyle = '#e8b80f';
    ctx.fillRect(x, 0, 20, 1024);
    ctx.fillStyle = '#111';
    for (let y = -20; y < 1024; y += 44) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 20, y + 20);
      ctx.lineTo(x + 20, y + 40);
      ctx.lineTo(x, y + 20);
      ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(240,240,232,.92)';
  ctx.lineWidth = 14;
  ctx.lineCap = 'square';
  for (let y = 180; y < 1000; y += 210) {
    ctx.beginPath();
    ctx.moveTo(70, y + 48);
    ctx.lineTo(128, y);
    ctx.lineTo(186, y + 48);
    ctx.stroke();
  }
  // Wheel tracks: rubber smeared up the deck by previous attempts.
  for (const x of [72, 184]) {
    const g = ctx.createLinearGradient(x - 24, 0, x + 24, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(8,8,8,.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 24, 0, 48, 1024);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function deckOverlay(track: Track, ramp: RampSpec) {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24,
      q = track.at(ramp.distance + u * ramp.length);
    for (const x of [-ramp.width / 2, ramp.width / 2]) {
      const p = q.p.clone().addScaledVector(q.right, ramp.lane + x);
      p.y += 0.03 + ramp.height * u * u + ramp.bank * x * u * u;
      positions.push(...p.toArray());
      uv.push(x / ramp.width + 0.5, u);
    }
    if (i < 24) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
