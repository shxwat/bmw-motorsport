export type RaceModeId = 'quick' | 'gp' | 'stunt';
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
];
export const RACE_GRID = Array.from({ length: 12 }, (_, i) => ({
  distance: -12 - Math.floor(i / 2) * 11,
  lane: i % 2 ? 3.5 : -3.5,
}));
export const RIVAL_SPECS = [
  { name: 'R. KELLER', color: '#9b222b', accent: '#f0eee7', number: '07', tune: 0, pace: 1.01 },
  { name: 'A. MORI', color: '#ecefe9', accent: '#155bb4', number: '21', tune: 1, pace: 0.99 },
  { name: 'L. WEBER', color: '#10151c', accent: '#e6ba4b', number: '33', tune: 0, pace: 0.98 },
  { name: 'S. NAVARRO', color: '#154c3c', accent: '#edf2ed', number: '46', tune: 2, pace: 0.96 },
  { name: 'K. TANAKA', color: '#d2b34c', accent: '#121f32', number: '63', tune: 1, pace: 1.0 },
  { name: 'N. SINGH', color: '#687b91', accent: '#a7eaff', number: '72', tune: 0, pace: 0.97 },
  { name: 'M. COSTA', color: '#4e325b', accent: '#f2d7ac', number: '88', tune: 2, pace: 0.95 },
  { name: 'J. VOGEL', color: '#e5e8e9', accent: '#e02738', number: '24', tune: 1, pace: 0.99 },
  { name: 'D. PARK', color: '#202b37', accent: '#27a3db', number: '31', tune: 0, pace: 0.97 },
  { name: 'C. ROSSI', color: '#0e547b', accent: '#ffffff', number: '55', tune: 1, pace: 1.0 },
  { name: 'A. MEYER', color: '#d4ddc5', accent: '#1a283d', number: '92', tune: 2, pace: 0.96 },
];
export function isRaceComplete(mode: RaceMode, laps: number, seconds: number, activeStunt = false) {
  if (!mode.seconds) return laps >= mode.laps;
  // Settle the final physical landing before classification, with a hard cap
  // for a car that never finds the road. This cannot start another scored run.
  return seconds >= mode.seconds && (!activeStunt || seconds >= mode.seconds + 5);
}
export function modeDetail(mode: RaceMode) {
  return mode.seconds ? `${mode.seconds} SEC` : `${mode.laps} ${mode.laps === 1 ? 'LAP' : 'LAPS'}`;
}
