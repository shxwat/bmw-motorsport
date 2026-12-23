import * as THREE from 'three';
import type { CircuitDef } from './circuits.ts';
import { surfaceMap, surfaceMaterial } from './pbr.ts';

// Keep tyre wear in road space through bends. The two broad lines share the
// same lateral positions as the wheel depressions on the gravel circuit.
export function roadFinish(
  material: THREE.MeshStandardMaterial,
  theme: CircuitDef['theme'] | 'sealed',
  halfWidth: number,
) {
  const rally = theme === 'rally',
    wet = theme === 'pass';
  const grain = surfaceMap('worn_asphalt', 'diff');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: grain };
    shader.vertexShader =
      'attribute vec2 roadWear; varying vec2 wear; varying vec2 metres;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
   wear=roadWear;
   metres=vec2(uv.x-.5,uv.y)*32.;`,
      );
    shader.fragmentShader =
      'varying vec2 wear; varying vec2 metres;uniform sampler2D grain;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
   vec2 p=metres;
   float coarse=texture2D(grain,p/18.).g-.045;
   float striation=texture2D(grain,p*vec2(.36,.031)).g-.045;
   float ripple=texture2D(grain,p*vec2(.081,.009)).r-.064;
   float wheel=abs(p.x+.13*sin(p.y*.075)+.11*sin(p.y*.028)+ripple*.75);
   float groove=abs(abs(wheel-3.5)-.8);
   float rut=1.-smoothstep(.055,.31,groove+striation*1.55);
   float worn=1.-smoothstep(.12,1.13,groove+striation);
   float edge=smoothstep(${(halfWidth - 3.1).toFixed(2)},${halfWidth.toFixed(2)},wheel+coarse*7.);
   float mottling=clamp(1.+coarse*5.2+striation*4.2+ripple*2.5,.54,1.66);
   ${
     rally
       ? `
    vec3 shale=texture2D(gravel,p*.24).rgb;
    float pebbles=smoothstep(-.035,.16,coarse+.078*edge+.045*ripple-.055*worn);
    vec3 soil=diffuseColor.rgb;
    diffuseColor.rgb=mix(soil,shale*vec3(.47,.31,.19),.72*pebbles);
    diffuseColor.rgb*=mottling*(1.-.38*rut-.19*worn-.36*edge);
   `
       : `
    // Road-space detail fades below pixel size. All paint receives shadows,
    // aggregate and surface normals without extra meshes crossing the asphalt.
    float fine=texture2D(grain,p*.78).g-.045;
    float width=clamp(fwidth(p.x),.012,.12);
    float verge=${halfWidth.toFixed(2)}-abs(p.x);
    float trackX=p.x-wear.x*${(halfWidth * 0.61).toFixed(2)}-.16*sin(.052*p.y)-.34*ripple;
    float tyrePair=abs(abs(trackX)-.82);
    float rubber=1.-smoothstep(.28,2.65,abs(trackX)+striation*2.);
    float skid=(1.-smoothstep(.064,.16+width,tyrePair))*(.07+.56*wear.y);
    float mixStone=clamp(1.+fine*6.+coarse*2.+striation*1.85,.58,1.65);
    float joint=abs(abs(p.x+.14*ripple)-2.67);
    float tar=1.-smoothstep(.008,.024+width,joint);
    float repair=smoothstep(.018,.063,ripple+coarse*.24);
    diffuseColor.rgb*=mixStone*mottling*(1.-.24*rubber-skid*.8-.15*tar+.16*repair);
    diffuseColor.rgb*=1.-.17*worn-.08*rut+.19*edge;
    float enamel=clamp(.74+fine*3.-coarse*2.,.23,.9);
    float paint=1.-smoothstep(.064,.076+width,abs(verge-.56)+.07*striation);
    vec3 ivory=vec3(.63,.62,.55);
    ${
      theme === 'alpine'
        ? `
      float stripe=1.-smoothstep(.35,.40+width,verge);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.027,.21,.135),stripe*enamel);
      // Timing line at distance zero, two rows of 45 cm squares.
      float timing=1.-smoothstep(.89,.91+fwidth(p.y),p.y);
      float checks=mod(floor(p.x/.45)+floor(p.y/.45),2.);
      checks=mix(checks,.5,smoothstep(.14,.54,fwidth(p.y)));
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.014),ivory,checks),timing*enamel);
    `
        : theme === 'city'
          ? `
      float lane=min(abs(p.x),abs(abs(p.x)-4.2));
      float dashes=1.-smoothstep(1.5,1.6+min(.66,fwidth(p.y)),abs(mod(p.y,9.)-4.5));
      paint=max(paint,dashes*(1.-smoothstep(.055,.074+width,lane)));
      float grate=(1.-smoothstep(.16,.2+width,abs(verge-.26)))*(1.-smoothstep(.38,.4+min(.3,fwidth(p.y)),abs(mod(p.y,32.)-16.)));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.025+.04*step(.5,fract(p.y*14.))),grate);
    `
          : wet
            ? `
      float slush=1.-smoothstep(.03,1.19,verge+coarse*6.+striation*5.+ripple*3.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.35,.38,.41)*mixStone,slush*.83);
      float center=1.-smoothstep(.042,.06+width,abs(abs(p.x)-.13));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.41,.047),center*enamel*.87);
    `
            : `
      paint*=.58;
    `
    }
    diffuseColor.rgb=mix(diffuseColor.rgb,ivory,paint*enamel);
   `
   }`,
      );
    if (rally) {
      shader.uniforms.gravel = { value: surfaceMap('gravel_floor_02', 'diff') };
      shader.fragmentShader =
        'uniform sampler2D gravel;\n' +
        shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
    roughnessFactor=clamp(.94-.10*rut-.055*worn+striation, .74,1.);`,
        );
    }
    if (!wet && !rally) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+.1-.13*rubber-.19*skid-.13*tar+.11*edge,.38,.94);`,
      );
    }
    if (wet) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
      float pools=texture2D(grain,p*vec2(.058,.029)).r;
      float film=smoothstep(.006,.14,pools+.87*striation+.46*ripple-.019*worn+.022*edge);
      roughnessFactor=mix(.51,.155,film);
      diffuseColor.rgb*=1.-.32*film;
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
      normal=normalize(mix(normal,nonPerturbedNormal,.69*film));`,
        )
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
      gl_FragColor.a=.79-.49*film;`,
        );
    }
  };
  material.customProgramCacheKey = () => 'roadFinish-' + halfWidth + theme;
}

export function alpineGround(rally: boolean) {
  const ground = surfaceMaterial(rally ? 'forrest_ground_01' : 'gravel_floor_02', {
    repeat: [210, 210],
    metalness: 0,
  });
  const snow = surfaceMap('snow_field_aerial', 'diff');
  const drifts = surfaceMap('snow_field_aerial', 'nor_gl');
  ground.onBeforeCompile = (s) => {
    s.uniforms.snow = { value: snow };
    s.uniforms.drifts = { value: drifts };
    s.vertexShader =
      'varying vec3 groundP; varying float groundY;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
    groundP=position;groundY=normal.y;`,
      );
    s.fragmentShader =
      'uniform sampler2D snow,drifts;varying vec3 groundP;varying float groundY;\n' +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
    vec2 uvHill=groundP.xz+groundP.y*vec2(.27,.44);
    vec3 fresh=texture2D(snow,uvHill*.025).rgb;
    float field=texture2D(snow,uvHill*.0063).r;
    float cover=smoothstep(${rally ? '93.,152.' : '35.,95.'}, groundP.y+70.*field+52.*fresh.g+45.*(groundY-.93));
    vec3 earth=diffuseColor.rgb*${rally ? 'vec3(1.32,1.58,1.27)' : 'vec3(.16,.15,.14)'}*(.54+field);
    diffuseColor.rgb=mix(earth,vec3(.63,.72,.8)*(.34+fresh.r*1.13+field*.54),cover);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
      vec3 wind=texture2D(drifts,uvHill*.025).xyz*2.-1.;
      normal=normalize(mix(normal,tbn*wind,cover));`,
        );
  };
  ground.customProgramCacheKey = () => 'alpineGround-' + rally;
  return ground;
}

// Blend three projections in world metres. The same rock strata cross
// neighbouring boulders without seams at the edges of their local UVs.
export function cliffMaterial(rally: boolean) {
  const stone = new THREE.MeshStandardMaterial({ roughness: 0.83 });
  const face = surfaceMap('dark_rock_02', 'diff'),
    ao = surfaceMap('dark_rock_02', 'arm'),
    relief = surfaceMap('dark_rock_02', 'nor_gl');
  const snow = surfaceMap('snow_field_aerial', 'diff');
  stone.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      face: { value: face },
      relief: { value: relief },
      ledge: { value: ao },
      snow: { value: snow },
    });
    s.vertexShader =
      'varying vec3 cliff;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      cliff=(instanceMatrix*vec4(position,1.)).xyz;`,
      );
    s.fragmentShader =
      `varying vec3 cliff;uniform sampler2D face,relief,ledge,snow;
    vec3 projectStone(sampler2D tex,vec3 p,vec3 w){
     return texture2D(tex,p.zy).rgb*w.x + texture2D(tex,p.xz).rgb*w.y + texture2D(tex,p.xy).rgb*w.z;
    }\n` +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
     vec3 rockN=inverseTransformDirection(normalize(vNormal),viewMatrix);
     vec3 w=pow(abs(rockN),vec3(4.));
     w/=max(.0001,dot(w,vec3(1.)));
     vec3 st=cliff/12.;
     st.y+=st.x*.22-st.z*.15+.08*sin(st.z+st.x);
     vec3 grain=projectStone(face,st,w);
     float cavity=projectStone(ledge,st,w).r;
     float faults=texture2D(snow,(st.xy+vec2(.73,-.3)*st.z)*.69).r;
     float dust=smoothstep(.25,.91,rockN.y+.72*faults+cliff.y*.002);
     vec3 granite=grain*vec3(1.72,2.,2.24)*(.49+faults*1.83)*pow(cavity,2.);
     diffuseColor.rgb=mix(granite,${rally ? 'vec3(.076,.085,.044)' : 'vec3(.62,.69,.74)'}*(.38+faults),dust);
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      vec2 nx=texture2D(relief,st.zy).rg*2.-1.;
      vec2 ny=texture2D(relief,st.xz).rg*2.-1.;
      vec2 nz=texture2D(relief,st.xy).rg*2.-1.;
      vec3 detail=vec3(0.,nx.y,nx.x)*w.x+vec3(ny.x,0.,ny.y)*w.y+vec3(nz,0.)*w.z;
      normal=normalize(normal+mat3(viewMatrix)*detail*(1.25-.65*dust));`,
        );
  };
  stone.customProgramCacheKey = () => 'cliff-' + rally;
  return stone;
}
