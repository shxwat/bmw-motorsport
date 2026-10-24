import * as THREE from 'three';
import {
  EffectComposer,
  RenderPass,
  EffectPass,
  Effect,
  EffectAttribute,
  BlendFunction,
  SelectiveBloomEffect,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  BrightnessContrastEffect,
} from 'postprocessing';
import type { QualityTier } from './quality.ts';
export function createPostPipeline(renderer: THREE.WebGLRenderer) {
  const initialScene = new THREE.Scene(),
    initialCamera = new THREE.PerspectiveCamera();
  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
    multisampling: 0,
  });
  const render = new RenderPass(initialScene, initialCamera);
  const bloom = new SelectiveBloomEffect(initialScene, initialCamera, {
    intensity: 0.75,
    luminanceThreshold: 0.45,
    luminanceSmoothing: 0.25,
    mipmapBlur: true,
    resolutionScale: 0.5,
    radius: 0.6,
    levels: 5,
  });
  bloom.ignoreBackground = true;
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
 float amount=smoothstep(25.,75.,speed)*edge*(.006+boost*.025);
 vec3 c=inputColor.rgb*.6+texture2D(inputBuffer,uv-dir*amount).rgb*.25+texture2D(inputBuffer,uv-dir*amount*2.).rgb*.15;
 c+=vec3(.009,.04,.07)*boost*edge;c=mix(c,vec3(.65,.055,.015),impact*edge*.3);
 outputColor=vec4(c,inputColor.a);
 }`,
    { attributes: EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.SRC, uniforms },
  );
  const smaa = new SMAAEffect({ preset: SMAAPreset.MEDIUM });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  const vignette = new VignetteEffect({ offset: 0.35, darkness: 0.27 });
  composer.addPass(render);
  composer.addPass(bloomPass);
  composer.addPass(new EffectPass(initialCamera, motion));
  composer.addPass(
    new EffectPass(
      initialCamera,
      tone,
      new BrightnessContrastEffect({ brightness: -0.015, contrast: 0.12 }),
      smaa,
      vignette,
    ),
  );
  let scene: THREE.Scene | undefined,
    camera: THREE.Camera | undefined,
    width = 0,
    height = 0,
    ratio = 0;
  function refreshBloom(world: THREE.Scene) {
    bloom.selection.clear();
    world.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      const emissive = materials.some(
        (m) =>
          m instanceof THREE.MeshStandardMaterial &&
          m.emissive.getHex() > 0 &&
          m.emissiveIntensity > 0,
      );
      if ((o.layers.mask & 2) !== 0 || emissive) bloom.selection.add(o);
    });
  }
  return {
    setQuality(tier: QualityTier) {
      bloomPass.enabled = tier !== 'low';
      bloom.resolution.scale = tier === 'high' ? 0.65 : 0.45;
      // Keep a single compiled SMAA variant; live quality switches must not compile shaders.
    },
    refreshBloom,
    render(world: THREE.Scene, view: THREE.Camera, speed: number, boost = 0, impact = 0) {
      renderer.toneMapping = THREE.NoToneMapping;
      if (scene !== world) {
        scene = world;
        composer.setMainScene(world);
        refreshBloom(world);
      }
      if (camera !== view) {
        camera = view;
        composer.setMainCamera(view);
      }
      const size = renderer.getSize(new THREE.Vector2()),
        dpr = renderer.getPixelRatio();
      if (size.x !== width || size.y !== height || ratio !== dpr) {
        width = size.x;
        height = size.y;
        ratio = dpr;
        composer.setSize(width, height);
      }
      uniforms.get('speed')!.value = Math.abs(speed);
      uniforms.get('boost')!.value = boost;
      uniforms.get('impact')!.value = impact;
      composer.render();
    },
  };
}
