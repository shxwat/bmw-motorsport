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
    intensity: 0.47,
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
  ]);
  const motion = new Effect(
    'ArcadeMotion',
    `
 uniform float speed;uniform float boost;uniform float impact;
 void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
 vec2 dir=uv-vec2(.5,.49);float edge=smoothstep(.18,.66,length(dir));
 float amount=smoothstep(15.,65.,speed)*edge*(.021+boost*.047);
 vec3 c=inputColor.rgb;
 if(amount>.0002){
   vec2 stepUV=dir*amount*.25;
   c=c*.36+texture2D(inputBuffer,uv-stepUV).rgb*.26+texture2D(inputBuffer,uv-2.*stepUV).rgb*.19
      +texture2D(inputBuffer,uv-3.*stepUV).rgb*.12+texture2D(inputBuffer,uv-4.*stepUV).rgb*.07;
 }
 float luma=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(luma),c,1.10)*mix(vec3(.91,.99,1.07),vec3(1.06,1.015,.95),smoothstep(.075,.85,luma));
 c+=vec3(.009,.04,.07)*boost*edge;c=mix(c,vec3(.65,.055,.015),impact*edge*.3);
 outputColor=vec4(c,inputColor.a);
 }`,
    { attributes: EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.SRC, uniforms },
  );
  const smaa = new SMAAEffect({ preset: SMAAPreset.MEDIUM });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  const vignette = new VignetteEffect({ offset: 0.35, darkness: 0.27 });
  composer.addPass(render);
  const road = wet ? wetRoadPass(initialCamera) : undefined;
  if (road) composer.addPass(road.pass);
  composer.addPass(bloomPass);
  composer.addPass(new EffectPass(initialCamera, motion));
  composer.addPass(
    new EffectPass(
      initialCamera,
      tone,
      new BrightnessContrastEffect({ brightness: -0.02, contrast: 0.2 }),
      smaa,
      vignette,
    ),
  );
  let scene: THREE.Scene | undefined,
    camera: THREE.Camera | undefined,
    width = 0,
    height = 0,
    ratio = 0;
  const size = new THREE.Vector2();
  return {
    setQuality(tier: QualityTier) {
      if (road) road.pass.enabled = tier !== 'low';
      bloomPass.enabled = tier !== 'low';
      bloom.resolution.scale = tier === 'high' ? 0.65 : 0.45;
      // Keep a single compiled SMAA variant; live quality switches must not compile shaders.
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
