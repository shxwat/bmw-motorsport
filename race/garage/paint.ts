import * as THREE from 'three';
import type { BmwModelId } from '../vehicle/roster.ts';
import type { Build } from '../vehicle/individual.ts';
import { readSetting } from '../storage.ts';

type PaintFinish = 'gloss' | 'metallic' | 'matte';
// Real BMW M colours. `ink` is the livery colour that reads on top, `ink2` its partner.
interface Paint {
  id: string;
  name: string;
  color: string;
  type: PaintFinish;
  ink: string;
  ink2: string;
}
export const paintOptions = [
  {
    id: 'alpinewhite',
    name: 'Alpine White',
    color: '#e6e8e3',
    type: 'gloss',
    ink: '#14181d',
    ink2: '#d4202c',
  },
  {
    id: 'sapphireblack',
    name: 'Sapphire Black',
    color: '#1d2329',
    type: 'metallic',
    ink: '#eef0f2',
    ink2: '#d4202c',
  },
  {
    id: 'marinabayblue',
    name: 'Marina Bay Blue',
    color: '#174a83',
    type: 'metallic',
    ink: '#eef0f2',
    ink2: '#0c1420',
  },
  {
    id: 'portimao',
    name: 'Portimão Blue',
    color: '#1f64c4',
    type: 'metallic',
    ink: '#f2f4f6',
    ink2: '#0c1420',
  },
  {
    id: 'saopaulo',
    name: 'São Paulo Yellow',
    color: '#e9a800',
    type: 'gloss',
    ink: '#111316',
    ink2: '#111316',
  },
  {
    id: 'fireorange',
    name: 'Fire Orange',
    color: '#ff5a0a',
    type: 'gloss',
    ink: '#111316',
    ink2: '#f2f4f6',
  },
  {
    id: 'javagreen',
    name: 'Java Green',
    color: '#5fc22a',
    type: 'metallic',
    ink: '#111316',
    ink2: '#f2f4f6',
  },
  {
    id: 'isleofman',
    name: 'Isle of Man Green',
    color: '#285848',
    type: 'metallic',
    ink: '#f0f2ee',
    ink2: '#e3b400',
  },
  {
    id: 'torontored',
    name: 'Toronto Red',
    color: '#962f36',
    type: 'metallic',
    ink: '#f2f2ee',
    ink2: '#111316',
  },
  {
    id: 'twilightpurple',
    name: 'Twilight Purple',
    color: '#4a2378',
    type: 'metallic',
    ink: '#e9a800',
    ink2: '#24c4ff',
  },
  {
    id: 'brooklyngrey',
    name: 'Brooklyn Grey',
    color: '#7c8588',
    type: 'gloss',
    ink: '#111316',
    ink2: '#1f64c4',
  },
  {
    id: 'frozenblack',
    name: 'Frozen Black',
    color: '#16191c',
    type: 'matte',
    ink: '#d4202c',
    ink2: '#f2f4f6',
  },
  {
    id: 'frozenblue',
    name: 'Frozen Portimão Blue',
    color: '#2a5d9c',
    type: 'matte',
    ink: '#f2f4f6',
    ink2: '#111316',
  },
  {
    id: 'frozengrey',
    name: 'Frozen Pure Grey',
    color: '#9ba1a4',
    type: 'matte',
    ink: '#111316',
    ink2: '#ff5a0a',
  },
] as const satisfies readonly Paint[];

export type PaintId = (typeof paintOptions)[number]['id'];
const defaults: Record<BmwModelId, PaintId> = {
  m4: 'sapphireblack',
  m3: 'fireorange',
  z4: 'saopaulo',
  m5: 'frozengrey',
  e30: 'alpinewhite',
  gtr: 'alpinewhite',
};

export function paintKey(id: BmwModelId) {
  return 'm-drive-paint-' + id;
}

export function paintFor(id: BmwModelId, saved: unknown = readSetting(paintKey(id))) {
  const selected = paintOptions.find((p) => p.id === saved);
  return selected ?? paintOptions.find((p) => p.id === defaults[id])!;
}

// Keep clearcoat enabled for every finish to avoid recompiling shaders when switching.
const finishes = {
  gloss: {
    metalness: 0.12,
    envMapIntensity: 0.65,
    roughness: 0.27,
    clearcoat: 1,
    clearcoatRoughness: 0.18,
  },
  metallic: {
    metalness: 0.62,
    envMapIntensity: 0.65,
    roughness: 0.21,
    clearcoat: 1,
    clearcoatRoughness: 0.065,
  },
  matte: {
    metalness: 0.18,
    envMapIntensity: 0.45,
    roughness: 0.6,
    clearcoat: 0.2,
    clearcoatRoughness: 0.55,
  },
} satisfies Record<PaintFinish, Partial<THREE.MeshPhysicalMaterial>>;

/** Index materials once per clone instead of traversing the car on every colour input. */
export function preparePaint(root: THREE.Object3D) {
  const panels = new Set<THREE.MeshPhysicalMaterial>();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshPhysicalMaterial))
      return;
    const material = node.material;
    if (!material.transparent && material.clearcoat > 0 && material.userData.racePaint !== false) {
      panels.add(material);
    } else if (
      !/headlight51/i.test(material.name) &&
      material.transparent &&
      material.opacity < 0.8 &&
      material.emissive.getHex() === 0
    ) {
      material.color.set(0x111820);
      material.opacity = 0.6;
      material.roughness = 0.045;
      material.envMapIntensity = 1.1;
    }
  });
  return (option: Paint, build: Build) => {
    const finish = finishes[build.coat === 'factory' ? option.type : build.coat];
    for (const material of panels) {
      material.color.set(build.body ?? option.color);
      Object.assign(material, finish);
      material.clearcoatNormalScale.setScalar(0.003);
      material.normalScale.setScalar(0.012);
    }
  };
}
