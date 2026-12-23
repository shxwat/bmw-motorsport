import * as THREE from 'three';
import type { CircuitDef } from '../track/circuits.ts';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { showroom } from './showroom.ts';
import { garageCamera } from '../camera/garage.ts';
import { createPostPipeline } from './post-pipeline.ts';
import { setTextureUploader } from '../track/pbr.ts';

export function createStage(
  circuit: CircuitDef,
  container: HTMLElement,
  invalidateGarage: () => void,
) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = circuit.sky.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  const finishPass = createPostPipeline(renderer, circuit.theme === 'pass');
  setTextureUploader(renderer);
  renderer.info.autoReset = false;
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 6000);
  camera.position.set(5.22, 1.86, 5.52);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.target.set(0, 0.73, 0);
  controls.minDistance = 5;
  controls.maxDistance = 9.35;
  controls.minPolarAngle = 1.14;
  controls.maxPolarAngle = 1.5;
  controls.autoRotate = false;
  controls.autoRotateSpeed = 1.25;
  controls.enablePan = false;
  const garageScene = new THREE.Scene();
  garageScene.background = new THREE.Color(0x101820);
  garageScene.fog = new THREE.Fog(0x101820, 20, 60);
  const { shadow: garageShadow, polished } = showroom(
    garageScene,
    renderer,
    circuit.theme,
    invalidateGarage,
  );
  const bayCamera = garageCamera(camera, controls);

  return { renderer, finishPass, camera, controls, garageScene, garageShadow, polished, bayCamera };
}
