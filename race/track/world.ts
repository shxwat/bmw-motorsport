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
import { createSponsorBoards, createTyreWalls, armcoGeometry, kerbGeometry } from './trackside.ts';
import {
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
export function sky(scene: THREE.Scene) {
  const geo = new THREE.SphereGeometry(2600, 40, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { sun: { value: SUN_OFFSET.clone().normalize() } },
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
export function createWorld(track: Track) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x9aa6ad, 0.00036);
  const skyDome = sky(scene);
  scene.add(new THREE.HemisphereLight(0xb9d4ee, 0x333b48, 0.45));
  const sun = new THREE.DirectionalLight(0xffcb98, 3.2);
  sun.position.copy(SUN_OFFSET);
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
  createStuntFeatures(scene, track);
  // Photographed track asphalt in 4 m tiles; a low-frequency world tint breaks up repetition.
  const asphalt = surfaceMaterial('asphalt_track', {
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
 diffuseColor.rgb*=.92+patchy*.08;`,
      );
  };
  asphalt.customProgramCacheKey = () => 'track-asphalt-v2';
  ribbon(-ROAD_HALF, ROAD_HALF, asphalt);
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
  ribbon(-ROAD_HALF, ROAD_HALF, deposits, 0.005);
  const shoulder = surfaceMaterial('sparse_grass', {
    repeat: [4, 10],
    color: new THREE.Color(0.75, 1.85, 3.2),
    metalness: 0,
  });
  ribbon(-SHOULDER_EDGE, -ROAD_HALF, shoulder, -0.012);
  ribbon(ROAD_HALF, SHOULDER_EDGE, shoulder, -0.012);
  const escape = surfaceMaterial('asphalt_track', {
    repeat: [8, 10],
    color: new THREE.Color(3.9, 4.2, 4.5),
    metalness: 0,
  });
  ribbon(-ESCAPE_EDGE, -SHOULDER_EDGE, escape, -0.018);
  ribbon(SHOULDER_EDGE, ESCAPE_EDGE, escape, -0.018);
  const gravel = surfaceMaterial('gravel_floor_02', {
    repeat: [12, 14],
    color: 0xd9cdb0,
    metalness: 0,
  });
  ribbon(-GRAVEL_EDGE, -ESCAPE_EDGE, gravel, -0.07);
  ribbon(ESCAPE_EDGE, GRAVEL_EDGE, gravel, -0.07);
  const white = new THREE.MeshStandardMaterial({ color: 0xd3d4c9, roughness: 0.9 });
  ribbon(-ROAD_HALF + 0.5, -ROAD_HALF + 0.65, white, 0.018);
  ribbon(ROAD_HALF - 0.65, ROAD_HALF - 0.5, white, 0.018);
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
          .addScaledVector(q.right, side * (ROAD_HALF - 0.2))
          .add(new THREE.Vector3(0, 0.004, 0)),
        yaw: yaw + (side < 0 ? Math.PI : 0),
        pitch: -side * Math.atan2(q.t.y, Math.hypot(q.t.x, q.t.z)),
        color: Math.floor(d / 3) % 2 ? 0xe4e4dc : 0xb1271d,
      });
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
    new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.02 }),
    curbs,
  );
  const galvanised = new THREE.MeshStandardMaterial({
    color: 0xc3c9cc,
    metalness: 0.92,
    roughness: 0.34,
  });
  instances(armcoGeometry(), galvanised, rails).castShadow = true;
  instances(
    new THREE.BoxGeometry(0.11, 1.15, 0.16).translate(0, 0.17, 0),
    new THREE.MeshStandardMaterial({ color: 0x737b7e, metalness: 0.85, roughness: 0.5 }),
    posts,
  );
  createTyreWalls(track, scene);

  // Terrain blends into the road shoulder, avoiding intersections with the driveable surface.
  const ground = terrainGeometry(track),
    colors: number[] = [];
  for (let i = 0; i < ground.attributes.position.count; i++) {
    const x = ground.attributes.position.getX(i),
      z = ground.attributes.position.getZ(i);
    // Mown infield green drifting toward dry summer patches over tens of metres.
    const dry =
      0.5 + 0.5 * Math.sin(x * 0.013 + Math.sin(z * 0.009) * 2.1) * Math.cos(z * 0.017 - x * 0.004);
    // Linear multipliers on the yellow-brown grass scan: mown green, sun-dried in patches.
    const c = new THREE.Color(0.72, 1.8, 3.1)
      .lerp(new THREE.Color(1.15, 1.45, 1.9), dry * 0.6)
      .multiplyScalar(0.92 + Math.sin(x * 0.11) * Math.cos(z * 0.09) * 0.05);
    colors.push(c.r, c.g, c.b);
  }
  ground.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const grassMaterial = surfaceMaterial('sparse_grass', {
    repeat: [460, 460],
    metalness: 0,
  });
  grassMaterial.vertexColors = true;
  const terrain = new THREE.Mesh(ground, grassMaterial);
  const gap = track.at((STUNT_GAP.start + STUNT_GAP.end) / 2);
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
 #endif`,
      );
  };
  terrain.material.customProgramCacheKey = () => 'underpass-terrain-cut-v2';
  terrain.receiveShadow = true;
  scene.add(terrain);
  // A continuous ridged massif: layered frequencies make irregular rock faces and summits.
  const massif = new THREE.PlaneGeometry(4800, 4800, 144, 144);
  massif.rotateX(-Math.PI / 2);
  const mp = massif.attributes.position;
  const mc: number[] = [];
  const ridge = (x: number, z: number) =>
    Math.abs(Math.sin(x * 0.0037 + Math.cos(z * 0.0023) * 1.3) * Math.cos(z * 0.0031 - x * 0.001));
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i),
      z = mp.getZ(i),
      r = Math.hypot(x - 60, z);
    const fade = THREE.MathUtils.smoothstep(r, 850, 1500);
    const detail =
      Math.sin(x * 0.021 + z * 0.008) * Math.cos(z * 0.018) * 24 +
      Math.sin(x * 0.063 - z * 0.04) * 9;
    const height = -60 + fade * (80 + ridge(x, z) * 160 + detail * 0.3);
    mp.setY(i, height);
    const c = new THREE.Color();
    if (height > 580) c.set(0x9da9a7);
    else if (height > 320) c.set(0x64736e);
    else c.set(0x3e5246);
    c.multiplyScalar(0.86 + random() * 0.2);
    mc.push(c.r, c.g, c.b);
  }
  massif.setAttribute('color', new THREE.Float32BufferAttribute(mc, 3));
  massif.computeVertexNormals();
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
  scene.add(mountains);
  // Photographic alpha foliage with GPU cylindrical billboarding, one draw call.
  const trees: { p: THREE.Vector3; yaw: number; scale: THREE.Vector3; color: number }[] = [];
  for (let i = 0; i < 1050; i++) {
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
  instances(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), treeMaterial, trees);
  createArcadeScenery(track, scene);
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
  for (let d = 0; d < track.length; d += 8) {
    const q = track.at(d);
    for (const side of [-1, 1]) {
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
  createSponsorBoards(track, scene);
  const venue = createVenue(track, scene);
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
    sunOffset: SUN_OFFSET,
    update,
    setGuide: (visible: boolean) => {
      guide.visible = visible;
    },
    setLights: venue.setLights,
    spectators: venue.spectators,
  };
}
