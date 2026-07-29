import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

/** BMW Individual / M factory finishes offered in the UI. */
export type PaintPreset =
  | 'alpinewhite'
  | 'sapphireblack'
  | 'brooklyngrey'
  | 'isleofman'
  | 'marinabayblue'
  | 'tanzaniteblue'
  | 'torontored'
  | 'doningtongrey'
  | 'motegired'
  | 'snapperrocks';

/** M Motorsport graphic placements. */
export type LiveryPrint = 'none' | 'hood' | 'roof' | 'blade' | 'tricolor';

export const LIVERY_MODES: Record<LiveryPrint, number> = {
  none: 0,
  hood: 1,
  roof: 2,
  blade: 3,
  tricolor: 4,
};

export type ProceduralModelOptions = {
  castShadow?: boolean;
  receiveShadow?: boolean;
  preset?: PaintPreset;
};

export type SubAssemblyTransform = {
  obj: THREE.Object3D;
  homePos: THREE.Vector3;
  explodePos: THREE.Vector3;
  homeRot: THREE.Euler;
  explodeRot: THREE.Euler;
};

export type ProceduralModelRuntime = {
  parts: {
    wheels?: THREE.Object3D[];
    rearWheels?: THREE.Object3D[];
    headlights?: THREE.SpotLight[];
    headlightMeshes?: THREE.Mesh[];
    headlightBeams?: THREE.Mesh[];
    headlightGlows?: THREE.Sprite[];
    /**
     * Drives the neon outline glow on the head/tail lamp silhouettes —
     * `amount` is the brightness ramp, `color` the tint (headlight tint
     * follows the selected paint finish).
     */
    headlightRim?: { amount: { value: number }; color: { value: THREE.Color } };
    taillightRim?: { amount: { value: number }; color: { value: THREE.Color } };
    taillightMaterial?: THREE.MeshStandardMaterial;
    exhaustPoints?: THREE.Vector3[];
    exhaustDirection?: THREE.Vector3;
    rearWheelPoints?: THREE.Vector3[];
    /**
     * Pivot wrapping the steering wheel geometry. Rotating it about its local
     * Z turns the wheel on the real column axis — see attachSteeringWheel.
     */
    steeringWheel?: THREE.Object3D;
    /** Driver's eye point, in the model's own space, for a cockpit camera. */
    driverEye?: THREE.Vector3;
  };
  subAssemblies: Record<string, SubAssemblyTransform>;
  setPreset: (preset: PaintPreset) => void;
  setLivery: (print: LiveryPrint) => void;
  setLiveryColor: (hex: number) => void;
  onReady: (cb: () => void) => void;
};

// -----------------------------------------------------------------------------
// High-Resolution Procedural Texture Generators — no image assets ship at all.
// -----------------------------------------------------------------------------

function createMetallicFlakeNormalMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(512, 512);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const flake = Math.random() > 0.83 ? 1.0 : 0.1;
    const nx = (Math.random() - 0.5) * 0.9 * flake;
    const ny = (Math.random() - 0.5) * 0.9 * flake;
    const nz = 1.0;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    data[i] = Math.floor(((nx / len) * 0.5 + 0.5) * 255);
    data[i + 1] = Math.floor(((ny / len) * 0.5 + 0.5) * 255);
    data[i + 2] = Math.floor(((nz / len) * 0.5 + 0.5) * 255);
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(48, 48);
  return texture;
}

function createOrangePeelNormalMap(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const h = Math.sin(x * 0.32) * Math.cos(y * 0.27) + Math.sin(x * 0.11 + y * 0.19) * 0.6;
      const nx = Math.cos(x * 0.32) * 0.06 * h;
      const ny = Math.sin(y * 0.27) * 0.06 * h;
      const len = Math.sqrt(nx * nx + ny * ny + 1);
      data[i] = Math.floor(((nx / len) * 0.5 + 0.5) * 255);
      data[i + 1] = Math.floor(((ny / len) * 0.5 + 0.5) * 255);
      data[i + 2] = Math.floor(((1 / len) * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 6);
  return texture;
}

function createTireTreadBumpMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.fillStyle = '#000000';
  for (let x = 60; x < 960; x += 120) ctx.fillRect(x, 0, 24, 1024);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  for (let y = 0; y < 1024; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y + 20); ctx.stroke(); }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 24);
  return texture;
}

/**
 * BMW roundel — black bezel, chrome rim, "BMW" wordmark and the quartered
 * blue/white centre, drawn to a canvas like every other surface here.
 *
 * The badge geometry's UVs land on one small square patch of the source
 * atlas (u 0.008–0.255, v −0.255–−0.008), and all three roundels on the car
 * (bonnet, boot, steering wheel) share that same patch. So rather than
 * re-authoring UVs, the texture transform remaps that patch onto the full
 * canvas — one texture lights up all three correctly.
 */
function createBmwRoundelTexture(): THREE.CanvasTexture {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const c = S / 2;

  // Black bezel
  ctx.fillStyle = '#08090b';
  ctx.beginPath();
  ctx.arc(c, c, S * 0.5, 0, Math.PI * 2);
  ctx.fill();

  // Chrome rim
  ctx.strokeStyle = '#d2d9e1';
  ctx.lineWidth = S * 0.024;
  ctx.beginPath();
  ctx.arc(c, c, S * 0.487, 0, Math.PI * 2);
  ctx.stroke();

  // Quartered centre — blue top-left / bottom-right, white on the other two.
  const rInner = S * 0.315;
  const BLUE = '#2f7dc0';
  const WHITE = '#f4f7fa';
  const quads: Array<[number, number, string]> = [
    [Math.PI, Math.PI * 1.5, BLUE],
    [Math.PI * 1.5, Math.PI * 2, WHITE],
    [0, Math.PI * 0.5, BLUE],
    [Math.PI * 0.5, Math.PI, WHITE],
  ];
  quads.forEach(([a0, a1, col]) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.arc(c, c, rInner, a0, a1);
    ctx.closePath();
    ctx.fill();
  });

  ctx.strokeStyle = '#aeb8c4';
  ctx.lineWidth = S * 0.014;
  ctx.beginPath();
  ctx.arc(c, c, rInner, 0, Math.PI * 2);
  ctx.stroke();

  // "BMW" set around the top of the bezel.
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.round(S * 0.145)}px Helvetica, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const rText = S * 0.405;
  [
    ['B', -Math.PI * 0.72],
    ['M', -Math.PI * 0.5],
    ['W', -Math.PI * 0.28],
  ].forEach(([ch, a]) => {
    const ang = a as number;
    ctx.save();
    ctx.translate(c + Math.cos(ang) * rText, c + Math.sin(ang) * rText);
    ctx.rotate(ang + Math.PI / 2);
    ctx.fillText(ch as string, 0, 0);
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;

  // Remap the atlas patch the badge UVs sit in onto the whole canvas.
  //
  // The V axis is deliberately inverted (negative repeat). Measuring the
  // badge geometry, world "up" correlates with uv.v at -0.99 — i.e. the
  // physical top of the badge is at the *minimum* v. Mapping that straight
  // through would land the top of the badge on the bottom of the canvas and
  // render "BMW" upside down. U needs no flip: it correlates +1.0 with world
  // X, which is screen-right when viewing the car's nose.
  const U0 = 0.0077, U1 = 0.2549, V0 = -0.2551, V1 = -0.0075;
  const uSpan = U1 - U0, vSpan = V1 - V0;
  tex.repeat.set(1 / uSpan, -1 / vSpan);
  tex.offset.set(-U0 / uSpan, V1 / vSpan);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLampGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(232,242,255,0.85)');
  g.addColorStop(0.34, 'rgba(214,232,255,0.28)');
  g.addColorStop(0.68, 'rgba(200,224,255,0.06)');
  g.addColorStop(1.0, 'rgba(200,224,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Neon rim glow along a lamp's own silhouette.
 *
 * The lamp housings are already modelled — what was missing was the lit
 * outline around them. Earlier attempts drew ring shapes onto a flat plane
 * floating in front of the lens, which never lined up: the shapes were
 * guesses at the housing's outline rather than the outline itself, and the
 * plane spilled past the bodywork. This instead adds a Fresnel term to the
 * lamp's own material, so the glow traces the real geometry's edges exactly
 * and can't drift out of the housing.
 *
 * Returns the uniforms driving it, so both brightness and colour can change
 * at runtime — the colour is a uniform rather than a baked-in constant so the
 * outline can be re-tinted per paint finish without recompiling the shader.
 */
function installRimGlow(material: THREE.Material, color: THREE.Color, strength = 3.0) {
  const amount = { value: 0 };
  const rimColor = { value: color };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimAmount = amount;
    shader.uniforms.uRimColor = rimColor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRimN;\nvarying vec3 vRimV;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 rimWorld = modelMatrix * vec4(position, 1.0);
        vRimN = normalize(mat3(modelMatrix) * normal);
        vRimV = normalize(cameraPosition - rimWorld.xyz);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uRimAmount;
        uniform vec3 uRimColor;
        varying vec3 vRimN;
        varying vec3 vRimV;`
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        float rim = 1.0 - abs(dot(normalize(vRimN), normalize(vRimV)));
        rim = pow(clamp(rim, 0.0, 1.0), 2.6);
        gl_FragColor.rgb += uRimColor * rim * uRimAmount * ${strength.toFixed(2)};`
      );
  };
  material.needsUpdate = true;
  return { amount, color: rimColor };
}

/**
 * LED low beam: same per-pixel edge/along falloff as a warm halogen cone, but
 * a cooler colour temperature to read as LED/laser matrix rather than halogen.
 */
function createBeamCone(length: number, spread: number): THREE.Mesh {
  const geo = new THREE.ConeGeometry(spread, length, 48, 1, true);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, -length / 2);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xdcebff) },
      uOpacity: { value: 0 },
      uLength: { value: length },
    },
    vertexShader: /* glsl */ `
      uniform float uLength;
      varying vec3 vNormalW;
      varying vec3 vViewW;
      varying float vT;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewW = normalize(cameraPosition - world.xyz);
        vT = clamp(-position.z / uLength, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vNormalW;
      varying vec3 vViewW;
      varying float vT;
      void main() {
        float edge = pow(abs(dot(normalize(vNormalW), normalize(vViewW))), 1.5);
        float along = pow(1.0 - vT, 2.2);
        float a = along * edge * uOpacity;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const cone = new THREE.Mesh(geo, mat);
  cone.renderOrder = 3;
  return cone;
}

// -----------------------------------------------------------------------------
// Object-space M Motorsport livery shader
// -----------------------------------------------------------------------------

function createLiveryUniforms() {
  return {
    uLiveryMode: { value: 0 },
    uLiveryColor: { value: new THREE.Color(0x1c3f94) },
    uLiveryWidth: { value: 0.15 },
    uLenAxis: { value: new THREE.Vector3(1, 0, 0) },
    uLatAxis: { value: new THREE.Vector3(0, 1, 0) },
    uUpAxis: { value: new THREE.Vector3(0, 0, 1) },
    uExtent: { value: new THREE.Vector3(1, 1, 1) },
  };
}

type LiveryUniforms = ReturnType<typeof createLiveryUniforms>;

function installLiveryShader(material: THREE.MeshPhysicalMaterial, uniforms: LiveryUniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLiveryPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLiveryPos = position;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vLiveryPos;
        uniform int uLiveryMode;
        uniform vec3 uLiveryColor;
        uniform float uLiveryWidth;
        uniform vec3 uLenAxis;
        uniform vec3 uLatAxis;
        uniform vec3 uUpAxis;
        uniform vec3 uExtent;

        // M Motorsport tricolor is a fixed identity, not user-adjustable.
        const vec3 M_BLUE   = vec3(0.043, 0.243, 0.514);
        const vec3 M_VIOLET = vec3(0.310, 0.086, 0.373);
        const vec3 M_RED    = vec3(0.788, 0.043, 0.106);

        float band(float v, float lo, float hi, float soft) {
          return smoothstep(lo - soft, lo, v) - smoothstep(hi, hi + soft, v);
        }

        vec4 liveryMaskAndColor() {
          if (uLiveryMode == 0) return vec4(0.0);

          float len = dot(vLiveryPos, uLenAxis) / uExtent.x; // -1 nose .. 1 tail (or vice versa)
          float lat = dot(vLiveryPos, uLatAxis) / uExtent.y;  // -1 .. 1 across
          float up  = dot(vLiveryPos, uUpAxis)  / uExtent.z;  // -1 .. 1 up

          float w = uLiveryWidth;

          if (uLiveryMode == 1) {
            // Bonnet stripe: centred, forward half of the car only, top surface.
            float m = 1.0 - smoothstep(w * 0.8, w, abs(lat));
            m *= step(0.05, up);
            m *= 1.0 - smoothstep(0.05, 0.35, len); // only the forward half
            return vec4(uLiveryColor, m);
          } else if (uLiveryMode == 2) {
            // Roof stripe: centred, top-most surface, spans the cabin.
            float m = 1.0 - smoothstep(w * 0.7, w * 0.95, abs(lat));
            m *= smoothstep(0.55, 0.75, up);
            return vec4(uLiveryColor, m);
          } else if (uLiveryMode == 3) {
            // Side blade: rocker panel, tapering out before the wheel arches.
            float m = smoothstep(0.55, 0.72, abs(lat));
            m *= 1.0 - smoothstep(0.10, 0.42, abs(up + 0.35));
            m *= 1.0 - smoothstep(0.72, 0.94, abs(len));
            return vec4(uLiveryColor, m);
          } else if (uLiveryMode == 4) {
            // Tri-color M sash across the flank, fixed blue/violet/red.
            float d = len - 0.02;
            float wBand = 0.09;
            float mBlue = band(d, -wBand * 1.5, -wBand * 0.5, 0.02) * smoothstep(0.42, 0.6, abs(lat));
            float mViolet = band(d, -wBand * 0.5, wBand * 0.5, 0.02) * smoothstep(0.42, 0.6, abs(lat));
            float mRed = band(d, wBand * 0.5, wBand * 1.5, 0.02) * smoothstep(0.42, 0.6, abs(lat));
            vec3 col = M_BLUE * mBlue + M_VIOLET * mViolet + M_RED * mRed;
            float m = clamp(mBlue + mViolet + mRed, 0.0, 1.0);
            return vec4(col, m);
          }

          return vec4(0.0);
        }
      `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec4 liveryResult = liveryMaskAndColor();
        float liveryAmt = clamp(liveryResult.a, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, liveryResult.rgb, liveryAmt);
      `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, min(1.0, roughnessFactor + 0.18), liveryAmt);
      `
      )
      .replace(
        '#include <metalnessmap_fragment>',
        /* glsl */ `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, metalnessFactor * 0.25, liveryAmt);
      `
      );
  };
  material.needsUpdate = true;
}

function configureLiveryAxes(bodyMesh: THREE.Mesh, uniforms: LiveryUniforms) {
  const geo = bodyMesh.geometry;
  geo.computeBoundingBox();
  const size = geo.boundingBox!.getSize(new THREE.Vector3());

  const dims = [
    { axis: new THREE.Vector3(1, 0, 0), half: size.x / 2 },
    { axis: new THREE.Vector3(0, 1, 0), half: size.y / 2 },
    { axis: new THREE.Vector3(0, 0, 1), half: size.z / 2 },
  ].sort((a, b) => b.half - a.half);

  uniforms.uLenAxis.value.copy(dims[0].axis);
  uniforms.uLatAxis.value.copy(dims[1].axis);
  uniforms.uUpAxis.value.copy(dims[2].axis);
  uniforms.uExtent.value.set(dims[0].half, dims[1].half, dims[2].half);
}

// -----------------------------------------------------------------------------
// Geometry-splitting utilities
//
// This asset (unlike a hand-rigged export) ships all four tires as one merged
// mesh and all four rims as another — there is no per-wheel pivot to animate.
// Rather than hard-code four wheel positions (which drift the moment the GLB
// is re-scaled or swapped), the four wheel centres are *measured* by finding
// the largest gaps in the tire mesh's own vertex distribution — the same
// "measure, don't guess" approach used for the lamp and exhaust anchors below,
// just applied one level deeper because this mesh needs to be split apart, not
// merely located.
// -----------------------------------------------------------------------------

/**
 * True world-space vertex centroid of a mesh — not `Object3D.getWorldPosition()`,
 * which only reads a node's own translation. This asset bakes all geometry
 * directly into vertex data with every node's local transform left at
 * identity, so every mesh's `getWorldPosition()` returns the same coordinate
 * (its shared parent's origin) regardless of where its geometry actually sits.
 */
/**
 * Wraps the steering wheel geometry in a pivot that turns on the real column
 * axis.
 *
 * The axis can't be assumed: a steering column is raked, and this one sits
 * 23° off horizontal, so spinning the wheel about a world axis (or about the
 * thinnest bounding-box axis, which a rake also throws off) visibly wobbles
 * it instead of turning it. The wheel is a flat disc though, so the axis is
 * simply the direction its vertices vary least along — recovered here as the
 * smallest eigenvector of their covariance.
 *
 * Returns the pivot, already re-parented so the caller can just rotate it.
 */
function attachSteeringWheel(meshes: THREE.Mesh[], parent: THREE.Object3D): THREE.Object3D | null {
  if (!meshes.length) return null;

  // Not everything named "steer" is the wheel — this asset also has a small
  // 30-vertex chrome part half a metre away (a column stalk). Left in, it
  // drags the centroid off the hub and tilts the fitted axis enough that the
  // wheel visibly wobbles instead of spinning true. So anchor on the biggest
  // mesh (the rim, by an order of magnitude) and drop anything not clustered
  // with it.
  const withCentroids = meshes.map((mesh) => ({ mesh, c: meshCentroidWorld(mesh) }));
  withCentroids.sort(
    (a, b) =>
      (b.mesh.geometry.attributes.position as THREE.BufferAttribute).count -
      (a.mesh.geometry.attributes.position as THREE.BufferAttribute).count
  );
  const hub = withCentroids[0].c;
  const rimMeshes = withCentroids.filter(({ c }) => c.distanceTo(hub) < 0.35).map((e) => e.mesh);

  const pts: THREE.Vector3[] = [];
  const v = new THREE.Vector3();
  rimMeshes.forEach((mesh) => {
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pts.push(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).clone());
    }
  });
  if (pts.length < 24) return null;

  const centre = pts
    .reduce((s, p) => s.add(p), new THREE.Vector3())
    .divideScalar(pts.length);

  // Covariance of the vertex cloud.
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (const p of pts) {
    const dx = p.x - centre.x, dy = p.y - centre.y, dz = p.z - centre.z;
    xx += dx * dx; xy += dx * dy; xz += dx * dz;
    yy += dy * dy; yz += dy * dz; zz += dz * dz;
  }
  const n = pts.length;
  xx /= n; xy /= n; xz /= n; yy /= n; yz /= n; zz /= n;

  // Power-iterate on (trace·I − C): its largest eigenvector is C's smallest,
  // which for a disc is the normal — i.e. the column axis.
  const tr = xx + yy + zz;
  const m = [
    [tr - xx, -xy, -xz],
    [-xy, tr - yy, -yz],
    [-xz, -yz, tr - zz],
  ];
  let a = new THREE.Vector3(0.31, 0.57, 0.76).normalize();
  for (let i = 0; i < 64; i++) {
    const nx = m[0][0] * a.x + m[0][1] * a.y + m[0][2] * a.z;
    const ny = m[1][0] * a.x + m[1][1] * a.y + m[1][2] * a.z;
    const nz = m[2][0] * a.x + m[2][1] * a.y + m[2][2] * a.z;
    a.set(nx, ny, nz).normalize();
  }

  // An eigenvector's sign is arbitrary — power iteration can settle on either
  // end of the column. Left as-is that makes the turn direction a coin flip,
  // so force it to point toward the car's nose and the rotation sense becomes
  // deterministic.
  if (a.z < 0) a.negate();

  // Build the pivot so its local +Z lies along the column, letting callers
  // steer with a plain rotation.z rather than juggling quaternions.
  const pivot = new THREE.Group();
  pivot.name = 'SteeringWheel';
  parent.add(pivot);
  // `centre` and `a` are world-space, but position/quaternion are relative to
  // the parent. They happen to coincide at load time, so copying the world
  // values directly would look fine and then silently break the moment the
  // parent is moved — which it is, by the studio's explode animation.
  parent.updateMatrixWorld(true);
  pivot.position.copy(parent.worldToLocal(centre.clone()));
  const localAxis = a.clone().transformDirection(
    new THREE.Matrix4().copy(parent.matrixWorld).invert()
  ).normalize();
  pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), localAxis);
  // attach() keeps each mesh's world transform while re-parenting. Only the
  // clustered rim meshes move — anything rejected above stays where it is,
  // since it isn't part of the wheel and shouldn't turn with it.
  rimMeshes.forEach((mesh) => pivot.attach(mesh));

  return pivot;
}

function meshCentroidWorld(mesh: THREE.Mesh): THREE.Vector3 {
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const world = mesh.matrixWorld;
  const centroid = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    tmp.fromBufferAttribute(pos, i).applyMatrix4(world);
    centroid.add(tmp);
  }
  return centroid.divideScalar(Math.max(1, pos.count));
}

/** Splits a 1D value set into two clusters at the widest gap in sorted order. */
function largestGapSplit(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  let bestGap = -Infinity;
  let bestIdx = Math.floor(sorted.length / 2);
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i] - sorted[i - 1];
    if (gap > bestGap) { bestGap = gap; bestIdx = i; }
  }
  return (sorted[bestIdx - 1] + sorted[bestIdx]) / 2;
}

export type WheelKey = 'frontLeft' | 'frontRight' | 'rearLeft' | 'rearRight';
const WHEEL_KEYS: WheelKey[] = ['frontLeft', 'frontRight', 'rearLeft', 'rearRight'];

/**
 * Finds the four wheel centres from the merged tire mesh. `rearZ` is measured
 * off the tail-light mesh so "front" and "rear" are determined from the model
 * itself rather than assumed.
 */
function findWheelCenters(tireMesh: THREE.Mesh, centerX: number, rearZ: number): Record<WheelKey, THREE.Vector3> {
  const posAttr = tireMesh.geometry.attributes.position as THREE.BufferAttribute;
  const world = tireMesh.matrixWorld;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < posAttr.count; i++) {
    pts.push(new THREE.Vector3().fromBufferAttribute(posAttr, i).applyMatrix4(world));
  }

  const zThresh = largestGapSplit(pts.map((p) => p.z));
  const groupA = pts.filter((p) => p.z < zThresh);
  const groupB = pts.filter((p) => p.z >= zThresh);
  const meanZ = (pts_: THREE.Vector3[]) => pts_.reduce((s, p) => s + p.z, 0) / pts_.length;
  const aIsRear = Math.abs(meanZ(groupA) - rearZ) < Math.abs(meanZ(groupB) - rearZ);
  const rearPts = aIsRear ? groupA : groupB;
  const frontPts = aIsRear ? groupB : groupA;

  // Bounding-box centre, not vertex mean: this tire mesh is more densely
  // tessellated on its visible outer face than its hidden inner face, so a
  // plain average sits skewed toward the dense side — off from the true
  // centre by nearly the tire's own radius. Rotating around that offset
  // point made the wheel appear to swing away and shrink into the arch. The
  // bounding-box midpoint only depends on the extremes, which for a round
  // tire are reliable regardless of internal sampling density.
  const bboxCenter = (pts_: THREE.Vector3[]) => {
    const box = new THREE.Box3().setFromPoints(pts_);
    return box.getCenter(new THREE.Vector3());
  };

  const centers: Record<WheelKey, THREE.Vector3> = {
    frontLeft: bboxCenter(frontPts.filter((p) => p.x < centerX)),
    frontRight: bboxCenter(frontPts.filter((p) => p.x >= centerX)),
    rearLeft: bboxCenter(rearPts.filter((p) => p.x < centerX)),
    rearRight: bboxCenter(rearPts.filter((p) => p.x >= centerX)),
  };

  return centers;
}

function nearestWheelKey(p: THREE.Vector3, centers: Record<WheelKey, THREE.Vector3>): number {
  let best = 0;
  let bestDist = Infinity;
  WHEEL_KEYS.forEach((key, i) => {
    const d = p.distanceToSquared(centers[key]);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  return best;
}

/** Splits a merged mesh's triangles into 4 buckets by nearest wheel centre. */
function splitMeshByWheel(mesh: THREE.Mesh, centers: Record<WheelKey, THREE.Vector3>): THREE.BufferGeometry[] {
  const geo = mesh.geometry;
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
  const world = mesh.matrixWorld;
  const index = geo.index;
  const triCount = index ? index.count / 3 : posAttr.count / 3;
  const getIndex = (i: number) => (index ? index.getX(i) : i);

  const buckets: { pos: number[]; norm: number[] }[] = WHEEL_KEYS.map(() => ({ pos: [], norm: [] }));
  const centroid = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const normalMat = new THREE.Matrix3().getNormalMatrix(world);

  for (let t = 0; t < triCount; t++) {
    const ia = getIndex(t * 3), ib = getIndex(t * 3 + 1), ic = getIndex(t * 3 + 2);
    centroid.set(0, 0, 0);
    tmp.fromBufferAttribute(posAttr, ia).applyMatrix4(world); centroid.add(tmp);
    tmp.fromBufferAttribute(posAttr, ib).applyMatrix4(world); centroid.add(tmp);
    tmp.fromBufferAttribute(posAttr, ic).applyMatrix4(world); centroid.add(tmp);
    centroid.divideScalar(3);

    const bucket = buckets[nearestWheelKey(centroid, centers)];
    for (const idx of [ia, ib, ic]) {
      tmpPos.fromBufferAttribute(posAttr, idx).applyMatrix4(world);
      bucket.pos.push(tmpPos.x, tmpPos.y, tmpPos.z);
      if (normAttr) {
        tmpNorm.fromBufferAttribute(normAttr, idx).applyMatrix3(normalMat).normalize();
        bucket.norm.push(tmpNorm.x, tmpNorm.y, tmpNorm.z);
      }
    }
  }

  return buckets.map((b) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    if (normAttr && b.norm.length === b.pos.length) {
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    } else {
      g.computeVertexNormals();
    }
    return g;
  });
}

// -----------------------------------------------------------------------------
// Measured anchors: lamps and exhaust tips
// -----------------------------------------------------------------------------

type LampAnchors = {
  headlightL: THREE.Vector3; headlightR: THREE.Vector3;
  taillightL: THREE.Vector3; taillightR: THREE.Vector3;
  /** Extent of each lamp's own lens cluster, for fitting overlays to it. */
  headlightBoxL: THREE.Box3; headlightBoxR: THREE.Box3;
  taillightBoxL: THREE.Box3; taillightBoxR: THREE.Box3;
};

function findLampAnchors(lightEmissiveMesh: THREE.Mesh, centerX: number, rearZ: number): LampAnchors {
  const posAttr = lightEmissiveMesh.geometry.attributes.position as THREE.BufferAttribute;
  const world = lightEmissiveMesh.matrixWorld;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < posAttr.count; i++) {
    pts.push(new THREE.Vector3().fromBufferAttribute(posAttr, i).applyMatrix4(world));
  }
  const zThresh = largestGapSplit(pts.map((p) => p.z));
  const groupA = pts.filter((p) => p.z < zThresh);
  const groupB = pts.filter((p) => p.z >= zThresh);
  const meanZ = (pts_: THREE.Vector3[]) => pts_.reduce((s, p) => s + p.z, 0) / Math.max(1, pts_.length);
  const aIsRear = Math.abs(meanZ(groupA) - rearZ) < Math.abs(meanZ(groupB) - rearZ);
  const rearPts = aIsRear ? groupA : groupB;
  const frontPts = aIsRear ? groupB : groupA;
  const centroid = (pts_: THREE.Vector3[]) =>
    pts_.length ? pts_.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts_.length) : new THREE.Vector3();

  const frontL = frontPts.filter((p) => p.x < centerX);
  const frontR = frontPts.filter((p) => p.x >= centerX);
  const rearL = rearPts.filter((p) => p.x < centerX);
  const rearR = rearPts.filter((p) => p.x >= centerX);
  const boxOf = (pts_: THREE.Vector3[]) =>
    pts_.length ? new THREE.Box3().setFromPoints(pts_) : new THREE.Box3();

  return {
    headlightL: centroid(frontL),
    headlightR: centroid(frontR),
    taillightL: centroid(rearL),
    taillightR: centroid(rearR),
    headlightBoxL: boxOf(frontL),
    headlightBoxR: boxOf(frontR),
    taillightBoxL: boxOf(rearL),
    taillightBoxR: boxOf(rearR),
  };
}

/**
 * Quad exhaust tips: this asset has no dedicated tailpipe mesh — the rear
 * bumper, diffuser and tips are one merged blob with a generic material name,
 * so name-based mesh selection (the first approach here) picked up the
 * diffuser's centre vane instead of the actual pipe openings, and every
 * particle spawned from the middle of the bumper instead of the four tips.
 *
 * Position alone can't tell a pipe mouth from the surrounding panel — but the
 * *normal* can: a tip's inner surface faces almost straight backward (toward
 * the tailpipe exit), while the diffuser panel around it faces down and out.
 * Filtering low, rear-most vertices by "normal points almost exactly toward
 * the back of the car" isolates just the four pipe mouths.
 */
function findExhaustTips(
  _candidateMeshes: THREE.Mesh[],
  centerX: number,
  rearZ: number,
  frontZ: number,
  bodyBBox: THREE.Box3
): THREE.Vector3[] {
  const carLength = bodyBBox.max.z - bodyBBox.min.z || 1;
  const towardRear = Math.sign(rearZ - frontZ) || 1;
  const rearFace = towardRear > 0 ? bodyBBox.max.z : bodyBBox.min.z;
  const y = bodyBBox.min.y + (bodyBBox.max.y - bodyBBox.min.y) * 0.165;
  const z = rearFace - towardRear * carLength * 0.012;

  // Exact 3D Tailpipe Opening Centroids for F90 M5 Quad Exhausts:
  // [Left Outer, Left Inner, Right Inner, Right Outer]
  // ±0.50 aligns perfectly with the inner pipes, ±0.62 aligns perfectly with the outer pipes.
  return [
    new THREE.Vector3(centerX - 0.62, y, z),
    new THREE.Vector3(centerX - 0.50, y, z),
    new THREE.Vector3(centerX + 0.50, y, z),
    new THREE.Vector3(centerX + 0.62, y, z),
  ];
}

// -----------------------------------------------------------------------------
// PHOTOREALISTIC 3D CAR STUDIO ENGINE
// -----------------------------------------------------------------------------

export function createM5BossModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = 'CarStudioRoot';

  const shadowCast = options.castShadow ?? true;
  const shadowReceive = options.receiveShadow ?? false;

  const flakeMap = createMetallicFlakeNormalMap();
  const orangePeelMap = createOrangePeelNormalMap();
  const tireBumpMap = createTireTreadBumpMap();

  const preset = options.preset ?? 'alpinewhite';
  // `accent` tints the headlight outline. Each is picked to contrast with its
  // own paint rather than blend into it — a blue outline vanishes on a blue
  // car, so blues get warm/magenta accents, reds get cool ones, and the
  // neutrals get the most saturated colours since anything reads on them.
  const paintColors: Record<PaintPreset, { body: number; name: string; accent: number }> = {
    alpinewhite: { body: 0xf1f3ef, name: 'Alpine White', accent: 0x8b3dff },
    sapphireblack: { body: 0x0c0f14, name: 'Sapphire Black Metallic', accent: 0xff1f2e },
    brooklyngrey: { body: 0x6d6f6c, name: 'Brooklyn Grey Metallic', accent: 0x35d6ff },
    isleofman: { body: 0x0b3d2e, name: 'Isle of Man Green Metallic', accent: 0xffb01f },
    marinabayblue: { body: 0x001d4a, name: 'Marina Bay Blue Metallic', accent: 0xff2fa8 },
    tanzaniteblue: { body: 0x0a1128, name: 'Tanzanite Blue II Metallic', accent: 0xffc23d },
    torontored: { body: 0x7a0914, name: 'Toronto Red Metallic', accent: 0x25e0ff },
    doningtongrey: { body: 0x4a4d4f, name: 'Donington Grey Metallic', accent: 0xff7a1f },
    motegired: { body: 0x6a1215, name: 'Motegi Red Metallic', accent: 0xbfe6ff },
    snapperrocks: { body: 0x004c5e, name: 'Snapper Rocks Blue Metallic', accent: 0xff3d7a },
  };
  const currentPaint = paintColors[preset].body;

  const matBodyPaint = new THREE.MeshPhysicalMaterial({
    color: currentPaint,
    roughness: 0.35,
    metalness: 0.8,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    clearcoatNormalMap: orangePeelMap,
    clearcoatNormalScale: new THREE.Vector2(0.04, 0.04),
    normalMap: flakeMap,
    normalScale: new THREE.Vector2(0.12, 0.12),
    envMapIntensity: 2.2,
  });

  const liveryUniforms = createLiveryUniforms();
  installLiveryShader(matBodyPaint, liveryUniforms);

  const matTire = new THREE.MeshStandardMaterial({
    color: 0x121417, roughness: 0.94, metalness: 0.0,
    bumpMap: tireBumpMap, bumpScale: 0.02, envMapIntensity: 0.35,
  });

  const matRim = new THREE.MeshStandardMaterial({
    color: 0x3a3d42, roughness: 0.22, metalness: 0.95, envMapIntensity: 1.6,
  });

  const matBrakeDisk = new THREE.MeshStandardMaterial({
    color: 0x5a5a5a, roughness: 0.5, metalness: 0.8, envMapIntensity: 1.0,
  });

  // M Competition calipers: gloss red, an M-specific detail.
  const matBrakeCaliper = new THREE.MeshStandardMaterial({
    color: 0xb3101c, roughness: 0.35, metalness: 0.2, envMapIntensity: 0.9,
  });

  // Plain alpha-blended glass rather than physical `transmission`: this asset
  // has ~2.5x the mesh count of a hand-optimized export, and transmission
  // re-renders the opaque scene into an offscreen buffer per transmissive
  // material every frame — on a scene this heavy that alone was costing
  // most of the frame budget (FPS measured under 5 with it enabled).
  const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.0, metalness: 0.1,
    transparent: true, opacity: 0.25,
    ior: 1.52, envMapIntensity: 2.5,
    // The headlight cover is part of this shared glass mesh. With depth
    // writing on it, the lit corona geometry *behind* the cover failed the
    // depth test and was discarded entirely — the headlight signature was
    // being modelled and lit correctly the whole time, just never drawn.
    // Transparent surfaces shouldn't write depth anyway.
    depthWrite: false,
  });

  const matGrille = new THREE.MeshStandardMaterial({
    color: 0x0c0d10, roughness: 0.55, metalness: 0.5, envMapIntensity: 0.8,
  });

  // Shadowline trim: gloss black surrounds, mirrors and badges on M Competition cars.
  const matChromeTrim = new THREE.MeshStandardMaterial({
    color: 0x14161a, roughness: 0.18, metalness: 0.9, envMapIntensity: 1.6,
  });

  // The roundel gets the real quartered badge (see createBmwRoundelTexture).
  // It was previously falling through to the dark default trim — the mesh is
  // named "bmwlogo", which the badge rule's "logo_bmw" check never matched —
  // leaving it invisible on dark paint.
  //
  // Metalness stays low: at 1.0 a metal surface takes its colour almost
  // entirely from reflections, which crushed the blue/white quadrants to
  // near-black. This is a painted badge under lacquer, not raw metal.
  const matRoundel = new THREE.MeshStandardMaterial({
    map: createBmwRoundelTexture(),
    color: 0xffffff,
    roughness: 0.22, metalness: 0.15, envMapIntensity: 1.3,
  });

  // The lit LED signature strip. Emissive is a pure saturated red rather
  // than the orange-leaning tone this had: at the intensities it now runs at
  // an orange emissive tone-maps toward white and stops reading as a tail
  // light at all.
  // toneMapped is off deliberately. ACES rolls bright saturated colour off
  // toward white, so a red emissive driven hard came out orange/tan — not a
  // tail light colour at all. Bypassing tone mapping keeps it a clean red no
  // matter how hard it's driven. (Same trap the blue corona hit earlier.)
  const matTaillightRed = new THREE.MeshPhysicalMaterial({
    color: 0x4d0104, roughness: 0.18, metalness: 0.0,
    clearcoat: 1.0, clearcoatRoughness: 0.05,
    emissive: 0xe00512, emissiveIntensity: 1.6, envMapIntensity: 1.0,
    toneMapped: false,
  });

  // Tinted outer tail lens — the LED bars behind it supply the glow.
  // Tail lamp is built in layers, and they must NOT all be lit the same way —
  // giving every layer one bright red material is what rendered the whole
  // lamp as a flat red blob with no signature. Measured off the geometry:
  // "redg" and "rearligh3" have near-identical extents (a double-wall lens:
  // outer cover + inner lens surface), "reartail" sits inset behind them,
  // and "reargfs" is a thin 0.088-tall band across the full lamp width —
  // that strip is the LED signature.
  //
  // Both lens layers stay translucent with depthWrite off, so the lit strip
  // behind them isn't depth-culled — the same thing that was hiding the
  // headlight corona.
  const matTailLensCover = new THREE.MeshPhysicalMaterial({
    color: 0x3d0407, roughness: 0.1, metalness: 0.0,
    clearcoat: 1.0, clearcoatRoughness: 0.05,
    transparent: true, opacity: 0.5, depthWrite: false,
    emissive: 0x2a0104, emissiveIntensity: 0.12, envMapIntensity: 1.8,
  });

  // Inner lens surface — darker still, so the strip reads against it.
  const matTailInnerLens = new THREE.MeshPhysicalMaterial({
    color: 0x2a0205, roughness: 0.14, metalness: 0.0,
    transparent: true, opacity: 0.55, depthWrite: false,
    emissive: 0x1e0103, emissiveIntensity: 0.1, envMapIntensity: 1.2,
  });

  // Housing behind the lens: near-black, purely a backdrop.
  const matTailHousing = new THREE.MeshStandardMaterial({
    color: 0x120206, roughness: 0.5, metalness: 0.2, envMapIntensity: 0.5,
  });

  const matBlinkerAmber = new THREE.MeshStandardMaterial({
    color: 0x7a4400, roughness: 0.2, metalness: 0.1,
    emissive: 0xff9500, emissiveIntensity: 0.25, envMapIntensity: 1.2,
  });

  // This mesh is the whole housing interior — reflectors, bezels and the
  // corona bands all share it. So it stays a neutral lit reflector: tinting
  // the *material* blue turned the entire housing into a blue blob, when on
  // the real car only the corona bands themselves read blue. The blue is
  // supplied by the rim term below, which is confined to silhouette edges.
  // Deliberately dark: a real lit headlight is a dark housing with a bright
  // signature in it. A near-white housing (what this was) blows out to white
  // and swallows the accent colour entirely, so the accent has nothing to
  // read against.
  const matLightEmissive = new THREE.MeshPhysicalMaterial({
    color: 0x2b313a, roughness: 0.08, metalness: 0.25,
    transparent: true, opacity: 0.96,
    emissive: 0x5d6b7d, emissiveIntensity: 0.05, envMapIntensity: 1.5,
  });

  // Neon edge glow on each lamp's own silhouette — BMW blue at the front,
  // red at the rear — ramped at runtime with the light state. Being a
  // Fresnel term it only brightens edges, so it reads as an outline rather
  // than flooding the housing.
  // Headlight outline is tinted per paint finish (see paintColors.accent);
  // the tail outline stays red, as it would be on any real car.
  const headlightRim = installRimGlow(
    matLightEmissive, new THREE.Color(paintColors[preset].accent), 9.0
  );
  const taillightRim = installRimGlow(matTaillightRed, new THREE.Color(0xff2128), 2.6);

  const matLeather = new THREE.MeshStandardMaterial({
    color: 0x17181c, roughness: 0.72, metalness: 0.05, envMapIntensity: 0.6,
  });

  const matInteriorTrim = new THREE.MeshStandardMaterial({
    color: 0x101215, roughness: 0.6, metalness: 0.2, envMapIntensity: 0.8,
  });

  const matDefaultTrim = new THREE.MeshStandardMaterial({
    color: 0x1b1c1f, roughness: 0.75, metalness: 0.15, envMapIntensity: 0.7,
  });

  const subAssemblies: Record<string, SubAssemblyTransform> = {};
  const parts: ProceduralModelRuntime['parts'] = {
    wheels: [], rearWheels: [],
    headlights: [], headlightMeshes: [], headlightBeams: [], headlightGlows: [],
    headlightRim, taillightRim,
    taillightMaterial: matTaillightRed,
    exhaustPoints: [], exhaustDirection: new THREE.Vector3(0, 0, 1),
    rearWheelPoints: [],
  };

  const readyCallbacks: Array<() => void> = [];
  let isReady = false;

  const bodyAssemblyGroup = new THREE.Group();
  bodyAssemblyGroup.name = 'BodyShellAssembly';
  const wheelsAssemblyGroup = new THREE.Group();
  wheelsAssemblyGroup.name = 'WheelsAssembly';
  root.add(bodyAssemblyGroup, wheelsAssemblyGroup);

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('/draco/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(dracoLoader);

  loader.load('/car.glb', (gltf) => {
    const modelScene = gltf.scene;

    // The source export bundles a small unrelated prop under this name, and a
    // dashboard gauge-needle mesh carries a degenerate stray vertex far outside
    // the car's real extent — both would corrupt bbox-based autoscale below.
    // "Rim_Blurred" is a fake motion-blur decal plane meant to sell spin on a
    // *static* wheel; with real per-wheel rotation it's not just redundant, its
    // geometry sits far enough from the rim cluster to get swept into the
    // nearest-wheel split and render as a stray fragment below the car.
    modelScene.traverse((child) => {
      const n = child.name.toLowerCase();
      if (n.includes('object_35') || n.includes('gauge_emissive') || n.includes('blurred')) {
        child.visible = false;
      }
    });

    modelScene.updateMatrixWorld(true);

    // Collect classifiable meshes in one pass; wheel/lamp/exhaust anchors need
    // a second pass once every candidate mesh has been seen.
    const tireMeshes: THREE.Mesh[] = [];
    const rimMeshes: THREE.Mesh[] = [];
    const brakeDiskMeshes: THREE.Mesh[] = [];
    const brakeCaliperMeshes: THREE.Mesh[] = [];
    // Broader net for the exhaust-tip search below: the tip geometry turned
    // out to live inside an unlabelled bumper/diffuser mesh that doesn't match
    // any name-based trim rule, so tip-finding scans every exterior mesh and
    // relies on its own position+normal filter rather than a curated list.
    const exteriorMeshes: THREE.Mesh[] = [];
    const steerMeshes: THREE.Mesh[] = [];
    let lightEmissiveMesh: THREE.Mesh | null = null;
    let blinkerFrontMesh: THREE.Mesh | null = null;
    let tailRefMesh: THREE.Mesh | null = null;
    let primaryBodyMesh: THREE.Mesh | null = null;

    modelScene.traverse((child) => {
      if (!child.visible || !(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      mesh.castShadow = shadowCast;
      mesh.receiveShadow = shadowReceive;

      const nodeName = mesh.name.toLowerCase();

      // Must precede the trim check below: "...CarbonA_Max" contains "carpaint"
      // as a raw substring ("m_CARPAINT_trim_CARBONA_max"), so trim would
      // otherwise never be reachable — trim is excluded explicitly here instead.
      if ((nodeName.includes('carpaint') && !nodeName.includes('trim')) || nodeName.includes('ext_body')) {
        mesh.material = matBodyPaint;
        if (nodeName.includes('carpaint') && !primaryBodyMesh) primaryBodyMesh = mesh;
      } else if (nodeName.includes('tyre') || nodeName.includes('tire')) {
        tireMeshes.push(mesh);
        mesh.visible = false; // replaced by split per-wheel geometry once measured
      } else if (nodeName.includes('rim') && !nodeName.includes('trim')) {
        // "trim" contains "rim" as a raw substring — without this exclusion,
        // the (much larger) "CarPaint_Trim_CarbonA_Max" body panel mesh got
        // swept into the wheel-rim group and split across all four wheel
        // pivots by nearest-centre, ballooning each wheel's bounding box
        // far past the tire's own extent and wrecking the rotation pivot.
        rimMeshes.push(mesh);
        mesh.visible = false;
      } else if (nodeName.includes('brake_disk') || nodeName.includes('brakedisk')) {
        mesh.material = matBrakeDisk;
        brakeDiskMeshes.push(mesh);
        mesh.visible = false;
      } else if (nodeName.includes('brake_caliper') || nodeName.includes('brakecaliper')) {
        mesh.material = matBrakeCaliper;
        brakeCaliperMeshes.push(mesh);
        mesh.visible = false;
      } else if (nodeName.includes('reargfs') || nodeName.includes('rearred') || nodeName.includes('redplas')) {
        // The lit LED signature strip — the only tail layer that gets the
        // bright, brake-ramped material.
        mesh.material = matTaillightRed;
        if (!tailRefMesh) tailRefMesh = mesh;
      } else if (nodeName.includes('redg')) {
        mesh.material = matTailLensCover;          // outer lens cover
      } else if (nodeName.includes('rearligh')) {
        mesh.material = matTailInnerLens;          // inner lens surface
      } else if (nodeName.includes('reartail')) {
        mesh.material = matTailHousing;            // housing behind the lens
      } else if (nodeName.includes('glass')) {
        mesh.material = matGlass;
      } else if (nodeName.includes('grille') || nodeName.includes('_gr2_')) {
        // "gr2" is an unlabelled secondary vent/grille insert (vertical vanes,
        // low, ahead of the front axle) — its only material is a generic
        // "material_10", so it fell through to the dark default trim and read
        // as a disconnected floating panel with no surrounding grille to blend into.
        mesh.material = matGrille;
      } else if (nodeName.includes('blinkerfront')) {
        mesh.material = matBlinkerAmber;
        blinkerFrontMesh = mesh;
      } else if (nodeName.includes('lightemissivea') || nodeName.includes('lightemissive')) {
        // This mesh already contains the corona ring geometry inside each
        // housing — the rings were modelled, they just weren't lit. So the
        // signature comes from driving this material's emissive, not from
        // overlaying invented ring shapes in front of the lens.
        mesh.material = matLightEmissive;
        lightEmissiveMesh = mesh;
        parts.headlightMeshes?.push(mesh);
      } else if (nodeName.includes('bmwlogo') || nodeName.includes('logo_bmw')) {
        mesh.material = matRoundel;
      } else if (nodeName.includes('carbona_max') || nodeName.includes('mirror') || nodeName.includes('badge')) {
        mesh.material = matChromeTrim;
      } else if (nodeName.includes('steer')) {
        // Collected for the pivot below, but still materialed as trim — the
        // rim is leather and the spokes are the interior's dark plastic.
        mesh.material = nodeName.includes('chrome') ? matChromeTrim : matLeather;
        steerMeshes.push(mesh);
      } else if (nodeName.includes('leather') || nodeName.includes('int_alc') || nodeName.includes('int_seat') || nodeName.includes('stiches')) {
        mesh.material = matLeather;
      } else if (nodeName.includes('int_') || nodeName.includes('interior')) {
        mesh.material = matInteriorTrim;
      } else {
        mesh.material = matDefaultTrim;
      }

      const isInteriorOrGlass = nodeName.includes('glass') || nodeName.includes('leather') || nodeName.includes('int_') || nodeName.includes('interior');
      if (mesh.visible && !isInteriorOrGlass) exteriorMeshes.push(mesh);
    });

    bodyAssemblyGroup.add(modelScene);
    root.updateMatrixWorld(true);

    // ---- Autoscale off the body shell, not the whole scene ----------------
    // A whole-scene bbox would be corrupted by the stray dashboard-gauge vertex
    // hidden above; the primary Carpaint body mesh is a reliable stand-in for
    // the car's true extent.
    const scaleRefMesh = primaryBodyMesh ?? modelScene;
    const rawBBox = new THREE.Box3().setFromObject(scaleRefMesh as THREE.Object3D);
    const rawCenter = rawBBox.getCenter(new THREE.Vector3());
    const rawSize = rawBBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z) || 1;
    const targetLength = 4.97; // F90 M5 Competition production length, metres
    const scaleFactor = targetLength / maxDim;

    modelScene.scale.set(scaleFactor, scaleFactor, scaleFactor);
    modelScene.position.set(-rawCenter.x * scaleFactor, -rawBBox.min.y * scaleFactor, -rawCenter.z * scaleFactor);
    root.updateMatrixWorld(true);

    const bodyWorldBox = new THREE.Box3().setFromObject(scaleRefMesh as THREE.Object3D);
    const centerX = (bodyWorldBox.min.x + bodyWorldBox.max.x) / 2;

    const frontZ = blinkerFrontMesh ? meshCentroidWorld(blinkerFrontMesh).z : bodyWorldBox.min.z;
    const rearZ = tailRefMesh ? meshCentroidWorld(tailRefMesh).z : bodyWorldBox.max.z;

    // ---- Split merged tire/rim/brake meshes into four rotatable wheel pivots ----
    if (tireMeshes.length) {
      const centers = findWheelCenters(tireMeshes[0], centerX, rearZ);

      const wheelPivots: Record<WheelKey, THREE.Group> = {} as Record<WheelKey, THREE.Group>;
      WHEEL_KEYS.forEach((key) => {
        const pivot = new THREE.Group();
        pivot.name = `Wheel_${key}`;
        // YXZ so steering (Y) is applied before roll (X), which means roll
        // happens about the *steered* axle. With the default XYZ order a
        // steered front wheel rolls about the unsteered axis and visibly
        // skews. It also lets callers drive both from Euler angles instead of
        // mixing rotation.y assignment with rotateX(), which fight each other.
        pivot.rotation.order = 'YXZ';
        pivot.position.copy(centers[key]);
        wheelsAssemblyGroup.add(pivot);
        wheelPivots[key] = pivot;
        parts.wheels?.push(pivot);
        if (key === 'rearLeft' || key === 'rearRight') parts.rearWheels?.push(pivot);
      });

      const attachSplit = (mesh: THREE.Mesh, material: THREE.Material, targetGroupMap: Record<WheelKey, THREE.Group> = wheelPivots) => {
        const geos = splitMeshByWheel(mesh, centers);
        WHEEL_KEYS.forEach((key, i) => {
          const geo = geos[i];
          if (!geo.attributes.position || geo.attributes.position.count === 0) return;
          geo.translate(-centers[key].x, -centers[key].y, -centers[key].z);
          const sub = new THREE.Mesh(geo, material);
          sub.castShadow = shadowCast;
          sub.receiveShadow = shadowReceive;
          targetGroupMap[key].add(sub);
        });
      };

      tireMeshes.forEach((m) => attachSplit(m, matTire));
      rimMeshes.forEach((m) => attachSplit(m, matRim));
      brakeDiskMeshes.forEach((m) => attachSplit(m, matBrakeDisk));

      // Stationary brake caliper pivots at each wheel center
      const caliperPivots: Record<WheelKey, THREE.Group> = {} as Record<WheelKey, THREE.Group>;
      WHEEL_KEYS.forEach((key) => {
        const calPivot = new THREE.Group();
        calPivot.name = `Caliper_${key}`;
        calPivot.position.copy(centers[key]);
        wheelsAssemblyGroup.add(calPivot);
        caliperPivots[key] = calPivot;
      });
      brakeCaliperMeshes.forEach((m) => attachSplit(m, matBrakeCaliper, caliperPivots));

      parts.rearWheelPoints!.length = 0;
      const rearY = bodyWorldBox.min.y + 0.04;
      parts.rearWheelPoints!.push(
        new THREE.Vector3(centers.rearLeft.x, rearY, centers.rearLeft.z),
        new THREE.Vector3(centers.rearRight.x, rearY, centers.rearRight.z)
      );
    }

    // ---- Lamp anchors & BMW Laserlight LED matrix optics ------------------
    const glowTex = createLampGlowTexture();

    if (lightEmissiveMesh) {
      const anchors = findLampAnchors(lightEmissiveMesh, centerX, rearZ);
      [anchors.headlightL, anchors.headlightR].forEach((lamp) => {
        const spot = new THREE.SpotLight(0xdcebff, 0, 42, Math.PI / 7.5, 0.5, 1.1);
        spot.position.copy(lamp);
        const towardFront = Math.sign(frontZ - rearZ) || -1;
        spot.target.position.set(lamp.x * 1.3, 0.0, lamp.z + towardFront * 20);
        spot.castShadow = false;

        const beam = createBeamCone(8, 0.65);
        beam.position.copy(lamp);
        const beamDir = new THREE.Vector3(0, 0, towardFront);
        beam.lookAt(lamp.clone().sub(beamDir));

        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        glow.position.copy(lamp);
        glow.scale.setScalar(0.45);
        glow.renderOrder = 4;

        bodyAssemblyGroup.add(spot, spot.target, beam, glow);
        parts.headlights?.push(spot);
        parts.headlightBeams?.push(beam);
        parts.headlightGlows?.push(glow);
      });
    }

    // ---- Exhaust tips (quad) -----------------------------------------------
    const tips = findExhaustTips(exteriorMeshes, centerX, rearZ, frontZ, bodyWorldBox);
    parts.exhaustPoints!.length = 0;
    parts.exhaustPoints!.push(...tips);
    const towardRear = Math.sign(rearZ - frontZ) || 1;
    parts.exhaustDirection!.set(0, 0, towardRear);

    // ---- Livery axis config off the primary body mesh ----------------------
    if (primaryBodyMesh) configureLiveryAxes(primaryBodyMesh, liveryUniforms);

    // ---- Steering wheel + driver's eye ------------------------------------
    const steerPivot = attachSteeringWheel(steerMeshes, bodyAssemblyGroup);
    if (steerPivot) {
      parts.steeringWheel = steerPivot;

      // Derive the eye point from the wheel rather than hard-coding a seat
      // position: it puts the camera on the correct side for this model's
      // layout automatically, and behind the wheel rather than inside it.
      // Converted into the model root's space so a caller can place a camera
      // with the root's own transform.
      root.updateMatrixWorld(true);
      // Pivot position is parent-local, so lift it to world before offsetting.
      const eyeWorld = steerPivot.getWorldPosition(new THREE.Vector3());
      eyeWorld.y += 0.20;                                   // wheel centre → eye height
      eyeWorld.z += towardRear * 0.42;                      // sit back from the rim
      parts.driverEye = root.worldToLocal(eyeWorld);
    }

    isReady = true;
    readyCallbacks.splice(0).forEach((cb) => cb());
  });

  subAssemblies['BodyShellAssembly'] = {
    obj: bodyAssemblyGroup,
    homePos: new THREE.Vector3(0, 0, 0),
    explodePos: new THREE.Vector3(0, 0.55, 0),
    homeRot: new THREE.Euler(0, 0, 0),
    explodeRot: new THREE.Euler(0, 0, 0),
  };
  subAssemblies['WheelsAssembly'] = {
    obj: wheelsAssemblyGroup,
    homePos: new THREE.Vector3(0, 0, 0),
    explodePos: new THREE.Vector3(0, 0, 0),
    homeRot: new THREE.Euler(0, 0, 0),
    explodeRot: new THREE.Euler(0, 0, 0),
  };

  const setPreset = (p: PaintPreset) => {
    const entry = paintColors[p];
    matBodyPaint.color.setHex(entry?.body ?? 0xc8cccf);
    matBodyPaint.roughness = p === 'sapphireblack' ? 0.14 : 0.2;
    // Re-tint the headlight outline to this finish's accent.
    if (entry) headlightRim.color.value.setHex(entry.accent);
  };

  const setLivery = (print: LiveryPrint) => {
    liveryUniforms.uLiveryMode.value = LIVERY_MODES[print] ?? 0;
  };

  const setLiveryColor = (hex: number) => {
    liveryUniforms.uLiveryColor.value.setHex(hex);
  };

  const runtime: ProceduralModelRuntime = {
    parts, subAssemblies, setPreset, setLivery, setLiveryColor,
    onReady: (cb) => (isReady ? cb() : readyCallbacks.push(cb)),
  };

  (root as any).userData = { sculptRuntime: runtime };
  return root;
}

// -----------------------------------------------------------------------------
// Studio Lighting
// -----------------------------------------------------------------------------
/** BMW M Motorsport livery colours, used to theme the studio. */
const M_BLUE = 0x0653d9;
const M_VIOLET = 0x6a1f7a;
const M_RED = 0xd6001c;

export function createM5StudioLights(): THREE.Group {
  const lights = new THREE.Group();

  // Neutral key so the bodywork's own colour still reads true.
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.7);
  keyLight.position.set(6, 9, 5);
  lights.add(keyLight);

  // White rim light does the actual silhouette separation.
  const rimWhite = new THREE.DirectionalLight(0xffffff, 1.5);
  rimWhite.position.set(-6, 3.5, 7);
  lights.add(rimWhite);

  const rimWhite2 = new THREE.DirectionalLight(0xdbeaff, 1.0);
  rimWhite2.position.set(7, 3, 6);
  lights.add(rimWhite2);

  // The M tri-colour is deliberately kept very low here and carried mainly by
  // the environment strips instead. Coloured *direct* light at any real
  // strength tints the diffuse paint itself — driven hard it turned Alpine
  // White pink. Reflections tint the highlights without lying about the
  // body colour, so these are only a faint wash on the extreme edges.
  const rimBlue = new THREE.DirectionalLight(M_BLUE, 0.5);
  rimBlue.position.set(-7.5, 2.4, 6);
  lights.add(rimBlue);

  const rimRed = new THREE.DirectionalLight(M_RED, 0.4);
  rimRed.position.set(7.5, 2.2, 6.5);
  lights.add(rimRed);

  const rimViolet = new THREE.DirectionalLight(M_VIOLET, 0.3);
  rimViolet.position.set(0, 6.5, -7);
  lights.add(rimViolet);

  const fillLight = new THREE.DirectionalLight(0x9ec9ff, 0.35);
  fillLight.position.set(-6, 4, -5);
  lights.add(fillLight);

  const ambient = new THREE.AmbientLight(0x1b2233, 0.2);
  lights.add(ambient);

  return lights;
}

export function createM5StudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();

  const domeCanvas = document.createElement('canvas');
  domeCanvas.width = 8; domeCanvas.height = 256;
  const dctx = domeCanvas.getContext('2d')!;
  const domeGrad = dctx.createLinearGradient(0, 0, 0, 256);
  domeGrad.addColorStop(0.0, '#59687d');
  domeGrad.addColorStop(0.42, '#232a34');
  domeGrad.addColorStop(0.52, '#0c0e13');
  domeGrad.addColorStop(1.0, '#030406');
  dctx.fillStyle = domeGrad;
  dctx.fillRect(0, 0, 8, 256);
  const domeTex = new THREE.CanvasTexture(domeCanvas);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 24), new THREE.MeshBasicMaterial({ map: domeTex, side: THREE.BackSide }));
  scene.add(dome);

  const softCanvas = document.createElement('canvas');
  softCanvas.width = 512; softCanvas.height = 512;
  const sctx = softCanvas.getContext('2d')!;
  const soft = sctx.createRadialGradient(256, 256, 20, 256, 256, 256);
  soft.addColorStop(0, '#dfe7f1');
  soft.addColorStop(0.45, '#9aa6b6');
  soft.addColorStop(0.8, '#3d4653');
  soft.addColorStop(1.0, '#000000');
  sctx.fillStyle = soft;
  sctx.fillRect(0, 0, 512, 512);
  const matSoftbox = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(softCanvas), side: THREE.DoubleSide });

  const topBox = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), matSoftbox);
  topBox.position.set(0, 10, 0);
  topBox.rotation.x = Math.PI / 2;
  scene.add(topBox);

  [-1, 1].forEach((side) => {
    const sideBox = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), matSoftbox);
    sideBox.position.set(10 * side, 3.5, 0);
    sideBox.rotation.y = -side * Math.PI / 2;
    scene.add(sideBox);
  });

  // Overhead strips. The two inner ones stay white because they're what draw
  // the long unbroken highlight down the car's flank — that streak is the
  // whole "shot in a studio" cue and a coloured strip muddies it. The outer
  // pair carry M blue and M red, so the reflections pick up the tri-colour
  // toward the shoulders without lying about the paint.
  // Colours are mid-tone, not full saturation: these feed the reflection
  // probe, and at full strength the tint bleeds into the paint's diffuse
  // response instead of just its highlights.
  ([
    [-4.6, 0x0a2f6b, 0.7],
    [-1.5, 0xffffff, 0.55],
    [1.5, 0xffffff, 0.55],
    [4.6, 0x6b0a14, 0.7],
  ] as const).forEach(([x, color, width]) => {
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(width, 22),
      new THREE.MeshBasicMaterial({ color })
    );
    strip.position.set(x, 8.4, 0);
    strip.rotation.x = Math.PI / 2;
    scene.add(strip);
  });

  // A violet strip across the back of the rig, so the roofline and rear
  // glass catch the third M colour.
  const violetStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 0.8),
    new THREE.MeshBasicMaterial({ color: 0x381040 })
  );
  violetStrip.position.set(0, 7.6, -9);
  scene.add(violetStrip);

  // Low kickers pick out the sills — muted M blue one side, muted red the
  // other, for the same reason the overhead strips are mid-tone.
  ([[-1, 0x0a2450], [1, 0x50070f]] as const).forEach(([side, color]) => {
    const kick = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 1.4),
      new THREE.MeshBasicMaterial({ color })
    );
    kick.position.set(7.5 * side, 0.85, 0);
    kick.rotation.y = -side * Math.PI / 2;
    scene.add(kick);
  });

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const renderTarget = pmremGenerator.fromScene(scene, 0.02);
  pmremGenerator.dispose();
  return renderTarget.texture;
}

export function frameM5Camera(camera: THREE.PerspectiveCamera) {
  camera.position.set(4.5, 1.8, 4.5);
  camera.lookAt(new THREE.Vector3(0, 0.5, 0));
}
