import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
/** Shared cross-section geometry per tip; one independent power uniform per physical car. */
export function createExhaust(car: THREE.Object3D, points: THREE.Vector3[], direction = -1) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, power: { value: 0 } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vUv;uniform float time;uniform float power;void main(){float x=abs(vUv.x-.5)*2.,y=vUv.y;float edge=1.-smoothstep((1.-y)*.62,(1.-y)*.94+.02,x);float reach=.46+.12*sin(time*27.)+.07*cos(time*63.);float tip=smoothstep(0.,.07,y)*(1.-smoothstep(.12,reach,y));float ripple=.7+.3*sin(y*34.-time*45.);vec3 c=mix(vec3(.06,.25,1.),vec3(.45,.93,1.),pow(1.-x,4.));gl_FragColor=vec4(c*2.,edge*tip*ripple*power);}`,
  });
  const group = new THREE.Group();
  group.name = 'NitroExhaust';
  car.add(group);
  const a = new THREE.PlaneGeometry(0.15, 1.45).rotateX(Math.PI / 2).translate(0, 0, 0.68),
    b = a.clone().rotateZ(Math.PI / 2);
  const geometry = mergeGeometries([a, b])!;
  a.dispose();
  b.dispose();
  for (let i = 0; i < Math.max(4, points.length); i++) {
    const point = points[i] || new THREE.Vector3();
    const tip = new THREE.Group();
    tip.visible = i < points.length;
    tip.position.copy(point);
    tip.position.y += 0.015;
    tip.rotation.y = direction < 0 ? Math.PI : 0;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.layers.enable(1);
    tip.add(mesh);
    group.add(tip);
  }
  group.visible = false;
  let elapsed = 0;
  return {
    group,
    setPoints(next: THREE.Vector3[]) {
      group.children.forEach((tip, i) => {
        tip.visible = i < next.length;
        if (next[i]) {
          tip.position.copy(next[i]);
          tip.position.y += 0.015;
        }
      });
    },
    update(dt: number, boost: number) {
      elapsed += dt;
      group.visible = boost > 0.04;
      for (const tip of group.children) tip.scale.z = 0.5 + boost * 0.9;
      material.uniforms.time.value = elapsed;
      material.uniforms.power.value = boost;
    },
    reset() {
      group.visible = false;
      material.uniforms.power.value = 0;
    },
  };
}
