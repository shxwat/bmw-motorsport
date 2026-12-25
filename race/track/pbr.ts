import * as THREE from 'three';
/** CC0 Poly Haven surface sets bundled under public/textures/pbr (diffuse, GL normal, AO/rough/metal). */
export type SurfaceSet =
  | 'asphalt_track'
  | 'sparse_grass'
  | 'gravel_floor_02'
  | 'concrete_wall_008'
  | 'metal_plate'
  | 'rusty_metal_02'
  | 'asphalt_02'
  | 'road_damaged'
  | 'brown_mud_leaves_01'
  | 'red_dirt_mud_01'
  | 'forrest_ground_01'
  | 'mossy_rock'
  | 'aerial_asphalt_01'
  | 'concrete_pavement_02'
  | 'brick_wall_10'
  | 'dirty_concrete';
const loader = new THREE.TextureLoader();
// Decoded images are uploaded one per frame instead of all on the first race frame.
const uploads: THREE.Texture[] = [];
let uploader: THREE.WebGLRenderer | undefined;
function pump() {
  const texture = uploads.shift();
  if (texture && uploader) uploader.initTexture(texture);
  if (uploads.length) requestAnimationFrame(pump);
}
/** Spread GPU texture uploads across frames while the garage is idle. */
export function setTextureUploader(renderer: THREE.WebGLRenderer) {
  uploader = renderer;
  if (uploads.length) requestAnimationFrame(pump);
}
const cache = new Map<string, THREE.Texture>(),
  views = new Map<string, THREE.Texture[]>();
type ExtraMaps = {
  dark_rock_02: 'diff' | 'nor_gl' | 'arm';
  snow_field_aerial: 'diff' | 'nor_gl';
  worn_asphalt: 'diff';
};
export function surfaceMap<K extends SurfaceSet | keyof ExtraMaps>(
  set: K,
  map: K extends keyof ExtraMaps ? ExtraMaps[K] : 'diff' | 'nor_gl' | 'arm',
) {
  const key = `${set}_${map}`;
  let texture = cache.get(key);
  if (!texture) {
    views.set(key, []);
    // Repeat views share the image source but need their own version bump once it arrives.
    texture = loader.load(`/textures/pbr/${key}.webp`, (loaded) => {
      views.get(key)!.forEach((v) => (v.needsUpdate = true));
      views.delete(key);
      uploads.push(loaded);
      if (uploader && uploads.length === 1) requestAnimationFrame(pump);
    });
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = set === 'dark_rock_02' || set === 'snow_field_aerial' ? 2 : 8;
    texture.colorSpace = map === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    cache.set(key, texture);
  }
  return texture;
}
interface SurfaceOptions {
  repeat?: [number, number];
  color?: THREE.ColorRepresentation;
  normalScale?: number;
  metalness?: number;
  roughness?: number;
  /** Map in world metres per tile instead of mesh UVs (boxes and instanced structures). */
  worldTile?: number;
}
/** One shared texture upload per set; each material gets its own repeat via cloned texture views. */
export function surfaceMaterial(set: SurfaceSet, options: SurfaceOptions = {}) {
  const view = (map: 'diff' | 'nor_gl' | 'arm') => {
    const base = surfaceMap(set, map);
    if (!options.repeat) return base;
    const t = base.clone();
    t.repeat.set(...options.repeat);
    if (base.image) t.needsUpdate = true;
    else views.get(`${set}_${map}`)?.push(t);
    return t;
  };
  const arm = view('arm');
  const material = new THREE.MeshStandardMaterial({
    map: view('diff'),
    normalMap: view('nor_gl'),
    normalScale: new THREE.Vector2(options.normalScale ?? 1, options.normalScale ?? 1),
    aoMap: arm,
    aoMapIntensity: 0.8,
    roughnessMap: arm,
    metalnessMap: arm,
    roughness: options.roughness ?? 1,
    metalness: options.metalness ?? 1,
    color: options.color ?? 0xffffff,
  });
  if (options.worldTile) worldProjected(material, options.worldTile);
  return material;
}
/** Box-projects every map from world position, so scaled boxes keep a consistent texel size. */
export function worldProjected(material: THREE.MeshStandardMaterial, tile: number) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
 vec4 tpWorld=vec4(transformed,1.);vec3 tpN=objectNormal;
 #ifdef USE_INSTANCING
 tpWorld=instanceMatrix*tpWorld;tpN=mat3(instanceMatrix)*tpN;
 #endif
 tpWorld=modelMatrix*tpWorld;tpN=abs(normalize(mat3(modelMatrix)*tpN));
 vec2 tpUv=(tpN.y>max(tpN.x,tpN.z)?tpWorld.xz:tpN.x>tpN.z?tpWorld.zy:tpWorld.xy)/${tile.toFixed(3)};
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
  };
  material.customProgramCacheKey = () => `world-projected-${tile}`;
  return material;
}
