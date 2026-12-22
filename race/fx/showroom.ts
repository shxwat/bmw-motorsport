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
 float x=vUv.x*36., y=vUv.y*12.;
 float bay=fract(x);
 float rib=cos(x*6.2831853*10.);
 float aa=1.-smoothstep(.012,.05,fwidth(x));
 float lamp=abs(bay-.5);
 float strip=1.-smoothstep(.006,.012+fwidth(x),lamp);
 float mask=smoothstep(.25,.5,y)*(1.-smoothstep(3.8,4.1,y));
 vec3 tint=mix(vec3(.09,.42,1.),vec3(.61,.82,1.),step(.5,fract(floor(x)*.25)));
 vec3 wall=vec3(.012,.022,.042)*(1.+.25*rib*aa)*(.6+.4*sin(bay*3.14159));
 wall+=tint*mask*(strip*2.6+.31*exp(-lamp*19.)+.06*exp(-lamp*4.));
 wall+=vec3(.11,.18,.24)*exp(-abs(y-.09)*20.);
 gl_FragColor=vec4(wall,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 12, 144, 1, true), material);
  wall.position.y = 5.95;
  return wall;
}
