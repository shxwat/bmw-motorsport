import * as THREE from 'three';

/** Soft spill on the asphalt. One local quad instead of extra lights per exhaust and lamp. */
export function roadLight() {
  const uniforms = { brake: { value: 0 }, boost: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    vertexShader: `varying vec2 vUv;
    void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vUv;uniform float brake;uniform float boost;
    void main(){
      vec2 p=vec2(abs(vUv.x-.5)*4.,(vUv.y-.5)*4.8);
      vec2 reds=(p-vec2(.78,-.16))*vec2(2.2,1.2);
      vec2 jets=(p-vec2(.52,.18))*vec2(2.8,1.12);
      float r=exp(-dot(reds,reds)),b=exp(-dot(jets,jets));
      gl_FragColor=vec4(vec3(.205,.006,.001)*r*brake+vec3(.01,.16,.63)*b*boost,1.);
    }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4.8).rotateX(-Math.PI / 2), material);
  mesh.visible = false;
  mesh.renderOrder = 2;
  return {
    mesh,
    update(shadow: THREE.Mesh, length: number, brake: number, boost: number, dt: number) {
      uniforms.brake.value = THREE.MathUtils.damp(uniforms.brake.value, brake, 20, dt);
      uniforms.boost.value = boost;
      mesh.visible = shadow.visible && (uniforms.brake.value > 0.015 || boost > 0.025);
      if (!mesh.visible) return;
      mesh.position.copy(shadow.position);
      mesh.quaternion.copy(shadow.quaternion);
      mesh.translateZ(length * 0.5 + 0.46);
    },
  };
}
