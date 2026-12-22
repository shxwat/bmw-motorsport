import * as THREE from 'three';

/** Ribbed aluminium cyclorama with recessed LED strips. One draw at all orbit angles. */
export function showroom() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec2 vUv;void main(){
 vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
    fragmentShader: `varying vec2 vUv;
 void main(){
 float x=vUv.x*24.,y=vUv.y*12.;
 float bay=fract(x-y*.135);
 float seam=abs(bay-.5);
 float rib=cos(x*6.2831853*18.);
 float aa=1.-smoothstep(.005,.025,fwidth(x));
 float band=abs(y-1.28);
 float side=abs(fract(x*.25-y*.034)-.5);
 float lamps=1.-smoothstep(.011,.014+fwidth(x)*.25,side);
 vec3 wall=vec3(.014,.017,.021)*(1.+.14*rib*aa)*(.58+.42*sin(bay*3.14159));
 vec3 white=vec3(.67,.78,.87);
 wall+=white*(.018+.14*exp(-band*1.35))*(.4+.6*smoothstep(0.,.15,seam));
 wall+=white*(2.5*lamps+.28*exp(-side*26.))*smoothstep(1.5,1.58,y);
 wall+=white*(2.*exp(-band*52.)+.28*exp(-band*8.));
 wall+=vec3(.55,.74,.14)*exp(-abs(y-.14)*36.);
 gl_FragColor=vec4(wall,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 12, 144, 1, true), material);
  wall.position.y = 5.95;
  return wall;
}
