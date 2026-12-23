import * as THREE from 'three';
/** Compile both the screen and mirror variants. A tiny offscreen draw
 * also uploads vertex/index buffers before the first model switch. */
export async function prewarmGarageCar(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  garage: THREE.Scene,
  root: THREE.Object3D,
  floor: THREE.Object3D,
) {
  await renderer.compileAsync(root, camera, garage);
  const previous = renderer.getRenderTarget();
  const target = new THREE.WebGLRenderTarget(4, 4);
  let mirror = floor.visible;
  try {
    renderer.setRenderTarget(target);
    const compilation = renderer.compileAsync(root, camera, garage);
    renderer.setRenderTarget(previous);
    await compilation;
    mirror = floor.visible;
    floor.visible = false;
    garage.add(root);
    renderer.setRenderTarget(target);
    renderer.render(garage, camera);
  } finally {
    renderer.setRenderTarget(previous);
    root.removeFromParent();
    floor.visible = mirror;
    target.dispose();
  }
}
interface WarmEffects {
  update(dt: number, boost: number): void;
  reset(): void;
}
/** Compile the complete field and post pipeline during circuit preparation, before controls unlock. */
export async function prewarmRace(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  scene: THREE.Scene,
  car: THREE.Object3D,
  rivals: THREE.Object3D[],
  effects: WarmEffects[],
  render: () => void,
  additional: THREE.Object3D[] = [],
) {
  const objects = [car, ...rivals, ...additional];
  const parents = objects.map((object) => object.parent);
  const restore = () =>
    objects.forEach((object, i) => {
      if (parents[i]) parents[i]!.add(object);
      else object.removeFromParent();
    });
  scene.add(...objects);
  try {
    effects.forEach((fx) => fx.update(0, 1));
    renderer.toneMapping = THREE.NoToneMapping;
    await renderer.compileAsync(scene, camera);
    render();
  } finally {
    effects.forEach((fx) => fx.reset());
    restore();
    renderer.toneMapping = THREE.AgXToneMapping;
  }
}
