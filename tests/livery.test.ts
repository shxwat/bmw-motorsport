import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyRaceLivery } from '../race/vehicle/livery.ts';

test('a shared body material receives one livery; authored wheel finishes stay intact', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const context = {
    fillStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    fillRect() {},
    fillText() {},
  };
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else Reflect.deleteProperty(globalThis, 'document');
  });
  const root = new THREE.Group();
  root.userData.modelId = 'e30';
  const paint = new THREE.MeshPhysicalMaterial({ clearcoat: 1 });
  paint.userData.racePaint = true;
  const rim = new THREE.MeshPhysicalMaterial({ clearcoat: 1 });
  rim.userData.racePaint = false;
  const untouched = rim.onBeforeCompile;
  for (let i = 0; i < 4; i++) {
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), paint));
    root.add(new THREE.Mesh(new THREE.TorusGeometry(), rim));
  }
  applyRaceLivery(root, 'twin', '#46a3e6', '01');
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>',
  };
  paint.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined!);
  assert.equal(shader.vertexShader.split('varying vec3 vRacePos;').length - 1, 1);
  assert.equal(rim.onBeforeCompile, untouched);
  root.userData.raceLiveryTexture.dispose();
});

test('the GTR keeps its authored #42 race livery without procedural stripes over it', () => {
  const root = new THREE.Group();
  root.userData.modelId = 'gtr';
  const material = new THREE.MeshPhysicalMaterial({ clearcoat: 1 });
  const original = material.onBeforeCompile;
  root.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  applyRaceLivery(root, 'twin', '#ffffff', '01');
  assert.equal(material.onBeforeCompile, original);
  assert.equal(root.userData.raceLiveryTexture, undefined);
});
