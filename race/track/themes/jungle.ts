import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BARRIER_OFFSET, type Track } from '../path.ts';
import { createFoliage, type FoliageInstance, type FoliageSprite } from '../foliage.ts';
import { surfaceMaterial } from '../pbr.ts';
import type { CircuitRuntime } from '../runtime.ts';
import { STUNT_GAP } from '../stunt-layout.ts';
export interface ThemeContext {
  scene: THREE.Scene;
  track: Track;
  runtime: CircuitRuntime;
  random: () => number;
  ground: (x: number, z: number) => number;
  /** Venue footprint (grandstand, pits) in world space: keep scenery out. */
  reserved: (x: number, z: number) => boolean;
  /** Height of the distant mountain range, when the theme has one. */
  massif?: (x: number, z: number) => number;
}
const TREES: FoliageSprite[] = ['tree1', 'tree2', 'tree3'];
const PALMS: FoliageSprite[] = ['palmA', 'palmB', 'palmC', 'palmD'];
const UNDERGROWTH: FoliageSprite[] = ['fern', 'bushA', 'bushB', 'bushC'];
/** Clear ground for scenery: off the circuit, the shortcuts, the venue and the gorge. */
export function sceneryClear(ctx: ThemeContext, x: number, z: number, margin: number) {
  const q = ctx.track.nearest(x, z);
  if (q.error < margin) return undefined;
  if (ctx.reserved(x, z)) return undefined;
  const cut = ctx.runtime.shortcutGround(x, z);
  if (ctx.runtime.shortcuts.length && cut.distance < 12) return undefined;
  if (STUNT_GAP.end > STUNT_GAP.start) {
    const gap = ctx.track.at((STUNT_GAP.start + STUNT_GAP.end) / 2);
    if (Math.hypot(x - gap.p.x, z - gap.p.z) < 40) return undefined;
  }
  return q;
}
export function buildJungle(ctx: ThemeContext) {
  const { scene, random, ground } = ctx;
  const foliage: FoliageInstance[] = [];
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  // Layered rainforest: a wall of undergrowth at the fence, palms, then a tall canopy behind.
  const scatter = (
    count: number,
    min: number,
    max: number,
    make: (p: THREE.Vector3) => Omit<FoliageInstance, 'position'>,
  ) => {
    for (let i = 0, tries = 0; i < count && tries < count * 6; tries++) {
      const d = random() * ctx.track.length,
        q = ctx.track.at(d),
        side = random() < 0.5 ? -1 : 1,
        lateral = min + Math.pow(random(), 1.6) * (max - min);
      const p = q.p.clone().addScaledVector(q.right, side * lateral);
      p.x += (random() - 0.5) * 6;
      p.z += (random() - 0.5) * 6;
      if (!sceneryClear(ctx, p.x, p.z, min - 1)) continue;
      p.y = ground(p.x, p.z) - 0.15;
      foliage.push({ position: p, ...make(p) });
      i++;
    }
  };
  scatter(2600, BARRIER_OFFSET + 3, 70, () => ({
    sprite: pick(UNDERGROWTH),
    height: 1.6 + random() * 2.8,
    tint: new THREE.Color().setHSL(0.27 + random() * 0.05, 0.45, 0.6 + random() * 0.2),
  }));
  scatter(650, BARRIER_OFFSET + 6, 160, () => ({
    sprite: pick(PALMS),
    height: 12 + random() * 9,
    tint: new THREE.Color().setHSL(0.25 + random() * 0.04, 0.35, 0.78 + random() * 0.15),
  }));
  scatter(1300, 30, 420, () => ({
    sprite: pick(TREES),
    height: 15 + random() * 14,
    // The baked olive-like crowns are pushed toward a saturated rainforest green.
    tint: new THREE.Color().setHSL(0.28 + random() * 0.05, 0.75, 0.62 + random() * 0.18),
  }));
  // Canopy over the mountain range: big, far cards make the slopes read as rainforest.
  if (ctx.massif)
    for (let i = 0; i < 2600; i++) {
      const angle = random() * Math.PI * 2,
        r = 640 + Math.pow(random(), 0.8) * 900;
      const x = 60 + Math.cos(angle) * r,
        z = Math.sin(angle) * r,
        y = ctx.massif(x, z);
      if (y < -40) continue;
      foliage.push({
        sprite: random() < 0.25 ? pick(PALMS) : pick(TREES),
        position: new THREE.Vector3(x, y - 2, z),
        height: 30 + random() * 26,
        tint: new THREE.Color().setHSL(0.28 + random() * 0.05, 0.7, 0.45 + random() * 0.15),
      });
    }
  const plants = createFoliage(scene, foliage);
  // Mossy boulders: three meshes from the Poly Haven set, instanced along the verges.
  const rocks: THREE.InstancedMesh[] = [];
  new GLTFLoader().load('/models/rock_moss_set_01.glb', (gltf) => {
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    const perMesh = 70,
      m = new THREE.Object3D();
    meshes.forEach((source) => {
      source.geometry.computeBoundingBox();
      const box = source.geometry.boundingBox!,
        size = box.getSize(new THREE.Vector3());
      const geometry = source.geometry
        .clone()
        .translate(
          -(box.min.x + box.max.x) / 2,
          -box.min.y - size.y * 0.25,
          -(box.min.z + box.max.z) / 2,
        );
      const material = source.material as THREE.MeshStandardMaterial;
      material.color.multiplyScalar(1.1);
      const mesh = new THREE.InstancedMesh(geometry, material, perMesh);
      let n = 0;
      for (let tries = 0; n < perMesh && tries < perMesh * 8; tries++) {
        const q = ctx.track.at(random() * ctx.track.length),
          lateral = BARRIER_OFFSET + 4 + Math.pow(random(), 2) * 120,
          side = random() < 0.5 ? -1 : 1;
        const p = q.p.clone().addScaledVector(q.right, side * lateral);
        if (!sceneryClear(ctx, p.x, p.z, BARRIER_OFFSET + 3)) continue;
        const scale = (1.2 + Math.pow(random(), 2) * 4.5) / Math.max(size.x, size.z);
        m.position.set(p.x, ground(p.x, p.z), p.z);
        m.rotation.set((random() - 0.5) * 0.3, random() * Math.PI * 2, (random() - 0.5) * 0.3);
        m.scale.setScalar(scale);
        m.updateMatrix();
        mesh.setMatrixAt(n++, m.matrix);
      }
      mesh.count = n;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      rocks.push(mesh);
    });
  });
  // A stepped jungle temple overlooking the circuit near the temple roll.
  const temple = new THREE.Group(),
    stone = surfaceMaterial('mossy_rock', { worldTile: 4, metalness: 0, color: 0xbfc4ae });
  const anchor = ctx.track.at(2335),
    spot = anchor.p.clone().addScaledVector(anchor.right, -95);
  if (sceneryClear(ctx, spot.x, spot.z, 60)) {
    for (let tier = 0; tier < 6; tier++) {
      const size = 44 - tier * 7,
        block = new THREE.Mesh(new THREE.BoxGeometry(size, 4.2, size), stone);
      block.position.y = tier * 4.2 + 2.1;
      block.castShadow = block.receiveShadow = true;
      temple.add(block);
    }
    const shrine = new THREE.Mesh(new THREE.BoxGeometry(9, 7, 9), stone);
    shrine.position.y = 6 * 4.2 + 3.5;
    temple.add(shrine);
    const stairs = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 30), stone);
    stairs.position.set(0, 12, 22);
    stairs.rotation.x = -0.82;
    temple.add(stairs);
    temple.position.set(spot.x, ground(spot.x, spot.z) - 1, spot.z);
    temple.rotation.y = Math.atan2(anchor.right.x, anchor.right.z);
    scene.add(temple);
  }
  return {
    update(elapsed: number) {
      plants.update(elapsed);
    },
  };
}
