import * as THREE from 'three';
export function applyRaceLivery(
  root: THREE.Object3D,
  index: number,
  accent: string,
  number: string,
) {
  // Keep the GTR's authored blue/silver #42 race livery and sponsor artwork.
  if (root.userData.modelId === 'gtr') return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e8ecea';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#111e2a';
  ctx.font = '900 80px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(number, 64, 68);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 128, 12);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  root.userData.raceLiveryTexture = texture;
  const decorated = new Set<THREE.Material>();
  root.traverse((o) => {
    if (
      !(o instanceof THREE.Mesh) ||
      !(o.material instanceof THREE.MeshPhysicalMaterial) ||
      o.material.transparent ||
      o.material.clearcoat === 0 ||
      o.material.userData.racePaint === false ||
      decorated.has(o.material)
    )
      return;
    const material = o.material,
      previous = material.onBeforeCompile.bind(material);
    decorated.add(material);
    material.onBeforeCompile = (shader, renderer) => {
      previous(shader, renderer);
      shader.uniforms.raceInk = { value: new THREE.Color(accent) };
      shader.uniforms.raceNumber = { value: texture };
      shader.uniforms.racePattern = { value: index % 3 };
      shader.uniforms.raceAero = { value: root.userData.modelId === 'm4' ? 1 : 0 };
      shader.uniforms.raceHeritage = { value: root.userData.modelId === 'e30' ? 1 : 0 };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vRacePos;varying vec3 vRaceNormal;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvRacePos=position;vRaceNormal=normal;',
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vRacePos;varying vec3 vRaceNormal;uniform vec3 raceInk;uniform sampler2D raceNumber;uniform int racePattern;uniform float raceAero;uniform float raceHeritage;',
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
    float aero=raceAero*max((1.-smoothstep(.27,.32,vRacePos.y))*smoothstep(1.75,1.85,-vRacePos.z),max((1.-smoothstep(.015,.045,vRacePos.y))*smoothstep(1.8,1.95,vRacePos.z),smoothstep(1.12,1.2,vRacePos.y)*(1.-smoothstep(.65,.85,abs(vRacePos.z)))));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.016,.022),aero);
    float top=smoothstep(.35,.7,abs(normalize(vRaceNormal).y))*smoothstep(.45,.8,vRacePos.y);
    float stripe=1.-smoothstep(.055,.075,abs(abs(vRacePos.x)-.18));
    if(racePattern==1)stripe=1.-smoothstep(.11,.13,abs(vRacePos.x+.12*vRacePos.z));
    if(racePattern==2)stripe=smoothstep(.62,.8,abs(vRacePos.x))*(1.-smoothstep(.08,.14,abs(vRacePos.y-.55)))*(1.-smoothstep(1.2,1.5,abs(vRacePos.z)));
    else stripe*=top;
    vec3 ink=raceInk;
    if(raceHeritage>.5){
     float band=vRacePos.x+.20*vRacePos.z;
     stripe=(1.-smoothstep(.10,.12,abs(band)))*top;
     ink=band<-.035?vec3(.02,.38,.72):(band<.035?vec3(.015,.045,.22):vec3(.72,.015,.045));
    }
    #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
    ink*=vColor.rgb;
    #endif
    diffuseColor.rgb=mix(diffuseColor.rgb,ink,stripe*.93*(1.-aero));
    vec2 numberUv=vec2(.5+vRacePos.z/.75,(vRacePos.y-.48)/.44);
    if(abs(normalize(vRaceNormal).x)>.65 && numberUv.x>0. && numberUv.x<1. && numberUv.y>0. && numberUv.y<1.){
     numberUv.x=mix(numberUv.x,1.-numberUv.x,step(0.,vRacePos.x));
     vec3 label=texture2D(raceNumber,numberUv).rgb;
     #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
     label*=vColor.rgb;
     #endif
     diffuseColor.rgb=label;
    }
   `,
      );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.65,aero);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.08,aero);',
        );
    };
    material.customProgramCacheKey = () => `race-livery-v2-${index % 3}`;
    material.needsUpdate = true;
  });
}
