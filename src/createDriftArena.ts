import * as THREE from 'three';

/**
 * Concrete skid pad — a drift facility rather than a circuit.
 *
 * This replaced a closed race track, and the change is deliberate: a track
 * wants you to follow a line, which fights against sliding. A flat pad with
 * painted references lets the car go anywhere, and the markings exist to aim
 * at rather than to stay within.
 *
 * Everything is procedural, matching the rest of the project. The pad is a
 * single slab with painted rings and a figure-of-eight, ringed by tyre walls,
 * barriers and floodlights so the space reads as enclosed and has landmarks
 * to judge rotation against — sliding on a featureless plane is disorienting,
 * because there's nothing in peripheral vision to tell you how far you've come
 * round.
 */

export type DriftArena = {
  group: THREE.Group;
  /** Half-extent of drivable concrete, in metres. */
  halfSize: number;
  startPosition: THREE.Vector3;
  startHeading: number;
  /** True while the point is on the concrete rather than the dirt apron. */
  isOnPad: (p: THREE.Vector3) => boolean;
};

const M_BLUE = 0x0653d9;
const M_VIOLET = 0x6a1f7a;
const M_RED = 0xd6001c;

/** Poured concrete: light grey, faintly blotchy so it isn't a flat fill. */
function createConcreteTexture(): THREE.CanvasTexture {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6f7378';
  ctx.fillRect(0, 0, S, S);

  // Broad staining, so large areas don't read as one tone.
  for (let i = 0; i < 90; i++) {
    const r = 30 + Math.random() * 110;
    const g = ctx.createRadialGradient(
      Math.random() * S, Math.random() * S, 0,
      Math.random() * S, Math.random() * S, r
    );
    const shade = 96 + Math.random() * 34;
    g.addColorStop(0, `rgba(${shade},${shade + 3},${shade + 6},0.16)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }

  // Aggregate speckle.
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);

  // Expansion joints — the grid of saw cuts that says "concrete slab", and
  // the main cue that you're moving when the pad is otherwise featureless.
  ctx.strokeStyle = 'rgba(38,41,45,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(S, 0);
  ctx.moveTo(0, 0); ctx.lineTo(0, S);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createDriftArena(): DriftArena {
  const group = new THREE.Group();
  group.name = 'DriftArena';

  const halfSize = 78;

  // ---- Dirt apron under everything ----------------------------------
  const apron = new THREE.Mesh(
    new THREE.CircleGeometry(300, 64),
    new THREE.MeshStandardMaterial({ color: 0x3a3428, roughness: 1, metalness: 0 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.04;
  group.add(apron);

  // ---- The pad -------------------------------------------------------
  const concrete = createConcreteTexture();
  // One texture tile per slab, so the joints land on a believable ~6 m grid.
  concrete.repeat.set((halfSize * 2) / 6, (halfSize * 2) / 6);
  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(halfSize * 2, halfSize * 2),
    new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.92, metalness: 0.0 })
  );
  pad.rotation.x = -Math.PI / 2;
  group.add(pad);

  // ---- Painted markings ----------------------------------------------
  // Slightly proud of the slab and depth-write off, so they never z-fight.
  function paintRing(radius: number, width: number, color: number, opacity = 0.85) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - width / 2, radius + width / 2, 128),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity, depthWrite: false, toneMapped: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    return ring;
  }

  function paintRingAt(x: number, z: number, radius: number, width: number, color: number, opacity = 0.85) {
    const r = paintRing(radius, width, color, opacity);
    r.position.set(x, 0.012, z);
    return r;
  }

  // Main donut circle, dead centre — the thing you actually orbit.
  group.add(paintRing(15, 0.5, 0xf0f3f6));
  group.add(paintRing(15, 0.14, M_RED, 0.9));
  // Outer reference for wider donuts.
  group.add(paintRing(26, 0.35, 0xdfe4ea, 0.55));

  // Figure-of-eight: two linked circles either side, for transitions.
  group.add(paintRingAt(-34, 0, 12, 0.4, M_BLUE, 0.8));
  group.add(paintRingAt(34, 0, 12, 0.4, M_BLUE, 0.8));

  // Centre cross, so rotation is readable from directly above the middle.
  ([[1, 0], [0, 1]] as const).forEach(([ax, az]) => {
    const bar = new THREE.Mesh(
      new THREE.PlaneGeometry(ax ? 7 : 0.35, az ? 7 : 0.35),
      new THREE.MeshBasicMaterial({
        color: 0xf0f3f6, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false,
      })
    );
    bar.rotation.x = -Math.PI / 2;
    bar.position.y = 0.012;
    group.add(bar);
  });

  // Slalom gates down one side, in the M tri-colour.
  const coneGeo = new THREE.ConeGeometry(0.28, 0.7, 10);
  const coneMats = [M_BLUE, M_VIOLET, M_RED].map((c) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.05, toneMapped: false })
  );
  for (let i = 0; i < 8; i++) {
    const z = -50 + i * 13;
    [-3.2, 3.2].forEach((offset) => {
      const cone = new THREE.Mesh(coneGeo, coneMats[i % 3]);
      cone.position.set(-56 + offset, 0.35, z);
      group.add(cone);
    });
  }

  // ---- Tyre wall around the pad ---------------------------------------
  // Instanced: a few hundred tyres as separate meshes is a few hundred draw
  // calls for scenery, which the driving can't spare.
  const tyreGeo = new THREE.TorusGeometry(0.42, 0.19, 8, 14);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.95, metalness: 0 });
  const perSide = 34;
  const tyreCount = perSide * 4 * 2; // two courses high
  const tyres = new THREE.InstancedMesh(tyreGeo, tyreMat, tyreCount);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  const one = new THREE.Vector3(1, 1, 1);
  let ti = 0;
  const wallAt = halfSize + 2.5;
  for (let course = 0; course < 2; course++) {
    const y = 0.42 + course * 0.44;
    for (let i = 0; i < perSide; i++) {
      const t = (i / (perSide - 1)) * 2 - 1; // -1..1
      const p = t * wallAt;
      const jitter = () => (Math.random() - 0.5) * 0.1;
      ([
        [p, -wallAt], [p, wallAt], [-wallAt, p], [wallAt, p],
      ] as const).forEach(([x, z]) => {
        if (ti >= tyreCount) return;
        m4.compose(new THREE.Vector3(x + jitter(), y, z + jitter()), q, one);
        tyres.setMatrixAt(ti++, m4);
      });
    }
  }
  tyres.count = ti;
  tyres.instanceMatrix.needsUpdate = true;
  group.add(tyres);

  // ---- Perimeter barrier, banded in the M colours ---------------------
  ([0, 1, 2] as const).forEach((band) => {
    const colour = [M_BLUE, M_VIOLET, M_RED][band];
    const y = 1.05 + band * 0.26;
    const s = wallAt + 1.6;
    ([
      [0, -s, 0], [0, s, 0], [-s, 0, Math.PI / 2], [s, 0, Math.PI / 2],
    ] as const).forEach(([x, z, rot]) => {
      const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(s * 2, 0.26),
        new THREE.MeshStandardMaterial({
          color: colour, roughness: 0.5, metalness: 0.15,
          side: THREE.DoubleSide, toneMapped: false,
        })
      );
      wall.position.set(x, y, z);
      wall.rotation.y = rot;
      group.add(wall);
    });
  });

  // ---- Floodlight masts ----------------------------------------------
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.6, metalness: 0.6 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xfff2d4, emissiveIntensity: 2.6, toneMapped: false,
  });
  const mastAt = wallAt + 7;
  ([
    [-mastAt, -mastAt], [mastAt, -mastAt], [-mastAt, mastAt], [mastAt, mastAt],
    [0, -mastAt - 4], [0, mastAt + 4],
  ] as const).forEach(([x, z]) => {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 19, 8), mastMat);
    mast.position.set(x, 9.5, z);
    group.add(mast);

    const head = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.2, 0.5), lampMat);
    head.position.set(x, 19.4, z);
    head.lookAt(0, 19.4, 0);
    group.add(head);

    // A real light per mast, aimed at the pad — this is the lit surface the
    // car is actually driving on, so it's worth the cost here.
    const spot = new THREE.SpotLight(0xfff2d4, 260, 190, Math.PI / 5.2, 0.55, 1.4);
    spot.position.set(x, 19, z);
    spot.target.position.set(x * 0.25, 0, z * 0.25);
    group.add(spot, spot.target);
  });

  // ---- Spectator terrace on one side ----------------------------------
  const crowdGeo = new THREE.BoxGeometry(0.42, 0.74, 0.34);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  const CROWD = 2400;
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, CROWD);
  crowd.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CROWD * 3), 3);
  const palette = [0xdfe6ef, 0x2b3a55, 0xb3313c, 0x2f6db5, 0xe0c168,
                   0x8a4a2f, 0x54606e, 0xd9d2c4, 0x1d5b45, 0x6a1f7a];
  const colour = new THREE.Color();
  let ci = 0;
  const TIERS = 7;
  for (let tier = 0; tier < TIERS; tier++) {
    const y = 1.2 + tier * 0.8;
    const z = wallAt + 5 + tier * 1.2;

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(76, 0.16, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.9, metalness: 0.05 })
    );
    deck.position.set(0, y, z);
    group.add(deck);

    for (let i = 0; i < 62 && ci < CROWD; i++) {
      if (Math.random() < 0.14) continue;
      m4.compose(
        new THREE.Vector3(-37 + i * 1.2 + (Math.random() - 0.5) * 0.5, y + 0.46, z + (Math.random() - 0.5) * 0.5),
        new THREE.Quaternion(), one
      );
      crowd.setMatrixAt(ci, m4);
      colour.setHex(palette[(Math.random() * palette.length) | 0]);
      crowd.instanceColor!.setXYZ(ci, colour.r, colour.g, colour.b);
      ci++;
    }
  }
  crowd.count = ci;
  crowd.instanceMatrix.needsUpdate = true;
  group.add(crowd);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(78, 0.3, 12),
    new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 0.8, metalness: 0.2 })
  );
  roof.position.set(0, 1.2 + TIERS * 0.8 + 1.8, wallAt + 9);
  group.add(roof);

  // ---- Distant treeline ------------------------------------------------
  const treeGeo = new THREE.ConeGeometry(3.6, 12, 6);
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x17240f, roughness: 1, metalness: 0 });
  const TREES = 700;
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, TREES);
  for (let i = 0; i < TREES; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 165 + Math.random() * 120;
    const s = 0.7 + Math.random() * 0.9;
    m4.compose(
      new THREE.Vector3(Math.cos(a) * r, 6 * s, Math.sin(a) * r),
      new THREE.Quaternion(),
      new THREE.Vector3(s, s, s)
    );
    trees.setMatrixAt(i, m4);
  }
  trees.instanceMatrix.needsUpdate = true;
  group.add(trees);

  // Start just outside the main circle, pointing along it, so the very first
  // thing available is a donut without having to reposition.
  const startPosition = new THREE.Vector3(0, 0, -22);
  const startHeading = Math.PI / 2;

  const isOnPad = (p: THREE.Vector3) =>
    Math.abs(p.x) < halfSize && Math.abs(p.z) < halfSize;

  return { group, halfSize, startPosition, startHeading, isOnPad };
}
