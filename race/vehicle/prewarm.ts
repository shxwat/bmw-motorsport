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
) {
  const canvas = renderer.domElement,
    visibility = canvas.style.visibility;
  canvas.style.visibility = 'hidden';
  scene.add(car, ...rivals);
  try {
    effects.forEach((fx) => fx.update(0, 1));
    await renderer.compileAsync(scene, camera);
    render();
  } finally {
    effects.forEach((fx) => fx.reset());
    scene.remove(...rivals);
    garage.add(car);
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.render(garage, camera);
    canvas.style.visibility = visibility;
  }
}
