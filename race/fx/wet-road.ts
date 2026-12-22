import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute, EffectPass } from 'postprocessing';

/** Short screen-space ray march over the existing scene depth. Offscreen
 * reflections and misses retain the HDR environment from the asphalt material. */
export function wetRoadPass(camera: THREE.PerspectiveCamera) {
  const projection = new THREE.Uniform(new THREE.Matrix4());
  const inverse = new THREE.Uniform(new THREE.Matrix4());
  const reflection = new Effect(
    'WetRoad',
    `
 uniform mat4 proj;
 uniform mat4 invProj;
 vec3 positionAt(vec2 uv,float z) {
   vec4 p=invProj*vec4(uv*2.-1.,z*2.-1.,1.);
   return p.xyz/p.w;
 }
 void mainImage(const in vec4 inputColor,const in vec2 uv,const in float depth,out vec4 outputColor) {
   // Non-finite HDR highlights would spread through the bloom mip chain.
   vec3 base=clamp(inputColor.rgb,vec3(0.),vec3(24.));
   if(any(isnan(base))) base=vec3(.08);
   outputColor=vec4(base,1.);
   vec3 p=positionAt(uv,depth);
   vec3 plane=cross(dFdx(p),dFdy(p));
   if(dot(plane,plane)<1.e-16) return;
   vec3 n=normalize(plane);
   if(inputColor.a>.91 || p.z < -75. || depth>=1.) return;
   vec3 view=normalize(p);
   vec3 ray=reflect(view,n);
   float grazing=clamp(1.+dot(n,view),0.,1.);
   float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
   vec2 coord=uv;
   float prev=0.;
   for(int i=0;i<10;i++){
     float f=float(i)+noise*.55+.65;
     float stepD=.105*f+.118*f*f;
     vec3 pt=p+.042*n+ray*stepD;
     vec4 clip=proj*vec4(pt,1.);
     if(clip.w<.01) break;
     coord=clip.xy/clip.w*.5+.5;
     if(any(lessThan(coord,vec2(0.))) || any(greaterThan(coord,vec2(1.)))) break;
     float gap=positionAt(coord, readDepth(coord)).z-pt.z;
     if(gap>0. && gap<.45+stepD*.32) {
       // Refine the hit to keep wheels in contact with their reflections.
       for(int j=0;j<3;j++){
         float mid=.5*(prev+stepD);
         vec3 q=p+.042*n+ray*mid;
         vec4 c=proj*vec4(q,1.);
         vec2 at=c.xy/c.w*.5+.5;
         if(positionAt(at,readDepth(at)).z>q.z){stepD=mid;coord=at;}
         else prev=mid;
       }
       vec3 reflected=texture2D(inputBuffer,coord+vec2(0.,(noise-.5)*.009)).rgb;
       float fade=1.-smoothstep(7.,13.,stepD);
       float amount=fade*(1.-inputColor.a)*(.25+.63*grazing);
       if(!any(isnan(reflected)) && !isnan(amount))
         outputColor.rgb=mix(base,clamp(reflected,vec3(0.),vec3(3.)),amount);
       break;
     }
     prev=stepD;
   }
 }`,
    {
      attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION,
      blendFunction: BlendFunction.SRC,
      uniforms: new Map([
        ['proj', projection],
        ['invProj', inverse],
      ]),
    },
  );
  const pass = new EffectPass(camera, reflection);
  return {
    pass,
    update(view: THREE.Camera) {
      projection.value.copy(view.projectionMatrix);
      inverse.value.copy(view.projectionMatrixInverse);
    },
  };
}
