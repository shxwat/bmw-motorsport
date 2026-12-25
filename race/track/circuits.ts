import { ALPINE_POINTS, filletLoop, startLoopAt } from './path.ts';
import { RAMPS, STUNT_GAP, type RampSpec } from './stunt-layout.ts';
export type CircuitTheme = 'alpine' | 'city' | 'pass' | 'rally';
/** A stretch of road with a special surface. `lane`/`width` are across the road in metres. */
export interface SurfaceZone {
  kind: 'mud' | 'water' | 'broken';
  start: number;
  end: number;
  lane: number;
  width: number;
}
/**
 * An alternative route: leaves the circuit at `from` on `side`, runs through the world-space
 * `via` points (x, z) and rejoins at `to`. Its height follows the ground.
 */
export interface ShortcutSpec {
  id: string;
  from: number;
  to: number;
  side: -1 | 1;
  via: [number, number][];
  width: number;
  surface: 'dirt' | 'alley';
}
export interface CircuitDef {
  id: string;
  name: string;
  tagline: string;
  theme: CircuitTheme;
  points: [number, number, number][];
  ramps: RampSpec[];
  gap?: { start: number; end: number };
  shortcuts: ShortcutSpec[];
  zones: SurfaceZone[];
  sky: {
    hdr: string;
    /** Direction toward the sun, aligned with the visible horizon. */
    sun: [number, number, number];
    sunColor: number;
    sunIntensity: number;
    fog: number;
    fogDensity: number;
    exposure: number;
  };
}
const ALPINE_RAMPS = RAMPS.map((r) => ({ ...r }));
const ALPINE_GAP = { ...STUNT_GAP };
export const CIRCUITS: CircuitDef[] = [
  {
    id: 'alpine',
    name: 'Alpine GP',
    tagline: 'Grandstand straight, gravel traps and technical esses',
    theme: 'alpine',
    points: ALPINE_POINTS,
    ramps: [],
    shortcuts: [],
    zones: [],
    sky: {
      hdr: 'kloppenheim_06_puresky_1k.hdr',
      sun: [50, 42, -193],
      sunColor: 0xffb175,
      sunIntensity: 3.75,
      fog: 0xcaa492,
      fogDensity: 0.00092,
      exposure: 1.04,
    },
  },
  {
    id: 'city',
    name: 'Old Town',
    tagline: 'Twilight street circuit through the historic quarter',
    theme: 'city',
    points: startLoopAt(
      filletLoop(
        [
          [0, 1, 200],
          [0, 1, -380],
          [380, 1, -380],
          [380, 1, -60],
          [560, 1, -60],
          [560, 1, 280],
          [230, 1, 280],
          [230, 1, 130],
          [120, 1, 130],
          [120, 1, 350],
          [-280, 1, 350],
          [-280, 1, -180],
          [-110, 1, -180],
          [-110, 1, 200],
        ],
        45,
      ),
      [0, 1, 0],
    ),
    ramps: [],
    shortcuts: [],
    zones: [],
    sky: {
      hdr: 'kloppenheim_06_puresky_1k.hdr',
      sun: [-165, 46, -88],
      sunColor: 0xffbc85,
      sunIntensity: 1.74,
      fog: 0x8d8aa0,
      fogDensity: 0.0009,
      exposure: 1.08,
    },
  },
  {
    id: 'rally',
    name: 'Ridge Rally',
    theme: 'rally',
    tagline: 'Gravel hairpins, river crossings and two gorge bridges',
    points: [
      [0, 14, 0],
      [0, 14, -95],
      [0, 16, -157],
      [1, 18.8, -189],
      [5, 16, -223],
      [31, 13, -283],
      [92, 12, -312],
      [180, 12, -316],
      [263, 15, -348],
      [303, 21, -417],
      [365, 30, -470],
      [458, 39, -470],
      [512, 45, -424],
      [514, 49, -370],
      [474, 54, -331],
      [392, 62, -300],
      [329, 68, -253],
      [326, 73, -199],
      [365, 79, -159],
      [461, 86, -140],
      [525, 92, -108],
      [550, 95, -43],
      [517, 98, 18],
      [437, 101, 48],
      [326, 99, 34],
      [219, 92, 73],
      [171, 84, 164],
      [194, 80, 236],
      [263, 73, 294],
      [279, 66, 367],
      [236, 60, 435],
      [146, 55, 470],
      [41, 46, 430],
      [-33, 37, 356],
      [-112, 33, 353],
      [-197, 33, 391],
      [-294, 30, 381],
      [-365, 24, 320],
      [-437, 17, 292],
      [-513, 11, 223],
      [-521, 10, 122],
      [-463, 10, 33],
      [-439, 13, -58],
      [-479, 20, -162],
      [-454, 25, -252],
      [-370, 29, -299],
      [-288, 26, -263],
      [-256, 23, -177],
      [-294, 18, -59],
      [-277, 15, 52],
      [-212, 12, 129],
      [-128, 12, 168],
      [-46, 14, 152],
      [0, 14, 88],
    ],
    ramps: [],
    shortcuts: [],
    zones: [
      { kind: 'water', start: 374, end: 398, lane: 0, width: 42 },
      { kind: 'mud', start: 715, end: 775, lane: -3.8, width: 13 },
      { kind: 'mud', start: 1650, end: 1718, lane: 4.1, width: 12 },
      { kind: 'mud', start: 2390, end: 2450, lane: -4.1, width: 12 },
      { kind: 'water', start: 3304, end: 3336, lane: 0, width: 42 },
      { kind: 'mud', start: 3550, end: 3600, lane: 4.4, width: 12 },
      { kind: 'mud', start: 4190, end: 4230, lane: -4.4, width: 12 },
    ],
    sky: {
      hdr: 'kloofendal_48d_partly_cloudy_puresky_1k.hdr',
      sun: [136, 88, -93],
      sunColor: 0xffdaa4,
      sunIntensity: 3.35,
      fog: 0xc2c4bd,
      fogDensity: 0.00053,
      exposure: 1,
    },
  },
  {
    id: 'pass',
    name: 'Glacier Pass',
    theme: 'pass',
    tagline: 'Glacial ice, snowbanks and a wet summit descent',
    points: [
      [0, 12, 0],
      [0, 12, -175],
      [32, 17, -346],
      [158, 28, -462],
      [342, 42, -500],
      [489, 56, -457],
      [550, 67, -344],
      [509, 76, -248],
      [357, 87, -212],
      [237, 98, -154],
      [223, 106, -52],
      [309, 116, 20],
      [488, 127, 68],
      [581, 133, 182],
      [527, 136, 310],
      [373, 131, 393],
      [203, 119, 365],
      [46, 108, 288],
      [-111, 96, 306],
      [-268, 85, 450],
      [-434, 73, 491],
      [-558, 61, 397],
      [-547, 48, 250],
      [-421, 39, 166],
      [-315, 32, 74],
      [-315, 26, -70],
      [-271, 20, -212],
      [-168, 15, -227],
      [-116, 12, -121],
      [-144, 12, 80],
      [-114, 12, 171],
      [-35, 12, 176],
      [0, 12, 103],
    ],
    ramps: [],
    shortcuts: [],
    zones: [],
    sky: {
      hdr: 'kloppenheim_06_puresky_1k.hdr',
      sun: [-158, 94, -92],
      sunColor: 0xe6f2ff,
      sunIntensity: 2.3,
      fog: 0xb3c4ce,
      fogDensity: 0.00137,
      exposure: 0.98,
    },
  },
];
export function circuitById(id: string | null | undefined) {
  return CIRCUITS.find((c) => c.id === id) ?? CIRCUITS[0];
}
/** Swap the shared ramp/gap tables that physics, AI, camera and recovery all read. */
export function activateCircuit(def: CircuitDef, stunt = false) {
  if (stunt && def.theme === 'alpine') def = { ...def, ramps: ALPINE_RAMPS, gap: ALPINE_GAP };
  RAMPS.splice(0, RAMPS.length, ...def.ramps.map((r) => ({ ...r })));
  STUNT_GAP.start = def.gap?.start ?? -1e6;
  STUNT_GAP.end = def.gap?.end ?? -1e6;
  return def;
}
