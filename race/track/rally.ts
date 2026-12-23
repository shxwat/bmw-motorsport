import type { SurfaceZone } from './circuits.ts';

// Distances mark turn-in, ahead of peak curvature. Surface warnings follow
// the same boundaries as the wheel contacts, including the dry side of a rut.
const turns: [number, string][] = [
  [68, 'STEEL BRIDGE'],
  [189, 'CREST'],
  [253, 'RIGHT'],
  [484, 'LEFT'],
  [797, 'HAIRPIN RIGHT'],
  [1100, 'HAIRPIN LEFT'],
  [1370, 'LONG RIGHT'],
  [1734, 'GORGE BRIDGE'],
  [1845, 'LEFT TIGHTENS'],
  [2130, 'LONG RIGHT'],
  [2600, 'HARD LEFT'],
  [2780, 'RIGHT'],
  [2970, 'LEFT'],
  [3130, 'RIGHT TO RIVER'],
  [3615, 'LONG RIGHT'],
  [4410, 'FINAL LEFT'],
];
export function rallyNotes(zones: SurfaceZone[]) {
  const notes = turns.map(([start, label]) => ({ start, end: start, label }));
  for (const { kind, start, end, lane } of zones) {
    notes.push({
      start,
      end,
      label:
        kind === 'water' ? 'WATER CROSSING' : lane > 0 ? 'MUD · KEEP LEFT' : 'MUD · KEEP RIGHT',
    });
  }
  notes.sort((a, b) => a.start - b.start);
  return (distance: number) => {
    const next = notes.find((n) => n.end >= distance);
    if (!next || next.start - distance > 190) return;
    return { label: next.label, metres: Math.max(0, Math.ceil((next.start - distance) / 5) * 5) };
  };
}
