import * as THREE from 'three';
/** Procedural liveries painted in the body shader: one program for all, switched by uniform. */
export const LIVERIES = [
  { id: 'twin', name: 'Twin Stripes' },
  { id: 'msport', name: 'M Tricolour' },
  { id: 'camo', name: 'Prototype Camo' },
  { id: 'art', name: 'Art Car' },
  { id: 'fade', name: 'Split Fade' },
  { id: 'sash', name: 'Race Sash' },
  { id: 'side', name: 'Side Bar' },
  { id: 'clean', name: 'Clean' },
] as const;
export type LiveryId = (typeof LIVERIES)[number]['id'];
const PATTERN: Record<LiveryId, number> = {
  twin: 0,
  sash: 1,
  side: 2,
  msport: 3,
  camo: 4,
  art: 5,
  fade: 6,
  clean: 7,
};
export interface LiveryHandle {
  set(
    livery: LiveryId,
    ink: string,
    ink2?: string,
    digits?: string,
    badge?: 'auto' | 'on' | 'off',
  ): void;
}
function drawNumber(canvas: HTMLCanvasElement, number: string, accent: string) {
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
}
function numberTexture(number: string, accent: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  drawNumber(canvas, number, accent);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
export function applyRaceLivery(
  root: THREE.Object3D,
  livery: LiveryId,
  accent: string,
  number: string,
  accent2 = '#101820',
): LiveryHandle {
  const uniforms = {
    raceInk: { value: new THREE.Color(accent) },
    raceInk2: { value: new THREE.Color(accent2) },
    raceNumber: { value: null as THREE.Texture | null },
    // The waistline and door handle height differ on each body shell.
    plateHeight: {
      value:
        root.userData.modelId === 'z4'
          ? 0.26
          : root.userData.modelId === 'e30'
            ? 0.27
            : root.userData.modelId === 'm3'
              ? 0.31
              : 0.375,
    },
    raceBadge: { value: -1 },
    racePattern: { value: PATTERN[livery] },
    raceAero: { value: root.userData.modelId === 'm4' ? 1 : 0 },
  };
  const handle: LiveryHandle = {
    set(next, ink, ink2, digits = number, badge = 'auto') {
      uniforms.raceBadge.value = badge === 'auto' ? -1 : Number(badge === 'on');
      const plate = uniforms.raceNumber.value;
      if (plate && (digits !== number || ink !== accent)) {
        drawNumber(plate.image, digits, ink);
        plate.needsUpdate = true;
        number = digits;
        accent = ink;
      }
      uniforms.racePattern.value = PATTERN[next];
      uniforms.raceInk.value.set(ink);
      if (ink2) uniforms.raceInk2.value.set(ink2);
    },
  };
  // Keep the GTR's authored blue/silver #42 race livery and sponsor artwork.
  if (root.userData.modelId === 'gtr') return handle;
  const texture = numberTexture(number, accent);
  uniforms.raceNumber.value = texture;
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
      Object.assign(shader.uniforms, uniforms);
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
        `#include <common>
varying vec3 vRacePos;varying vec3 vRaceNormal;uniform vec3 raceInk;uniform vec3 raceInk2;uniform sampler2D raceNumber;uniform float plateHeight;uniform int raceBadge;uniform int racePattern;uniform float raceAero;
float raceHash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float raceNoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(raceHash(i),raceHash(i+vec3(1,0,0)),f.x),mix(raceHash(i+vec3(0,1,0)),raceHash(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(raceHash(i+vec3(0,0,1)),raceHash(i+vec3(1,0,1)),f.x),mix(raceHash(i+vec3(0,1,1)),raceHash(i+vec3(1,1,1)),f.x),f.y),f.z);}`,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
    float aero=raceAero*max((1.-smoothstep(.27,.32,vRacePos.y))*smoothstep(1.75,1.85,-vRacePos.z),max((1.-smoothstep(.015,.045,vRacePos.y))*smoothstep(1.8,1.95,vRacePos.z),smoothstep(1.12,1.2,vRacePos.y)*(1.-smoothstep(.65,.85,abs(vRacePos.z)))));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.016,.022),aero);
    vec3 rn=normalize(vRaceNormal);
    float top=smoothstep(.35,.7,abs(rn.y))*smoothstep(.45,.8,vRacePos.y);
    float stripe=0.;
    vec3 ink=raceInk;
    bool numbered=raceBadge<0?racePattern<4:raceBadge==1;
    if(racePattern==0)stripe=(1.-smoothstep(.055,.075,abs(abs(vRacePos.x)-.18)))*top;
    else if(racePattern==1)stripe=(1.-smoothstep(.11,.13,abs(vRacePos.x+.12*vRacePos.z)))*top;
    else if(racePattern==2)stripe=smoothstep(.62,.8,abs(vRacePos.x))*(1.-smoothstep(.08,.14,abs(vRacePos.y-.55)))*(1.-smoothstep(1.2,1.5,abs(vRacePos.z)));
    else if(racePattern==3){
     // M tricolour: light blue, dark blue, red over the bonnet, roof and boot, plus a sill flash.
     float band=vRacePos.x+.20*vRacePos.z;
     float sill=smoothstep(.6,.75,abs(rn.x))*(1.-smoothstep(.05,.08,abs(vRacePos.y-.36)));
     float b=abs(rn.x)>.6?vRacePos.z*.5+(vRacePos.y-.36)*2.2:band;
     stripe=max((1.-smoothstep(.10,.12,abs(band)))*top,sill*(1.-smoothstep(.10,.12,abs(b))));
     ink=b<-.035?vec3(.02,.38,.72):(b<.035?vec3(.015,.045,.22):vec3(.72,.015,.045));
    }
    else if(racePattern==4){
     // BMW prototype swirl camo: three tones of warped noise across the whole shell.
     vec3 q=vRacePos*vec3(2.4,2.4,1.7);
     float n=raceNoise(q+1.7*raceNoise(q*1.3+7.1));
     float swirl=abs(fract(n*3.2)-.5)*2.;
     stripe=1.;
     ink=mix(vec3(.018),vec3(.82,.83,.84),smoothstep(.42,.48,swirl));
     ink=mix(ink,vec3(.32,.34,.36),smoothstep(.78,.84,swirl));
    }
    else if(racePattern==5){
     // Art car: bold slanted colour blocks with black outlines.
     float d=vRacePos.z*2.1+vRacePos.y*2.6+sin(vRacePos.x*3.+vRacePos.z*2.3)*.45;
     float cell=floor(d),edge=abs(fract(d)-.5);
     float h=fract(cell*.618+.13);
     vec3 c=h<.2?diffuseColor.rgb:h<.36?raceInk:(h<.52?raceInk2:(h<.68?vec3(.62,.36,0.):(h<.84?vec3(.72):vec3(.5,.005,.012))));
     stripe=1.;
     ink=mix(c,vec3(.012),smoothstep(.455,.475,edge));
    }
    else if(racePattern==6){
     // Split fade: accent lower body, a pinstripe, then the paint above.
     float line=.6+.06*sin(vRacePos.z*1.9)-.05*vRacePos.z;
     stripe=1.-smoothstep(line-.02,line+.02,vRacePos.y);
     float pin=(1.-smoothstep(.008,.016,abs(vRacePos.y-line-.045)))*smoothstep(.5,.7,abs(rn.x));
     ink=mix(raceInk,raceInk2,pin);
     stripe=max(stripe,pin);
    }
    #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
    ink*=vColor.rgb;
    #endif
    float raceCover=clamp(stripe,0.,1.)*.95*(1.-aero);
    diffuseColor.rgb=mix(diffuseColor.rgb,ink,raceCover);
    vec2 numberUv=vec2(.5+(vRacePos.z-.065)/.62,(vRacePos.y-plateHeight)/.359);
    if(numbered && abs(rn.x)>.65 && numberUv.x>0. && numberUv.x<1. && numberUv.y>0. && numberUv.y<1.){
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
          '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.08,aero);metalnessFactor=mix(metalnessFactor,min(metalnessFactor,.12),raceCover);',
        );
    };
    material.customProgramCacheKey = () => 'race-livery-v3';
    material.needsUpdate = true;
  });
  root.userData.raceLivery = handle;
  return handle;
}
