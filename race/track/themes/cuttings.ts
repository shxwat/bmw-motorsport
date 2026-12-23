import * as THREE from 'three';
import { surfaceMap } from '../pbr.ts';
import type { Track } from '../path.ts';

// Vertical ice and rock cuttings run alongside the spline. The foot follows
// the verge, with an irregular overburden and a separate low ploughed bank.
export function buildCuttings(scene: THREE.Scene, track: Track) {
  const ice = !track.offroad;
  const face = new THREE.MeshStandardMaterial({ metalness: 0, roughness: ice ? 0.47 : 0.92 });
  face.map = surfaceMap('dark_rock_02', 'diff');
  face.normalMap = surfaceMap('dark_rock_02', 'nor_gl');
  face.roughnessMap = face.aoMap = surfaceMap('dark_rock_02', 'arm');
  face.normalScale.setScalar(ice ? 0.71 : 1.42);
  face.side = THREE.DoubleSide;
  face.vertexColors = true;
  face.onBeforeCompile = (s) => {
    s.uniforms.snow = { value: surfaceMap('snow_field_aerial', 'diff') };
    s.fragmentShader =
      'uniform sampler2D snow;\n' +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
    vec2 st=vMapUv;
    vec3 grit=texture2D(map,st).rgb;
    float field=texture2D(snow,st*.54).r;
    float fault=texture2D(map,st*vec2(2.87,.42)+field*.22).r;
    float lines=sin(115.*st.y+sin(st.x*3.)*1.6+field*4.)*.06;
    float cap=smoothstep(.74,1.,vColor.g+field*.32+grit.r*.17);
    ${
      ice
        ? `
    float crack=smoothstep(.001,.063,fault+.14*grit.g);
    vec3 blue=mix(vec3(.015,.10,.17),vec3(.29,.64,.81),crack);
    vec3 wall=blue*(.55+field*.64+grit.g*1.2+lines);
    vec3 top=vec3(.67,.78,.91)*(.82+field);
    `
        : `
    vec3 wall=(.017+grit*vec3(1.8,1.77,1.58))*(.71+field*1.7+fault+lines);
    vec3 top=vec3(.048,.056,.029)*(.4+field+grit.r*3.);
    `
    }
    diffuseColor.rgb=mix(wall,top,cap)*(.58+.42*vColor.r);
  `,
        )
        .replace('#include <color_fragment>', '');
  };
  face.customProgramCacheKey = () => 'road-cut-' + ice;
  const bank = new THREE.MeshStandardMaterial({
    color: 0xd6e5f0,
    map: surfaceMap('snow_field_aerial', 'diff'),
    normalMap: surfaceMap('snow_field_aerial', 'nor_gl'),
    roughness: 0.91,
    side: THREE.DoubleSide,
  });
  bank.color.multiplyScalar(1.8);
  function section(start: number, end: number, side: number, low = false) {
    const p: number[] = [],
      uv: number[] = [],
      color: number[] = [],
      index: number[] = [];
    const n = Math.ceil((end - start) / (low ? 3 : 1.35));
    const profile = low
      ? [-0.25, 0.31, 0.87, 1, 0.57, -0.6]
      : [-0.35, 0, 0.22, 0.47, 0.71, 0.9, 1, 0.81, -0.4];
    for (let i = 0; i <= n; i++) {
      const d = start + ((end - start) * i) / n,
        q = track.at(d);
      const envelope = THREE.MathUtils.smoothstep(
        Math.min(d - start, end - d),
        0,
        Math.min(64, (end - start) * 0.31),
      );
      const split =
        0.5 +
        0.26 * Math.sin(0.077 * d + 2.6 * Math.sin(0.035 * d)) +
        0.17 * Math.cos(0.42 * d + side) +
        0.07 * Math.cos(0.88 * d);
      const peak = low
        ? 0.64 + 0.41 * Math.sin(0.071 * d) + 0.17 * Math.cos(d)
        : envelope *
          ((ice ? 16 : 18) +
            8 * Math.cos(0.038 * d) +
            2 * Math.sin(0.33 * d) +
            3 * Math.cos(0.14 * d)) *
          (0.66 + 0.51 * split);
      const setback = low
        ? 10.3 + 0.22 * Math.sin(d * 0.64)
        : 15 + Math.sin(0.045 * d) * 1.4 + split * 3.4;
      for (let j = 0; j < profile.length; j++) {
        const a = profile[j];
        const y =
          a < 0
            ? j === 8
              ? peak * 0.48 - 3
              : -3
            : a * peak +
              (low
                ? 0
                : envelope *
                  (Math.sin(0.36 * d + j) * 0.68 + Math.cos(0.19 * d + j * 1.42) * 0.54));
        const reach = low
          ? j * 0.72
          : j === 8
            ? 18
            : j === 7
              ? 14
              : j * (1.23 + 0.48 * Math.sin(d * 0.048)) + 0.98 * Math.sin(d * 0.36 + j * 0.41);
        const pos = q.p.clone().addScaledVector(q.right, side * (setback + reach));
        p.push(pos.x, pos.y + y, pos.z);
        uv.push(d / 10, (pos.y + y + d * 0.075 + reach * 0.44) / 10);
        color.push(0.35 + split * 0.65, a, 1);
        if (i < n && j < profile.length - 1) {
          const k = i * profile.length + j,
            b = k + profile.length;
          if (side > 0) index.push(k, k + 1, b, b, k + 1, b + 1);
          else index.push(k, b, k + 1, b, b + 1, k + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, low ? bank : face);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
  if (ice) {
    for (const side of [-1, 1]) section(0, track.length, side, true);
    for (const [a, b, side] of [
      [60, 489, -1],
      [810, 1380, 1],
      [1430, 1860, -1],
      [1690, 2040, 1],
      [2320, 2870, 1],
      [3130, 3525, -1],
      [4100, 4480, 1],
    ])
      section(a, b, side);
  } else {
    for (const [a, b, side] of [
      [205, 343, -1],
      [495, 708, 1],
      [842, 1340, -1],
      [1420, 1630, -1],
      [1860, 2220, -1],
      [2550, 2920, 1],
      [3460, 3870, -1],
      [4020, 4390, 1],
    ])
      section(a, b, side);
  }
}
