import * as THREE from 'three';

/** A Fresnel rim follows the lens silhouette. Uniforms allow live tint and brightness updates. */
export function installRimGlow(material: THREE.Material, color: THREE.Color, strength = 3.0) {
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
        vRimV = normalize(cameraPosition - rimWorld.xyz);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uRimAmount;
        uniform vec3 uRimColor;
        varying vec3 vRimN;
        varying vec3 vRimV;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        float rim = 1.0 - abs(dot(normalize(vRimN), normalize(vRimV)));
        rim = pow(clamp(rim, 0.0, 1.0), 2.6);
        gl_FragColor.rgb += uRimColor * rim * uRimAmount * ${strength.toFixed(2)};`,
      );
  };
  material.needsUpdate = true;
  return { amount, color: rimColor };
}

/**
 * LED low beam: same per-pixel edge/along falloff as a warm halogen cone, but
 * a cooler colour temperature to read as LED/laser matrix rather than halogen.
 */
export function createBeamCone(length: number, spread: number): THREE.Mesh {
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

export function createLiveryUniforms() {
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

export function installLiveryShader(
  material: THREE.MeshPhysicalMaterial,
  uniforms: LiveryUniforms,
) {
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
      `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec4 liveryResult = liveryMaskAndColor();
        float liveryAmt = clamp(liveryResult.a, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, liveryResult.rgb, liveryAmt);
      `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, min(1.0, roughnessFactor + 0.18), liveryAmt);
      `,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        /* glsl */ `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, metalnessFactor * 0.25, liveryAmt);
      `,
      );
  };
  material.needsUpdate = true;
}

export function configureLiveryAxes(bodyMesh: THREE.Mesh, uniforms: LiveryUniforms) {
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
