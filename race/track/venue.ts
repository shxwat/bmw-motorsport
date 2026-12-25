import * as THREE from 'three';
import { BARRIER_OFFSET } from './path.ts';
import type { Track } from './path.ts';
import { surfaceMaterial } from './pbr.ts';
import { lampBatch } from './lighting.ts';
import { structures } from './landscape.ts';
import { RACE_GRID } from '../modes/config.ts';

export const VENUE_NAME = 'ALPINE MOTORSPORT PARK';
export const CROWD_ROWS = 10;
export const CROWD_COLUMNS = 144;
export const GRID = [
  { distance: -12, lane: -3 },
  { distance: -12, lane: 3 },
  { distance: -23, lane: -3 },
  { distance: -23, lane: 3 },
];
function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function crowdLayout() {
  const r = random(509);
  const people: { x: number; y: number; z: number; color: number; skin: number; wave: boolean }[] =
    [];
  const jerseys = [0x1f2933, 0xe3e3dc, 0x214c81, 0x982b35, 0x667579, 0xb4a379];
  const skin = [0xb98761, 0xd2ad8b, 0x79563e, 0x9c7454];
  for (let row = 0; row < CROWD_ROWS; row++)
    for (let col = 0; col < CROWD_COLUMNS; col++) {
      if (col % 36 === 0 || col % 36 === 35 || r() < 0.13) continue;
      people.push({
        x: -22.7 - row * 1.02,
        y: 1.35 + row * 0.61,
        z: 92 - col * 1.3,
        color: jerseys[Math.floor(r() * jerseys.length)],
        skin: skin[Math.floor(r() * skin.length)],
        wave: r() < 0.22,
      });
    }
  return people;
}
export function venueLabel(
  text: string,
  bg = '#16242a',
  fg = '#edf1e9',
  width = 1024,
  height = 128,
) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = fg;
  let size = Math.floor(height * 0.55);
  ctx.font = `600 ${size}px Arial`;
  while (ctx.measureText(text).width > width - 40) {
    ctx.font = `600 ${--size}px Arial`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
interface Placement {
  x: number;
  y: number;
  z: number;
  sx?: number;
  sy?: number;
  sz?: number;
  ry?: number;
  rz?: number;
  color?: number;
}
export function createVenue(track: Track, scene: THREE.Scene, standOnly = false) {
  const root = new THREE.Group();
  root.name = 'MotorsportVenue';
  const start = track.at(0);
  root.position.copy(start.p);
  root.rotation.y = Math.atan2(-start.t.x, -start.t.z);
  scene.add(root);
  const concrete = surfaceMaterial('concrete_wall_008', { worldTile: 3.2, color: 0xd8d8d2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x18232b, metalness: 0.5, roughness: 0.42 });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xb5bfc0,
    metalness: 0.6,
    roughness: 0.38,
  });
  const white = new THREE.MeshStandardMaterial({ color: 0xe1e5de, roughness: 0.75 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x283e49,
    metalness: 0.5,
    roughness: 0.12,
    clearcoat: 1,
    envMapIntensity: 1.3,
  });
  const matrix = new THREE.Object3D();
  function batch(geo: THREE.BufferGeometry, mat: THREE.Material, list: Placement[]) {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      matrix.position.set(p.x, p.y, p.z);
      matrix.rotation.set(0, p.ry || 0, p.rz || 0);
      matrix.scale.set(p.sx || 1, p.sy || 1, p.sz || 1);
      matrix.updateMatrix();
      m.setMatrixAt(i, matrix.matrix);
      if (p.color !== undefined) m.setColorAt(i, new THREE.Color(p.color));
    });
    m.computeBoundingSphere();
    m.receiveShadow = true;
    root.add(m);
    return m;
  }
  function box(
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
    m.receiveShadow = true;
    m.castShadow = true;
    root.add(m);
    return m;
  }
  function sign(
    text: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    ry: number,
    bg = '#15242b',
    fg = '#e5ebea',
  ) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: venueLabel(text, bg, fg), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.rotation.y = ry;
    root.add(m);
    return m;
  }
  const truss = structures(root);
  const slotsLight = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.85, 3.48, 2.94) });
  const lamps = lampBatch(root, new THREE.Color(1, 0.89, 0.73));
  const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Cantilevered spectator roof, braced against the rear columns.
  const risers: Placement[] = [],
    seats: Placement[] = [],
    columns: Placement[] = [],
    beams: Placement[] = [];
  for (let section = 0; section < 4; section++) {
    const z = 69 - section * 46.8;
    for (let row = 0; row < CROWD_ROWS; row++) {
      risers.push({
        x: -22.8 - row * 1.02,
        y: row * 0.305 + 0.26,
        z,
        sx: 1.04,
        sy: row * 0.61 + 0.52,
        sz: 44,
      });
    }
    box(-27.2, 8.8, z, 17, 0.22, 46, roofMat);
    for (const end of [-21.5, 21.5]) {
      columns.push({ x: -35.1, y: 4.4, z: z + end, sx: 0.28, sy: 8.8, sz: 0.28 });
      beams.push({ x: -27.2, y: 8.5, z: z + end, sx: 16.8, sy: 0.22, sz: 0.2 });
    }
    for (let j = -20; j <= 20; j += 10) {
      const x = -19.24;
      truss.beam(dark, point(-35.1, 7.1, z + j), point(x, 8.65, z + j), 0.16);
      truss.beam(dark, point(x, 8.62, z + j), point(-35.1, 8.62, z + j), 0.135);
      truss.beam(dark, point(-35.1, 0, z + j), point(-35.1, 10.6, z + j), 0.24);
      truss.beam(dark, point(-35.1, 10.5, z + j), point(-24.3, 8.9, z + j), 0.079);
      truss.box(slotsLight, point(-20.3, 8.35, z + j), 0.21, 0.11, 5.6);
      lamps.halo(point(-20.3, 8.32, z + j), 4.2, 1.17);
    }
    for (let j = -21; j <= 21; j += 3) {
      truss.box(dark, point(-21.42, 1.32, z + j), 0.07, 1.08, 0.07);
    }
    for (const y of [0.91, 1.26, 1.8]) truss.box(dark, point(-21.42, y, z), 0.079, 0.07, 44);
    sign('M MOTORSPORT   /   M DRIVE', -18.65, 8.6, z, 43, 1.1, Math.PI / 2, '#17232b', '#dce8ee');
  }
  for (let row = 0; row < CROWD_ROWS; row++)
    for (let col = 0; col < CROWD_COLUMNS; col++) {
      if (col % 36 < 1 || col % 36 > 34) continue;
      seats.push({
        x: -22.7 - row * 1.02,
        y: 0.83 + row * 0.61,
        z: 92 - col * 1.3,
        sx: 0.49,
        sy: 0.12,
        sz: 0.7,
        color: row < 3 ? 0x374854 : row < 7 ? 0x194475 : 0x79313b,
      });
    }
  batch(new THREE.BoxGeometry(1, 1, 1), concrete, risers);
  batch(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7 }), seats);
  batch(new THREE.BoxGeometry(1, 1, 1), dark, [...columns, ...beams]);
  box(
    -19.8,
    0.05,
    0,
    8,
    0.1,
    205,
    surfaceMaterial('dirty_concrete', { worldTile: 2.5, color: 0x989b9a, metalness: 0 }),
  );
  const crowdTime = { value: 0 };

  function crowdMat() {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCrowdTime = crowdTime;
      shader.vertexShader = 'uniform float uCrowdTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n#ifdef USE_INSTANCING\ntransformed.y+=sin(uCrowdTime*2.5+instanceMatrix[3].z*.8)*.025;\n#endif',
      );
    };

    return mat;
  }
  const people = crowdLayout();
  const torsos: Placement[] = [],
    heads: Placement[] = [],
    arms: Placement[] = [],
    legs: Placement[] = [];
  for (const p of people) {
    torsos.push({ ...p, sx: 0.32, sy: 0.54, sz: 0.44 });
    heads.push({ ...p, x: p.x + 0.06, y: p.y + 0.414, sx: 1, sy: 1.14, sz: 1, color: p.skin });
    legs.push({ ...p, x: p.x + 0.15, y: p.y - 0.35, sx: 0.32, sy: 0.3, sz: 0.38, color: 0x26303b });
    for (const side of [-1, 1])
      arms.push({
        ...p,
        x: p.x + (p.wave ? 0.05 : 0.18),
        y: p.y + (p.wave ? 0.28 : 0),
        z: p.z + side * 0.26,
        sx: 0.085,
        sy: p.wave ? 0.48 : 0.4,
        sz: 0.085,
        rz: p.wave ? side * 0.2 : 0.1,
        color: p.color,
      });
  }
  const torsoGeometry = new THREE.CapsuleGeometry(0.5, 0.45, 1, 6);
  torsoGeometry.scale(1, 1 / 1.45, 1);
  batch(torsoGeometry, crowdMat(), torsos);
  batch(new THREE.IcosahedronGeometry(0.12, 0), crowdMat(), heads);
  batch(new THREE.BoxGeometry(1, 1, 1), crowdMat(), arms);
  batch(new THREE.BoxGeometry(1, 1, 1), crowdMat(), legs);
  if (standOnly) {
    truss.flush();
    lamps.flush();
    return {
      spectators: people.length,
      root,
      update: (elapsed: number) => {
        crowdTime.value = elapsed;
      },
      setLights: () => {},
    };
  }
  // Opposite the grandstand: the pit apron, separated lane, garage doors and race control.
  box(
    25.25,
    -0.051,
    -68,
    17,
    0.15,
    214,
    surfaceMaterial('asphalt_02', { worldTile: 4, color: 0x959a9c, metalness: 0 }),
  );
  box(36, 3.2, -72, 15, 6.4, 168, concrete);
  box(36, 6.6, -72, 16, 0.3, 171, roofMat);
  sign('BMW M MOTORSPORT', 36, 3.35, 12.06, 12, 4, 0, '#1a2c36', '#dce8d8');
  box(36, 5.8, 12.08, 13.5, 0.7, 0.08, glass);
  box(28.42, 5.3, -72, 0.12, 1.8, 164, glass);
  box(36, 8.2, -100, 14, 3, 70, glass);
  box(36, 9.8, -100, 15, 0.22, 72, roofMat);
  const shutters: Placement[] = [],
    pillars: Placement[] = [],
    pitLines: Placement[] = [];
  for (let i = 0; i < 10; i++) {
    const z = 1 - i * 15.5;
    shutters.push({
      x: 28.42,
      y: 2,
      z,
      sx: 0.1,
      sy: 3.4,
      sz: 12.2,
      color: i % 2 ? 0x58606a : 0x37404b,
    });
    truss.box(dark, point(27.2, 4.15, z), 2.9, 0.17, 14.9);
    truss.box(slotsLight, point(25.68, 4.09, z), 0.15, 0.11, 14.82);
    truss.box(dark, point(28.08, 0.28, z), 0.28, 0.51, 14.9);
    for (const y of [4.49, 6.2]) truss.box(roofMat, point(28.12, y, z), 0.28, 0.1, 15.5);
    for (let k = -6; k <= 6; k += 2) {
      truss.box(dark, point(28.28, 5.31, z + k), 0.2, 1.75, 0.065);
    }
    lamps.halo(point(25.61, 4.07, z), 6, 1.1);
    lamps.pool(point(24.8, 0.037, z), 11, 19);
    pillars.push({ x: 28.2, y: 2.8, z: z - 7.1, sx: 0.7, sy: 5.6, sz: 0.7 });
    sign(String(i + 1).padStart(2, '0'), 28.3, 4.2, z, 3, 0.7, -Math.PI / 2, '#d5dfd9', '#18272e');
    for (const side of [-6.1, 6.1])
      pitLines.push({ x: 25.4, y: 0.041, z: z + side, sx: 5.5, sy: 0.02, sz: 0.1 });
  }
  batch(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ map: shutterTexture(), roughness: 0.5, metalness: 0.55 }),
    shutters,
  );
  batch(new THREE.BoxGeometry(1, 1, 1), white, [...pillars, ...pitLines]);
  sign('ALPINE MOTORSPORT PARK', 28.15, 6.65, -72, 155, 1.0, -Math.PI / 2, '#14252d', '#e2e6df');
  sign('RACE CONTROL', 28.85, 8.5, -100, 55, 0.9, -Math.PI / 2);
  for (let z = -144; z < 36; z += 6) {
    truss.box(white, point(22.25, 0.04, z), 0.15, 0.018, 3.82);
    truss.box(dark, point(20.93, 1.86, z), 0.1, 2.46, 0.11);
    truss.beam(dark, point(20.93, 3.09, z), point(20.37, 3.8, z), 0.1);
  }
  for (const y of [1.26, 2.98]) truss.box(roofMat, point(20.91, y, -54), 0.15, 0.1, 186);
  for (const z of [47, 9, -34, -77, -120, -163]) {
    truss.box(dark, point(24, 8.05, z), 0.22, 16.35, 0.22);
    truss.box(dark, point(24, 16.17, z), 0.5, 2.9, 4.98);
    for (let i = -3; i <= 3; i++)
      for (const j of [-0.95, 0, 0.95]) {
        truss.box(slotsLight, point(23.68, 16.17 + j, z + i * 0.68), 0.24, 0.76, 0.56);
      }
    lamps.halo(point(23.55, 16.2, z), 11, 9);
  }
  truss.flush();
  lamps.flush();
  const pitWall = box(BARRIER_OFFSET + 0.05, 0.54, -54, 0.5, 1.1, 188, white);
  pitWall.name = 'PitWall';
  box(-BARRIER_OFFSET - 0.05, 0.54, -20, 0.5, 1.1, 220, white);
  // Painted grid slots follow the road exactly where the cars spawn; it bends behind the line.
  const slots: Placement[] = [];
  root.updateMatrixWorld();
  const local = new THREE.Vector3(),
    ahead = new THREE.Vector3();
  for (const slot of RACE_GRID) {
    const q = track.at(slot.distance);
    const y = q.p.y - start.p.y + 0.024;
    root.worldToLocal(local.copy(q.p).addScaledVector(q.right, slot.lane));
    root.worldToLocal(ahead.copy(q.p).addScaledVector(q.right, slot.lane).add(q.t)).sub(local);
    const ry = Math.atan2(-ahead.x, -ahead.z),
      sin = Math.sin(ry),
      cos = Math.cos(ry);
    // Local (side, forward) offsets in the slot's own frame, forward = -Z.
    const at = (side: number, forward: number) => ({
      x: local.x + side * cos - forward * sin,
      z: local.z - side * sin - forward * cos,
    });
    slots.push(
      { ...at(-1.25, 0), y, sx: 0.09, sy: 0.018, sz: 5.8, ry },
      { ...at(1.25, 0), y, sx: 0.09, sy: 0.018, sz: 5.8, ry },
      { ...at(0, 2.9), y, sx: 2.6, sy: 0.018, sz: 0.1, ry },
    );
  }
  batch(new THREE.BoxGeometry(1, 1, 1), white, slots);
  // Physical five-light gantry. Emissive instances avoid ten expensive point lights.
  box(0, 7.2, 0, BARRIER_OFFSET * 2 + 1.4, 1.4, 0.65, dark);
  box(-BARRIER_OFFSET - 0.1, 3.6, 0, 0.45, 7.2, 0.45, dark);
  box(BARRIER_OFFSET + 0.1, 3.6, 0, 0.45, 7.2, 0.45, dark);
  sign('BMW M MOTORSPORT   /   M DRIVE', 0, 7.2, 0.34, 32, 1, 0, '#101e25', '#e9eeea');
  sign('BMW M MOTORSPORT   /   M DRIVE', 0, 7.2, -0.34, 32, 1, Math.PI, '#101e25', '#e9eeea');
  box(0, 5.6, 0.08, 5.7, 1.2, 0.32, dark);
  const lights = new THREE.InstancedMesh(
    new THREE.CircleGeometry(0.24, 20),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    10,
  );
  for (let i = 0; i < 10; i++) {
    matrix.position.set(-2.05 + (i % 5) * 1.025, 5.6 + (i < 5 ? 0.29 : -0.29), 0.26);
    matrix.rotation.set(0, 0, 0);
    matrix.scale.set(1, 1, 1);
    matrix.updateMatrix();
    lights.setMatrixAt(i, matrix.matrix);
    lights.setColorAt(i, new THREE.Color(0x182326));
  }
  lights.layers.enable(1);
  root.add(lights);
  let previousLights = -1,
    previousGreen = false;
  function setLights(count: number, green = false) {
    if (count === previousLights && green === previousGreen) return;
    previousLights = count;
    previousGreen = green;
    for (let i = 0; i < 10; i++)
      lights.setColorAt(i, new THREE.Color(green ? 0x8eff76 : i % 5 < count ? 0xff281b : 0x182326));
    if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
  }
  // Flags animate in their vertex shader; their poles are static instances.
  const flagTime = { value: 0 };
  const flagGeo = new THREE.PlaneGeometry(2.8, 1.65, 12, 4);
  flagGeo.translate(1.4, -0.6, 0);
  const flagMat = new THREE.MeshStandardMaterial({
    map: venueLabel('M / DRIVE', '#173047', '#e6efdf', 512, 256),
    side: THREE.DoubleSide,
    roughness: 0.8,
  });
  flagMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlagTime = flagTime;
    shader.vertexShader = 'uniform float uFlagTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed.z+=sin(position.x*2.6-uFlagTime*3.)*.2*position.x/2.8;',
    );
  };
  for (let i = 0; i < 6; i++) {
    const z = 80 - i * 35;
    box(-17, 3.6, z, 0.08, 7.2, 0.08, white);
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(-17, 7.1, z);
    root.add(flag);
  }
  // Braking boards and sector furniture sit outside the driveable footprint.
  const boardGeometry = new THREE.PlaneGeometry(1.5, 1.9);
  const boardMaterials = new Map(
    ['150', '100', '50'].map((txt) => [
      txt,
      new THREE.MeshBasicMaterial({
        map: venueLabel(txt, '#ecefe5', '#17262b', 256, 256),
        side: THREE.DoubleSide,
      }),
    ]),
  );
  const supportMatrices: THREE.Matrix4[] = [];
  for (const distance of [180, 300, 650, 1050, 1500, 1950, 2300]) {
    if (distance > track.length) continue;
    for (const [i, txt] of ['150', '100', '50'].entries()) {
      const q = track.at(distance + i * 40);
      const m = new THREE.Mesh(boardGeometry, boardMaterials.get(txt)!);
      m.position.copy(q.p).addScaledVector(q.right, BARRIER_OFFSET - 1.3);
      m.position.y += 1.4;
      m.rotation.y = Math.atan2(-q.t.x, -q.t.z);
      scene.add(m);
      matrix.position.copy(m.position);
      matrix.position.y -= 0.85;
      matrix.rotation.set(0, m.rotation.y, 0);
      matrix.scale.set(1, 1, 1);
      matrix.updateMatrix();
      supportMatrices.push(matrix.matrix.clone());
    }
  }
  const supports = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.075, 1.1, 0.075),
    dark,
    supportMatrices.length,
  );
  supportMatrices.forEach((m, i) => supports.setMatrixAt(i, m));
  scene.add(supports);
  return {
    spectators: people.length,
    root,
    setLights,
    update: (elapsed: number) => {
      crowdTime.value = elapsed;
      flagTime.value = elapsed;
    },
  };
}
/** Ribbed roller shutter with grime collecting toward the floor. */
function shutterTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c9cdd0';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = '#8d9397';
    ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle = '#e6e9ea';
    ctx.fillRect(0, y + 2, 256, 1);
  }
  const grime = ctx.createLinearGradient(0, 160, 0, 256);
  grime.addColorStop(0, 'rgba(40,36,30,0)');
  grime.addColorStop(1, 'rgba(40,36,30,.45)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
