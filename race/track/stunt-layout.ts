export interface RampSpec {
  id: string;
  distance: number;
  lane: number;
  width: number;
  length: number;
  height: number;
  bank: number;
  kind: 'jump' | 'barrel' | 'gap';
}
export const RAMPS: RampSpec[] = [
  {
    id: 'AIR GATE',
    distance: 130,
    lane: 0,
    width: 6.5,
    length: 22,
    height: 1.6,
    bank: 0,
    kind: 'jump',
  },
  {
    id: 'ROLL LINE',
    distance: 570,
    lane: -5.2,
    width: 3.6,
    length: 14,
    height: 1.8,
    bank: 0.16,
    kind: 'barrel',
  },
  {
    id: 'SKY BRIDGE',
    distance: 1120,
    lane: 0,
    width: 6.4,
    length: 18,
    height: 1.4,
    bank: 0,
    kind: 'jump',
  },
  {
    id: 'SIDEWINDER',
    distance: 2140,
    lane: 4.5,
    width: 5,
    length: 18,
    height: 1.8,
    bank: -0.14,
    kind: 'barrel',
  },
  {
    id: 'UNDERPASS LEAP',
    distance: 2835,
    lane: 0,
    width: 9,
    length: 40,
    height: 2.8,
    bank: 0,
    kind: 'gap',
  },
  {
    id: 'FINAL FLIGHT',
    distance: 3290,
    lane: -4,
    width: 5,
    length: 22,
    height: 1.8,
    bank: 0,
    kind: 'jump',
  },
];
export const STUNT_GAP = { start: 2884, end: 2908 };
export function inRoadGap(distance: number) {
  return distance >= STUNT_GAP.start && distance <= STUNT_GAP.end;
}
