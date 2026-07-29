import * as THREE from 'three';

/**
 * Procedural race circuit.
 *
 * Built from a closed centreline curve rather than modelled: the road, kerbs
 * and start line are all extruded along it, so the layout can be changed by
 * editing control points alone and everything follows. Keeping it procedural
 * also matches the rest of the project — no track asset ships.
 *
 * The sampled centreline is exposed because the driving code needs it every
 * frame for two things: how far the car is off-line (grip falls away past the
 * road edge) and how far around the lap it is (so a lap can't be logged by
 * reversing back over the start line).
 */

export type Track = {
  group: THREE.Group;
  /** Centreline sampled at even parameter steps, y = 0. */
  centreline: THREE.Vector3[];
  /** Half-width of drivable tarmac, in metres. */
  halfWidth: number;
  /** Where the car starts, and which way it faces. */
  startPosition: THREE.Vector3;
  startHeading: number;
  /** Index into `centreline` of the start/finish line. */
  startIndex: number;
  /**
   * Nearest centreline index to a world position, plus the lateral distance
   * from the line. Brute force over the samples — a few hundred distance
   * checks per frame is far cheaper than maintaining a spatial index.
   */
  locate: (p: THREE.Vector3) => { index: number; lateral: number };
};

const M_BLUE = 0x0653d9;
const M_RED = 0xd6001c;

/** Asphalt: near-black with fine grain so it isn't a flat colour under lights. */
function createAsphaltTexture(): THREE.CanvasTexture {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1a1c20';
  ctx.fillRect(0, 0, S, S);

  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 26;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 40);
  return tex;
}

export function createTrack(): Track {
  const group = new THREE.Group();
  group.name = 'Circuit';

  // Circuit layout — a ~760 m lap: main straight, fast right-hand sweepers, a
  // slow corner complex on the far side, then a long flowing return.
  //
  // Every corner is described across several control points rather than by a
  // single sharp kink. A kink in a Catmull-Rom collapses the local curvature
  // radius (the first pass here hit 0.3 m), and where that radius falls below
  // a ribbon's half-width the ribbon folds back through itself — the extruded
  // triangles invert, get backface-culled, and the track renders with holes
  // punched in it. This layout was checked to hold a minimum radius of ~27 m
  // against a widest ribbon half-width of 15 m.
  const controls = [
    new THREE.Vector3(0, 0, 130),
    new THREE.Vector3(62, 0, 122),
    new THREE.Vector3(108, 0, 96),
    new THREE.Vector3(128, 0, 54),
    new THREE.Vector3(120, 0, 14),
    new THREE.Vector3(104, 0, -16),
    new THREE.Vector3(100, 0, -52),
    new THREE.Vector3(70, 0, -88),
    new THREE.Vector3(22, 0, -106),
    new THREE.Vector3(-32, 0, -100),
    new THREE.Vector3(-76, 0, -76),
    new THREE.Vector3(-108, 0, -38),
    new THREE.Vector3(-118, 0, 10),
    new THREE.Vector3(-98, 0, 64),
    new THREE.Vector3(-56, 0, 106),
  ];

  const curve = new THREE.CatmullRomCurve3(controls, true, 'catmullrom', 0.5);

  const SAMPLES = 720;
  const halfWidth = 7.0;
  const centreline: THREE.Vector3[] = [];
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const t = i / SAMPLES;
    const p = curve.getPointAt(t);
    p.y = 0;
    centreline.push(p);
    const tan = curve.getTangentAt(t);
    tan.y = 0;
    tangents.push(tan.normalize());
  }

  // Right-hand normal of each sample, used to extrude every ribbon below.
  const normals = tangents.map((t) => new THREE.Vector3(t.z, 0, -t.x));

  /**
   * Extrudes a closed ribbon along the centreline between two lateral
   * offsets. Used for the road, the kerbs and the runoff alike.
   */
  function ribbon(from: number, to: number, y: number): THREE.BufferGeometry {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];

    for (let i = 0; i < SAMPLES; i++) {
      const c = centreline[i];
      const n = normals[i];
      pos.push(c.x + n.x * from, y, c.z + n.z * from);
      pos.push(c.x + n.x * to, y, c.z + n.z * to);
      const v = i / SAMPLES;
      uv.push(0, v, 1, v);
    }
    for (let i = 0; i < SAMPLES; i++) {
      const a = i * 2;
      const b = ((i + 1) % SAMPLES) * 2;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // Runoff apron, slightly below the road so the edge reads as a step. Kept at
  // +8 m rather than +14: this is the widest ribbon, so it sets the minimum
  // corner radius the layout has to clear before it folds through itself.
  const runoffHalf = halfWidth + 8;
  const runoff = new THREE.Mesh(
    ribbon(-runoffHalf, runoffHalf, -0.02),
    new THREE.MeshStandardMaterial({ color: 0x27331f, roughness: 0.95, metalness: 0 })
  );
  group.add(runoff);

  // Road surface.
  const road = new THREE.Mesh(
    ribbon(-halfWidth, halfWidth, 0),
    new THREE.MeshStandardMaterial({
      map: createAsphaltTexture(),
      color: 0xffffff, roughness: 0.85, metalness: 0.0,
    })
  );
  group.add(road);

  // Kerbs, alternating M blue / M red in blocks along each edge. Built as
  // short quads rather than a striped texture so the blocks stay crisp at a
  // grazing viewing angle.
  const kerbW = 1.1;
  const BLOCK = 6; // samples per colour block
  ([-1, 1] as const).forEach((side) => {
    const inner = side * halfWidth;
    const outer = side * (halfWidth + kerbW);
    for (let i = 0; i < SAMPLES; i += BLOCK) {
      const pos: number[] = [];
      const idx: number[] = [];
      const n0 = Math.min(BLOCK, SAMPLES - i) + 1;
      for (let k = 0; k < n0; k++) {
        const s = (i + k) % SAMPLES;
        const c = centreline[s];
        const n = normals[s];
        pos.push(c.x + n.x * inner, 0.02, c.z + n.z * inner);
        pos.push(c.x + n.x * outer, 0.05, c.z + n.z * outer);
      }
      for (let k = 0; k < n0 - 1; k++) {
        const a = k * 2, b = (k + 1) * 2;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const color = (i / BLOCK) % 2 === 0 ? M_BLUE : M_RED;
      group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color, roughness: 0.5, metalness: 0.0,
      })));
    }
  });

  // Start/finish line: a white band across the road at sample 0.
  const startIndex = 0;
  {
    const pos: number[] = [];
    const idx: number[] = [];
    const WIDTH_SAMPLES = 3;
    for (let k = 0; k <= WIDTH_SAMPLES; k++) {
      const s = (startIndex + k) % SAMPLES;
      const c = centreline[s];
      const n = normals[s];
      pos.push(c.x - n.x * halfWidth, 0.012, c.z - n.z * halfWidth);
      pos.push(c.x + n.x * halfWidth, 0.012, c.z + n.z * halfWidth);
    }
    for (let k = 0; k < WIDTH_SAMPLES; k++) {
      const a = k * 2, b = (k + 1) * 2;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: 0xf2f5f8, roughness: 0.6, metalness: 0.0,
    })));
  }

  const startPosition = centreline[startIndex].clone();
  // Model's nose is +Z, so heading is measured from +Z toward +X.
  const startTangent = tangents[startIndex];
  const startHeading = Math.atan2(startTangent.x, startTangent.z);

  const locate = (p: THREE.Vector3) => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < SAMPLES; i++) {
      const c = centreline[i];
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    // Signed lateral offset, so callers can tell which side we're on.
    const c = centreline[best];
    const n = normals[best];
    const lateral = (p.x - c.x) * n.x + (p.z - c.z) * n.z;
    return { index: best, lateral };
  };

  return {
    group, centreline, halfWidth,
    startPosition, startHeading, startIndex,
    locate,
  };
}

export const TRACK_SAMPLES = 720;
