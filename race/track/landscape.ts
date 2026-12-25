import * as THREE from 'three';
import type { CircuitTheme } from './circuits.ts';
import type { Track } from './path.ts';

// Sample by direction so the far ridgeline has no parallax while nearby 3D
// trees and rock faces rush past. Overlap the ends in a strip behind the grid.
export function horizon(scene: THREE.Scene, theme: CircuitTheme) {
  const city = theme === 'city',
    winter = theme === 'pass';
  const panorama = city ? 'alpine' : theme;
  const map = new THREE.TextureLoader().load(`/venues/${panorama}-sky.webp`);
  map.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      panorama: { value: map },
      orientation: { value: city ? -1.1 : theme === 'rally' ? 0.15 : 0.255 },
      scale: { value: winter ? 0.69 : city ? 1.02 : 0.78 },
      offset: { value: winter ? 0.19 : city ? 0.3 : 0.21 },
      grade: {
        value: city
          ? new THREE.Vector3(0.33, 0.47, 0.94)
          : winter
            ? new THREE.Vector3(1.28, 1.35, 1.42)
            : new THREE.Vector3(1.31, 1.25, 1.18),
      },
      warmth: { value: theme === 'alpine' ? 1 : 0 },
      zenith: {
        value: new THREE.Color(
          city ? 0x334061 : winter ? 0xc0d0dc : theme === 'rally' ? 0x537294 : 0x4d6480,
        ),
      },
    },
    vertexShader: `varying vec3 ray;
    void main(){ray=position;
    vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    gl_Position=clip.xyww;}`,
    fragmentShader: `varying vec3 ray;
    uniform sampler2D panorama;
    uniform float scale,offset,orientation,warmth;
    uniform vec3 grade,zenith;
    void main(){
      vec3 dir=normalize(ray);
      float az=atan(dir.x,-dir.z)-orientation;
      float u=fract(az*.159154943+.45652174)*.92+.08;
      float v=offset+asin(clamp(dir.y,-1.,1.))*scale;
      vec2 dx=vec2(length(dFdx(dir.xz))*.1464,dFdx(v));
      vec2 dy=vec2(length(dFdy(dir.xz))*.1464,dFdy(v));
      vec3 c=textureGrad(panorama,vec2(u,v),dx,dy).rgb;
      if(u>.92)c=mix(c,textureGrad(panorama,vec2(u-.92,v),dx,dy).rgb,smoothstep(.92,1.,u));
      // Restore the solar disc and a soft aureole before HDR bloom.
      float radius=length((vec2(u,v)-vec2(.5,.358))*vec2(5.5,1.));
      c*=grade;
      c+=warmth*vec3(1.,.56,.21)*(8.*exp(-radius*radius*9000.)+.45*exp(-radius*radius*66.));
      gl_FragColor=vec4(mix(c,zenith,smoothstep(.78,1.06,v)),1.);
    }`,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  sky.frustumCulled = false;
  sky.renderOrder = 90;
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
