import * as THREE from 'three';
import type { PhysicsCar } from '../physics/engine.ts';
/** Two connected tyre ribbons plus a bounded smoke pool, attached to real wheel contacts. */
export function createTyreFeedback(scene: THREE.Scene) {
  const segments = 1100,
    vertices = new Float32Array(segments * 18);
  vertices.fill(-1000);
  const marksGeometry = new THREE.BufferGeometry();
  marksGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(vertices, 3).setUsage(THREE.DynamicDrawUsage),
  );
  const marks = new THREE.Mesh(
    marksGeometry,
    new THREE.MeshBasicMaterial({
      color: 0x151a1c,
      transparent: true,
      opacity: 0.43,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: THREE.DoubleSide,
    }),
  );
  marks.frustumCulled = false;
  scene.add(marks);
  const capacity = 160,
    positions = new Float32Array(capacity * 3),
    ages = new Float32Array(capacity),
    sizes = new Float32Array(capacity),
    life = new Float32Array(capacity),
    velocities = new Float32Array(capacity * 3);
  positions.fill(-1000);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setAttribute('age', new THREE.BufferAttribute(ages, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute(
    'size',
    new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage),
  );
  const smoke = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { screenHeight: { value: innerHeight } },
      vertexShader: `attribute float age;attribute float size;varying float fade;uniform float screenHeight;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(180.,size*screenHeight/-p.z);fade=age;}`,
      fragmentShader: `varying float fade;void main(){vec2 p=gl_PointCoord*2.-1.;float a=exp(-dot(p,p)*3.)*(1.-smoothstep(.55,1.,length(p)));gl_FragColor=vec4(vec3(.68,.72,.74),a*fade*.23);}`,
    }),
  );
  smoke.frustumCulled = false;
  scene.add(smoke);
  const previous = new Map<number, THREE.Vector3>();
  let cursor = 0,
    smokeCursor = 0,
    emit = 0;
  return {
    stats: () => ({
      marks: Math.min(cursor, segments),
      smoke: life.filter((value) => value > 0).length,
    }),
    landing(car: PhysicsCar) {
      for (let wheel = 0; wheel < 4; wheel++) {
        if (!car.controller.wheelIsInContact(wheel)) continue;
        const point = car.controller.wheelContactPoint(wheel);
        if (!point) continue;
        for (let j = 0; j < 6; j++) {
          const n = smokeCursor++ % capacity,
            k = n * 3,
            angle = (j * Math.PI) / 3;
          positions.set([point.x, point.y + 0.06, point.z], k);
          life[n] = 0.65;
          ages[n] = 0.55;
          sizes[n] = 0.25;
          velocities.set(
            [
              Math.cos(angle) * 1.5 + car.velocity.x * 0.04,
              0.35,
              Math.sin(angle) * 1.5 + car.velocity.z * 0.04,
            ],
            k,
          );
        }
      }
    },
    update(car: PhysicsCar, dt: number, handbrake: boolean) {
      emit += dt;
      // A wet road or a loose surface already emits spray and debris.
      // Leave rubber and smoke only on dry pavement.
      const dry =
        car.engine.runtime?.def.theme !== 'pass' && (!car.surface || car.surface === 'broken');
      const drifting =
        car.grounded >= 2 && Math.abs(car.state.speed) > 7 && (car.state.slip > 1.5 || handbrake);
      for (let i = 0; i < 4; i++) {
        if (car.mounts[i].z > 0) continue;
        const contact = car.controller.wheelContactPoint(i);
        if (
          !dry ||
          (!drifting && Math.abs(car.wheelSpin[i]) < 2.5) ||
          !car.controller.wheelIsInContact(i) ||
          !contact
        ) {
          previous.delete(i);
          continue;
        }
        const p = new THREE.Vector3().copy(contact);
        p.y += 0.028;
        const last = previous.get(i);
        if (last && p.distanceToSquared(last) > 0.1 && p.distanceToSquared(last) < 16) {
          const side = p
            .clone()
            .sub(last)
            .cross(new THREE.Vector3(0, 1, 0))
            .normalize()
            .multiplyScalar(0.13);
          const a = last.clone().sub(side),
            b = last.clone().add(side),
            c = p.clone().sub(side),
            d = p.clone().add(side);
          vertices.set(
            [
              ...a.toArray(),
              ...b.toArray(),
              ...c.toArray(),
              ...b.toArray(),
              ...d.toArray(),
              ...c.toArray(),
            ],
            (cursor++ % segments) * 18,
          );
          marksGeometry.attributes.position.needsUpdate = true;
          previous.set(i, p);
        } else if (!last) previous.set(i, p);
        if (emit > 0.035) {
          const n = smokeCursor++ % capacity,
            k = n * 3;
          positions.set(p.toArray(), k);
          life[n] = 1.2;
          ages[n] = 1;
          sizes[n] = 0.24;
          velocities.set(
            [
              car.velocity.x * 0.12 + (Math.random() - 0.5),
              0.7 + Math.random() * 0.5,
              car.velocity.z * 0.12 + (Math.random() - 0.5),
            ],
            k,
          );
        }
      }
      if (emit > 0.035) emit = 0;
      for (let i = 0; i < capacity; i++)
        if (life[i] > 0) {
          life[i] -= dt;
          ages[i] = Math.max(0, life[i] / 1.2);
          sizes[i] += 0.65 * dt;
          for (let j = 0; j < 3; j++) positions[i * 3 + j] += velocities[i * 3 + j] * dt;
          if (life[i] <= 0) positions[i * 3 + 1] = -1000;
        }
      for (const a of ['position', 'age', 'size']) geometry.attributes[a].needsUpdate = true;
      (smoke.material as THREE.ShaderMaterial).uniforms.screenHeight.value = innerHeight;
    },
    reset() {
      cursor = smokeCursor = emit = 0;
      previous.clear();
      life.fill(0);
      positions.fill(-1000);
      vertices.fill(-1000);
      marksGeometry.attributes.position.needsUpdate = true;
      geometry.attributes.position.needsUpdate = true;
    },
  };
}
