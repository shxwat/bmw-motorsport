import { readSetting, saveSetting } from '../storage.ts';
import * as THREE from 'three';
import type { BmwModelId, RaceModel } from './roster.ts';
import { LIVERIES, type LiveryId } from './livery.ts';

export const coats = ['factory', 'gloss', 'metallic', 'matte'] as const;
export const wheels = [
  ['Original', ''],
  ['Obsidian', '#23262d'],
  ['Titanium', '#9096a1'],
  ['Silver', '#e7e8e5'],
  ['Champagne', '#e8be79'],
  ['Bronze', '#b7794c'],
  ['Copper', '#c45936'],
  ['Arctic Blue', '#70b5d0'],
] as const;
export type Build = {
  body?: string;
  accent?: string;
  coat: (typeof coats)[number];
  wheel: number;
  livery: LiveryId;
  number: string;
  badge: 'auto' | 'on' | 'off';
  tag?: string;
};
export function readBuild(input: unknown): Build {
  const v = (input && typeof input === 'object' ? input : {}) as Partial<Build>;
  const color = (value: unknown) =>
    typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value) ? value : undefined;
  return {
    ...(typeof v.tag === 'string' && /^[A-Z0-9 -]{1,8}$/.test(v.tag) && v.tag.trim()
      ? { tag: v.tag.trim() }
      : {}),
    body: color(v.body),
    accent: color(v.accent),
    coat: v.coat && coats.includes(v.coat) ? v.coat : 'factory',
    wheel:
      typeof v.wheel === 'number' && Number.isInteger(v.wheel) && wheels[v.wheel] ? v.wheel : 0,
    livery: LIVERIES.find((item) => item.id === v.livery)?.id ?? 'clean',
    number: typeof v.number === 'string' && /^[0-9]{2}$/.test(v.number) ? v.number : '01',
    badge: v.badge === 'off' || v.badge === 'on' ? v.badge : 'auto',
  };
}
function key(id: BmwModelId) {
  return 'm-drive-build-' + id;
}
export function loadBuild(id: BmwModelId) {
  try {
    return readBuild(JSON.parse(readSetting(key(id)) || 'null'));
  } catch {
    return readBuild(null);
  }
}
export function saveBuild(id: BmwModelId, build: Build) {
  saveSetting(key(id), JSON.stringify(build));
}

// Each source exporter labels its wheel inserts differently. Resolve them once
// on the player's clone so tyres, discs and opponents keep their own materials.
const rimNames: Record<BmwModelId, RegExp> = {
  m5: /^M5_Rim$/,
  m4: /^Meshesm8rim1Mtl$/,
  z4: /^(21Mtl|Meshpart5Mtl)$/,
  m3: /^(MainColor|SeconadryColor)\./,
  e30: /_M3_RIM$/,
  gtr: /_RIM$/,
};
export function wheelFinish(model: RaceModel) {
  const rims = new Map<
    THREE.MeshStandardMaterial,
    { color: THREE.Color; metalness: number; roughness: number }
  >();
  for (const wheel of model.wheels)
    wheel.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial)) return;
      const mat = o.material;
      const rim = rimNames[model.id].test(mat.name);
      if (rim && !rims.has(mat))
        rims.set(mat, {
          color: mat.color.clone(),
          metalness: mat.metalness,
          roughness: mat.roughness,
        });
    });
  return (index: number) => {
    const color = wheels[index][1];
    for (const [mat, original] of rims) {
      mat.color.set(color || original.color);
      mat.metalness = color ? 0.82 : original.metalness;
      mat.roughness = color ? 0.255 : original.roughness;
    }
  };
}
