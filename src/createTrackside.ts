import * as THREE from 'three';
import type { Track } from './createTrack.ts';

/**
 * Everything around the circuit: ground, sky, barriers, grandstands, crowd,
 * floodlights and a distant treeline.
 *
 * The car and the road were floating in pure black before, which is what made
 * the scene read as a slab rather than a place. Nothing here is an asset — the
 * crowd and trees are instanced primitives, and the sky is a gradient canvas,
 * so this stays consistent with the rest of the project.
 *
 * Crowd and trees run into the thousands, so both are InstancedMesh: as
 * individual meshes they'd add thousands of draw calls and tank the frame rate
 * that the driving needs.
 */

const M_BLUE = 0x0653d9;
const M_VIOLET = 0x6a1f7a;
const M_RED = 0xd6001c;

/** Dusk sky, brighter at the horizon so the treeline has something to sit against. */
function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, '#05070e');
  g.addColorStop(0.42, '#0b1226');
  g.addColorStop(0.62, '#1b2a4a');
  g.addColorStop(0.78, '#33456b');
  g.addColorStop(0.9, '#4a5a7d');
  g.addColorStop(1.0, '#20293c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 256);
  return new THREE.CanvasTexture(canvas);
}

/** Grass, mottled so the huge ground plane isn't one flat colour. */
function createGrassTexture(): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1d2a16';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const v = 18 + Math.random() * 26;
    ctx.fillStyle = `rgb(${v},${v + 14},${v - 6})`;
    ctx.fillRect(Math.random() * S, Math.random() * S, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  return tex;
}

export function createTrackside(track: Track): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Trackside';

  const line = track.centreline;
  const N = line.length;

  // Right-hand normal per sample, for placing things relative to the road.
  const normals: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const a = line[i];
    const b = line[(i + 1) % N];
    const t = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
    normals.push(new THREE.Vector3(t.z, 0, -t.x));
  }

  // ---- Sky ----------------------------------------------------------
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(520, 32, 20),
    new THREE.MeshBasicMaterial({ map: createSkyTexture(), side: THREE.BackSide, depthWrite: false })
  );
  group.add(sky);

  // ---- Ground -------------------------------------------------------
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(480, 64),
    new THREE.MeshStandardMaterial({ map: createGrassTexture(), roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  group.add(ground);

  // ---- Armco barriers ----------------------------------------------
  // Instanced posts + a continuous rail each side, set back from the kerbs.
  const barrierOffset = track.halfWidth + 9;
  const postGeo = new THREE.BoxGeometry(0.16, 1.0, 0.16);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.7, metalness: 0.5 });
  const STEP = 6;
  const postCount = Math.floor(N / STEP) * 2;
  const posts = new THREE.InstancedMesh(postGeo, postMat, postCount);
  const m4 = new THREE.Matrix4();
  let pi = 0;
  ([-1, 1] as const).forEach((side) => {
    for (let i = 0; i < N; i += STEP) {
      const c = line[i];
      const n = normals[i];
      m4.makeTranslation(c.x + n.x * barrierOffset * side, 0.5, c.z + n.z * barrierOffset * side);
      posts.setMatrixAt(pi++, m4);
    }
  });
  posts.count = pi;
  posts.instanceMatrix.needsUpdate = true;
  group.add(posts);

  // Rail ribbons, in M colours so the barrier line reads as branded.
  ([-1, 1] as const).forEach((side, sideIdx) => {
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < N; i++) {
      const c = line[i];
      const n = normals[i];
      const x = c.x + n.x * barrierOffset * side;
      const z = c.z + n.z * barrierOffset * side;
      pos.push(x, 0.55, z, x, 1.05, z);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2;
      const b = ((i + 1) % N) * 2;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: sideIdx === 0 ? M_BLUE : M_RED,
      roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide,
    })));
  });

  // ---- Grandstands + crowd -----------------------------------------
  // Placed on the outside of the main straight and of one far corner, so
  // there's something to drive past in more than one place.
  const crowdGeo = new THREE.BoxGeometry(0.42, 0.72, 0.34);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0 });
  const CROWD_MAX = 7000;
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, CROWD_MAX);
  crowd.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CROWD_MAX * 3), 3);
  let ci = 0;
  const colour = new THREE.Color();
  const CROWD_PALETTE = [
    0xdfe6ef, 0x2b3a55, 0xb3313c, 0x2f6db5, 0xe0c168,
    0x8a4a2f, 0x54606e, 0xd9d2c4, 0x1d5b45, 0x6a1f7a,
  ];

  function buildStand(startSample: number, sampleSpan: number, side: 1 | -1) {
    const TIERS = 9;
    const standOffset = barrierOffset + 3.5;

    for (let tier = 0; tier < TIERS; tier++) {
      const y = 0.9 + tier * 0.78;
      const back = standOffset + tier * 1.15;

      // Tier deck.
      const pos: number[] = [];
      const idx: number[] = [];
      for (let k = 0; k <= sampleSpan; k++) {
        const s = (startSample + k) % N;
        const c = line[s];
        const n = normals[s];
        pos.push(c.x + n.x * back * side, y, c.z + n.z * back * side);
        pos.push(c.x + n.x * (back + 1.2) * side, y, c.z + n.z * (back + 1.2) * side);
      }
      for (let k = 0; k < sampleSpan; k++) {
        const a = k * 2, b = (k + 1) * 2;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: 0x2a2f38, roughness: 0.9, metalness: 0.05, side: THREE.DoubleSide,
      })));

      // Spectators on this tier.
      for (let k = 0; k < sampleSpan; k++) {
        const s = (startSample + k) % N;
        const c = line[s];
        const n = normals[s];
        for (let seat = 0; seat < 3; seat++) {
          if (ci >= CROWD_MAX) break;
          if (Math.random() < 0.12) continue; // empty seats
          const lateral = back + 0.25 + seat * 0.34;
          const jitterX = (Math.random() - 0.5) * 0.5;
          const jitterZ = (Math.random() - 0.5) * 0.5;
          m4.makeTranslation(
            c.x + n.x * lateral * side + jitterX,
            y + 0.36 + Math.random() * 0.08,
            c.z + n.z * lateral * side + jitterZ
          );
          crowd.setMatrixAt(ci, m4);
          colour.setHex(CROWD_PALETTE[(Math.random() * CROWD_PALETTE.length) | 0]);
          crowd.instanceColor!.setXYZ(ci, colour.r, colour.g, colour.b);
          ci++;
        }
      }
    }

    // Roof over the stand.
    const roofY = 0.9 + TIERS * 0.78 + 1.6;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k <= sampleSpan; k++) {
      const s = (startSample + k) % N;
      const c = line[s];
      const n = normals[s];
      pos.push(c.x + n.x * (standOffset - 1) * side, roofY, c.z + n.z * (standOffset - 1) * side);
      pos.push(
        c.x + n.x * (standOffset + TIERS * 1.15 + 2) * side, roofY + 1.2,
        c.z + n.z * (standOffset + TIERS * 1.15 + 2) * side
      );
    }
    for (let k = 0; k < sampleSpan; k++) {
      const a = k * 2, b = (k + 1) * 2;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    roofGeo.setIndex(idx);
    roofGeo.computeVertexNormals();
    group.add(new THREE.Mesh(roofGeo, new THREE.MeshStandardMaterial({
      color: 0x14181f, roughness: 0.8, metalness: 0.2, side: THREE.DoubleSide,
    })));
  }

  buildStand(track.startIndex + N - 40, 90, 1);
  buildStand(Math.floor(N * 0.42), 60, -1);

  crowd.count = ci;
  crowd.instanceMatrix.needsUpdate = true;
  group.add(crowd);

  // ---- Pit wall banner along the straight, in the M stripe -----------
  ([[0, M_BLUE], [1, M_VIOLET], [2, M_RED]] as const).forEach(([band, color]) => {
    const pos: number[] = [];
    const idx: number[] = [];
    const span = 80;
    const start = (track.startIndex + N - 36) % N;
    const y0 = 0.55 + band * 0.22;
    for (let k = 0; k <= span; k++) {
      const s = (start + k) % N;
      const c = line[s];
      const n = normals[s];
      const off = -(track.halfWidth + 3.2);
      pos.push(c.x + n.x * off, y0, c.z + n.z * off);
      pos.push(c.x + n.x * off, y0 + 0.22, c.z + n.z * off);
    }
    for (let k = 0; k < span; k++) {
      const a = k * 2, b = (k + 1) * 2;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color, roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide,
    })));
  });

  // ---- Floodlight masts ---------------------------------------------
  // Emissive heads only — actual lights this far out would cost more than
  // they'd add, since the scene is already lit by the environment.
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.6, metalness: 0.6 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xfff3d0, emissiveIntensity: 2.4, toneMapped: false,
  });
  for (let m = 0; m < 8; m++) {
    const s = Math.floor((m / 8) * N);
    const c = line[s];
    const n = normals[s];
    const side = m % 2 === 0 ? 1 : -1;
    const off = barrierOffset + 16;
    const x = c.x + n.x * off * side;
    const z = c.z + n.z * off * side;

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 17, 8), mastMat);
    mast.position.set(x, 8.5, z);
    group.add(mast);

    const head = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.1, 0.5), lampMat);
    head.position.set(x, 17.4, z);
    head.lookAt(c.x, 17.4, c.z);
    group.add(head);
  }

  // ---- Distant treeline ---------------------------------------------
  const treeGeo = new THREE.ConeGeometry(3.4, 11, 6);
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x14200f, roughness: 1, metalness: 0 });
  const TREES = 900;
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, TREES);
  for (let i = 0; i < TREES; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 210 + Math.random() * 190;
    const s = 0.7 + Math.random() * 0.9;
    m4.compose(
      new THREE.Vector3(Math.cos(a) * r, 5.5 * s, Math.sin(a) * r),
      new THREE.Quaternion(),
      new THREE.Vector3(s, s, s)
    );
    trees.setMatrixAt(i, m4);
  }
  trees.instanceMatrix.needsUpdate = true;
  group.add(trees);

  return group;
}
