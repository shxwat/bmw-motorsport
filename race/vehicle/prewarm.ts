import * as THREE from 'three';
interface WarmEffects {
  update(dt: number, boost: number): void;
  reset(): void;
}
/** Compile the complete field and post pipeline during circuit preparation, before controls unlock. */
export async function prewarmRace(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  garage: THREE.Scene,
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
    // compileAsync traverses synchronously, then waits for the GPU. Keep the
    // visible garage car in its original scene while that promise is pending.
    const compilation = renderer.compileAsync(scene, camera);
    // The traversal above already collected the effect materials; hide them again so the
    // garage never shows a nitro flame while the GPU finishes compiling.
    effects.forEach((fx) => fx.reset());
    restore();
    await compilation;
    garage.add(car, ...additional);
    const garageCompilation = renderer.compileAsync(garage, camera);
    restore();
    await garageCompilation;
    scene.add(...objects);
    render();
  } finally {
    effects.forEach((fx) => fx.reset());
    restore();
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.render(garage, camera);
  }
}
