export type RaceModeId = 'quick' | 'gp' | 'stunt' | 'trial';
export interface RaceMode {
  id: RaceModeId;
  label: string;
  title: string;
  description: string;
  laps: number;
  seconds: number;
}
export const RACE_MODES: RaceMode[] = [
  {
    id: 'quick',
    label: 'QUICK RACE',
    title: 'Alpine Sprint',
    description: 'One lap. Twelve BMWs. Fight for the podium.',
    laps: 1,
    seconds: 0,
  },
  {
    id: 'gp',
    label: 'GRAND PRIX',
    title: 'Alpine Grand Prix',
    description: 'Three laps. Build your lead. Hold it to the line.',
    laps: 3,
    seconds: 0,
  },
  {
    id: 'stunt',
    label: 'STUNT RUN',
    title: 'Airborne Challenge',
    description: '90 seconds. Chase airtime, barrel rolls and perfect landings.',
    laps: 0,
    seconds: 90,
  },
  {
    id: 'trial',
    label: 'TIME TRIAL',
    title: 'Time Trial',
    description: 'One solo lap. Race your own ghost in the same car and tune.',
    laps: 1,
    seconds: 0,
  },
];
export const RACE_GRID = Array.from({ length: 12 }, (_, i) => ({
  distance: -12 - Math.floor(i / 2) * 11,
  lane: i % 2 ? 3.5 : -3.5,
}));
export const RIVAL_SPECS = [
  {
    name: 'R. KELLER',
    color: '#b3121e',
    accent: '#f3f1ea',
    accent2: '#101318',
    livery: 'twin',
    number: '07',
    tune: 0,
    pace: 1.01,
  },
  {
    name: 'A. MORI',
    color: '#eef0ec',
    accent: '#1d6fd1',
    accent2: '#0f1d3a',
    livery: 'msport',
    number: '21',
    tune: 1,
    pace: 0.99,
  },
  {
    name: 'L. WEBER',
    color: '#0d1014',
    accent: '#f0b400',
    accent2: '#f0b400',
    livery: 'fade',
    number: '33',
    tune: 0,
    pace: 0.98,
  },
  {
    name: 'S. NAVARRO',
    color: '#64c22e',
    accent: '#121417',
    accent2: '#ffffff',
    livery: 'sash',
    number: '46',
    tune: 2,
    pace: 0.96,
  },
  {
    name: 'K. TANAKA',
    color: '#e9e9e6',
    accent: '#1b1d20',
    accent2: '#e9e9e6',
    livery: 'camo',
    number: '63',
    tune: 1,
    pace: 1.0,
  },
  {
    name: 'N. SINGH',
    color: '#ff5a0a',
    accent: '#111418',
    accent2: '#ffffff',
    livery: 'twin',
    number: '72',
    tune: 0,
    pace: 0.97,
  },
  {
    name: 'M. COSTA',
    color: '#4a1f7a',
    accent: '#24c4ff',
    accent2: '#ff2d87',
    livery: 'art',
    number: '88',
    tune: 2,
    pace: 0.95,
  },
  {
    name: 'J. VOGEL',
    color: '#e9a800',
    accent: '#101214',
    accent2: '#ffffff',
    livery: 'side',
    number: '24',
    tune: 1,
    pace: 0.99,
  },
  {
    name: 'D. PARK',
    color: '#1f63c9',
    accent: '#e8ecef',
    accent2: '#e8ecef',
    livery: 'fade',
    number: '31',
    tune: 0,
    pace: 0.97,
  },
  {
    name: 'C. ROSSI',
    color: '#0a0c10',
    accent: '#e8102a',
    accent2: '#ffffff',
    livery: 'msport',
    number: '55',
    tune: 1,
    pace: 1.0,
  },
  {
    name: 'A. MEYER',
    color: '#00a88f',
    accent: '#f4f6f2',
    accent2: '#1a283d',
    livery: 'sash',
    number: '92',
    tune: 2,
    pace: 0.96,
  },
] as const;
export function isRaceComplete(mode: RaceMode, laps: number, seconds: number, activeStunt = false) {
  if (!mode.seconds) return laps >= mode.laps;
  // Settle the final physical landing before classification, with a hard cap
  // for a car that never finds the road. This cannot start another scored run.
  return seconds >= mode.seconds && (!activeStunt || seconds >= mode.seconds + 5);
}
export function modeDetail(mode: RaceMode) {
  return mode.seconds ? `${mode.seconds} SEC` : `${mode.laps} ${mode.laps === 1 ? 'LAP' : 'LAPS'}`;
}
