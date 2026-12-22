import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PASS_HALF } from '../path.ts';
import * as THREE from 'three';
import type { ThemeContext } from './jungle.ts';
import { cliffMaterial } from '../mountain-materials.ts';
import { surfaceMap, surfaceMaterial } from '../pbr.ts';
import { cameraShip, cloudBanks } from './alpine-air.ts';
import { createVenue, venueLabel } from '../venue.ts';

// Ridged noise in world space. Warp the drainage lines so the skyline doesn't repeat.
function noise(x: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(z);
  const hash = (a: number, b: number) => {
    let h = Math.imul(a, 374761393) + Math.imul(b, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  };
  let a = x - i,
    b = z - j;
  a *= a * (3 - 2 * a);
  b *= b * (3 - 2 * b);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(i, j), hash(i + 1, j), a),
    THREE.MathUtils.lerp(hash(i, j + 1), hash(i + 1, j + 1), a),
    b,
  );
}
function range(scene: THREE.Scene, rally: boolean) {
  const terrain = new THREE.PlaneGeometry(6900, 6900, 336, 336).rotateX(-Math.PI / 2);
  const p = terrain.attributes.position;
  const tint = new THREE.Color(),
    colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      r = Math.hypot(x, z);
    let a = x * 0.0018 + noise(x * 0.002, z * 0.002) * 0.39,
      b = z * 0.0018 + noise(z * 0.002, x * 0.002) * 0.38;
    let h = 0,
      amp = 1,
      weight = 1;
    for (let k = 0; k < 6; k++) {
      const peak = (1 - Math.abs(noise(a, b))) ** 2 * weight;
      h += peak * amp;
      weight = Math.min(1, peak * 1.85 + 0.12);
      amp *= 0.49;
      [a, b] = [a * 1.75 - b * 1.1 + 8, b * 1.75 + a * 1.1 - 3];
    }
    const rise = THREE.MathUtils.smoothstep(r, 820, 1720);
    const y =
      -95 +
      rise * (145 + h * 357 + noise(x * 0.0008, z * 0.0008) * 195) +
      THREE.MathUtils.smoothstep(r, 1900, 3000) * 290;
    p.setY(i, y);
    tint
      .set(0x29403c)
      .lerp(new THREE.Color(0x706e6d), THREE.MathUtils.smoothstep(y, 80, 360))
      .multiplyScalar(0.62 + 0.42 * h);
    colors.push(tint.r, tint.g, tint.b);
  }
  terrain.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
  const grain = surfaceMap('snow_field_aerial', 'diff');
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  rock.onBeforeCompile = (s) => {
    s.uniforms.grain = { value: grain };
    s.vertexShader =
      'varying vec3 peakPos;varying vec3 peakNormal;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\npeakPos=position;peakNormal=normal;',
      );
    s.fragmentShader =
      'uniform sampler2D grain;varying vec3 peakPos;varying vec3 peakNormal;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
 vec2 uvRock=peakPos.xz+vec2(.34,.6)*peakPos.y;
 float veins=texture2D(grain,uvRock*.005).r*.65+texture2D(grain,uvRock*.027).g*.35;
 float slope=normalize(peakNormal).y;
 float ridgeGrain=texture2D(grain,(peakPos.xy+peakPos.zy*vec2(.66,.13))*.006).g;
 float line=peakPos.y+veins*190.+slope*320.+(ridgeGrain-.5)*285.;
 float snow=smoothstep(${rally ? '620.,780.' : '360.,485.'},line)*smoothstep(.24,.73,slope+.34*veins);
 diffuseColor.rgb*=.27+veins*.67+ridgeGrain*.76;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.88,.98)*(.64+veins*.30+ridgeGrain*.37),snow);`,
      );
  };
  scene.add(new THREE.Mesh(terrain, rock));
}
export function buildPass(ctx: ThemeContext) {
  const { scene, track, ground, random } = ctx;
  const rally = track.offroad;
  range(scene, rally);
  const grandstand = createVenue(track, scene, true);
  grandstand.root.rotation.y += Math.PI;
  grandstand.root.position.add(new THREE.Vector3(3.6, 0, -66));
  const inStand = (x: number, z: number) => x > 18 && x < 46 && z > -169 && z < 39;
  const lake = new THREE.Mesh(
    new THREE.PlaneGeometry(3600, 3600).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x156375, roughness: 0.19, metalness: 0.23 }),
  );
  lake.position.y = -12;
  scene.add(lake);
  const dummy = new THREE.Object3D();
  function batch(geo: THREE.BufferGeometry, mat: THREE.Material, items: THREE.Matrix4[]) {
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  const species: number[] = [];
  const trees: THREE.Matrix4[] = [],
    crags: THREE.Matrix4[] = [],
    concrete: THREE.Matrix4[] = [],
    lights: THREE.Matrix4[] = [],
    markers: THREE.Matrix4[] = [];
  for (let i = 0; i < 13200; i++) {
    const x = random() * 1930 - 965,
      z = random() * 1930 - 965;
    if (inStand(x, z) || track.nearest(x, z).error < 30 || noise(x * 0.011, z * 0.011) < -0.57)
      continue;
    const y = ground(x, z);
    if (y < -10) continue;
    const h = 13 + random() * 21;
    species.push(random() < 0.52 ? 0 : 1);
    dummy.position.set(x, y - 1, z);
    dummy.scale.set(h * 0.58, h, h * 0.58);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    trees.push(dummy.matrix.clone());
  }
  // Four fir views baked to a single cutout atlas. Both age
  // groups share a shader and draw call. Inset UVs keep mip edges clean.
  for (let i = 0; i < 4900; i++) {
    const q = track.at(random() * track.length);
    const p = q.p
      .clone()
      .addScaledVector(q.right, (random() < 0.5 ? 1 : -1) * (26 + random() ** 1.6 * 42));
    if (inStand(p.x, p.z) || track.nearest(p.x, p.z).error < 26) continue;
    const y = ground(p.x, p.z);
    if (y < -10) continue;
    const h = 3 + random() * 13;
    dummy.position.set(p.x, y - 0.6, p.z);
    dummy.scale.set(h * 0.66, h, h * 0.66);
    dummy.updateMatrix();
    trees.push(dummy.matrix.clone());
    species.push(random() < 0.55 ? 2 : 3);
  }
  const firMap = new THREE.TextureLoader().load('/textures/foliage/alpine-fir.webp');
  firMap.colorSpace = THREE.SRGBColorSpace;
  const fir = new THREE.MeshBasicMaterial({ map: firMap, alphaTest: 0.22, side: THREE.DoubleSide });
  fir.onBeforeCompile = (s) => {
    s.vertexShader =
      'attribute float species;\n' +
      s.vertexShader
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
      vMapUv.x=(species+mix(.003,.997,uv.x))*.25;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
      vec3 right=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
      transformed.x=position.x*right.x;transformed.z=position.x*right.z;`,
        );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
    float heightFade=smoothstep(.05,.73,vMapUv.y);
    diffuseColor.rgb*=.29+heightFade*.78;
    ${rally ? '' : 'diffuseColor.rgb+=vec3(.37,.43,.49)*heightFade*smoothstep(.065,.25,diffuseColor.g);'}`,
    );
  };
  const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  geo.setAttribute('species', new THREE.InstancedBufferAttribute(new Float32Array(species), 1));
  const forest = batch(geo, fir, trees);
  const tint = rally ? new THREE.Color(0.82, 0.9, 0.58) : new THREE.Color(1.1, 1.2, 1.37);
  trees.forEach((_, i) =>
    forest.setColorAt(i, tint.clone().multiplyScalar(0.59 + random() * 0.69)),
  );
  function place(
    list: THREE.Matrix4[],
    d: number,
    offset: number,
    height: number,
    w: number,
    h: number,
    l: number,
  ) {
    const q = track.at(d);
    dummy.position.copy(q.p).addScaledVector(q.right, offset);
    dummy.position.y += height;
    dummy.rotation.set(-Math.asin(q.t.y), Math.atan2(q.t.x, q.t.z), 0, 'YXZ');
    dummy.scale.set(w, h, l);
    dummy.updateMatrix();
    list.push(dummy.matrix.clone());
  }
  for (let d = 0; d < track.length; d += 10) {
    const side = d < 1070 || d > 3600 ? -1 : 1;
    const band = Math.sin(d * 0.006) + 0.47 * Math.sin(d * 0.017);
    if (band > 0.03 || (d > 575 && d < 815)) {
      for (let j = 0; j < 3; j++) {
        const shelf = noise(d * 0.028, j * 12.7);
        const h = 6 + random() * 12 + Math.max(0, band) * (14 + 11 * shelf) + j * (10 + shelf * 5);
        const off = side * (42 + j * 17 + random() * 12);
        const q = track.at(d);
        const point = q.p.clone().addScaledVector(q.right, off);
        if (track.nearest(point.x, point.z).error < Math.abs(off) * 0.75) continue;
        // Keep the foot of each outcrop buried even on the downhill side.
        const drop = Math.max(0, point.y - ground(point.x, point.z));
        if (drop > h * 0.76) continue;
        dummy.position.copy(point);
        dummy.position.y -= 5 + drop * 0.5;
        dummy.rotation.set((random() - 0.5) * 0.5, random() * 6.28, (random() - 0.5) * 0.54);
        dummy.scale.set(10 + random() * 5 + j * 3, h + drop * 0.5, 10 + random() * 6 + j * 3);
        dummy.updateMatrix();
        crags.push(dummy.matrix.clone());
      }
    }
    // Reflector studs and a concrete avalanche gallery with open valley windows.
    for (const s of [-1, 1]) place(markers, d, s * 20.4, 1.04, 0.19, 0.26, 0.22);
    if (!rally && d >= 620 && d <= 780) {
      place(concrete, d, 0, 10.5, 48, 1.2, 11.8);
      place(concrete, d, -22, 4.6, 2, 11, 11.6);
      place(concrete, d, 22, 4.6, 1.3, 11, 1.4);
      for (const s of [-1, 1]) place(lights, d, s * 9, 9.82, 0.33, 0.12, 6.8);
    }
  }
  const stone = cliffMaterial(rally);
  // Weld shared corners so sunlight and the projected rock texture flow
  // across facets. The rock shader uses world coordinates for all maps.
  const base = new THREE.IcosahedronGeometry(1, 3);
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const chunks = mergeVertices(base);
  base.dispose();
  const points = chunks.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
      y = points.getY(i),
      z = points.getZ(i);
    const f = 1 + noise(x * 6 + y * 3, z * 5) * 0.155 + noise(x * 18, y * 8 + z * 10) * 0.065;
    // Broad weathered shelves instead of a repeated spike on each cliff.
    const cap = y > 0.48 ? 0.48 + (y - 0.48) * 0.35 : y;
    const ledge = 1.09 + 0.09 * Math.sin(y * 13 + x * 2);
    points.setXYZ(i, x * f * ledge, cap * (1 + (f - 1) * 0.56), z * f * ledge);
  }
  chunks.computeVertexNormals();
  // Sector bounds cull the hidden half of the valley in both the camera and shadow passes.
  const sectors = new Map<number, THREE.Matrix4[]>();
  for (const matrix of crags) {
    const key = Math.floor(matrix.elements[12] / 310) * 100 + Math.floor(matrix.elements[14] / 310);
    if (!sectors.has(key)) sectors.set(key, []);
    sectors.get(key)!.push(matrix);
  }
  for (const group of sectors.values()) batch(chunks, stone, group).castShadow = true;
  const cube = new THREE.BoxGeometry();
  if (!rally) {
    batch(
      cube,
      surfaceMaterial('dirty_concrete', { worldTile: 4, metalness: 0 }),
      concrete,
    ).castShadow = true;
    batch(cube, new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.3, 2.2) }), lights);
  }
  batch(cube, new THREE.MeshBasicMaterial({ color: 0xffb322 }), markers);
  const portals: THREE.Matrix4[] = [];
  for (const side of [-1, 1]) place(portals, 0, side * 21.6, 4.75, 0.8, 10, 0.8);
  place(portals, 0, 0, 9.6, 44, 2.6, 0.8);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c2632, metalness: 0.54 });
  batch(cube, dark, portals);
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(21, 2.35),
    new THREE.MeshBasicMaterial({
      map: venueLabel(
        rally
          ? 'R I D G E   R A L L Y    /    S T A R T'
          : 'F R O S T    P A S S     /     2 4 8 0   M',
        '#132332',
        '#ecf7ff',
        2048,
        240,
      ),
    }),
  );
  const start = track.at(0);
  label.position.copy(start.p);
  label.position.y += 9.6;
  label.position.z += 0.46;
  label.rotation.y = Math.atan2(-start.t.x, -start.t.z);
  scene.add(label);
  const stripe: THREE.Matrix4[] = [];
  for (let i = 0; i < PASS_HALF * 4; i++)
    place(stripe, (i % 2) * 0.5, i * 0.5 - PASS_HALF + 0.25, 0.032, 0.495, 0.015, 0.495);
  batch(cube, new THREE.MeshBasicMaterial({ color: 0xe2e5db }), stripe);
  const signals = Array.from({ length: 5 }, (_, i) => {
    const bulb = new THREE.Mesh(
      new THREE.CircleGeometry(0.38, 16),
      new THREE.MeshBasicMaterial({ color: 0x310807 }),
    );
    bulb.position.copy(start.p).addScaledVector(start.right, (i - 2) * 1.12);
    bulb.position.y += 7.58;
    bulb.rotation.copy(label.rotation);
    scene.add(bulb);
    return bulb;
  });
  const housing: THREE.Matrix4[] = [];
  place(housing, 0, 0, 7.6, 6.2, 1.42, 0.8);
  batch(cube, dark, housing);
  signals.forEach((b) => b.position.addScaledVector(start.t, -0.46));
  const posts: THREE.Matrix4[] = [];
  if (rally) {
    // Flexible verge stakes close to the racing line. Tall beacons pick out
    // the entry and exit of a ford even over the roof of another car.
    const white: THREE.Matrix4[] = [],
      orange: THREE.Matrix4[] = [],
      flags: THREE.Matrix4[] = [];
    for (let d = 10; d < track.length; d += 24) {
      for (const side of [-1, 1]) {
        const edge = side * (PASS_HALF + 0.5);
        place(white, d, edge, 0.37, 0.125, 0.95, 0.125);
        place(orange, d, edge, 1.05, 0.135, 0.43, 0.135);
      }
    }
    for (const zone of ctx.runtime.def.zones) {
      for (const d of [zone.start, zone.end]) {
        for (const side of [-1, 1]) {
          if (zone.kind !== 'water' && side !== Math.sign(zone.lane)) continue;
          const edge = side * (PASS_HALF + 1);
          place(posts, d, edge, 1.4, 0.1, 3.4, 0.1);
          place(orange, d, edge, 2.56, 0.58, 1.55, 0.08);
          place(white, d - 0.06, edge, 2.61, 0.6, 0.34, 0.08);
        }
      }
    }
    for (const gate of [124, 780, 1090, 1600, 2090, 2580, 3250, 4360]) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const d = gate + i * 13;
          place(posts, d, side * 21.4, 2.9, 0.13, 6.5, 0.13);
          place(flags, d, side * 21.99, 4.1, 1.16, 4.1, 0.08);
        }
      }
    }
    const flag = venueLabel('R R', '#ff5318', '#171813', 256, 96);
    flag.center.set(0.5, 0.5);
    flag.rotation = Math.PI / 2;
    batch(cube, new THREE.MeshBasicMaterial({ map: flag }), flags);
    batch(cube, new THREE.MeshStandardMaterial({ color: 0xf6ede3 }), white);
    batch(cube, new THREE.MeshBasicMaterial({ color: 0xff5814 }), orange);
  }
  const signs: THREE.Matrix4[][] = [[], []];
  for (let d = 0; d < track.length; d += 16) {
    const q = track.at(d),
      next = track.at(d + 32);
    if (q.t.angleTo(next.t) < 0.25) continue;
    const side = next.t.dot(q.right) > 0 ? -1 : 1;
    place(posts, d, side * 20.9, 0.95, 0.13, 2.2, 0.13);
    place(signs[side > 0 ? 0 : 1], d, side * 20.9, 2.2, 1.9, 1.4, 0.13);
  }
  batch(cube, dark, posts);
  signs.forEach((list, i) => {
    // A driver sees the back face of a box aligned with the road tangent.
    const chevron = venueLabel(i ? '❯' : '❮', '#ffbf18', '#141922', 128, 128);
    batch(cube, new THREE.MeshBasicMaterial({ map: chevron }), list);
  });
  if (!rally) cloudBanks(scene, random);
  const fly = cameraShip(scene);
  return {
    spectators: grandstand.spectators,
    update(elapsed: number) {
      grandstand.update(elapsed);
      fly(elapsed);
    },
    setLights(count: number, green = false) {
      signals.forEach((b, i) =>
        b.material.color.setRGB(green ? 0.03 : i < count ? 5 : 0.045, green ? 4 : 0.01, 0.012),
      );
    },
  };
}
