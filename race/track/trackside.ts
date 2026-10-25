import * as THREE from 'three';
import { BARRIER_OFFSET, type Track } from './path.ts';
import type { CircuitRuntime } from './runtime.ts';
/** Thin open strip extruded 3.12 m along Z; the profile is sampled as (x, y) pairs. */
function stripGeometry(profile: [number, number][], length: number) {
  const positions: number[] = [],
    indices: number[] = [];
  profile.forEach(([x, y]) => positions.push(x, y, -length / 2, x, y, length / 2));
  for (let i = 0; i < profile.length - 1; i++) {
    const k = i * 2;
    indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
/** Galvanised W-beam guardrail: two ridges toward the circuit (local −X), 6 mm sheet. */
export function armcoGeometry() {
  const front: [number, number][] = [],
    back: [number, number][] = [];
  for (let i = 0; i <= 24; i++) {
    const s = i / 24,
      y = -0.155 + s * 0.31,
      x = -0.06 - 0.025 * Math.cos(4 * Math.PI * s - Math.PI);
    front.push([x, y]);
    back.unshift([x + 0.006, y]);
  }
  const g = new THREE.BufferGeometry();
  const a = stripGeometry(front, 3.12),
    b = stripGeometry(back, 3.12);
  const positions = [...a.attributes.position.array, ...b.attributes.position.array],
    normals = [...a.attributes.normal.array, ...b.attributes.normal.array],
    offset = a.attributes.position.count;
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  // The back strip runs in reverse, so its faces point away from the track.
  g.setIndex([...a.index!.array, ...[...b.index!.array].map((i) => i + offset)]);
  return g;
}
/** Sloped kerb: flush on the circuit side (+X), a 45 mm lip toward the run-off (−X). */
export function kerbGeometry() {
  return stripGeometry(
    [
      [0.47, -0.004],
      [0.35, 0.012],
      [-0.25, 0.045],
      [-0.42, 0.045],
      [-0.47, -0.01],
    ],
    3,
  );
}
/** Concrete jersey barrier profile, symmetric, 0.82 m tall; extruded in 3.12 m segments. */
export function jerseyGeometry() {
  const g = stripGeometry(
    [
      [-0.31, 0],
      [-0.29, 0.08],
      [-0.13, 0.33],
      [-0.08, 0.82],
      [0.08, 0.82],
      [0.13, 0.33],
      [0.29, 0.08],
      [0.31, 0],
    ],
    3.12,
  );
  // World-projected textures need UVs present; the projection overrides them.
  g.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2),
  );
  return g;
}
function canvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** Stacked tyre walls along the outside of every fast direction change. */
export function createTyreWalls(track: Track, scene: THREE.Scene, runtime?: CircuitRuntime) {
  const stacks: { p: THREE.Vector3; yaw: number }[] = [];
  for (let d = 0; d < track.length; d += 0.78) {
    const before = track.at(d - 14),
      after = track.at(d + 14);
    if (before.t.angleTo(after.t) < 0.42) continue;
    const q = track.at(d),
      outside = before.t.x * after.t.z - before.t.z * after.t.x > 0 ? -1 : 1;
    if (runtime?.barrierOpen(d, outside)) continue;
    stacks.push({
      p: q.p.clone().addScaledVector(q.right, outside * (BARRIER_OFFSET - 0.42)),
      yaw: Math.atan2(q.t.x, q.t.z),
    });
  }
  const top = canvasTexture(128, 128, (c) => {
    c.fillStyle = '#141516';
    c.fillRect(0, 0, 128, 128);
    const g = c.createRadialGradient(64, 64, 18, 64, 64, 46);
    g.addColorStop(0, '#000');
    g.addColorStop(0.85, '#050505');
    g.addColorStop(1, '#1d1e20');
    c.fillStyle = g;
    c.beginPath();
    c.arc(64, 64, 46, 0, Math.PI * 2);
    c.fill();
  });
  const tread = canvasTexture(256, 32, (c) => {
    c.fillStyle = '#1a1b1d';
    c.fillRect(0, 0, 256, 32);
    c.fillStyle = '#0c0c0d';
    for (let x = 0; x < 256; x += 8) c.fillRect(x, 6, 3, 20);
  });
  tread.wrapS = THREE.RepeatWrapping;
  tread.repeat.set(4, 1);
  const rubber = new THREE.MeshStandardMaterial({ map: tread, roughness: 0.92 });
  const cap = new THREE.MeshStandardMaterial({ map: top, roughness: 0.95 });
  const tyres = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.25, 12, 1),
    [rubber, cap, cap],
    stacks.length * 3,
  );
  const m = new THREE.Object3D();
  let n = 0;
  stacks.forEach((s, i) => {
    for (let k = 0; k < 3; k++) {
      m.position.copy(s.p);
      m.position.y += 0.125 + k * 0.255;
      m.rotation.set(0, s.yaw + k * 0.7, 0);
      m.updateMatrix();
      tyres.setMatrixAt(n, m.matrix);
      // Painted top row in alternating club colours, like a real marshalled wall.
      tyres.setColorAt(
        n++,
        new THREE.Color(k < 2 ? 0xffffff : Math.floor(i / 2) % 2 ? 0xf0f0f0 : 0xd2302a),
      );
    }
  });
  tyres.receiveShadow = true;
  tyres.castShadow = true;
  tyres.computeBoundingSphere();
  scene.add(tyres);
  return stacks.length;
}
export interface Sponsor {
  title: string;
  tag: string;
  bg: string;
  fg: string;
  accent: string;
}
/** Fictional, comedic sponsors. None of these are real companies. */
export const SPONSORS: Sponsor[] = [
  {
    title: 'SKIDMARK TYRES',
    tag: 'Leave a lasting impression.',
    bg: '#111417',
    fg: '#f4f1e8',
    accent: '#f2b705',
  },
  {
    title: 'BENT FENDER BODY SHOP',
    tag: 'We saw that. Open 24/7.',
    bg: '#c8261d',
    fg: '#ffffff',
    accent: '#111111',
  },
  {
    title: 'CHAI & TURBO',
    tag: 'Fuel for legends. Biscuit included.',
    bg: '#f0e2c4',
    fg: '#3b2414',
    accent: '#d7731e',
  },
  {
    title: 'NO-CLAIM INSURANCE CO.',
    tag: 'Ramps not covered. Nothing is covered.',
    bg: '#0e3a66',
    fg: '#ffffff',
    accent: '#64c3ff',
  },
  {
    title: 'SHARMA UNCLE DRIVING SCHOOL',
    tag: 'Zero passes since 1994.',
    bg: '#ffd400',
    fg: '#151515',
    accent: '#c4161c',
  },
  {
    title: 'GRAVITY',
    tag: 'Still undefeated.',
    bg: '#0b0b0d',
    fg: '#ffffff',
    accent: '#7d5cff',
  },
  {
    title: 'HOLD MY CHAI ENERGY',
    tag: 'Tastes like bad decisions.',
    bg: '#16a34a',
    fg: '#ffffff',
    accent: '#0a2e17',
  },
  {
    title: 'PAPA KI PARI PARKING',
    tag: 'Valet. Allegedly.',
    bg: '#ff5fa2',
    fg: '#ffffff',
    accent: '#5a0e33',
  },
];
export function sponsorTexture(s: Sponsor, width = 1024, height = 256) {
  return canvasTexture(width, height, (c) => {
    c.fillStyle = s.bg;
    c.fillRect(0, 0, width, height);
    c.fillStyle = s.accent;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(height * 0.55, 0);
    c.lineTo(height * 0.3, height);
    c.lineTo(0, height);
    c.fill();
    c.fillRect(0, height - height * 0.07, width, height * 0.07);
    c.fillStyle = s.fg;
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    let size = Math.floor(height * 0.44);
    c.font = `italic 900 ${size}px "Arial Black", Arial, sans-serif`;
    const left = height * 0.62;
    while (c.measureText(s.title).width > width - left - 30)
      c.font = `italic 900 ${--size}px "Arial Black", Arial, sans-serif`;
    c.fillText(s.title, left, height * 0.56);
    c.globalAlpha = 0.85;
    c.font = `600 ${Math.floor(height * 0.17)}px Arial, sans-serif`;
    c.fillText(s.tag, left + 4, height * 0.82);
    c.globalAlpha = 1;
  });
}
/** Barrier-mounted boards plus tall billboards on stilts behind the catch fence. */
export function createSponsorBoards(track: Track, scene: THREE.Scene, billboards = true) {
  const textures = SPONSORS.map((s) => sponsorTexture(s));
  const boardGeometry = new THREE.PlaneGeometry(9, 1.05);
  const groups = textures.map(() => [] as THREE.Matrix4[]);
  const m = new THREE.Object3D();
  let n = 0;
  for (let d = 190; d < track.length; d += 145)
    for (const side of [-1, 1]) {
      const q = track.at(d);
      m.position.copy(q.p).addScaledVector(q.right, side * (BARRIER_OFFSET - 0.16));
      m.position.y += 0.78;
      m.rotation.set(0, Math.atan2(q.t.x, q.t.z) + (side * Math.PI) / 2, 0);
      m.updateMatrix();
      groups[n++ % groups.length].push(m.matrix.clone());
    }
  groups.forEach((list, i) => {
    const mesh = new THREE.InstancedMesh(
      boardGeometry,
      new THREE.MeshStandardMaterial({ map: textures[i], roughness: 0.55 }),
      list.length,
    );
    list.forEach((matrix, j) => mesh.setMatrixAt(j, matrix));
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
  // Tall billboards: printed face, dark steel back, two legs and a catwalk.
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b3034, metalness: 0.7, roughness: 0.5 });
  const legs: THREE.Matrix4[] = [];
  [70, 460, 1000, 1580, 2260, 2990, 3200].forEach((d, i) => {
    if (d > track.length || !billboards) return;
    const q = track.at(d),
      next = track.at(d + 40),
      bend = q.t.x * next.t.z - q.t.z * next.t.x > 0 ? 1 : -1;
    // Prefer the outside of the bend, but never stand on a neighbouring section of circuit.
    const clear = (side: number) => {
      const p = q.p.clone().addScaledVector(q.right, side * (BARRIER_OFFSET + 10));
      return track.nearest(p.x, p.z).error > BARRIER_OFFSET + 8;
    };
    const outside = clear(bend) ? bend : -bend;
    if (!clear(outside)) return;
    const group = new THREE.Group();
    group.position.copy(q.p).addScaledVector(q.right, outside * (BARRIER_OFFSET + 10));
    // Angle the face toward approaching cars rather than flat to the road.
    group.rotation.y = Math.atan2(q.t.x, q.t.z) + Math.PI - outside * 0.45;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 4.6),
      new THREE.MeshStandardMaterial({
        map: sponsorTexture(SPONSORS[(i + 3) % SPONSORS.length], 1024, 296),
        roughness: 0.5,
      }),
    );
    face.position.y = 6.2;
    const back = new THREE.Mesh(new THREE.BoxGeometry(16.4, 5, 0.3), steel);
    back.position.set(0, 6.2, -0.2);
    back.castShadow = true;
    const walk = new THREE.Mesh(new THREE.BoxGeometry(16, 0.08, 0.9), steel);
    walk.position.set(0, 3.75, 0.35);
    group.add(face, back, walk);
    group.updateMatrixWorld(true);
    for (const x of [-5, 5]) {
      m.position.set(x, 1.9, -0.25);
      m.rotation.set(0, 0, 0);
      m.scale.set(1, 1, 1);
      m.updateMatrix();
      legs.push(group.matrixWorld.clone().multiply(m.matrix));
    }
    scene.add(group);
  });
  const legMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.45, 3.8 + 4, 0.45),
    steel,
    legs.length,
  );
  legs.forEach((matrix, i) => legMesh.setMatrixAt(i, matrix));
  legMesh.computeBoundingSphere();
  legMesh.castShadow = true;
  scene.add(legMesh);
}
