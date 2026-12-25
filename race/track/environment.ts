import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
export async function loadCircuitEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  file = 'kloppenheim_06_puresky_1k.hdr',
) {
  const hdr = await new RGBELoader().loadAsync(`/environments/${file}`);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const environment = pmrem.fromEquirectangular(hdr);
  pmrem.dispose();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.64;
  // The skyline mesh provides the visible sky. Keep only the filtered
  // radiance map after processing the HDR for bodywork and road reflections.
  hdr.dispose();
  return environment;
}
const vertical = new THREE.Vector3(0, 1, 0),
  direction = new THREE.Vector3(),
  lightRight = new THREE.Vector3(),
  lightUp = new THREE.Vector3(),
  anchor = new THREE.Vector3();
/** Snap in the shadow camera's basis, rather than jumping the light along world-space grid cells. */
export function followShadow(
  sun: THREE.DirectionalLight,
  offset: THREE.Vector3,
  position: THREE.Vector3,
) {
  direction.copy(offset).normalize();
  lightRight.crossVectors(vertical, direction).normalize();
  lightUp.crossVectors(direction, lightRight).normalize();
  const texel = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
  anchor.copy(position);
  anchor.addScaledVector(
    lightRight,
    Math.round(position.dot(lightRight) / texel) * texel - position.dot(lightRight),
  );
  anchor.addScaledVector(
    lightUp,
    Math.round(position.dot(lightUp) / texel) * texel - position.dot(lightUp),
  );
  sun.position.copy(anchor).add(offset);
  sun.target.position.copy(anchor);
  sun.target.updateMatrixWorld();
}
