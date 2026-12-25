import { alpineForest } from './forest.ts';
import { createDrivingLine } from './driving-line.ts';
import * as THREE from 'three';
import { terrainGeometry } from './terrain.ts';
import { alpineGround, roadFinish } from './mountain-materials.ts';
import { STUNT_GAP } from './stunt-layout.ts';
import { createStuntFeatures } from './ramps.ts';
import { addRoadWear, roadRibbon } from './ribbon.ts';
import { createVenue } from './venue.ts';
import { raceFacilities } from './themes/gp.ts';
import { horizon } from './landscape.ts';
import { crossings } from './bridges.ts';
import { paved } from './sections.ts';
import { surfaceMaterial } from './pbr.ts';
import { createTyreWalls, armcoGeometry, kerbGeometry, jerseyGeometry } from './trackside.ts';
import { CIRCUITS } from './circuits.ts';
import { type CircuitRuntime, createCircuitRuntime } from './runtime.ts';
import { createZoneVisuals } from './zones.ts';
import { groundHeight, type TerrainOptions } from './terrain.ts';
import { type ThemeContext } from './themes/jungle.ts';
import { buildPass } from './themes/pass.ts';
import { buildCity } from './themes/city.ts';
import { ROAD_HALF, SHOULDER_EDGE, ESCAPE_EDGE, GRAVEL_EDGE, type Track } from './path.ts';
export { makeTrack, ROAD_HALF, type RoadPoint, type Track } from './path.ts';
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export const SUN_OFFSET = new THREE.Vector3(-180, 65, -125);
export function createWorld(
  track: Track,
  runtime: CircuitRuntime = createCircuitRuntime(CIRCUITS[0], track),
) {
  const circuit = runtime.def,
    theme = circuit.theme,
    rally = theme === 'rally',
    pass = theme === 'pass' || rally;
  const sunOffset = new THREE.Vector3(...circuit.sky.sun).setLength(SUN_OFFSET.length());
  const scene = new THREE.Scene();
  const barrier = runtime.barrier;
  const edge = runtime.edge;
  horizon(scene, theme);
  scene.fog = new THREE.FogExp2(circuit.sky.fog, circuit.sky.fogDensity);
  scene.add(
    new THREE.HemisphereLight(
      theme === 'city' ? 0xc9b8e8 : 0xb9d4ee,
      0x333b48,
      theme === 'city' ? 0.28 : 0.32,
    ),
  );
  const sun = new THREE.DirectionalLight(circuit.sky.sunColor, circuit.sky.sunIntensity);
  sun.position.copy(sunOffset);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -48;
  sun.shadow.camera.right = 48;
  sun.shadow.camera.top = 48;
  sun.shadow.camera.bottom = -48;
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
  const gorge = circuit.ramps.length ? createStuntFeatures(scene, track, 'alpine') : undefined;
  // Photographed asphalt in metre-scaled tiles; a low-frequency world tint breaks up repetition.
  const asphalt = rally
    ? surfaceMaterial('red_dirt_mud_01', {
        repeat: [5.7, 5.7],
        color: new THREE.Color(0.81, 1.24, 1.84),
        normalScale: 1.12,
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
          color: new THREE.Color(5.8, 5.48, 5.08),
          normalScale: 1.3,
          metalness: 0,
        });
  if (pass && !rally) {
    asphalt.normalScale.setScalar(1.45);
    asphalt.color.setRGB(2.9, 3.05, 3.24);
    asphalt.envMapIntensity = 0.35;
  }
  roadFinish(asphalt, theme, edge);
  asphalt.roughness = rally ? 0.91 : pass ? 0.34 : theme === 'city' ? 0.54 : 0.81;
  if (rally) {
    const pavedMat = surfaceMaterial('asphalt_02', {
      repeat: [7.5, 7.5],
      color: 0x9d9e9d,
      metalness: 0,
    });
    roadFinish(pavedMat, 'sealed', edge);
    const verge = surfaceMaterial('brown_mud_leaves_01', {
      repeat: [6, 6],
      metalness: 0,
      color: 0xb09b7f,
    });
    for (const [a, b, material] of [
      [-edge, edge, asphalt],
      [-barrier - 0.24, -edge, verge],
      [edge, barrier + 0.24, verge],
    ] as const) {
      const geometry = roadRibbon(track, a, b);
      addRoadWear(geometry, track);
      const stride = geometry.index!.count / track.samples.length;
      let first = 0;
      for (let i = 1; i <= track.samples.length; i++) {
        const sealed = paved(track.samples[first].distance);
        if (i === track.samples.length || sealed !== paved(track.samples[i].distance)) {
          geometry.addGroup(first * stride, (i - first) * stride, sealed ? 1 : 0);
          first = i;
        }
      }
      const deck = new THREE.Mesh(geometry, [material, pavedMat]);
      deck.receiveShadow = true;
      scene.add(deck);
    }
    crossings(scene, track, barrier);
  } else addRoadWear(ribbon(-edge, edge, asphalt).geometry, track);
  if (!rally) {
    const shoulder =
      theme === 'pass'
        ? surfaceMaterial('gravel_floor_02', { repeat: [6, 8], color: 0x666870, metalness: 0 })
        : theme === 'city'
          ? surfaceMaterial('dirty_concrete', { repeat: [10, 10], color: 0xaaa89e, metalness: 0 })
          : surfaceMaterial('sparse_grass', {
              repeat: [6, 6],
              color: new THREE.Color(0.33, 1.72, 1.46),
              metalness: 0,
            });
    for (const side of [-1, 1]) {
      const strip = (a: number, b: number, mat: THREE.Material, h: number) =>
        ribbon(side > 0 ? a : -b, side > 0 ? b : -a, mat, h);
      if (theme === 'alpine') {
        if (edge < ROAD_HALF) strip(edge, ROAD_HALF, shoulder, 0);
        const trap = surfaceMaterial('gravel_floor_02', {
          repeat: [8, 8],
          metalness: 0,
          color: 0xcac0ad,
        });
        strip(ROAD_HALF, SHOULDER_EDGE, trap, -0.012);
        strip(SHOULDER_EDGE, ESCAPE_EDGE, trap, -0.018);
        strip(ESCAPE_EDGE, GRAVEL_EDGE, shoulder, -0.07);
      } else {
        strip(edge, barrier + 0.24, shoulder, 0);
        if (theme === 'city') strip(barrier, barrier + 6, shoulder, 0.11);
      }
    }
  }
  // Contiguous batches let both the camera and the small shadow frustum
  // reject entire stretches of guardrail behind the player.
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
    castShadow = false,
  ) {
    if (transforms.length > 384) {
      for (let i = 0; i < transforms.length; i += 384)
        instances(geometry, material, transforms.slice(i, i + 384), castShadow);
      return;
    }
    const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
    mesh.castShadow = castShadow;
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
  }
  const curbs: { p: THREE.Vector3; yaw: number; pitch?: number; color: number }[] = [],
    rails: { p: THREE.Vector3; yaw: number; pitch?: number; scale: THREE.Vector3 }[] = [],
    posts: { p: THREE.Vector3; yaw: number; pitch?: number }[] = [];
  for (let d = 0; d < track.length; d += 3) {
    const q = track.at(d),
      yaw = Math.atan2(q.t.x, q.t.z);
    [-1, 1].forEach((side) => {
      // Turn the profile around on the left so its raised lip always faces the run-off.
      if (theme === 'alpine' && track.tangentAngle(d - 14, d + 14) > 0.095)
        curbs.push({
          p: q.p
            .clone()
            .addScaledVector(q.right, side * (edge - 0.04))
            .add(new THREE.Vector3(0, 0.004, 0)),
          yaw: yaw + (side < 0 ? Math.PI : 0),
          pitch: -side * Math.atan2(q.t.y, Math.hypot(q.t.x, q.t.z)),
          color: Math.floor(d / 3) % 2 ? 0xd9d6cc : 0x982522,
        });
      if (runtime.barrierOpen(d, side) || runtime.barrierOpen(d + 3, side)) return;
      // Outer rails travel further on hairpins. Fit the beam to the actual
      // endpoints so neighbouring sections meet even on steep switchbacks.
      const next = track.at(Math.min(d + 3, track.length));
      const a = q.p.clone().addScaledVector(q.right, side * barrier);
      const b = next.p.clone().addScaledVector(next.right, side * barrier);
      const delta = b.clone().sub(a);
      const centre = a.lerp(b, 0.5);
      for (const h of [0.55, 0.98])
        rails.push({
          p: centre.clone().setY(centre.y + h),
          yaw: Math.atan2(delta.x, delta.z) + (side > 0 ? Math.PI : 0),
          pitch: side * Math.atan2(delta.y, Math.hypot(delta.x, delta.z)),
          scale: new THREE.Vector3(1, 1, (delta.length() + 0.06) / 3.12),
        });
      if (Math.floor(d / 3) % 2 === 0)
        posts.push({
          p: q.p
            .clone()
            .addScaledVector(q.right, side * barrier)
            .add(new THREE.Vector3(0, 0.4, 0)),
          yaw,
        });
    });
  }
  if (curbs.length) {
    const paint = surfaceMaterial('dirty_concrete', {
      worldTile: 2.8,
      color: new THREE.Color(2.9, 3.03, 3.1),
      normalScale: 0.71,
      metalness: 0,
      roughness: 0.72,
    });
    paint.side = THREE.DoubleSide;
    instances(kerbGeometry(), paint, curbs);
  }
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
      true,
    );
  } else {
    instances(armcoGeometry(), galvanised, rails, true);
    instances(
      new THREE.BoxGeometry(0.11, 1.15, 0.16).translate(0, 0.17, 0),
      new THREE.MeshStandardMaterial({ color: 0x737b7e, metalness: 0.85, roughness: 0.5 }),
      posts,
    );
    if (theme === 'alpine') createTyreWalls(track, scene, runtime);
  }

  // Terrain blends into the road shoulder, avoiding intersections with the driveable surface.
  const terrainOptions: TerrainOptions = {
    relief: pass ? 'pass' : theme === 'city' ? 'flat' : 'hills',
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
        : new THREE.Color(0.28, 1.73, 1.48).lerp(new THREE.Color(0.68, 1.22, 1.25), dry * 0.7);
    c.multiplyScalar(0.92 + Math.sin(x * 0.11) * Math.cos(z * 0.09) * 0.05);
    colors.push(c.r, c.g, c.b);
  }
  ground.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const grassMaterial = pass
    ? alpineGround(rally)
    : surfaceMaterial(theme === 'city' ? 'concrete_pavement_02' : 'sparse_grass', {
        repeat: theme === 'city' ? [600, 600] : [460, 460],
        metalness: 0,
      });
  grassMaterial.aoMapIntensity = 0.4;
  grassMaterial.vertexColors = !pass;
  const terrain = new THREE.Mesh(ground, grassMaterial);
  const hasGap = STUNT_GAP.end > STUNT_GAP.start,
    gap = hasGap
      ? track.at((STUNT_GAP.start + STUNT_GAP.end) / 2)
      : {
          p: new THREE.Vector3(1e7, 0, 1e7),
          right: new THREE.Vector3(1, 0, 0),
          t: new THREE.Vector3(0, 0, 1),
        };
  if (!pass)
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
  if (!pass) terrain.material.customProgramCacheKey = () => 'underpass-terrain-cut-v2';
  terrain.receiveShadow = true;
  scene.add(terrain);
  if (theme === 'alpine') {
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
        if (runtime.barrierOpen(d, side) || runtime.barrierOpen(d + 4, side)) continue;
        fences.push({
          p: q.p
            .clone()
            .addScaledVector(q.right, side * (barrier + 0.15))
            .add(new THREE.Vector3(0, 2.1, 0)),
          yaw: Math.atan2(q.t.x, q.t.z) + Math.PI / 2,
        });
        highPosts.push({
          p: q.p
            .clone()
            .addScaledVector(q.right, side * (barrier + 0.15))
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
  }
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
  };
  if (theme === 'alpine') {
    alpineForest(themeContext);
    raceFacilities(themeContext);
  }
  const venue = pass
    ? buildPass(themeContext)
    : theme === 'city'
      ? buildCity(themeContext)
      : createVenue(track, scene);
  const water = circuit.zones.length ? createZoneVisuals(scene, track, circuit.zones) : undefined;
  let elapsed = 0;
  const guide = createDrivingLine(scene, track, theme === 'pass');
  function update(distance: number, speed: number, grip: number, dt: number) {
    elapsed += dt;
    venue.update(elapsed);
    water?.update(elapsed);
    gorge?.update(elapsed);
    guide.update(distance, speed, grip);
  }
  return {
    scene,
    terrain,
    sun,
    sunOffset,
    circuit,
    update,
    setGuide: guide.setVisible,
    setLights: venue.setLights,
    spectators: venue.spectators,
  };
}
