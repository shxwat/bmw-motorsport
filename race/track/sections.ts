// Longitudinal coordinates in metres from the timing line. The road renderer,
// surface queries, relief and bridge structures use these same stations.
export const SPANS = [
  { start: 68, end: 164, kind: 'truss' },
  { start: 1734, end: 1830, kind: 'cable' },
] as const;
export const TARMAC = [
  [48, 218],
  [1225, 1395],
  [1724, 2060],
  [2660, 2830],
  [4260, 4520],
] as const;
export function paved(d: number) {
  return TARMAC.some(([start, end]) => d >= start && d <= end);
}
export function gorgeDepth(d: number) {
  let depth = 0;
  for (const span of SPANS) {
    const t = Math.max(0, Math.min(1, Math.min(d - span.start, span.end - d) / 39));
    depth = Math.max(depth, t * t * (3 - 2 * t) * (span.kind === 'cable' ? 112 : 61));
  }
  return depth;
}
