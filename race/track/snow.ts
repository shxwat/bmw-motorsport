import * as THREE from 'three';

/** Camera-relative volume, world-space motion. With no CPU sprite updates
 * the cost of snowfall is one draw even on the long downhill sections. */
export function snowfall(scene: THREE.Scene, random: () => number) {
  const points = new Float32Array(4800 * 3);
  for (let i = 0; i < points.length; i++) points[i] = random();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const clock = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { clock },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float clock;
      varying float opacity;
      void main(){
        vec3 volume=vec3(56.,24.,56.);
        float size=fract(position.z*31.7);
        float phase=position.x*37.9;
        vec3 wind=vec3(1.42,-1.15-size*1.08,.38)*clock;
        wind.x+=.43*sin(phase+clock*.75);
        wind.z+=.22*cos(phase+clock*.64);
        vec3 offset=mod(position*volume+wind-cameraPosition,volume)-.5*volume;
        vec3 view=mat3(viewMatrix)*offset;
        float d=length(offset);
        float drift=1.-smoothstep(.32,.5,max(max(abs(offset.x)/56.,abs(offset.z)/56.),abs(offset.y)/24.));
        opacity=drift*smoothstep(1.15,3.4,d)*(.23+size*.48);
        gl_PointSize=clamp((14.+size*18.)/max(1.,-view.z),1.25,6.);
        gl_Position=projectionMatrix*vec4(view,1.);
      }
    `,
    fragmentShader: `
      varying float opacity;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float coverage=1.-smoothstep(.04,.95,dot(p,p));
        gl_FragColor=vec4(.88,.976,1.08,coverage*opacity);
      }
    `,
  });
  const snow = new THREE.Points(geometry, material);
  snow.frustumCulled = false;
  snow.renderOrder = 6;
  scene.add(snow);
  return (elapsed: number) => {
    clock.value = elapsed;
  };
}
