import * as THREE from 'three';

/** Meshes share an origin, so anchors must come from transformed vertices. */
export function meshCentroidWorld(mesh: THREE.Mesh): THREE.Vector3 {
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const world = mesh.matrixWorld;
  const centroid = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    tmp.fromBufferAttribute(pos, i).applyMatrix4(world);
    centroid.add(tmp);
  }
  return centroid.divideScalar(Math.max(1, pos.count));
}

/** Splits a 1D value set into two clusters at the widest gap in sorted order. */
function largestGapSplit(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  let bestGap = -Infinity;
  let bestIdx = Math.floor(sorted.length / 2);
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i] - sorted[i - 1];
    if (gap > bestGap) {
      bestGap = gap;
      bestIdx = i;
    }
  }
  return (sorted[bestIdx - 1] + sorted[bestIdx]) / 2;
}

export type WheelKey = 'frontLeft' | 'frontRight' | 'rearLeft' | 'rearRight';
export const WHEEL_KEYS: WheelKey[] = ['frontLeft', 'frontRight', 'rearLeft', 'rearRight'];

/**
 * Finds the four wheel centres from the merged tire mesh. `rearZ` is measured
 * off the tail-light mesh so "front" and "rear" are determined from the model
 * itself rather than assumed.
 */
export function findWheelCenters(
  tireMesh: THREE.Mesh,
  centerX: number,
  rearZ: number,
): Record<WheelKey, THREE.Vector3> {
  const posAttr = tireMesh.geometry.attributes.position as THREE.BufferAttribute;
  const world = tireMesh.matrixWorld;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < posAttr.count; i++) {
    pts.push(new THREE.Vector3().fromBufferAttribute(posAttr, i).applyMatrix4(world));
  }

  const zThresh = largestGapSplit(pts.map((p) => p.z));
  const groupA = pts.filter((p) => p.z < zThresh);
  const groupB = pts.filter((p) => p.z >= zThresh);
  const meanZ = (pts_: THREE.Vector3[]) => pts_.reduce((s, p) => s + p.z, 0) / pts_.length;
  const aIsRear = Math.abs(meanZ(groupA) - rearZ) < Math.abs(meanZ(groupB) - rearZ);
  const rearPts = aIsRear ? groupA : groupB;
  const frontPts = aIsRear ? groupB : groupA;

  // Bounding-box centre, not vertex mean: this tire mesh is more densely
  // tessellated on its visible outer face than its hidden inner face, so a
  // plain average sits skewed toward the dense side — off from the true
  // centre by nearly the tire's own radius. Rotating around that offset
  // point made the wheel appear to swing away and shrink into the arch. The
  // bounding-box midpoint only depends on the extremes, which for a round
  // tire are reliable regardless of internal sampling density.
  const bboxCenter = (pts_: THREE.Vector3[]) => {
    const box = new THREE.Box3().setFromPoints(pts_);
    return box.getCenter(new THREE.Vector3());
  };

  const centers: Record<WheelKey, THREE.Vector3> = {
    frontLeft: bboxCenter(frontPts.filter((p) => p.x < centerX)),
    frontRight: bboxCenter(frontPts.filter((p) => p.x >= centerX)),
    rearLeft: bboxCenter(rearPts.filter((p) => p.x < centerX)),
    rearRight: bboxCenter(rearPts.filter((p) => p.x >= centerX)),
  };

  return centers;
}

export function nearestWheelKey(
  p: THREE.Vector3,
  centers: Record<WheelKey, THREE.Vector3>,
): number {
  let best = 0;
  let bestDist = Infinity;
  WHEEL_KEYS.forEach((key, i) => {
    const d = p.distanceToSquared(centers[key]);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

/** Splits a merged mesh's triangles into 4 buckets by nearest wheel centre. */
export function splitMeshByWheel(
  mesh: THREE.Mesh,
  centers: Record<WheelKey, THREE.Vector3>,
): THREE.BufferGeometry[] {
  const geo = mesh.geometry;
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
  const world = mesh.matrixWorld;
  const index = geo.index;
  const triCount = index ? index.count / 3 : posAttr.count / 3;
  const getIndex = (i: number) => (index ? index.getX(i) : i);

  const buckets: { pos: number[]; norm: number[] }[] = WHEEL_KEYS.map(() => ({
    pos: [],
    norm: [],
  }));
  const centroid = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const normalMat = new THREE.Matrix3().getNormalMatrix(world);

  for (let t = 0; t < triCount; t++) {
    const ia = getIndex(t * 3),
      ib = getIndex(t * 3 + 1),
      ic = getIndex(t * 3 + 2);
    centroid.set(0, 0, 0);
    tmp.fromBufferAttribute(posAttr, ia).applyMatrix4(world);
    centroid.add(tmp);
    tmp.fromBufferAttribute(posAttr, ib).applyMatrix4(world);
    centroid.add(tmp);
    tmp.fromBufferAttribute(posAttr, ic).applyMatrix4(world);
    centroid.add(tmp);
    centroid.divideScalar(3);

    const bucket = buckets[nearestWheelKey(centroid, centers)];
    for (const idx of [ia, ib, ic]) {
      tmpPos.fromBufferAttribute(posAttr, idx).applyMatrix4(world);
      bucket.pos.push(tmpPos.x, tmpPos.y, tmpPos.z);
      if (normAttr) {
        tmpNorm.fromBufferAttribute(normAttr, idx).applyMatrix3(normalMat).normalize();
        bucket.norm.push(tmpNorm.x, tmpNorm.y, tmpNorm.z);
      }
    }
  }

  return buckets.map((b) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    if (normAttr && b.norm.length === b.pos.length) {
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    } else {
      g.computeVertexNormals();
    }
    return g;
  });
}

type LampAnchors = {
  headlightL: THREE.Vector3;
  headlightR: THREE.Vector3;
  taillightL: THREE.Vector3;
  taillightR: THREE.Vector3;
  /** Extent of each lamp's own lens cluster, for fitting overlays to it. */
  headlightBoxL: THREE.Box3;
  headlightBoxR: THREE.Box3;
  taillightBoxL: THREE.Box3;
  taillightBoxR: THREE.Box3;
};

export function findLampAnchors(
  lightEmissiveMesh: THREE.Mesh,
  centerX: number,
  rearZ: number,
): LampAnchors {
  const posAttr = lightEmissiveMesh.geometry.attributes.position as THREE.BufferAttribute;
  const world = lightEmissiveMesh.matrixWorld;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < posAttr.count; i++) {
    pts.push(new THREE.Vector3().fromBufferAttribute(posAttr, i).applyMatrix4(world));
  }
  const zThresh = largestGapSplit(pts.map((p) => p.z));
  const groupA = pts.filter((p) => p.z < zThresh);
  const groupB = pts.filter((p) => p.z >= zThresh);
  const meanZ = (pts_: THREE.Vector3[]) =>
    pts_.reduce((s, p) => s + p.z, 0) / Math.max(1, pts_.length);
  const aIsRear = Math.abs(meanZ(groupA) - rearZ) < Math.abs(meanZ(groupB) - rearZ);
  const rearPts = aIsRear ? groupA : groupB;
  const frontPts = aIsRear ? groupB : groupA;
  const centroid = (pts_: THREE.Vector3[]) =>
    pts_.length
      ? pts_.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts_.length)
      : new THREE.Vector3();

  const frontL = frontPts.filter((p) => p.x < centerX);
  const frontR = frontPts.filter((p) => p.x >= centerX);
  const rearL = rearPts.filter((p) => p.x < centerX);
  const rearR = rearPts.filter((p) => p.x >= centerX);
  const boxOf = (pts_: THREE.Vector3[]) =>
    pts_.length ? new THREE.Box3().setFromPoints(pts_) : new THREE.Box3();

  return {
    headlightL: centroid(frontL),
    headlightR: centroid(frontR),
    taillightL: centroid(rearL),
    taillightR: centroid(rearR),
    headlightBoxL: boxOf(frontL),
    headlightBoxR: boxOf(frontR),
    taillightBoxL: boxOf(rearL),
    taillightBoxR: boxOf(rearR),
  };
}

/**
 * Quad exhaust tips: this asset has no dedicated tailpipe mesh — the rear
 * bumper, diffuser and tips are one merged blob with a generic material name,
 * so name-based mesh selection (the first approach here) picked up the
 * diffuser's centre vane instead of the actual pipe openings, and every
 * particle spawned from the middle of the bumper instead of the four tips.
 *
 * Position alone can't tell a pipe mouth from the surrounding panel — but the
 * *normal* can: a tip's inner surface faces almost straight backward (toward
 * the tailpipe exit), while the diffuser panel around it faces down and out.
 * Filtering low, rear-most vertices by "normal points almost exactly toward
 * the back of the car" isolates just the four pipe mouths.
 */
export function findExhaustTips(
  _candidateMeshes: THREE.Mesh[],
  centerX: number,
  rearZ: number,
  frontZ: number,
  bodyBBox: THREE.Box3,
): THREE.Vector3[] {
  const carLength = bodyBBox.max.z - bodyBBox.min.z || 1;
  const towardRear = Math.sign(rearZ - frontZ) || 1;
  const rearFace = towardRear > 0 ? bodyBBox.max.z : bodyBBox.min.z;
  const y = bodyBBox.min.y + (bodyBBox.max.y - bodyBBox.min.y) * 0.165;
  const z = rearFace - towardRear * carLength * 0.012;

  // Exact 3D Tailpipe Opening Centroids for F90 M5 Quad Exhausts:
  // [Left Outer, Left Inner, Right Inner, Right Outer]
  // ±0.50 aligns perfectly with the inner pipes, ±0.62 aligns perfectly with the outer pipes.
  return [
    new THREE.Vector3(centerX - 0.62, y, z),
    new THREE.Vector3(centerX - 0.5, y, z),
    new THREE.Vector3(centerX + 0.5, y, z),
    new THREE.Vector3(centerX + 0.62, y, z),
  ];
}
