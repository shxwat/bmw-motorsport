import { wetRoadPass } from './wet-road.ts';
import * as THREE from 'three';
import {
  EffectComposer,
  RenderPass,
  EffectPass,
  Effect,
  EffectAttribute,
  BlendFunction,
  BloomEffect,
  FXAAEffect,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  BrightnessContrastEffect,
} from 'postprocessing';
import type { QualityTier } from './quality.ts';
export function createPostPipeline(renderer: THREE.WebGLRenderer, wet = false) {
  const initialScene = new THREE.Scene(),
    initialCamera = new THREE.PerspectiveCamera();
  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
    multisampling: 0,
  });
  const render = new RenderPass(initialScene, initialCamera);
  const bloom = new BloomEffect({
    intensity: 0.26,
    luminanceThreshold: 1.18,
    luminanceSmoothing: 0.25,
    mipmapBlur: true,
    resolutionScale: 0.5,
    radius: 0.6,
    levels: 4,
  });

  const bloomPass = new EffectPass(initialCamera, bloom);
  const uniforms = new Map([
    ['speed', new THREE.Uniform(0)],
    ['boost', new THREE.Uniform(0)],
    ['impact', new THREE.Uniform(0)],
    ['occlude', new THREE.Uniform(1)],
  ]);
  const motion = new Effect(
    'ArcadeMotion',
    `
 uniform float speed;uniform float boost;uniform float impact;
 uniform float occlude;
 // Symmetric depth pairs approximate contact occlusion. Flat surfaces
 // cancel one another and distant silhouettes fall outside the radius.
 float nearby(float centre,vec2 uv){
   float delta=centre+getViewZ(readDepth(uv));
   return clamp(delta*8.,-1.,1.)*(1.-smoothstep(.24,1.7,abs(delta)));
 }
 float contact(vec2 uv,float depth){
   float z=-getViewZ(depth);
   if(occlude<.5||z>52.||z<.2)return 1.;
   vec2 stepSize=vec2(.56,1.)*clamp(.13/z,.0017,.019);
   float shade=0.;
   for(int i=0;i<4;i++){
     if(occlude<.9 && i>=2) break;
     vec2 span=stepSize*vec2(cos(float(i)*2.4),sin(float(i)*2.4))*(.4+float(i)*.27);
     shade+=max(0.,nearby(z,uv+span)+nearby(z,uv-span)-.08);
   }
   return 1.-min(.36,shade*.085)*(1.-smoothstep(20.,52.,z));
 }
 void mainImage(const in vec4 inputColor,const in vec2 uv,const in float depth,out vec4 outputColor){
 vec2 dir=uv-vec2(.5,.49);float edge=smoothstep(.18,.66,length(dir));
 float amount=smoothstep(15.,65.,speed)*edge*(.013+boost*.034);
 vec3 c=inputColor.rgb;
 if(amount>.0002){
   vec2 stepUV=dir*amount*.25;
   c=c*.36+texture2D(inputBuffer,uv-stepUV).rgb*.26+texture2D(inputBuffer,uv-2.*stepUV).rgb*.19
      +texture2D(inputBuffer,uv-3.*stepUV).rgb*.12+texture2D(inputBuffer,uv-4.*stepUV).rgb*.07;
 }
 c*=contact(uv,depth);
 float luma=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(luma),c,.97)*mix(vec3(.91,.99,1.07),vec3(1.06,1.015,.95),smoothstep(.075,.85,luma));
 c+=vec3(.009,.04,.07)*boost*edge;c=mix(c,vec3(.65,.055,.015),impact*edge*.3);
 outputColor=vec4(c,inputColor.a);
 }`,
    {
      attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION,
      blendFunction: BlendFunction.SRC,
      uniforms,
    },
  );
  const smaa = new SMAAEffect({ preset: SMAAPreset.MEDIUM });
  const resolve = (aa: FXAAEffect | SMAAEffect) =>
    new EffectPass(
      initialCamera,
      aa,
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
      new BrightnessContrastEffect({ brightness: -0.012, contrast: 0.14 }),
      new VignetteEffect({ offset: 0.35, darkness: 0.18 }),
    );
  const fxaa = new FXAAEffect();
  fxaa.samples = 5;
  const sport = resolve(fxaa),
    cinematic = resolve(smaa);
  composer.addPass(render);
  const road = wetRoadPass(initialCamera);
  composer.addPass(road.pass);
  road.pass.enabled = wet;
  composer.addPass(bloomPass);
  composer.addPass(new EffectPass(initialCamera, motion));
  composer.addPass(sport);
  composer.addPass(cinematic);
  sport.renderToScreen = true;
  sport.enabled = false;
  let scene: THREE.Scene | undefined,
    camera: THREE.Camera | undefined,
    width = 0,
    height = 0,
    ratio = 0;
  const size = new THREE.Vector2();
  return {
    setWet(enabled: boolean) {
      wet = enabled;
    },
    setQuality(tier: QualityTier) {
      uniforms.get('occlude')!.value = tier === 'low' ? 0 : tier === 'sport' ? 0.7 : 1;
      road.pass.enabled = wet && tier !== 'low';
      bloomPass.enabled = tier !== 'low';
      bloom.resolution.scale = tier === 'high' ? 0.65 : tier === 'sport' ? 0.33 : 0.45;
      // Sport resolves edges in the colour pass, saving SMAA edge and weight buffers.
      sport.enabled = tier === 'sport';
      cinematic.enabled = !sport.enabled;
    },

    render(world: THREE.Scene, view: THREE.Camera, speed: number, boost = 0, impact = 0) {
      renderer.toneMapping = THREE.NoToneMapping;
      if (scene !== world) {
        scene = world;
        composer.setMainScene(world);
      }
      if (camera !== view) {
        camera = view;
        composer.setMainCamera(view);
      }
      renderer.getSize(size);
      const dpr = renderer.getPixelRatio();
      if (size.x !== width || size.y !== height || ratio !== dpr) {
        width = size.x;
        height = size.y;
        ratio = dpr;
        composer.setSize(width, height);
      }
      uniforms.get('speed')!.value = Math.abs(speed);
      uniforms.get('boost')!.value = boost;
      uniforms.get('impact')!.value = impact;
      road?.update(view);
      composer.render();
    },
  };
}
