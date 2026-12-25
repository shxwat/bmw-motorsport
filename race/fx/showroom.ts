import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { CircuitTheme } from '../track/circuits.ts';
import { contactShadow } from './contact-shadow.ts';

const conditions = {
  alpine: { rim: 0xffa66c, sky: 0xe9efff, reflection: 0.31 },
  city: { rim: 0xffac63, sky: 0xb6d5ff, reflection: 0.43 },
  rally: { rim: 0xffce93, sky: 0xeeeee6, reflection: 0.04 },
  pass: { rim: 0xc8e6ff, sky: 0xe5f6ff, reflection: 0.39 },
};

// The sky and horizon in the location photograph also light the paint. A pair
// of long overhead reflectors keeps the character lines readable on black cars.
function lighting(renderer: THREE.WebGLRenderer, image: THREE.Texture) {
  const studio = new THREE.Scene();
  const wrap = new THREE.Mesh(
    new THREE.SphereGeometry(40, 48, 32),
    new THREE.MeshBasicMaterial({
      map: image,
      side: THREE.BackSide,
      color: new THREE.Color(1.05, 1.35, 1.72),
    }),
  );
  wrap.rotation.y = -0.8;
  studio.add(wrap);
  const box = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 1.3),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 3.1, 3.6), side: THREE.DoubleSide }),
  );
  box.position.set(2, 5, 3);
  box.lookAt(0, 0, 0);
  const edge = box.clone();
  edge.position.set(-3, 3, -4);
  edge.lookAt(0, 0, 0);
  studio.add(box, edge);
  const probe = new THREE.PMREMGenerator(renderer);
  try {
    return probe.fromScene(studio, 0, 0.1, 60);
  } finally {
    probe.dispose();
    wrap.geometry.dispose();
    wrap.material.dispose();
    box.geometry.dispose();
    box.material.dispose();
  }
}

function groundReflection() {
  const strength = new THREE.Uniform(0.3);
  const floor = new Reflector(new THREE.PlaneGeometry(16, 16), {
    textureWidth: 640,
    textureHeight: 384,
    multisample: 0,
  });
  const material = floor.material as THREE.ShaderMaterial;
  material.fragmentShader = `
        uniform sampler2D tDiffuse;
        uniform float strength;
        varying vec4 vUv;
        float grain(vec2 v){return fract(52.982*fract(dot(v,vec2(.06711,.00584))));}
        void main(){
          float n=grain(gl_FragCoord.xy)-.5;
          vec2 p=vUv.xy/vUv.w + vec2(n*.006, n*.037);
          vec2 d=vec2(0.,.007);
          vec4 base=(texture2D(tDiffuse,p)*2.+texture2D(tDiffuse,p-d)+texture2D(tDiffuse,p+d))*.25;
          gl_FragColor=vec4(base.rgb,base.a*strength*(.85+n*.45));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`;
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.008;
  material.transparent = true;
  material.depthWrite = false;
  material.uniforms.strength = strength;
  return { floor, strength };
}

export function showroom(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  theme: CircuitTheme,
  redraw: () => void,
) {
  const key = new THREE.DirectionalLight(0xdbe7ff, 1.7);
  key.position.set(5, 5, 4);
  const rim = new THREE.DirectionalLight(0xffd4bb, 4.3);
  rim.position.set(-4, 2.7, -6);
  rim.castShadow = true;
  rim.shadow.camera.left = rim.shadow.camera.bottom = -5;
  rim.shadow.camera.right = rim.shadow.camera.top = 5;
  rim.shadow.camera.updateProjectionMatrix();
  rim.shadow.mapSize.set(1024, 1024);
  rim.shadow.normalBias = 0.01;
  const fill = new THREE.HemisphereLight(0xe9f1ff, 0x322f30, 0.66);
  const shadow = contactShadow();
  shadow.position.y = 0.001;
  const catcher = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 22),
    new THREE.ShadowMaterial({ opacity: 0.38, depthWrite: false }),
  );
  catcher.rotation.x = -Math.PI / 2;
  catcher.receiveShadow = true;
  const { floor: polished, strength } = groundReflection();
  scene.add(shadow, catcher, polished, key, rim, fill);
  const loader = new THREE.TextureLoader();
  let active: CircuitTheme | undefined;
  let probe: THREE.WebGLRenderTarget | undefined;
  function selectLocation(next: CircuitTheme) {
    if (active === next) return;
    active = next;
    const light = conditions[next];
    rim.color.setHex(light.rim);
    fill.color.setHex(light.sky);
    strength.value = light.reflection;
    const url = '/venues/' + next + '.webp';
    document.documentElement.style.setProperty('--location', `url("${url}")`);
    document.body.dataset.venue = next;
    redraw();
    loader.load(url, (texture) => {
      if (next === active) {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.MirroredRepeatWrapping;
        texture.repeat.x = 2;
        const old = probe;
        probe = lighting(renderer, texture);
        scene.environment = probe.texture;
        scene.environmentIntensity = 1.1;
        old?.dispose();
        redraw();
      }
      texture.dispose();
    });
  }
  selectLocation(theme);
  return { shadow, polished, selectLocation };
}
