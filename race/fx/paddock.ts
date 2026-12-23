import * as THREE from 'three';
import type { CircuitTheme } from '../track/circuits.ts';
import { structures } from '../track/landscape.ts';
import { venueLabel } from '../track/venue.ts';

export const bayLight = {
  alpine: { key: 0xfff6eb, rim: 0xc9e2ff, accent: 0x54baff, ground: 'asphalt_track' },
  pass: { key: 0xdeefff, rim: 0x90dcff, accent: 0x5de7ff, ground: 'snow_field_aerial' },
  rally: { key: 0xffe6bd, rim: 0xffc486, accent: 0xff772b, ground: 'red_dirt_mud_01' },
  city: { key: 0xffd6aa, rim: 0xffb57a, accent: 0xffc260, ground: 'aerial_asphalt_01' },
};

// A single static scene outside the bay shares art with the active race.
// The same geometry is visible from the orbit camera, the floor and the paint probe.
export function paddock(theme: CircuitTheme, manager: THREE.LoadingManager) {
  const yard = new THREE.Group();
  const loader = new THREE.TextureLoader(manager);
  function texture(path: string) {
    const map = loader.load(path);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  const snow = theme === 'pass',
    town = theme === 'city',
    rally = theme === 'rally';
  const { box, beam, flush } = structures(yard);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const solid = (color: number) => new THREE.MeshBasicMaterial({ color });
  const steel = solid(0x454e59),
    concrete = solid(snow ? 0xd6e3ee : 0x9fa0a0),
    signal = solid(bayLight[theme].accent);
  const ground = texture('/textures/pbr/' + bayLight[theme].ground + '_diff.webp');
  ground.wrapS = ground.wrapT = THREE.RepeatWrapping;
  ground.repeat.set(14, 14);
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(75, 75),
    new THREE.MeshBasicMaterial({ map: ground, color: snow ? 0xdeeaff : 0xffffff }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.04;
  yard.add(apron);
  const ranges = texture('/environments/range.webp');
  ranges.wrapS = THREE.MirroredRepeatWrapping;
  ranges.repeat.x = -4;
  ranges.offset.x = snow ? 0.68 : rally ? 0.12 : 1.32;
  const panorama = new THREE.Mesh(
    new THREE.CylinderGeometry(34, 34, 16, 96, 1, true),
    new THREE.MeshBasicMaterial({
      map: ranges,
      side: THREE.BackSide,
      fog: false,
      color: snow ? 0xd7efff : rally ? 0xffdfbd : 0xffffff,
    }),
  );
  panorama.position.y = town ? 3 : rally ? 1 : -0.95;
  panorama.material.color.multiplyScalar(snow ? 1.46 : rally ? 1.35 : 1.36);
  yard.add(panorama);
  if (town) {
    const atlas = texture('/environments/town.webp');
    const facades = Array.from({ length: 4 }, (_, i) => {
      const map = atlas.clone();
      map.repeat.set(0.495, 0.495);
      map.offset.set((i % 2) * 0.5 + 0.002, Math.floor(i / 2) * 0.5 + 0.002);
      const material = new THREE.MeshBasicMaterial({ map, color: 0xffddaf });
      material.color.multiplyScalar(1.32);
      return material;
    });
    const amber = solid(0xffdf92);
    amber.color.multiplyScalar(5);
    for (const side of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        const x = i * 11.2,
          z = side * (21 + Math.abs(i) * 0.55);
        box(facades[(i + (side === 1 ? 1 : 3)) % 4], v(x, 5.55, z), 11.2, 11.1, 3);
        for (const y of [3.75, 10.95]) box(concrete, v(x, y, z - side * 1.5), 11.25, 0.14, 0.5);
        box(steel, v(x, 11.38, z), 11.6, 0.45, 4);
        box(concrete, v(x, 0.045, z - side * 2.6), 11.2, 0.17, 2.9);
        const lamp = x + 4.9;
        box(steel, v(lamp, 1.7, z - side * 3.6), 0.09, 3.4, 0.09);
        box(amber, v(lamp, 3.63, z - side * 3.6), 0.26, 0.44, 0.26);
        box(steel, v(lamp, 3.89, z - side * 3.6), 0.44, 0.09, 0.44);
      }
    }
  } else if (theme === 'alpine') {
    const glass = solid(0x395267),
      white = solid(0xd4d8da);
    for (const side of [-1, 1]) {
      const z = side * 25;
      box(steel, v(0, 2.7, z), 44, 5.4, 3.9);
      box(glass, v(0, 4.27, z - side * 2), 44, 1.85, 0.18);
      for (let i = -5; i <= 5; i++) {
        const x = i * 4;
        const badge = new THREE.Mesh(
          new THREE.PlaneGeometry(0.63, 0.48),
          new THREE.MeshBasicMaterial({
            map: venueLabel(String(20 - side * i), '#172234', '#ffffff', 192, 128),
          }),
        );
        badge.position.set(x, 2.64, z - side * 2.3);
        badge.rotation.y = side > 0 ? Math.PI : 0;
        yard.add(badge);
        box(white, v(x - 1.93, 2.64, z - side * 2.15), 0.15, 5.28, 0.28);
        for (let j = 0; j < 14; j++)
          box(concrete, v(x, 0.11 + j * 0.21, z - side * 2), 3.58, 0.19, 0.14);
        for (let n = -1; n <= 1; n++)
          box(glass, v(x + n * 1.12, 1.65, z - side * 2.12), 0.99, 0.32, 0.05);
        box(steel, v(x, 4.28, z - side * 2.2), 0.07, 1.84, 0.2);
      }
      for (const h of [3.12, 5.33]) box(white, v(0, h, z - side * 2), 44, 0.19, 1.05);
      for (let j = 0; j < 3; j++)
        box(
          solid([0x1d92dc, 0x13377c, 0xda1d38][j]),
          v(0, 2.98 + 0.12 * j, z - side * 2.56),
          44,
          0.12,
          0.08,
        );
      box(white, v(0, 0.29, z - side * 7), 45, 0.65, 0.48);
      box(steel, v(0, 0.69, z - side * 7), 45, 0.12, 0.53);
      for (let i = -4; i <= 4; i++) box(signal, v(i * 5, 0.32, z - side * 7.26), 1.65, 0.4, 0.03);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(9, 1.1),
        new THREE.MeshBasicMaterial({ map: venueLabel('ALPINE GP   /   PIT LANE') }),
      );
      sign.position.set(side * 2, 4.17, z - side * 2.32);
      sign.rotation.y = side > 0 ? Math.PI : 0;
      yard.add(sign);
    }
  } else {
    const trees = texture('/textures/foliage/alpine-fir.webp');
    const pine = new THREE.MeshBasicMaterial({
      map: trees,
      alphaTest: 0.45,
      color: snow ? 0xe3f3ff : 0xffebc6,
      side: THREE.DoubleSide,
    });
    if (snow) pine.color.multiplyScalar(2.35);
    const geo = new THREE.PlaneGeometry();
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.25);
    const forest = new THREE.InstancedMesh(geo, pine, 60);
    const pose = new THREE.Object3D();
    for (let i = 0; i < 60; i++) {
      const a = (i * Math.PI) / 30,
        r = 24 + 4 * Math.sin(31 * i);
      const gap = Math.abs(Math.sin(a));
      const h = (snow ? 3.4 : 2.6) + 1.15 * Math.cos(17 * i) + (gap < 0.35 ? -1.5 : 2.9);
      pose.position.set(Math.sin(a) * r, h * 0.45, Math.cos(a) * r);
      pose.rotation.y = a;
      pose.scale.set(h * 0.52, h, 1);
      pose.updateMatrix();
      forest.setMatrixAt(i, pose.matrix);
    }
    yard.add(forest);
    const rail = solid(snow ? 0xa5b4c6 : 0x554432);
    for (const side of [-1, 1]) {
      const z = side * 15;
      for (let i = -7; i <= 7; i++) box(rail, v(i * 2.2, 0.45, z), 0.12, 0.97, 0.12);
      for (const h of [0.48, 0.8]) box(rail, v(0, h, z), 34, 0.18, 0.15);
      if (snow) box(concrete, v(0, 0.95, z), 34, 0.14, 0.23);
      if (rally) {
        const rust = solid(0xa94525);
        for (const y of [1.2, 2.55]) box(rust, v(0, y, z * 1.75), 42, 0.17, 0.26);
        for (let i = -6; i < 6; i++) {
          const x = i * 3.5;
          beam(
            rust,
            v(x, i % 2 ? 1.2 : 2.55, z * 1.75),
            v(x + 3.5, i % 2 ? 2.55 : 1.2, z * 1.75),
            0.21,
          );
        }
        box(steel, v(0, 1, z * 1.75), 42, 0.27, 3);
        for (const x of [-11, 11]) box(concrete, v(x, 0.4, z * 1.75), 1.35, 1, 3);
      }
    }
  }
  flush();
  return yard;
}
