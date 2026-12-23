import * as THREE from 'three';
import { createFoliage, type FoliageInstance } from '../foliage.ts';
import { structures, atOffset } from '../landscape.ts';
import { surfaceMaterial } from '../pbr.ts';
import type { ThemeContext } from './jungle.ts';
import { venueLabel } from '../venue.ts';

// Each elevation occupies one quadrant. UVs on the gables stop at the
// cornice. Eaves, balconies, canopies and masonry break up the silhouettes.
function elevation(tile: number, roof: boolean) {
  const geo = new THREE.BoxGeometry();
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const x = uv.getX(i),
      y = uv.getY(i);
    if (roof) {
      const p = geo.attributes.position;
      if (p.getY(i) > 0) p.setZ(i, 0);
      uv.setXY(i, x * 3, y * 2);
    } else
      uv.setXY(
        i,
        ((tile % 2) + 0.005 + x * 0.99) * 0.5,
        (1 - Math.floor(tile / 2) + 0.005 + y * 0.99) * 0.5,
      );
  }
  if (roof) geo.computeVertexNormals();
  return geo;
}
export function buildCity({ scene, track, runtime, random }: ThemeContext) {
  const buildings = structures(scene);
  const plants: FoliageInstance[] = [];
  const crimson = new THREE.MeshStandardMaterial({ color: 0x963e2b, roughness: 0.82 });
  const texture = new THREE.TextureLoader().load('/environments/town.webp');
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const front = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.83 });
  const slate = surfaceMaterial('brick_wall_10', { color: 0x877162, metalness: 0 });
  const stone = surfaceMaterial('dirty_concrete', { worldTile: 2, color: 0xd5cebc, metalness: 0 });
  const metal = new THREE.MeshStandardMaterial({
    color: 0x282e2f,
    metalness: 0.47,
    roughness: 0.49,
  });
  const glow = new THREE.MeshStandardMaterial({
    color: 0xffebc5,
    emissive: 0xffb767,
    emissiveIntensity: 1.4,
  });
  const awnings = [0x254540, 0x87272a, 0x473728, 0x344133].map(
    (color) => new THREE.MeshStandardMaterial({ color }),
  );
  const banks = Array.from({ length: 5 }, () => [] as { mat: THREE.Matrix4; tint: THREE.Color }[]);
  const dummy = new THREE.Object3D();
  const ink = new THREE.MeshStandardMaterial({ color: 0xcac7b7, roughness: 0.86 });
  const curb = runtime.barrier;
  for (let side = -1; side <= 1; side += 2) {
    for (let d = 0; d < track.length; d += 13.4) {
      const q = track.at(d);
      const center = q.p.clone().addScaledVector(q.right, side * (curb + 10.8 + random() * 1.4));
      const yaw = Math.atan2(-side * q.right.x, -side * q.right.z);
      const local = (x: number, y: number, z: number) =>
        new THREE.Vector3(x, y, z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(center);
      const width = THREE.MathUtils.clamp(
        atOffset(track, d - 6.7, side * 18, 0).distanceTo(atOffset(track, d + 6.7, side * 18, 0)),
        9,
        16.6,
      );
      const h = 11 + random() * 4,
        tile = (Math.floor(d / 13.4) + Math.floor(random() * 3)) % 4;
      // Leave space for lanes branching into the blocks, and for the inside of hairpins.
      if (track.nearest(center.x, center.z).error < 18 || Math.sin(d * 0.033 + side * 5) > 0.935)
        continue;
      const tint = new THREE.Color().setHSL(
        0.05 + random() * 0.1,
        0.16 + random() * 0.22,
        0.63 + random() * 0.23,
      );
      for (const roof of [false, true]) {
        dummy.position.copy(local(0, roof ? h + 1.31 : h * 0.5 - 0.15, 0));
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(width + (roof ? 0.6 : 0.05), roof ? 2.62 : h + 0.3, roof ? 13.86 : 13);
        dummy.updateMatrix();
        banks[roof ? 4 : tile].push({
          mat: dummy.matrix.clone(),
          tint: roof
            ? new THREE.Color(0.51 + random() * 0.4, 0.53 + random() * 0.25, 0.57 + random() * 0.31)
            : tint,
        });
      }
      const box = (
        m: THREE.Material,
        x: number,
        y: number,
        z: number,
        w: number,
        height: number,
        l: number,
        pitch = 0,
      ) => buildings.box(m, local(x, y, z), w, height, l, yaw, pitch);
      box(stone, 0, h - 0.07, 6.48, width + 0.14, 0.2, 0.52);
      box(stone, 0, h * 0.333, 6.51, width, 0.12, 0.23);
      box(stone, width * 0.29, h + 1.94, 1, 0.79, 2.78, 0.85);
      box(metal, width * 0.29, h + 3.34, 1, 0.97, 0.15, 1);
      box(metal, -width * 0.47, h * 0.48, 6.53, 0.108, h * 0.96, 0.12);
      if (Math.sin(d * 0.039 + side * 3) > 0.18) {
        plants.push({
          sprite: random() < 0.42 ? 'tree2' : 'tree1',
          position: local(-2, 0, 9.04),
          height: 6 + random() * 3,
          tint: 0xb7b991,
        });
        box(stone, -2, 0.28, 9.04, 1.7, 0.7, 1.4);
        plants.push({
          sprite: 'bushB',
          position: local(-2, 0.51, 9.04),
          height: 1.13,
          tint: 0xc9c2a9,
        });
      }
      if (tile !== 2) {
        box(awnings[tile], 0, h * 0.28, 7.03, width * 0.72, 0.108, 1.23, 0.32);
        box(awnings[tile], 0, h * 0.28 - 0.26, 7.59, width * 0.72, 0.21, 0.075);
      } else {
        for (const x of [-0.33, 0, 0.33]) {
          box(stone, x * width, h * 0.35, 6.8, width * 0.222, 0.16, 0.69);
          box(metal, x * width, h * 0.35 + 0.79, 7.12, width * 0.222, 0.06, 0.06);
          for (let j = -4; j <= 4; j++)
            box(metal, x * width + j * width * 0.026, h * 0.35 + 0.41, 7.12, 0.037, 0.8, 0.037);
        }
      }
      if (Math.floor(d / 13.4) % 2 === 0) {
        box(metal, 0, 2.72, 9.2, 0.11, 5.64, 0.11);
        box(metal, 0, 5.43, 9.71, 0.11, 0.11, 1.16);
        box(glow, 0, 5.24, 10.24, 0.34, 0.38, 0.34);
        box(metal, 0, 5.47, 10.24, 0.56, 0.12, 0.53);
      }
    }
  }
  banks.forEach((items, i) => {
    const mesh = new THREE.InstancedMesh(
      elevation(i, i === 4),
      i === 4 ? slate : front,
      items.length,
    );
    items.forEach(({ mat, tint }, j) => {
      mesh.setMatrixAt(j, mat);
      mesh.setColorAt(j, tint);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  });
  for (const d of [170, 461, 820, 1123, 1510, 1925, 2400, 2850, 3360, 3770]) {
    const q = track.at(d);
    const yaw = Math.atan2(q.t.x, q.t.z);
    for (let i = -7; i <= 7; i++)
      buildings.box(ink, atOffset(track, d, i * 1.16, 0.016), 0.55, 0.012, 3.2, yaw);
    for (const side of [-1, 1]) {
      buildings.box(metal, atOffset(track, d, side * 11, 2.8), 0.13, 5.8, 0.13, yaw);
      buildings.box(metal, atOffset(track, d, side * 11, 5.4), 0.45, 1.24, 0.35, yaw);
      buildings.box(glow, atOffset(track, d - 0.19, side * 11, 5.06), 0.23, 0.23, 0.075, yaw);
    }
  }
  for (const s of [-1, 1]) buildings.box(metal, atOffset(track, 0, s * 11, 3.6), 0.43, 7.3, 0.43);
  buildings.box(metal, atOffset(track, 0, 0, 7.1), 22.6, 1.56, 0.52);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(17, 1.43),
    new THREE.MeshBasicMaterial({
      map: venueLabel('OLD TOWN     /     STREET CIRCUIT', '#182632', '#f2eee3', 1536, 128),
    }),
  );
  sign.position.copy(atOffset(track, -0.28, 0, 7.1));
  scene.add(sign);
  const lamps = Array.from({ length: 5 }, (_, i) => {
    const light = new THREE.Mesh(
      new THREE.SphereGeometry(0.23, 12, 8),
      new THREE.MeshBasicMaterial(),
    );
    light.position.copy(atOffset(track, -0.21, i - 2, 5.82));
    scene.add(light);
    return light;
  });
  // Suspended street lights and the church tower above the roofs.
  for (let d = 108; d < track.length; d += 152) {
    const pt = (x: number, y: number) => atOffset(track, d, x, y);
    const yaw = Math.atan2(track.at(d).t.x, track.at(d).t.z);
    for (let i = -6; i < 6; i++) {
      const wire = (j: number) => pt(j * 2, 7.85 + j * j * 0.048);
      buildings.beam(metal, wire(i), wire(i + 1), 0.036);
      buildings.box(glow, wire(i), 0.12, 0.17, 0.12, yaw);
    }
    for (const s of [-1, 1]) buildings.beam(metal, pt(s * 12, 0), pt(s * 12, 9.6), 0.11);
  }
  for (const d of [280, 844, 1340, 1965, 2735, 3180, 3730]) {
    for (let j = 0; j < 12; j++) {
      const a = d + 3 * j;
      const s = track.at(d + 70).t.dot(track.at(d).right) > 0 ? -1 : 1;
      buildings.beam(
        j % 2 ? crimson : ink,
        atOffset(track, a, s * 10.26, 0.52),
        atOffset(track, a + 3, s * 10.26, 0.52),
        0.18,
        0.46,
      );
    }
  }
  const tower = new THREE.Vector3(39, 0, -433);
  buildings.box(stone, tower.clone().setY(17), 8, 34, 8);
  buildings.box(ink, tower.clone().setY(33.6), 8.6, 1, 8.6);
  buildings.box(metal, tower.clone().setY(37), 6.8, 6, 6.8);
  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(6.5, 18, 4),
    new THREE.MeshStandardMaterial({ color: 0x465953, metalness: 0.44 }),
  );
  spire.position.copy(tower).setY(48);
  spire.rotation.y = Math.PI * 0.25;
  scene.add(spire);
  const foliage = createFoliage(scene, plants, true);
  buildings.flush();
  return {
    spectators: 0,
    update(time: number) {
      foliage.update(time);
    },
    setLights(count: number, green = false) {
      lamps.forEach((l, i) =>
        l.material.color.setRGB(green ? 0 : i < count ? 4 : 0.035, green ? 4 : 0.015, 0.015),
      );
    },
  };
}
