import * as THREE from 'three';
import type { CircuitTheme } from './circuits.ts';
import type { Track } from './path.ts';

// Infinite horizon outside the moving 3D valley. Blend the upper edge into
// the HDR sky and dissolve the wrap over a narrow band between ridges.
export function horizon(scene: THREE.Scene, theme: CircuitTheme) {
  const map = new THREE.TextureLoader().load('/environments/range.webp');
  map.colorSpace = THREE.SRGBColorSpace;
  const winter = theme === 'pass',
    near = winter || theme === 'rally';
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      mapRange: { value: map },
      scale: { value: winter ? 1.54 : near ? 1.86 : theme === 'city' ? 2.74 : 2.83 },
      offset: { value: winter ? 0.235 : near ? 0.275 : 0.29 },
      ice: { value: Number(winter) },
    },
    vertexShader: `varying vec3 ray;
    void main(){ray=position;
    vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    gl_Position=clip.xyww;}`,
    fragmentShader: `varying vec3 ray;uniform sampler2D mapRange;uniform float scale,offset,ice;
   void main(){
    vec3 dir=normalize(ray);
    float az=atan(dir.x,-dir.z);
    float x=fract(az*.31830989+${near ? '.656' : '.242'});
    float y=offset+asin(clamp(dir.y,-1.,1.))*scale+.025*sin(az*5.);
    float u=x*.91+.09;
    // Avoid selecting the last mip across the angular seam.
    vec2 dx=vec2(length(dFdx(dir.xz))*.29,dFdx(y));
    vec2 dy=vec2(length(dFdy(dir.xz))*.29,dFdy(y));
    vec3 c=textureGrad(mapRange,vec2(u,y),dx,dy).rgb;
    if(u>.91)c=mix(c,textureGrad(mapRange,vec2(u-.91,y),dx,dy).rgb,smoothstep(.91,1.,u));
    float snow=ice*(1.-smoothstep(.08,.4,y));
    c=mix(c,vec3(.55,.68,.76),snow*.65);
    c=mix(c*1.23,vec3(.48,.59,.68),.06+.13*ice);
    gl_FragColor=vec4(c,1.-smoothstep(.79,1.,y));
   }`,
    depthWrite: false,
    transparent: true,
    side: THREE.BackSide,
    forceSinglePass: true,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  sky.frustumCulled = false;
  sky.renderOrder = -100;
  scene.add(sky);
}

// Build static meshes in batches, sharing a unit box across repeated details.
export function structures(scene: THREE.Object3D) {
  const lists = new Map<THREE.Material, THREE.Matrix4[]>();
  const dummy = new THREE.Object3D(),
    zAxis = new THREE.Vector3(0, 0, 1);
  function add(mat: THREE.Material) {
    if (!lists.has(mat)) lists.set(mat, []);
    dummy.updateMatrix();
    lists.get(mat)!.push(dummy.matrix.clone());
  }
  function box(
    mat: THREE.Material,
    pos: THREE.Vector3,
    w: number,
    h: number,
    l: number,
    yaw = 0,
    pitch = 0,
  ) {
    dummy.position.copy(pos);
    dummy.rotation.set(pitch, yaw, 0, 'YXZ');
    dummy.scale.set(w, h, l);
    add(mat);
  }
  function beam(mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, w: number, h = w) {
    dummy.position.lerpVectors(a, b, 0.5);
    dummy.quaternion.setFromUnitVectors(zAxis, b.clone().sub(a).normalize());
    dummy.scale.set(w, h, a.distanceTo(b) + 0.015);
    add(mat);
  }
  function flush() {
    const cube = new THREE.BoxGeometry();
    lists.forEach((items, mat) => {
      const batch = new THREE.InstancedMesh(cube, mat, items.length);
      items.forEach((m, i) => batch.setMatrixAt(i, m));
      batch.castShadow = batch.receiveShadow = true;
      scene.add(batch);
    });
  }
  return { box, beam, flush };
}
export function atOffset(track: Track, d: number, r: number, height: number) {
  const q = track.at(d);
  const point = q.p.clone().addScaledVector(q.right, r);
  point.y += height;
  return point;
}
