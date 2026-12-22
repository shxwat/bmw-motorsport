import * as THREE from 'three';
/** Sprites baked from CC0 Poly Haven plants plus procedural palms; see public/textures/foliage. */
export type FoliageSprite =
  | 'palmA'
  | 'palmB'
  | 'palmC'
  | 'palmD'
  | 'tree1'
  | 'tree2'
  | 'tree3'
  | 'fern'
  | 'bushA'
  | 'bushB'
  | 'bushC';
interface AtlasRect {
  u: number;
  v: number;
  w: number;
  h: number;
  aspect: number;
}
export interface FoliageInstance {
  sprite: FoliageSprite;
  position: THREE.Vector3;
  /** Height in metres; width follows the sprite's aspect. */
  height: number;
  tint?: THREE.ColorRepresentation;
}
let atlasMeta: Promise<{ sprites: Record<FoliageSprite, AtlasRect> }> | undefined;
/**
 * One draw call of camera-facing (cylindrical) cards. Each instance picks its atlas rectangle,
 * and the crown sways in a gentle per-instance wind.
 */
export function createFoliage(scene: THREE.Scene, list: FoliageInstance[], bakedLight = false) {
  const geometry = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const rects = new Float32Array(list.length * 4);
  geometry.setAttribute('aRect', new THREE.InstancedBufferAttribute(rects, 4));
  const map = new THREE.TextureLoader().load('/textures/foliage/jungle-atlas.webp');
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const time = { value: 0 };
  const Material = bakedLight ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial;
  const material = new Material({
    map,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRect;uniform float uWind;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
 #ifdef USE_MAP
 vMapUv=vec2(aRect.x+uv.x*aRect.z,1.-(aRect.y+aRect.w)+uv.y*aRect.w);
 #endif`,
      )
      // Cylindrical billboard in the instance's own frame, plus a sway that grows with height.
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed=vec3(position);
 vec3 cardRight=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
 float seed=instanceMatrix[3].x*.13+instanceMatrix[3].z*.07;
 transformed=vec3(position.x*cardRight.x,position.y,position.x*cardRight.z);
 transformed.xz+=vec2(sin(uWind*1.3+seed),cos(uWind*.9+seed))*.035*position.y*position.y;`,
      )
      // Cards face the camera; light them like the upward-facing canopy they represent.
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);');
  };
  material.customProgramCacheKey = () => 'foliage-atlas-v1';
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  mesh.frustumCulled = false;
  mesh.receiveShadow = false;
  atlasMeta ??= fetch('/textures/foliage/jungle-atlas.json').then((r) => r.json());
  void atlasMeta.then(({ sprites }) => {
    const m = new THREE.Object3D();
    list.forEach((f, i) => {
      const r = sprites[f.sprite];
      rects.set([r.u, r.v, r.w, r.h], i * 4);
      // Instances are scaled, not rotated: the shader reconstructs the camera-facing basis.
      m.position.copy(f.position);
      m.scale.set(f.height * r.aspect, f.height, f.height * r.aspect);
      m.updateMatrix();
      mesh.setMatrixAt(i, m.matrix);
      mesh.setColorAt(i, new THREE.Color(f.tint ?? 0xffffff));
    });
    geometry.attributes.aRect.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  // Until the atlas metadata arrives, nothing is placed (zero-scale matrices).
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < list.length; i++) mesh.setMatrixAt(i, hidden);
  scene.add(mesh);
  return {
    mesh,
    update(elapsed: number) {
      time.value = elapsed;
    },
  };
}
