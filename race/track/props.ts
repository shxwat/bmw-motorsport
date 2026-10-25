import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_HALF, type Track } from './path.ts';
import { RAMPS, inRoadGap } from './stunt-layout.ts';
export type PropKind = 'cone' | 'box' | 'drum' | 'toilet';
export interface PropSpec {
  kind: PropKind;
  /** Centre of the collider in world space. */
  position: THREE.Vector3;
  yaw: number;
}
/** Collider half-extents (box) or half-height/radius (cone, drum), and mass in kilograms. */
export const PROP_SHAPES: Record<PropKind, { half: [number, number, number]; mass: number }> = {
  cone: { half: [0.18, 0.36, 0.18], mass: 3 },
  box: { half: [0.36, 0.36, 0.36], mass: 7 },
  drum: { half: [0.3, 0.44, 0.3], mass: 22 },
  toilet: { half: [0.6, 1.15, 0.6], mass: 95 },
};
/**
 * Smashable furniture: cone funnels before each ramp, cardboard pyramids, oil-drum stacks and
 * a row of portable toilets. All of it sits clear of the racing line until somebody gets creative.
 */
export function propLayout(track: Track): PropSpec[] {
  const props: PropSpec[] = [];
  const place = (kind: PropKind, distance: number, lane: number, lift = 0, turn = 0) => {
    if (inRoadGap(distance)) return;
    const q = track.at(distance);
    const p = q.p.clone().addScaledVector(q.right, lane);
    p.y += PROP_SHAPES[kind].half[1] + 0.02 + lift;
    props.push({ kind, position: p, yaw: Math.atan2(q.t.x, q.t.z) + turn });
  };
  for (const ramp of RAMPS) {
    for (let d = ramp.distance - 42; d < ramp.distance - 3; d += 4.5)
      for (const side of [-1, 1]) {
        // Funnel tapers toward the ramp edges so a wide approach clips the outer cones.
        const taper = (ramp.distance - d) / 42;
        place('cone', d, ramp.lane + side * (ramp.width / 2 + 0.7 + taper * 2.2));
      }
  }
  // Cardboard pyramids (4-3-2-1) on the run-off side of long straights.
  for (const [distance, lane] of [
    [420, -12.2],
    [1420, 12.2],
    [2470, -12.2],
    [3150, 12.2],
  ] as const) {
    for (let row = 0; row < 4; row++)
      for (let i = 0; i < 4 - row; i++)
        place('box', distance + (i - (3 - row) / 2) * 0.76, lane, row * 0.73);
  }
  // Oil drums: two short stacks, like someone forgot to tidy up after a burnout show.
  for (const [distance, lane] of [
    [980, -13],
    [2320, 13],
  ] as const) {
    for (let i = 0; i < 4; i++) place('drum', distance + i * 0.64, lane);
    for (let i = 0; i < 3; i++) place('drum', distance + 0.32 + i * 0.64, lane, 0.9);
  }
  // Three portable toilets on the verge. Occupied.
  for (const [distance, side] of [
    [740, 1],
    [1900, -1],
    [3040, 1],
  ] as const)
    for (let i = 0; i < 3; i++)
      place('toilet', distance + i * 1.35, side * (ROAD_HALF + 2.2), 0, side > 0 ? Math.PI : 0);
  return props;
}
function canvas(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  draw(element.getContext('2d')!);
  const t = new THREE.CanvasTexture(element);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const BOX_LABELS = ['FRAGILE', 'THIS SIDE UP', 'NOT EGGS', 'GRANDMA’S CHINA', 'DO NOT HIT'];
function boxTexture() {
  return canvas(512, 512, (c) => {
    c.fillStyle = '#b98a55';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1800; i++) {
      c.fillStyle = i % 2 ? 'rgba(90,60,30,.08)' : 'rgba(255,230,190,.07)';
      c.fillRect((i * 97) % 512, (i * 61) % 512, 3, 1);
    }
    c.fillStyle = 'rgba(214,190,150,.85)';
    c.fillRect(226, 0, 60, 512);
    c.strokeStyle = 'rgba(80,50,20,.35)';
    c.lineWidth = 4;
    c.strokeRect(6, 6, 500, 500);
    c.save();
    c.translate(256, 300);
    c.rotate(-0.08);
    c.strokeStyle = '#b0201a';
    c.lineWidth = 9;
    c.strokeRect(-190, -62, 380, 124);
    c.fillStyle = '#b0201a';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 64px "Arial Black", Arial, sans-serif';
    c.fillText('FRAGILE', 0, -4);
    c.restore();
    c.fillStyle = '#2b1a0c';
    c.textAlign = 'center';
    c.font = '700 30px Arial, sans-serif';
    c.fillText('↑ ↑  ' + BOX_LABELS[2] + '  ↑ ↑', 256, 120);
  });
}
function toiletDoorTexture() {
  return canvas(256, 512, (c) => {
    c.fillStyle = '#1f6fd1';
    c.fillRect(0, 0, 256, 512);
    c.fillStyle = '#1a5fb3';
    for (let y = 40; y < 512; y += 46) c.fillRect(24, y, 208, 10);
    c.fillStyle = '#f6f6f2';
    c.beginPath();
    c.arc(128, 72, 30, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#1f6fd1';
    c.beginPath();
    c.arc(142, 64, 26, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#c62026';
    c.fillRect(150, 236, 84, 34);
    c.fillStyle = '#fff';
    c.font = '800 20px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText('OCCUPIED', 192, 260);
    c.fillStyle = '#d9dde0';
    c.fillRect(196, 290, 24, 60);
  });
}
function coneTexture() {
  return canvas(64, 128, (c) => {
    c.fillStyle = '#ff5a0a';
    c.fillRect(0, 0, 64, 128);
    c.fillStyle = '#f4f4f0';
    c.fillRect(0, 34, 64, 18);
    c.fillRect(0, 70, 64, 14);
  });
}
/** Instanced visuals; pose arrays come from the physics bodies every frame. */
export function createPropVisuals(scene: THREE.Scene, layout: PropSpec[]) {
  const coneBody = new THREE.ConeGeometry(0.17, 0.66, 18, 1, true).translate(0, 0.02, 0);
  const coneBase = new THREE.BoxGeometry(0.4, 0.05, 0.4).translate(0, -0.335, 0);
  const cone = mergeGeometries([coneBody, coneBase], true);
  const drum = new THREE.CylinderGeometry(0.3, 0.3, 0.88, 20);
  const meshes = {
    cone: new THREE.InstancedMesh(
      cone,
      [
        new THREE.MeshStandardMaterial({ map: coneTexture(), roughness: 0.55 }),
        new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.9 }),
      ],
      layout.filter((p) => p.kind === 'cone').length,
    ),
    box: new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.72, 0.72, 0.72),
      new THREE.MeshStandardMaterial({ map: boxTexture(), roughness: 0.92 }),
      layout.filter((p) => p.kind === 'box').length,
    ),
    drum: new THREE.InstancedMesh(
      drum,
      new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.65 }),
      layout.filter((p) => p.kind === 'drum').length,
    ),
    toilet: new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.2, 2.3, 1.2),
      (() => {
        const shell = new THREE.MeshStandardMaterial({ color: 0x2477dc, roughness: 0.48 });
        const roof = new THREE.MeshStandardMaterial({ color: 0xeef0f0, roughness: 0.55 });
        const door = new THREE.MeshStandardMaterial({ map: toiletDoorTexture(), roughness: 0.45 });
        // BoxGeometry groups: +x, −x, +y, −y, +z, −z. The door faces the circuit (local −x).
        return [shell, door, roof, shell, shell, shell];
      })(),
      layout.filter((p) => p.kind === 'toilet').length,
    ),
  } satisfies Record<PropKind, THREE.InstancedMesh>;
  const slots = layout.map((p) => {
    const mesh = meshes[p.kind];
    return { mesh, index: (mesh.userData.count = (mesh.userData.count ?? 0) + 1) - 1 };
  });
  const paints = [0xc0281e, 0x2161b8, 0x2f8a3c];
  layout.forEach((p, i) => {
    if (p.kind === 'drum')
      slots[i].mesh.setColorAt(slots[i].index, new THREE.Color(paints[slots[i].index % 3]));
  });
  for (const mesh of Object.values(meshes)) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
  }
  const m = new THREE.Matrix4(),
    one = new THREE.Vector3(1, 1, 1);
  return {
    meshes,
    /** Write poses; `dirty` indices only, so resting props cost nothing. */
    update(
      poses: { position: THREE.Vector3; rotation: THREE.Quaternion }[],
      dirty: Iterable<number>,
    ) {
      const touched = new Set<THREE.InstancedMesh>();
      for (const i of dirty) {
        const slot = slots[i];
        m.compose(poses[i].position, poses[i].rotation, one);
        slot.mesh.setMatrixAt(slot.index, m);
        touched.add(slot.mesh);
      }
      touched.forEach((mesh) => (mesh.instanceMatrix.needsUpdate = true));
    },
  };
}
