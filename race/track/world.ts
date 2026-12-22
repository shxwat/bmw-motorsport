import * as THREE from 'three';
import { terrainGeometry } from './terrain.ts';
import { asphaltMaps } from './asphalt-maps.ts';
import { STUNT_GAP } from './stunt-layout.ts';
import { createStuntFeatures } from './ramps.ts';
import { roadRibbon } from './ribbon.ts';
import { createVenue } from './venue.ts';
import { createArcadeScenery } from './scenery.ts';
import { surfaceTexture, rubberTexture } from './textures.ts';
import { surfaceMaterial } from './pbr.ts';
import {
  createSponsorBoards,
  createTyreWalls,
  armcoGeometry,
  kerbGeometry,
  jerseyGeometry,
} from './trackside.ts';
import { CIRCUITS } from './circuits.ts';
import { shortcutRibbon, type CircuitRuntime, createCircuitRuntime } from './runtime.ts';
import { createZoneVisuals } from './zones.ts';
import { groundHeight, type TerrainOptions } from './terrain.ts';
import { buildJungle, type ThemeContext } from './themes/jungle.ts';
import { buildPass } from './themes/pass.ts';
import { buildCity } from './themes/city.ts';
import {
  PASS_HALF,
  ROAD_HALF,
  SHOULDER_EDGE,
  BARRIER_OFFSET,
  ESCAPE_EDGE,
  GRAVEL_EDGE,
  type Track,
} from './path.ts';
export { makeTrack, ROAD_HALF, type RoadPoint, type Track } from './path.ts';
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export const SUN_OFFSET = new THREE.Vector3(-180, 65, -125);
export function sky(scene: THREE.Scene, sunOffset = SUN_OFFSET) {
  const geo = new THREE.SphereGeometry(2600, 40, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { sun: { value: sunOffset.clone().normalize() } },
    vertexShader: `varying vec3 vPos;void main(){vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
 varying vec3 vPos;uniform vec3 sun;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
 void main(){vec3 d=normalize(vPos);float h=max(0.,d.y),s=max(0.,dot(d,sun));
 vec3 col=mix(vec3(.78,.71,.60),vec3(.18,.34,.53),pow(h,.38));
 col+=vec3(1.,.55,.22)*pow(s,12.)*.28;
 vec2 p=d.xz/max(.15,d.y+.12)*2.8;float n=noise(p)*.55+noise(p*2.1)*.28+noise(p*4.2)*.17;
 float clouds=smoothstep(.49,.73,n)*smoothstep(.01,.16,h)*(1.-smoothstep(.55,.95,h));
 col=mix(col,vec3(.80,.78,.72)+pow(s,10.)*vec3(.4,.24,.1),clouds*.5);
 col+=vec3(5.,3.4,1.9)*smoothstep(.99965,.9999,s);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const dome = new THREE.Mesh(geo, mat);
  scene.add(dome);
  return dome;
}
export function createWorld(
  track: Track,
  runtime: CircuitRuntime = createCircuitRuntime(CIRCUITS[0], track),
) {
  const circuit = runtime.def,
    theme = circuit.theme,
    pass = theme === 'pass';
  const sunOffset = new THREE.Vector3(...circuit.sky.sun).setLength(SUN_OFFSET.length());
  const scene = new THREE.Scene();
  const edge = pass ? PASS_HALF : ROAD_HALF;
  scene.fog = new THREE.FogExp2(circuit.sky.fog, circuit.sky.fogDensity);
  const skyDome = sky(scene, sunOffset);
  scene.add(
    new THREE.HemisphereLight(
      theme === 'city' ? 0xc9b8e8 : 0xb9d4ee,
      theme === 'jungle' ? 0x2f3d22 : 0x333b48,
      theme === 'city' ? 0.6 : 0.45,
    ),
  );
  const sun = new THREE.DirectionalLight(circuit.sky.sunColor, circuit.sky.sunIntensity);
  sun.position.copy(sunOffset);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -26;
  sun.shadow.camera.right = 26;
  sun.shadow.camera.top = 26;
  sun.shadow.camera.bottom = -26;
  sun.shadow.camera.near = 120;
  sun.shadow.camera.far = 340;
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.012;
  scene.add(sun, sun.target);
  const random = seeded(9142);
  // A sampled continuous road surface is also the height source for cars and terrain.
  function ribbon(inner: number, outer: number, material: THREE.Material, height = 0) {
    const g = roadRibbon(track, inner, outer, height);
    const m = new THREE.Mesh(g, material);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }
  const gorge = pass ? undefined : createStuntFeatures(scene, track, theme);
  // Photographed asphalt in metre-scaled tiles; a low-frequency world tint breaks up repetition.
  const asphalt =
    theme === 'jungle'
      ? surfaceMaterial('asphalt_02', {
          repeat: [(ROAD_HALF * 2) / 4, 8],
          color: new THREE.Color(0.95, 0.97, 0.95),
          normalScale: 1.2,
          metalness: 0,
        })
      : theme === 'city'
        ? surfaceMaterial('aerial_asphalt_01', {
            repeat: [(ROAD_HALF * 2) / 5, 6.4],
            color: new THREE.Color(0.92, 0.86, 0.8),
            normalScale: 1,
            metalness: 0,
          })
        : surfaceMaterial('asphalt_track', {
            repeat: [(ROAD_HALF * 2) / 2.5, 12.8],
            // The scan is fresh black tar (~0.015 albedo); weathered track asphalt sits near 0.09.
            color: new THREE.Color(4.5, 4.9, 5.2),
            normalScale: 1.3,
            metalness: 0,
          });
  asphalt.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoadWorld;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvRoadWorld=(modelMatrix*vec4(transformed,1.)).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoadWorld;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
 float patchy=sin(vRoadWorld.x*.043+sin(vRoadWorld.z*.031)*2.)*sin(vRoadWorld.z*.037+vRoadWorld.x*.011);
 diffuseColor.rgb*=.86+patchy*.12;`,
      );
    if (pass) {
      // Store a wetness mask in the opaque HDR target for the reflection pass.
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float pool=texture2D(roughnessMap,vRoughnessMapUv*.096).g;
          float grit=texture2D(map,vMapUv*vec2(.9,.34)).r;
          float streak=texture2D(map,vMapUv*vec2(.31,.043)).g;
          float wet=smoothstep(-.09,.34, .18*patchy+1.85*(pool-.77)+3.8*(grit-.018)+4.*(streak-.018));
          roughnessFactor=mix(.56,.22,wet);
          diffuseColor.rgb*=1.-.26*wet;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          gl_FragColor.a=.76-.43*wet;`,
        );
    }
  };
  if (pass) {
    asphalt.normalScale.setScalar(0.87);
    asphalt.color.setRGB(2.2, 2.42, 2.64);
    asphalt.envMapIntensity = 0.34;
  }
  asphalt.roughness = pass ? 0.34 : theme === 'city' ? 0.54 : theme === 'jungle' ? 0.72 : 0.81;
  asphalt.customProgramCacheKey = () => `track-asphalt-v2-${theme}`;
  ribbon(-edge, edge, asphalt);
  // The procedural maps remain the fallback grain under the photographed set.
  void asphaltMaps;
  const deposits = new THREE.MeshStandardMaterial({
    map: rubberTexture(),
    transparent: true,
    depthWrite: false,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  if (pass) deposits.opacity = 0.48;
  ribbon(-edge, edge, deposits, 0.005);
  const shoulder = pass
    ? surfaceMaterial('gravel_floor_02', { repeat: [6, 12], metalness: 0, color: 0x645e58 })
    : theme === 'jungle'
      ? surfaceMaterial('forrest_ground_01', { repeat: [4, 10], metalness: 0, color: 0xb8c79a })
      : theme === 'city'
        ? surfaceMaterial('dirty_concrete', { repeat: [4, 10], metalness: 0, color: 0x9c9c98 })
        : surfaceMaterial('sparse_grass', {
            repeat: [4, 10],
            color: new THREE.Color(0.75, 1.85, 3.2),
            metalness: 0,
          });
  shoulder.aoMapIntensity = 0.35;
  ribbon(-SHOULDER_EDGE, -edge, shoulder, -0.012);
  ribbon(edge, SHOULDER_EDGE, shoulder, -0.012);
  const escape =
    theme === 'jungle'
      ? surfaceMaterial('red_dirt_mud_01', { repeat: [8, 10], metalness: 0, color: 0xc8b09a })
      : theme === 'city'
        ? surfaceMaterial('concrete_pavement_02', { repeat: [6, 8], metalness: 0 })
        : surfaceMaterial('asphalt_track', {
            repeat: [8, 10],
            color: new THREE.Color(3.9, 4.2, 4.5),
            metalness: 0,
          });
  ribbon(-ESCAPE_EDGE, -SHOULDER_EDGE, escape, -0.018);
  ribbon(SHOULDER_EDGE, ESCAPE_EDGE, escape, -0.018);
  const gravel =
    theme === 'jungle'
      ? surfaceMaterial('forrest_ground_01', { repeat: [10, 14], metalness: 0, color: 0xa9bc8a })
      : theme === 'city'
        ? surfaceMaterial('concrete_pavement_02', { repeat: [8, 14], metalness: 0 })
        : surfaceMaterial('gravel_floor_02', {
            repeat: [12, 14],
            color: 0xd9cdb0,
            metalness: 0,
          });
  gravel.aoMapIntensity = 0.4;
  ribbon(-GRAVEL_EDGE, -ESCAPE_EDGE, gravel, -0.07);
  ribbon(ESCAPE_EDGE, GRAVEL_EDGE, gravel, -0.07);
  const white = new THREE.MeshStandardMaterial({ color: 0xd3d4c9, roughness: 0.9 });
  ribbon(-edge + 0.5, -edge + 0.65, white, 0.018);
  ribbon(edge - 0.65, edge - 0.5, white, 0.018);
  // Curbs, dashed centre-line, rails and their supports each use one draw call.
  function instances(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    transforms: {
      p: THREE.Vector3;
      yaw: number;
      pitch?: number;
      scale?: THREE.Vector3;
      color?: number;
    }[],
  ) {
    const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
    const d = new THREE.Object3D();
    transforms.forEach((v, i) => {
      d.position.copy(v.p);
      d.rotation.set(v.pitch || 0, v.yaw, 0, 'YXZ');
      d.scale.copy(v.scale || new THREE.Vector3(1, 1, 1));
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      if (v.color !== undefined) mesh.setColorAt(i, new THREE.Color(v.color));
    });
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  const curbs: { p: THREE.Vector3; yaw: number; pitch?: number; color: number }[] = [],
    rails: { p: THREE.Vector3; yaw: number; pitch?: number }[] = [],
    posts: { p: THREE.Vector3; yaw: number; pitch?: number }[] = [];
  for (let d = 0; d < track.length; d += 3) {
    const q = track.at(d),
      yaw = Math.atan2(q.t.x, q.t.z);
    [-1, 1].forEach((side) => {
      // Turn the profile around on the left so its raised lip always faces the run-off.
      curbs.push({
        p: q.p
          .clone()
          .addScaledVector(q.right, side * (edge - 0.04))
          .add(new THREE.Vector3(0, 0.004, 0)),
        yaw: yaw + (side < 0 ? Math.PI : 0),
        pitch: -side * Math.atan2(q.t.y, Math.hypot(q.t.x, q.t.z)),
        color:
          theme === 'city'
            ? 0x9a9a96
            : Math.floor(d / 3) % 2
              ? 0xe4e4dc
              : theme === 'jungle'
                ? 0xd8a21c
                : 0xb1271d,
      });
      if (runtime.barrierOpen(d, side) || runtime.barrierOpen(d + 3, side)) return;
      // Double W-beam: two galvanised rails, faces toward the circuit.
      for (const h of [0.55, 0.98])
        rails.push({
          p: q.p
            .clone()
            .addScaledVector(q.right, side * BARRIER_OFFSET)
            .add(new THREE.Vector3(0, h, 0)),
          yaw: yaw + (side > 0 ? Math.PI : 0),
          pitch: side * Math.atan2(q.t.y, Math.hypot(q.t.x, q.t.z)),
        });
      if (Math.floor(d / 3) % 2 === 0)
        posts.push({
          p: q.p
            .clone()
            .addScaledVector(q.right, side * BARRIER_OFFSET)
            .add(new THREE.Vector3(0, 0.4, 0)),
          yaw,
        });
    });
  }
  instances(
    kerbGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.02, side: THREE.DoubleSide }),
    curbs,
  );
  const galvanised = new THREE.MeshStandardMaterial({
    color: 0xc3c9cc,
    metalness: 0.92,
    roughness: 0.34,
  });
  if (theme === 'city') {
    // Street circuit: concrete jersey barriers, one per rail position at kerb height.
    const jerseys = rails
      .filter((_, i) => i % 2 === 0)
      .map((r) => ({ ...r, p: r.p.clone().setY(r.p.y - 0.55) }));
    instances(
      jerseyGeometry(),
      surfaceMaterial('dirty_concrete', { worldTile: 2.5, metalness: 0, color: 0xe0ddd5 }),
      jerseys,
    ).castShadow = true;
  } else {
    instances(armcoGeometry(), galvanised, rails).castShadow = true;
    instances(
      new THREE.BoxGeometry(0.11, 1.15, 0.16).translate(0, 0.17, 0),
      new THREE.MeshStandardMaterial({ color: 0x737b7e, metalness: 0.85, roughness: 0.5 }),
      posts,
    );
    if (!pass) createTyreWalls(track, scene, runtime);
  }

  // Terrain blends into the road shoulder, avoiding intersections with the driveable surface.
  const terrainOptions: TerrainOptions = {
    relief: pass ? 'pass' : theme === 'jungle' ? 'jungle' : theme === 'city' ? 'flat' : 'hills',
    segments: pass ? 240 : theme === 'alpine' ? 128 : 200,
    ...(runtime.shortcuts.length
      ? {
          carve: runtime.shortcutGround,
          carveWidth: Math.max(...runtime.shortcuts.map((p) => p.spec.width)),
        }
      : {}),
  };
  const ground = terrainGeometry(track, terrainOptions),
    colors: number[] = [];
  for (let i = 0; i < ground.attributes.position.count; i++) {
    const x = ground.attributes.position.getX(i),
      z = ground.attributes.position.getZ(i);
    // Mown infield green drifting toward dry summer patches over tens of metres.
    const dry =
      0.5 + 0.5 * Math.sin(x * 0.013 + Math.sin(z * 0.009) * 2.1) * Math.cos(z * 0.017 - x * 0.004);
    // Linear multipliers on the yellow-brown grass scan: mown green, sun-dried in patches.
    const c =
      theme === 'city'
        ? new THREE.Color(1, 1, 1).multiplyScalar(0.85 + dry * 0.2)
        : theme === 'jungle'
          ? // Forest floor scan pushed toward wet, deep rainforest green with darker hollows.
            new THREE.Color(0.55, 0.95, 0.5).lerp(new THREE.Color(0.8, 0.75, 0.5), dry * 0.45)
          : new THREE.Color(0.72, 1.8, 3.1).lerp(new THREE.Color(1.15, 1.45, 1.9), dry * 0.6);
    c.multiplyScalar(0.92 + Math.sin(x * 0.11) * Math.cos(z * 0.09) * 0.05);
    colors.push(c.r, c.g, c.b);
  }
  ground.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const grassMaterial = surfaceMaterial(
    theme === 'jungle'
      ? 'forrest_ground_01'
      : theme === 'city'
        ? 'concrete_pavement_02'
        : 'sparse_grass',
    { repeat: theme === 'city' ? [600, 600] : [460, 460], metalness: 0 },
  );
  grassMaterial.aoMapIntensity = 0.4;
  grassMaterial.vertexColors = true;
  const terrain = new THREE.Mesh(ground, grassMaterial);
  const hasGap = STUNT_GAP.end > STUNT_GAP.start,
    gap = hasGap
      ? track.at((STUNT_GAP.start + STUNT_GAP.end) / 2)
      : {
          p: new THREE.Vector3(1e7, 0, 1e7),
          right: new THREE.Vector3(1, 0, 0),
          t: new THREE.Vector3(0, 0, 1),
        };
  terrain.material.onBeforeCompile = (shader) => {
    shader.uniforms.gapCenter = { value: gap.p };
    shader.uniforms.gapRight = { value: gap.right };
    shader.uniforms.gapForward = { value: gap.t };
    shader.vertexShader = 'varying vec3 vGapWorld;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvGapWorld=(modelMatrix*vec4(transformed,1.)).xyz;',
    );
    shader.fragmentShader =
      'varying vec3 vGapWorld; uniform vec3 gapCenter;uniform vec3 gapRight;uniform vec3 gapForward;\n' +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nvec3 gd=vGapWorld-gapCenter;if(abs(dot(gd,gapRight))<20. && abs(dot(gd,gapForward))<14.1)discard;',
      )
      // Two incommensurate scales of the same grass hide the tile grid at distance.
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
 vec4 grassNear=texture2D(map,vMapUv),grassFar=texture2D(map,vMapUv*.173+vec2(.31,.67));
 diffuseColor*=mix(grassNear,grassFar,.45);
 ${
   pass
     ? `
 float stain=texture2D(map,vMapUv*.035).r;
 float shelf=smoothstep(12.,75.,vGapWorld.y+122.*grassFar.g+155.*stain+13.*sin(vGapWorld.z*.08));
 diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.72,.48,.57),vec3(.53,.6,.67)*(.65+1.4*grassNear.g),shelf);`
     : ''
 }
 #endif`,
      );
  };
  terrain.material.customProgramCacheKey = () => 'underpass-terrain-cut-v2';
  terrain.receiveShadow = true;
  scene.add(terrain);
  // A continuous ridged massif: layered frequencies make irregular rock faces and summits.
  const jungleHills = theme === 'jungle';
  const massif = new THREE.PlaneGeometry(4800, 4800, 144, 144);
  massif.rotateX(-Math.PI / 2);
  const mp = massif.attributes.position;
  const mc: number[] = [];
  const ridge = (x: number, z: number) =>
    Math.abs(Math.sin(x * 0.0037 + Math.cos(z * 0.0023) * 1.3) * Math.cos(z * 0.0031 - x * 0.001));
  const massifHeight = (x: number, z: number) => {
    const r = Math.hypot(x - 60, z);
    const fade = jungleHills
      ? THREE.MathUtils.smoothstep(r, 620, 1150)
      : THREE.MathUtils.smoothstep(r, 850, 1500);
    const detail =
      Math.sin(x * 0.021 + z * 0.008) * Math.cos(z * 0.018) * 24 +
      Math.sin(x * 0.063 - z * 0.04) * 9;
    // Jungle karst: steep, crinkled limestone towers rather than smooth alpine ridges.
    const crinkle = jungleHills
      ? Math.abs(Math.sin(x * 0.011 + Math.sin(z * 0.007) * 2)) * 90 +
        Math.sin(x * 0.047 + z * 0.031) * Math.cos(z * 0.052) * 22
      : 0;
    return jungleHills
      ? -60 + fade * (110 + ridge(x, z) * 300 + detail * 0.9 + crinkle)
      : -60 + fade * (80 + ridge(x, z) * 160 + detail * 0.3);
  };
  if (!pass && theme !== 'city') {
    for (let i = 0; i < mp.count; i++) {
      const x = mp.getX(i),
        z = mp.getZ(i);
      const height = massifHeight(x, z);
      mp.setY(i, height);
      const c = new THREE.Color();
      if (jungleHills) c.set(height > 380 ? 0x50624a : 0x2c4a26);
      else if (height > 580) c.set(0x9da9a7);
      else if (height > 320) c.set(0x64736e);
      else c.set(0x3e5246);
      c.multiplyScalar(0.86 + random() * 0.2);
      mc.push(c.r, c.g, c.b);
    }
    massif.setAttribute('color', new THREE.Float32BufferAttribute(mc, 3));
    massif.computeVertexNormals();
    if (jungleHills) {
      // Bare wet rock on steep faces, rainforest canopy colour where trees can hold on.
      const normals = massif.attributes.normal,
        colorsAttr = massif.attributes.color;
      for (let i = 0; i < mp.count; i++) {
        const steep = THREE.MathUtils.smoothstep(normals.getY(i), 0.62, 0.84);
        const c = new THREE.Color(0x4e5548)
          .lerp(new THREE.Color(0x1f3d1a), steep)
          .multiplyScalar(0.8 + random() * 0.35);
        colorsAttr.setXYZ(i, c.r, c.g, c.b);
      }
    }
    const rock = surfaceTexture('rock');
    const mountains = new THREE.Mesh(
      massif,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: rock,
        bumpMap: rock,
        bumpScale: 1.8,
        roughness: 1,
      }),
    );
    // A street circuit has a skyline instead of a mountain range.
    scene.add(mountains);
  }
  // Photographic alpha foliage with GPU cylindrical billboarding, one draw call.
  const trees: { p: THREE.Vector3; yaw: number; scale: THREE.Vector3; color: number }[] = [];
  for (let i = 0; i < (theme === 'alpine' ? 1050 : 0); i++) {
    const x = -650 + random() * 1600,
      z = -740 + random() * 1600,
      q = track.nearest(x, z);
    if (q.error < 36 || (x > -70 && x < 75 && z > -265 && z < 140)) continue;
    const base = -2 + Math.sin(x * 0.004) * 4 + Math.cos(z * 0.005) * 3,
      y = THREE.MathUtils.lerp(q.p.y - 0.55, base, THREE.MathUtils.smoothstep(q.error, 20, 100)),
      size = 9 + random() * 10;
    trees.push({
      p: new THREE.Vector3(x, y, z),
      yaw: 0,
      scale: new THREE.Vector3(size * 0.94, size, size * 0.94),
      color: new THREE.Color()
        .setHSL(0.17 + random() * 0.08, 0.03 + random() * 0.06, 0.72 + random() * 0.18)
        .getHex(),
    });
  }
  const treeMap = new THREE.TextureLoader().load('/textures/stone-pine.png');
  treeMap.colorSpace = THREE.SRGBColorSpace;
  treeMap.anisotropy = 8;
  const treeMaterial = new THREE.MeshBasicMaterial({
    map: treeMap,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    color: 0xc9cbbd,
  });
  treeMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
 vec3 treeRight=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));transformed.x=position.x*treeRight.x;transformed.z=position.x*treeRight.z;`,
    );
  };
  treeMaterial.customProgramCacheKey = () => 'pine-billboard-v1';
  if (trees.length)
    instances(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), treeMaterial, trees);
  if (theme === 'alpine') createArcadeScenery(track, scene);
  // Catch fencing follows the course in one instanced batch, with no per-frame CPU animation.
  const fenceCanvas = document.createElement('canvas');
  fenceCanvas.width = fenceCanvas.height = 64;
  const fc = fenceCanvas.getContext('2d')!;
  fc.strokeStyle = '#9ba7a4';
  fc.lineWidth = 0.8;
  for (let n = -64; n <= 128; n += 16) {
    fc.beginPath();
    fc.moveTo(n, 0);
    fc.lineTo(n + 64, 64);
    fc.moveTo(n, 0);
    fc.lineTo(n - 64, 64);
    fc.stroke();
  }
  const fenceMap = new THREE.CanvasTexture(fenceCanvas);
  fenceMap.wrapS = fenceMap.wrapT = THREE.RepeatWrapping;
  fenceMap.repeat.set(24, 12);
  fenceMap.anisotropy = 8;
  fenceMap.colorSpace = THREE.SRGBColorSpace;
  const fences: { p: THREE.Vector3; yaw: number; pitch?: number }[] = [],
    highPosts: typeof fences = [];
  for (let d = 0; d < (pass ? 0 : track.length); d += 8) {
    const q = track.at(d);
    for (const side of [-1, 1]) {
      if (runtime.barrierOpen(d, side) || runtime.barrierOpen(d + 4, side)) continue;
      fences.push({
        p: q.p
          .clone()
          .addScaledVector(q.right, side * (BARRIER_OFFSET + 0.15))
          .add(new THREE.Vector3(0, 2.1, 0)),
        yaw: Math.atan2(q.t.x, q.t.z) + Math.PI / 2,
      });
      highPosts.push({
        p: q.p
          .clone()
          .addScaledVector(q.right, side * (BARRIER_OFFSET + 0.15))
          .add(new THREE.Vector3(0, 1.8, 0)),
        yaw: 0,
      });
    }
  }
  instances(
    new THREE.PlaneGeometry(8.1, 2.6),
    new THREE.MeshStandardMaterial({
      map: fenceMap,
      color: 0x69767a,
      alphaTest: 0.3,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      roughness: 0.75,
    }),
    fences,
  );
  instances(
    new THREE.BoxGeometry(0.07, 3.6, 0.07),
    new THREE.MeshStandardMaterial({ color: 0x7e8d8e, metalness: 0.6, roughness: 0.6 }),
    highPosts,
  );
  if (!pass) createSponsorBoards(track, scene, theme !== 'city');

  // Venue footprint in world space (grandstand, pit building, apron), kept clear of scenery.
  const startPoint = track.at(0);
  const reserved = (x: number, z: number) => {
    const dx = x - startPoint.p.x,
      dz = z - startPoint.p.z;
    const along = -(dx * startPoint.t.x + dz * startPoint.t.z),
      across = dx * startPoint.right.x + dz * startPoint.right.z;
    return along > -175 && along < 110 && Math.abs(across) < 60;
  };
  const themeContext: ThemeContext = {
    scene,
    track,
    runtime,
    random,
    ground: (x, z) => groundHeight(track, x, z, terrainOptions),
    reserved,
    massif: theme === 'jungle' ? massifHeight : undefined,
  };
  const venue = pass ? buildPass(themeContext) : createVenue(track, scene);
  const themeWorld =
    theme === 'jungle'
      ? buildJungle(themeContext)
      : theme === 'city'
        ? buildCity(themeContext)
        : undefined;
  const water = createZoneVisuals(scene, track, circuit.zones);
  // Shortcut roads: a packed dirt trail or a narrow brick-walled alley, with sloped verges.
  const trail = surfaceMaterial('red_dirt_mud_01', { metalness: 0, color: 0xd2b8a0 }),
    alley = surfaceMaterial('aerial_asphalt_01', { metalness: 0, color: 0x9a9aa0 });
  for (const path of runtime.shortcuts) {
    const half = path.spec.width / 2;
    const mesh = new THREE.Mesh(
      shortcutRibbon(path, -half - 4, half + 4, -0.02, 0.25),
      path.spec.surface === 'dirt' ? trail : alley,
    );
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  if (theme === 'city') {
    // Dashed lane lines: two lanes each way on a 32 m boulevard.
    const dashes: { p: THREE.Vector3; yaw: number; pitch?: number }[] = [];
    for (let d = 0; d < track.length; d += 9)
      for (const lane of [-8, 0, 8]) {
        const q = track.at(d);
        dashes.push({
          p: q.p
            .clone()
            .addScaledVector(q.right, lane)
            .add(new THREE.Vector3(0, 0.017, 0)),
          yaw: Math.atan2(q.t.x, q.t.z),
          pitch: -Math.asin(q.t.y),
        });
      }
    instances(
      new THREE.BoxGeometry(0.16, 0.01, 3.2),
      new THREE.MeshStandardMaterial({ color: 0xe9e9e2, roughness: 0.7 }),
      dashes,
    );
  }
  let elapsed = 0;
  // A small pool ahead of the driver, not thousands of permanent guide meshes.
  const guide = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.34, 1.35).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
    48,
  );
  guide.frustumCulled = false;
  scene.add(guide);
  const gd = new THREE.Object3D();
  let guideTimer = 1;
  function update(distance: number, speed: number, _braking: number, dt: number) {
    elapsed += dt;
    venue.update(elapsed);
    water.update(elapsed);
    gorge?.update(elapsed);
    themeWorld?.update(elapsed);
    guideTimer += dt;
    if (!guide.visible || guideTimer < 0.08) return;
    guideTimer = 0;
    for (let i = 0; i < 48; i++) {
      const d = distance + 9 + i * 3.4,
        q = track.at(d),
        next = track.at(d + 20);
      const curve = q.t.angleTo(next.t) / 20;
      const safe = Math.sqrt(12 / Math.max(0.002, curve));
      gd.position.copy(q.p);
      gd.position.y = track.heightAt(q.p.x, q.p.z, q.index) + 0.04;
      gd.rotation.set(
        -Math.atan2(q.t.y, Math.hypot(q.t.x, q.t.z)),
        Math.atan2(q.t.x, q.t.z),
        0,
        'YXZ',
      );
      gd.updateMatrix();
      guide.setMatrixAt(i, gd.matrix);
      guide.setColorAt(i, new THREE.Color(speed > safe + 3 ? 0xff6338 : 0xb3e95b));
    }
    guide.instanceMatrix.needsUpdate = true;
    if (guide.instanceColor) guide.instanceColor.needsUpdate = true;
  }
  return {
    scene,
    skyDome,
    terrain,
    sun,
    sunOffset,
    circuit,
    update,
    setGuide: (visible: boolean) => {
      guide.visible = visible;
    },
    setLights: venue.setLights,
    spectators: venue.spectators,
  };
}
