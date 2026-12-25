import * as THREE from 'three';

// The luminous fixtures are physical meshes. Their halo and the pool they cast
// use one depth-tested batch each, so the number of lamps doesn't add light passes.
export function lampBatch(parent: THREE.Object3D, tint: THREE.Color) {
  const halos: THREE.Matrix4[] = [];
  const pools: THREE.Matrix4[] = [];
  function place(target: THREE.Matrix4[], p: THREE.Vector3, w: number, h: number) {
    target.push(new THREE.Matrix4().makeScale(w, h, 1).setPosition(p));
  }
  function draw(items: THREE.Matrix4[], ground: boolean) {
    if (!items.length) return;
    const material = new THREE.ShaderMaterial({
      uniforms: { tint: { value: tint } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 v; varying float fade;
        void main(){
          v=uv*2.-1.;
          vec4 eye=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
          fade=1.-smoothstep(120.,380.,-eye.z);
          ${
            ground
              ? `eye.xyz+=mat3(modelViewMatrix)*vec3(position.x*instanceMatrix[0].x,0.,-position.y*instanceMatrix[1].y);`
              : `eye.xy+=position.xy*vec2(instanceMatrix[0].x,instanceMatrix[1].y);
           eye.z+=.32;`
          }
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader: `varying vec2 v; varying float fade;uniform vec3 tint;
        void main(){
          float r=dot(v,v);
          float power=${ground ? 'exp(-4.5*r)*.069' : 'exp(-7.*r)*.14+exp(-71.*r)*.76+exp(-300.*r)*1.5'};
          gl_FragColor=vec4(tint*power*fade,1.);
        }`,
    });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, items.length);
    items.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.renderOrder = ground ? 0 : 3;
    parent.add(mesh);
  }
  return {
    halo: (p: THREE.Vector3, width: number, height = width) => place(halos, p, width, height),
    pool: (p: THREE.Vector3, width: number, height: number) => place(pools, p, width, height),
    flush() {
      draw(halos, false);
      draw(pools, true);
    },
  };
}
