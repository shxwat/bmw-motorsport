import * as THREE from 'three';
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
  particles.frustumCulled = false;
  scene.add(particles);
  let cursor = 0,
    elapsed = 0;
  const flameMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, power: { value: 0 } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vUv;uniform float time;uniform float power;void main(){float x=abs(vUv.x-.5)*2.,y=vUv.y;float edge=1.-smoothstep((1.-y)*.62,(1.-y)*.94+.02,x);float tip=smoothstep(0.,.1,y)*(1.-smoothstep(.55,1.,y));float ripple=.7+.3*sin(y*34.-time*45.);vec3 c=mix(vec3(.06,.25,1.),vec3(.45,.93,1.),pow(1.-x,4.));gl_FragColor=vec4(c*2.,edge*tip*ripple*power);}`,
  });
  const flames = new THREE.Group();
  flames.name = 'NitroExhaust';
  car.add(flames);
  for (const tip of exhaustPoints) {
    const group = new THREE.Group();
    group.position.copy(tip);
    group.position.y += 0.015;
    group.rotation.y = exhaustDirection < 0 ? Math.PI : 0;
    for (const angle of [0, Math.PI / 2]) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.15, 1.45).rotateX(Math.PI / 2).translate(0, 0, 0.68),
        flameMaterial,
      );
      mesh.rotation.z = angle;
      mesh.layers.enable(1);
      group.add(mesh);
    }
    flames.add(group);
  }
  flames.visible = false;
  const inward = new THREE.Vector3();
  return {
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
      elapsed += dt;
      flames.visible = boost > 0.04;
      for (const tip of flames.children) tip.scale.z = 0.5 + boost * 0.9;
      flameMaterial.uniforms.time.value = elapsed;
      flameMaterial.uniforms.power.value = boost;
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
      flames.visible = false;
    },
  };
}
