import * as THREE from 'three';
import type { ThemeContext } from './themes/jungle.ts';

/** All four tree cutouts share a single mesh. Each instance keeps a stable
 * trunk and rotates only the card around it, including on steep slopes. */
export function conifers(
  scene: THREE.Scene,
  trees: THREE.Matrix4[],
  species: number[],
  random: () => number,
  climate: 'summer' | 'winter' | 'dry',
) {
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
    ${climate !== 'winter' ? '' : 'diffuseColor.rgb+=vec3(.37,.43,.49)*heightFade*smoothstep(.065,.25,diffuseColor.g);'}`,
    );
  };
  const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  geo.setAttribute('species', new THREE.InstancedBufferAttribute(new Float32Array(species), 1));
  fir.customProgramCacheKey = () => 'fir-atlas-' + climate;
  const forest = new THREE.InstancedMesh(geo, fir, trees.length);
  trees.forEach((item, i) => forest.setMatrixAt(i, item));
  scene.add(forest);
  const tint =
    climate === 'summer'
      ? new THREE.Color(0.51, 0.57, 0.31)
      : climate === 'dry'
        ? new THREE.Color(0.62, 0.78, 0.46)
        : new THREE.Color(1.1, 1.2, 1.37);
  trees.forEach((_, i) =>
    forest.setColorAt(i, tint.clone().multiplyScalar(0.59 + random() * 0.69)),
  );
}

export function alpineForest({ scene, ground, track, random }: ThemeContext) {
  const trees: THREE.Matrix4[] = [];
  const species: number[] = [];
  const tree = new THREE.Object3D();
  const plant = (x: number, z: number, understory: boolean) => {
    if (x > -70 && x < 75 && z > -265 && z < 140) return;
    if (track.nearest(x, z).error < (understory ? 27 : 34)) return;
    const density =
      Math.sin(0.034 * x + 0.51 * Math.sin(0.13 * z)) +
      Math.cos(0.056 * z + 0.41 * Math.cos(0.13 * x));
    if (density < -0.72) return;
    const height = understory ? 2.7 + random() ** 1.5 * 9 : 7.3 + random() * 10 + 3 * density;
    const width = height * (0.47 + random() * 0.22);
    tree.position.set(x, ground(x, z) - Math.min(1.6, 0.45 + height * 0.062), z);
    tree.scale.set(width, height, width);
    tree.updateMatrix();
    trees.push(tree.matrix.clone());
    species.push((understory ? 2 : 0) + (random() > 0.5 ? 1 : 0));
  };
  for (let i = 0; i < 14300; i++) plant(-660 + random() * 1580, -730 + random() * 1510, false);
  // Smaller trees, irregular clearings and a denser forest edge along the track.
  for (let i = 0; i < 4200; i++) {
    const q = track.at(random() * track.length);
    const offset = (random() < 0.5 ? -1 : 1) * (28 + random() ** 1.8 * 44);
    plant(q.p.x + q.right.x * offset, q.p.z + q.right.z * offset, true);
  }
  conifers(scene, trees, species, random, 'summer');
}
