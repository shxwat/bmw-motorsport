import * as THREE from 'three';
import type { Track } from './path.ts';
import type { SurfaceZone } from './circuits.ts';
import { surfaceMaterial } from './pbr.ts';
/** A road-aligned patch between two distances and two lateral offsets, UVs in metres. */
export function roadPatch(
  track: Track,
  start: number,
  end: number,
  inner: number,
  outer: number,
  height: number,
  step = 2,
  followRuts = track.offroad,
) {
  const positions: number[] = [],
    uv: number[] = [],
    unit: number[] = [],
    indices: number[] = [];
  const rows = Math.max(2, Math.ceil((end - start) / step));

  const across = [
    inner,
    ...(followRuts ? track.lanes.filter((r) => r > inner && r < outer) : []),
    outer,
  ];
  for (let i = 0; i <= rows; i++) {
    const d = start + ((end - start) * i) / rows,
      q = track.at(d);
    for (const r of across) {
      const x = q.p.x + q.right.x * r,
        z = q.p.z + q.right.z * r;
      positions.push(x, (followRuts ? track.heightAt(x, z, q.index) : q.p.y) + height, z);
      uv.push(r / 4, (d - start) / 4);
      unit.push((r - inner) / (outer - inner), i / rows);
    }
    if (i < rows) {
      const n = across.length;
      for (let j = 0; j < n - 1; j++) {
        const k = i * n + j;
        indices.push(k, k + 1, k + n, k + 1, k + n + 1, k + n);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // Second UV set spans the patch 0..1 for its ragged edge mask.
  g.setAttribute('uv1', new THREE.Float32BufferAttribute(unit, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
/** Soft, irregular blob mask: opaque centre, ragged noisy edge, a few stray islands. */
function patchMask(seed: number, holes = false) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  let s = seed;
  const r = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 128, 512);
  ctx.filter = 'blur(6px)';
  ctx.fillStyle = '#fff';
  for (let i = 0; i < (holes ? 26 : 60); i++) {
    const x = 18 + r() * 92,
      y = 30 + r() * 452,
      rx = (holes ? 6 : 16) + r() * (holes ? 22 : 34),
      ry = rx * (0.7 + r() * 1.6);
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Feather all four edges, even when a patch touches a texture boundary.
  ctx.filter = 'none';
  for (const axis of ['x', 'y']) {
    const fade = ctx.createLinearGradient(0, 0, axis === 'x' ? 128 : 0, axis === 'y' ? 512 : 0);
    fade.addColorStop(0, 'black');
    fade.addColorStop(0.13, 'transparent');
    fade.addColorStop(0.87, 'transparent');
    fade.addColorStop(1, 'black');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 512);
  }
  const t = new THREE.CanvasTexture(c);
  t.channel = 1;
  return t;
}
/** Animated tiling ripple normals for shallow water and the gorge river. */
export function waterMaterial(opacity = 0.88) {
  const size = 256,
    data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = (x / size) * Math.PI * 2,
        b = (y / size) * Math.PI * 2;
      const dx = Math.cos(a * 3 + Math.sin(b * 2)) * 0.5 + Math.cos(a * 7 - b * 4) * 0.25,
        dy = Math.cos(b * 4 + Math.sin(a * 3)) * 0.5 + Math.cos(b * 9 + a * 2) * 0.2;
      const n = new THREE.Vector3(-dx * 0.35, -dy * 0.35, 1).normalize(),
        i = (y * size + x) * 4;
      data.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], i);
    }
  const normalMap = new THREE.DataTexture(data, size, size);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.needsUpdate = true;
  const material = new THREE.MeshPhysicalMaterial({
    color: 0x1d3a36,
    roughness: 0.06,
    metalness: 0.1,
    normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    transparent: true,
    opacity,
    envMapIntensity: 1.4,
    depthWrite: false,
  });
  return {
    material,
    update(elapsed: number) {
      normalMap.offset.set(elapsed * 0.035, elapsed * 0.06);
    },
  };
}
/** Visible mud, broken tarmac and water across the zones that physics also reads. */
export function createZoneVisuals(scene: THREE.Scene, track: Track, zones: SurfaceZone[]) {
  const mud = surfaceMaterial('red_dirt_mud_01', {
    metalness: 0,
    color: new THREE.Color(0.35, 0.37, 0.36),
    roughness: 0.48,
  });
  // The scan is quite brown; pull it toward weathered grey tarmac.
  const broken =
    zones.some((z) => z.kind === 'broken') &&
    surfaceMaterial('road_damaged', {
      metalness: 0,
      color: new THREE.Color(1.15, 1.25, 1.45),
    });
  const water = waterMaterial(0.82);
  if (track.offroad) {
    // Leave the stony riverbed visible at the shallow, uneven banks.
    water.material.envMapIntensity = 0.56;
    water.material.normalScale.setScalar(0.97);
    water.material.roughness = 0.18;
    water.material.color.setHex(0x173231);
    water.material.defines = { ...water.material.defines, USE_UV1: '' };
    water.material.onBeforeCompile = (s) => {
      s.vertexShader =
        'varying vec2 fordUv;\n' +
        s.vertexShader.replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
        fordUv=vec2(uv.x,uv1.y*7.);`,
        );
      s.fragmentShader =
        'varying vec2 fordUv;\n' +
        s.fragmentShader
          .replace(
            '#include <normal_fragment_maps>',
            `
          // Two oblique current directions break up the repeating waves.
          vec2 river=vNormalMapUv;
          vec2 crossFlow=mat2(.72,-.69,.69,.72)*river;
          vec2 chop=texture2D(normalMap,crossFlow*3.91).xy-.5;
          vec2 wave=texture2D(normalMap,river*1.76+chop*.4).xy-.5;
          normal=normalize(tbn*vec3((wave+chop*.63)*normalScale,1.));
        `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
        vec2 p=fordUv;
        float shore=min(p.y,7.-p.y);
        float ripple=texture2D(normalMap,p*1.41).r-.5;
        float depth=shore+.17*sin(3.*p.x)+.12*sin(6.2*p.x+2.*p.y)+.48*ripple;
        float coverage=smoothstep(.02,.64,depth);
        diffuseColor.a*=coverage;
        outgoingLight=mix(outgoingLight,vec3(.32,.40,.41),(.5+ripple)*(1.-smoothstep(.1,.54,depth)));
        #include <opaque_fragment>`,
          );
    };
  }
  zones.forEach((zone, i) => {
    const inner = zone.lane - zone.width / 2,
      outer = zone.lane + zone.width / 2;
    if (zone.kind === 'water') {
      // A ford: the river crosses the road and runs off into both banks.
      const pad = track.offroad ? 0 : 48,
        margin = track.offroad ? 0 : 6,
        g = roadPatch(
          track,
          zone.start - margin,
          zone.end + margin,
          inner - pad,
          outer + pad,
          0.09,
          2,
          false,
        );
      const mesh = new THREE.Mesh(g, water.material);
      mesh.renderOrder = 3;
      scene.add(mesh);
      return;
    }
    const base = zone.kind === 'mud' || !broken ? mud : broken;
    const material = base.clone();
    material.alphaMap = patchMask(31 + i * 17, zone.kind === 'broken');
    material.transparent = true;
    material.depthWrite = false;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -3;
    // Clones share compiled programs only when their maps match; that is fine for a few zones.
    const mesh = new THREE.Mesh(
      roadPatch(track, zone.start, zone.end, inner, outer, zone.kind === 'mud' ? 0.03 : 0.012),
      material,
    );
    mesh.receiveShadow = true;
    mesh.renderOrder = 2;
    scene.add(mesh);
  });
  return water;
}
/** Pooled spray particles for mud and water: thrown up behind the wheels, then fall. */
export function createSpray(scene: THREE.Scene, capacity = 600, wet = false) {
  const positions = new Float32Array(capacity * 3),
    colors = new Float32Array(capacity * 3),
    velocity = new Float32Array(capacity * 3),
    life = new Float32Array(capacity);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const ctx = sprite.getContext('2d')!,
    grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: wet ? 0.95 : 0.32,
      map: new THREE.CanvasTexture(sprite),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      opacity: wet ? 0.16 : 0.5,
    }),
  );
  if (wet) {
    geometry.setAttribute('remaining', new THREE.BufferAttribute(life, 1));
    points.material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'attribute float remaining; varying float fade;\n' +
        shader.vertexShader
          .replace(
            '#include <project_vertex>',
            `#include <project_vertex>
        fade=smoothstep(0.,.19,remaining)*smoothstep(1.2,4.5,-mvPosition.z);`,
          )
          .replace(
            '#include <worldpos_vertex>',
            `gl_PointSize=clamp(gl_PointSize,1.,104.);
        #include <worldpos_vertex>`,
          );
      shader.fragmentShader =
        'varying float fade;\n' +
        shader.fragmentShader.replace(
          '#include <map_particle_fragment>',
          `#include <map_particle_fragment>
        diffuseColor.a*=fade;
        if(diffuseColor.a<.002)discard;`,
        );
    };
  }
  points.frustumCulled = false;
  scene.add(points);
  let next = 0;
  const mudColor = new THREE.Color(0x4a3420),
    waterColor = new THREE.Color(0x9fc4d0),
    dirtColor = new THREE.Color(0x9a6b45),
    dust = new THREE.Color(0xcba783),
    mist = new THREE.Color(0.58, 0.67, 0.74);
  return {
    wake(
      at: THREE.Vector3,
      velocityCar: THREE.Vector3,
      forward: THREE.Vector3,
      right: THREE.Vector3,
      dt: number,
      kind?: 'dirt' | 'mud' | 'water',
    ) {
      const speed = velocityCar.length();
      const colour = kind === 'mud' ? mudColor : kind === 'dirt' ? dust : mist;
      const splash = kind === 'water';
      const pairs = Math.floor(Math.min(180, (speed - 5) * (splash ? 8 : 4)) * dt + Math.random());
      for (let j = 0; j < pairs; j++)
        for (const side of [-1, 1]) {
          const i = next++ % capacity,
            k = i * 3;
          const back = 1.72 + speed * dt * Math.random(),
            lateral = side * (0.79 + Math.random() * 0.21);
          positions[k] = at.x - forward.x * back + right.x * lateral;
          positions[k + 1] = at.y - 0.23 - forward.y * back;
          positions[k + 2] = at.z - forward.z * back + right.z * lateral;
          const drift = side * (1 + Math.random() * (splash ? 6 : 2));
          velocity[k] = velocityCar.x * 0.26 + right.x * drift;
          velocity[k + 1] = velocityCar.y * 0.26 + 1 + Math.random() * (splash ? 6 : 2.8);
          velocity[k + 2] = velocityCar.z * 0.26 + right.z * drift;
          colour.toArray(colors, k);
          life[i] = 0.26 + Math.random() * 0.28;
        }
    },
    emit(kind: 'mud' | 'water' | 'dirt', at: THREE.Vector3, carVelocity: THREE.Vector3, count = 4) {
      const color = kind === 'mud' ? mudColor : kind === 'water' ? waterColor : dirtColor;
      for (let n = 0; n < count; n++) {
        const i = next++ % capacity;
        positions.set(
          [at.x + (Math.random() - 0.5) * 1.6, at.y + 0.2, at.z + (Math.random() - 0.5) * 1.6],
          i * 3,
        );
        velocity.set(
          [
            -carVelocity.x * 0.15 + (Math.random() - 0.5) * 4,
            2.5 + Math.random() * (kind === 'water' ? 5 : 3.5),
            -carVelocity.z * 0.15 + (Math.random() - 0.5) * 4,
          ],
          i * 3,
        );
        colors.set([color.r, color.g, color.b], i * 3);
        life[i] = 0.9 + Math.random() * 0.5;
      }
    },
    update(dt: number) {
      for (let i = 0; i < capacity; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        velocity[i * 3 + 1] -= 9.81 * dt;
        positions[i * 3] += velocity[i * 3] * dt;
        positions[i * 3 + 1] += velocity[i * 3 + 1] * dt;
        positions[i * 3 + 2] += velocity[i * 3 + 2] * dt;
        if (life[i] <= 0) positions[i * 3 + 1] = -1e4;
      }
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
      if (wet) geometry.attributes.remaining.needsUpdate = true;
    },
    reset() {
      life.fill(0);
      positions.fill(-1e4);
    },
  };
}
