import * as THREE from 'three';
import { BARRIER_OFFSET, ROAD_HALF } from '../path.ts';
import { createFoliage, type FoliageInstance } from '../foliage.ts';
import { surfaceMaterial } from '../pbr.ts';
import { sceneryClear, type ThemeContext } from './jungle.ts';
/**
 * Facade shader on a world-projected PBR wall: a window grid with reflective glass,
 * a shopfront band on the ground floor and warm lit windows at random for the dusk race.
 */
function facadeMaterial(set: 'dirty_concrete' | 'brick_wall_10', tile: number, color: number) {
  const material = surfaceMaterial(set, { metalness: 0, color });
  material.emissive = new THREE.Color(0xffffff);
  material.emissiveIntensity = 1;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vCityPos;varying vec3 vCityNormal;varying float vCityBase;varying float vCitySeed;',
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
 vec4 cityWorld=vec4(transformed,1.);vec3 cityN=objectNormal;vCityBase=0.;vCitySeed=0.;
 #ifdef USE_INSTANCING
 cityWorld=instanceMatrix*cityWorld;cityN=mat3(instanceMatrix)*cityN;vCityBase=instanceMatrix[3].y;vCitySeed=fract(instanceMatrix[3].x*.0173+instanceMatrix[3].z*.0311);
 #endif
 cityWorld=modelMatrix*cityWorld;vCityPos=cityWorld.xyz;vCityNormal=normalize(mat3(modelMatrix)*cityN);
 vec3 tpN=abs(vCityNormal);
 vec2 tpUv=(tpN.y>max(tpN.x,tpN.z)?cityWorld.xz:tpN.x>tpN.z?cityWorld.zy:cityWorld.xy)/${tile.toFixed(2)};
 #ifdef USE_MAP
 vMapUv=tpUv;
 #endif
 #ifdef USE_NORMALMAP
 vNormalMapUv=tpUv;
 #endif
 #ifdef USE_ROUGHNESSMAP
 vRoughnessMapUv=tpUv;
 #endif
 #ifdef USE_METALNESSMAP
 vMetalnessMapUv=tpUv;
 #endif
 #ifdef USE_AOMAP
 vAoMapUv=tpUv;
 #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
 varying vec3 vCityPos;varying vec3 vCityNormal;varying float vCityBase;varying float vCitySeed;
 float cityHash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
 float cityWindow;float cityLit;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
 vec3 cn=abs(vCityNormal);cityWindow=0.;cityLit=0.;
 if(cn.y<.5){
  float along=cn.x>cn.z?vCityPos.z:vCityPos.x;float up=vCityPos.y-vCityBase;
  vec2 f=vec2(along,up)/vec2(3.3+vCitySeed*1.4,3.6);vec2 g=fract(f),cell=floor(f);
  float shop=step(up,4.6);
  cityWindow=shop>0.?step(.06,g.x)*step(g.x,.94)*step(.12,up/4.6)*step(up/4.6,.86):step(.17,g.x)*step(g.x,.83)*step(.24,g.y)*step(g.y,.86);
  cityLit=step(.88-vCitySeed*.12,cityHash(cell+vCitySeed*31.))+shop*.6;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.08,.1),cityWindow);
 } else diffuseColor.rgb*=.45;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.07,cityWindow);',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.4,cityWindow);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
 totalEmissiveRadiance=cityWindow*cityLit*mix(vec3(1.,.66,.36),vec3(.55,.75,1.),step(.7,cityHash(floor(vCityPos.xz*.05))))*1.15;`,
      );
  };
  material.customProgramCacheKey = () => `city-facade-${set}-${tile}`;
  return material;
}
const NEON = [
  ['MOMOS 24/7', '#ff2e88'],
  ['CHAI POINT', '#ffb21c'],
  ['BENT FENDER BODY SHOP', '#31e0ff'],
  ['SHARMA SWEETS', '#ff4d2e'],
  ['NO-CLAIM INSURANCE', '#7dff4a'],
  ['GYM BRO PROTEIN', '#c04dff'],
  ['KARAOKE · NO REFUNDS', '#ff2e88'],
  ['PAPA KI PARI PARKING', '#ff8de0'],
  ['SKIDMARK TYRES', '#ffd400'],
  ['PIZZA · NOT BURNT', '#ff6a00'],
  ['HOLD MY CHAI ENERGY', '#22ff9a'],
  ['UNCLE JI MOTORS', '#4da3ff'],
] as const;
function neonTexture(text: string, color: string) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#07080c';
  ctx.fillRect(0, 0, 1024, 192);
  let size = 104;
  ctx.font = `italic 800 ${size}px "Arial Black", Arial, sans-serif`;
  while (ctx.measureText(text).width > 940)
    ctx.font = `italic 800 ${--size}px "Arial Black", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  for (const blur of [40, 18, 6]) {
    ctx.shadowBlur = blur;
    ctx.fillStyle = color;
    ctx.fillText(text, 512, 100);
  }
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffffcc';
  ctx.fillText(text, 512, 100);
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.shadowBlur = 20;
  ctx.strokeRect(14, 14, 996, 164);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
export function buildCity(ctx: ThemeContext) {
  const { scene, track, runtime, random } = ctx;
  const concrete = facadeMaterial('dirty_concrete', 4, 0xd8d4cc),
    brick = facadeMaterial('brick_wall_10', 2.4, 0xffffff);
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const blocks: { m: THREE.Matrix4; brick: boolean; tint: THREE.Color }[] = [];
  const signs: { p: THREE.Vector3; yaw: number; w: number }[] = [];
  const m = new THREE.Object3D();
  const footprintClear = (
    center: THREE.Vector3,
    yaw: number,
    w: number,
    d: number,
    margin: number,
  ) => {
    const ax = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)),
      az = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    for (const [u, v] of [
      [0, 0],
      [-0.5, -0.5],
      [0.5, -0.5],
      [-0.5, 0.5],
      [0.5, 0.5],
      [0, 0.5],
      [0, -0.5],
    ]) {
      const p = center
        .clone()
        .addScaledVector(ax, u * w)
        .addScaledVector(az, v * d);
      if (!sceneryClear(ctx, p.x, p.z, margin)) return false;
    }
    return true;
  };
  const place = (
    center: THREE.Vector3,
    yaw: number,
    w: number,
    depth: number,
    h: number,
    isBrick: boolean,
  ) => {
    m.position.set(center.x, ctx.ground(center.x, center.z) - 0.2, center.z);
    m.rotation.set(0, yaw, 0);
    m.scale.set(w, h, depth);
    m.updateMatrix();
    blocks.push({
      m: m.matrix.clone(),
      brick: isBrick,
      tint: new THREE.Color().setHSL(
        0.06 + random() * 0.08,
        0.12 + random() * 0.2,
        0.55 + random() * 0.35,
      ),
    });
  };
  // Street blocks: a continuous wall of buildings behind the sidewalk on both sides.
  for (let d = 0; d < track.length;) {
    const step = 16 + random() * 14,
      q = track.at(d + step / 2),
      yaw = Math.atan2(q.t.x, q.t.z);
    for (const side of [-1, 1]) {
      const depth = 18 + random() * 22,
        h = random() < 0.2 ? 45 + random() * 60 : 10 + random() * 32,
        offset = BARRIER_OFFSET + 8 + depth / 2;
      const center = q.p.clone().addScaledVector(q.right, side * offset);
      if (!footprintClear(center, yaw, step * 0.96, depth, BARRIER_OFFSET + 6)) continue;
      const isBrick = h < 26 && random() < 0.55;
      place(center, yaw, step * 0.96, depth, h, isBrick);
      if (random() < 0.32)
        signs.push({
          p: q.p
            .clone()
            .addScaledVector(q.right, side * (BARRIER_OFFSET + 7.9))
            .setY(ctx.ground(center.x, center.z) + 5.4 + random() * 3),
          yaw: yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2),
          w: Math.min(step * 0.8, 7 + random() * 5),
        });
    }
    d += step;
  }
  // The back alley: low brick walls hard against both sides of the shortcut.
  for (const path of runtime.shortcuts) {
    for (let i = 4; i < path.samples.length - 4; i += 6) {
      const s = path.samples[i],
        yaw = Math.atan2(s.t.x, s.t.z);
      for (const side of [-1, 1]) {
        const depth = 12,
          center = s.p
            .clone()
            .addScaledVector(s.right, side * (path.spec.width / 2 + 1.4 + depth / 2));
        if (track.nearest(center.x, center.z).error < BARRIER_OFFSET + 10) continue;
        m.position.set(center.x, s.p.y - 0.2, center.z);
        m.rotation.set(0, yaw, 0);
        m.scale.set(12.5, 8 + random() * 10, depth);
        m.updateMatrix();
        blocks.push({ m: m.matrix.clone(), brick: true, tint: new THREE.Color(0xffffff) });
      }
    }
  }
  // Far skyline towers ring the district.
  const center = new THREE.Vector3(140, 0, -15);
  for (let i = 0; i < 240; i++) {
    const angle = random() * Math.PI * 2,
      r = 700 + random() * 650;
    const p = center.clone().add(new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
    m.position.set(p.x, -2, p.z);
    m.rotation.set(0, random() * Math.PI, 0);
    const w = 24 + random() * 40;
    m.scale.set(w, 60 + Math.pow(random(), 1.5) * 220, w * (0.6 + random() * 0.8));
    m.updateMatrix();
    blocks.push({
      m: m.matrix.clone(),
      brick: false,
      tint: new THREE.Color().setHSL(0.6, 0.08, 0.45 + random() * 0.4),
    });
  }
  for (const [material, isBrick] of [
    [concrete, false],
    [brick, true],
  ] as const) {
    const list = blocks.filter((b) => b.brick === isBrick);
    const mesh = new THREE.InstancedMesh(box, material, list.length);
    list.forEach((b, i) => {
      mesh.setMatrixAt(i, b.m);
      mesh.setColorAt(i, b.tint);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
  // Neon shop signs, bloom-selected.
  const neon = NEON.map(([text, color]) => neonTexture(text, color));
  signs.forEach((s, i) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(s.w, s.w * 0.19),
      new THREE.MeshBasicMaterial({
        map: neon[i % neon.length],
        toneMapped: false,
        color: new THREE.Color(1.6, 1.6, 1.6),
      }),
    );
    mesh.position.copy(s.p);
    mesh.rotation.y = s.yaw;
    mesh.layers.enable(1);
    scene.add(mesh);
  });
  // Street lights and palms along the sidewalks.
  const poles: THREE.Matrix4[] = [],
    heads: THREE.Matrix4[] = [],
    palms: FoliageInstance[] = [];
  for (let d = 10; d < track.length; d += 34) {
    const q = track.at(d),
      yaw = Math.atan2(q.t.x, q.t.z);
    for (const side of [-1, 1]) {
      if (runtime.barrierOpen(d, side)) continue;
      const base = q.p.clone().addScaledVector(q.right, side * (BARRIER_OFFSET + 2.4));
      if (!sceneryClear(ctx, base.x, base.z, BARRIER_OFFSET + 1)) continue;
      base.y = ctx.ground(base.x, base.z);
      m.position.copy(base);
      m.rotation.set(0, yaw, 0);
      m.scale.set(1, 1, 1);
      m.updateMatrix();
      poles.push(m.matrix.clone());
      // Arm reaches over the kerb toward the road centre.
      const head = q.p.clone().addScaledVector(q.right, side * (BARRIER_OFFSET + 0.5));
      m.position.set(head.x, base.y + 8.6, head.z);
      m.updateMatrix();
      heads.push(m.matrix.clone());
      const palm = q.p
        .clone()
        .addScaledVector(q.right, side * (BARRIER_OFFSET + 4.2))
        .add(q.t.clone().multiplyScalar(17));
      if (sceneryClear(ctx, palm.x, palm.z, BARRIER_OFFSET + 2))
        palms.push({
          sprite: (['palmA', 'palmB', 'palmC', 'palmD'] as const)[Math.floor(random() * 4)],
          position: palm.setY(ctx.ground(palm.x, palm.z) - 0.1),
          height: 11 + random() * 5,
          tint: 0xd8e8c0,
        });
    }
  }
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x2c3035,
    metalness: 0.8,
    roughness: 0.4,
  });
  const pole = new THREE.CylinderGeometry(0.11, 0.16, 8.8, 8).translate(0, 4.4, 0);
  const arm = new THREE.BoxGeometry(0.12, 0.12, 1).translate(0, 0, 0);
  const poleMesh = new THREE.InstancedMesh(pole, poleMat, poles.length);
  poles.forEach((p, i) => poleMesh.setMatrixAt(i, p));
  poleMesh.castShadow = true;
  poleMesh.computeBoundingSphere();
  scene.add(poleMesh);
  void arm;
  const headMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.5, 0.18, 3.8),
    new THREE.MeshStandardMaterial({ color: 0x1b1d20, emissive: 0xffc27a, emissiveIntensity: 2.2 }),
    heads.length,
  );
  heads.forEach((h, i) => {
    // Lamp heads are long boxes spanning pole to overhang.
    const mm = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    headMesh.setMatrixAt(i, h.clone().multiply(mm));
  });
  headMesh.computeBoundingSphere();
  headMesh.layers.enable(1);
  scene.add(headMesh);
  const trees = createFoliage(scene, palms);
  // Zebra crossings at a few junction approaches.
  const stripes: THREE.Matrix4[] = [];
  for (const d of [470, 1105, 1590, 2330, 3210]) {
    const q = track.at(d),
      yaw = Math.atan2(q.t.x, q.t.z);
    for (let x = -ROAD_HALF + 1.5; x < ROAD_HALF - 1; x += 1.6) {
      const p = q.p.clone().addScaledVector(q.right, x);
      m.position.set(p.x, p.y + 0.016, p.z);
      m.rotation.set(0, yaw, 0);
      m.scale.set(0.75, 0.02, 4.2);
      m.updateMatrix();
      stripes.push(m.matrix.clone());
    }
  }
  const zebra = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.7 }),
    stripes.length,
  );
  stripes.forEach((s, i) => zebra.setMatrixAt(i, s));
  zebra.receiveShadow = true;
  zebra.computeBoundingSphere();
  scene.add(zebra);
  return {
    update(elapsed: number) {
      trees.update(elapsed);
    },
  };
}
