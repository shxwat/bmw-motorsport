import * as THREE from 'three';
import { createExhaust } from './exhaust.ts';
/** Fixed-size GPU buffers: impacts reuse particles; no per-frame allocations or extra lights. */
export function createRaceEffects(
  scene: THREE.Scene,
  car: THREE.Object3D,
  exhaustPoints: THREE.Vector3[],
  exhaustDirection = -1,
) {
  const capacity = 260,
    positions = new Float32Array(capacity * 3),
    colors = new Float32Array(capacity * 3),
    velocities = new Float32Array(capacity * 3),
    life = new Float32Array(capacity),
    maxLife = new Float32Array(capacity);
  positions.fill(-1000);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setAttribute(
    'color',
    new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage),
  );
  const particles = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 0.065,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  particles.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_particle_fragment>',
      `
      #include <map_particle_fragment>
      vec2 pixel=gl_PointCoord-.5;
      diffuseColor.a*=1.-smoothstep(.045,.49,length(pixel));
    `,
    );
  };
  particles.frustumCulled = false;
  scene.add(particles);
  let cursor = 0;
  const exhaust = createExhaust(car, exhaustPoints, exhaustDirection);
  const inward = new THREE.Vector3();
  return {
    particles,
    setExhaustPoints(points: THREE.Vector3[]) {
      exhaust.setPoints(points);
    },
    impact(point: THREE.Vector3, normal: THREE.Vector3, strength: number) {
      const count = Math.min(60, Math.ceil(strength * 2.5));
      inward.copy(normal);
      for (let n = 0; n < count; n++) {
        const i = cursor++ % capacity,
          k = i * 3;
        positions[k] = point.x;
        positions[k + 1] = point.y;
        positions[k + 2] = point.z;
        velocities[k] = inward.x * (1 + Math.random() * 4) + (Math.random() - 0.5) * 7;
        velocities[k + 1] = 1 + Math.random() * 5;
        velocities[k + 2] = inward.z * (1 + Math.random() * 4) + (Math.random() - 0.5) * 7;
        life[i] = maxLife[i] = 0.15 + Math.random() * 0.6;
      }
    },
    update(dt: number, boost: number) {
      exhaust.update(dt, boost);
      for (let i = 0; i < capacity; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        const k = i * 3;
        if (life[i] <= 0) {
          positions[k + 1] = -1000;
          continue;
        }
        velocities[k + 1] -= 10 * dt;
        positions[k] += velocities[k] * dt;
        positions[k + 1] += velocities[k + 1] * dt;
        positions[k + 2] += velocities[k + 2] * dt;
        const fade = life[i] / maxLife[i];
        colors[k] = fade * 2;
        colors[k + 1] = fade * 0.65;
        colors[k + 2] = fade * 0.08;
      }
      geometry.getAttribute('position').needsUpdate = true;
      geometry.getAttribute('color').needsUpdate = true;
    },
    reset() {
      life.fill(0);
      positions.fill(-1000);
      geometry.getAttribute('position').needsUpdate = true;
      exhaust.reset();
    },
  };
}
