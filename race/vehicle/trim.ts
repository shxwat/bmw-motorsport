import * as THREE from 'three';
import type { BmwModelId, RaceModel } from './roster.ts';

// Geometry in the normalized race-car frame. These anchors follow the
// projector lenses and the sloped recess on each individual boot lid.
interface Trim {
  lamps: [number, number, number][];
  tag: [height: number, z: number, slope: number, width: number];
}
const trim: Record<BmwModelId, Trim> = {
  m4: {
    lamps: [
      [0.552, 0.516, 2.222],
      [0.684, 0.525, 2.146],
    ],
    tag: [0.598, -2.285, 0.254, 0.44],
  },
  m5: {
    lamps: [
      [0.57, 0.524, 2.327],
      [0.695, 0.531, 2.25],
    ],
    tag: [0.604, -2.375, 0.235, 0.454],
  },
  m3: {
    lamps: [
      [0.456, 0.421, 2.045],
      [0.598, 0.42, 2.009],
    ],
    tag: [0.572, -2.121, 0.205, 0.313],
  },
  e30: {
    lamps: [
      [0.421, 0.451, 2.04],
      [0.586, 0.452, 2.014],
    ],
    tag: [0.458, -2.068, 0.194, 0.448],
  },
  z4: {
    lamps: [
      [0.551, 0.411, 1.979],
      [0.66, 0.425, 1.909],
    ],
    tag: [0.522, -2.119, 0.32, 0.35],
  },
  gtr: {
    lamps: [
      [0.49, 0.422, 2.1],
      [0.632, 0.423, 2.039],
    ],
    tag: [0.58, -2.135, 0.218, 0.294],
  },
};

/** Directional bloom in one draw, clipped by the body when seen from behind. */
export function fitRunningLights(model: RaceModel) {
  const points = trim[model.id].lamps.flatMap(([x, y, z]) => [x, y, z, -x, y, z]);
  const lens = new THREE.BufferGeometry();
  lens.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      light: {
        value: model.id === 'e30' ? new THREE.Color(1, 0.81, 0.52) : new THREE.Color(0.71, 0.86, 1),
      },
    },
    vertexShader: `varying float power;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      float angle=dot(normalize(-p.xyz),normalize(modelViewMatrix[2].xyz));
      power=smoothstep(.11,.76,angle)*(1.-smoothstep(48.,134.,-p.z));
      gl_PointSize=clamp(128.*projectionMatrix[1][1]/max(.1,-p.z),2.,95.);
      p.z+=.029;
      gl_Position=projectionMatrix*p;
    }`,
    fragmentShader: `varying float power;
    uniform vec3 light;
    void main(){
      vec2 coord=gl_PointCoord*2.-1.;
      float r=dot(coord,coord);
      float core=exp(-112.*r)*6.8+exp(-23.*r)*.52+exp(-5.*r)*.113;
      float streak=exp(-abs(coord.y)*62.-9.*coord.x*coord.x)*.29;
      float glow=(core+streak)*power;
      // The garage canvas is transparent. Carry coverage in alpha to keep
      // the corner of a point sprite from masking its photographic backdrop.
      gl_FragColor=vec4(light*max(1.,glow),min(1.,glow));
    }`,
  });
  const lights = new THREE.Points(lens, mat);
  lights.renderOrder = 4;
  model.root.add(lights);
}

export function fitTag(model: RaceModel) {
  const [y, z, slope, width] = trim[model.id].tag;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 142;
  const brush = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width * 0.277),
    new THREE.MeshStandardMaterial({
      map,
      roughness: 0.49,
      metalness: 0.12,
      emissiveMap: map,
      emissive: 0x878787,
    }),
  );
  panel.position.set(0, y, z);
  panel.rotation.set(slope, Math.PI, 0);
  panel.name = 'DriverTag';
  model.root.add(panel);
  let last = '';
  return (value?: string) => {
    const text = value?.trim() || 'M DRIVE';
    if (text === last) return;
    last = text;
    brush.fillStyle = '#090d13';
    brush.fillRect(0, 0, 512, 142);
    brush.strokeStyle = '#687079';
    brush.lineWidth = 5;
    brush.strokeRect(5, 5, 502, 132);
    brush.fillStyle = '#f5f7fa';
    brush.font = 'bold 92px "Barlow",sans-serif';
    brush.textBaseline = 'middle';
    brush.textAlign = 'center';
    brush.fillText(text, 256, 68, 441);
    ['#6acafb', '#2857c1', '#f83a41'].forEach((color, i) => {
      brush.fillStyle = color;
      brush.fillRect(163 + i * 62, 119, 62, 11);
    });
    map.needsUpdate = true;
  };
}
