import type { Track } from '../track/path.ts';
import type { CircuitTheme } from '../track/circuits.ts';
import { paved } from '../track/sections.ts';

export interface Corner {
  distance: number;
  direction: 'left' | 'right';
  radius: number;
  speed: number;
  braking: number;
}

// Horizontal curvature only. A crest on a straight is not a bend.
// Use a wide baseline to ignore small changes between spline control points.
export function surveyCorners(track: Track, theme: CircuitTheme): Corner[] {
  const count = Math.ceil(track.length / 5);
  const spacing = track.length / count;
  const curvature = Array.from({ length: count }, (_, i) => {
    const a = track.at(i * spacing - 13).t,
      b = track.at(i * spacing + 13).t;
    return Math.atan2(a.z * b.x - a.x * b.z, a.x * b.x + a.z * b.z) / 26;
  });
  const window = Array.from({ length: 23 }, (_, j) => j - 11);
  const corners: Corner[] = [];
  for (let i = 0; i < count; i++) {
    const k = curvature[i],
      magnitude = Math.abs(k);
    if (magnitude < 0.0045) continue;
    // Keep the tightest apex in each same-direction group.
    if (
      window.some((delta) => {
        const next = curvature[(i + delta + count) % count] * Math.sign(k);
        return next > magnitude || (delta < 0 && next === magnitude);
      })
    )
      continue;
    const distance = i * spacing;
    const grip = theme === 'pass' ? 0.74 : theme === 'rally' ? (paved(distance) ? 0.88 : 0.56) : 1;
    corners.push({
      distance,
      direction: k < 0 ? 'right' : 'left',
      radius: 1 / magnitude,
      speed: Math.sqrt((9.8 * grip) / magnitude),
      braking: 9.2 * grip,
    });
  }
  return corners;
}

export function cornerAdvice(
  corners: Corner[],
  length: number,
  distance: number,
  speed: number,
  grip = 1,
) {
  let best: Corner | undefined,
    remaining = Infinity,
    margin = Infinity;
  for (const corner of corners) {
    const gap = (((corner.distance - distance) % length) + length) % length;
    if (gap > Math.max(110, Math.min(360, speed * 6))) continue;
    const required = Math.max(
      0,
      (speed * speed - corner.speed ** 2 * grip) / (2 * corner.braking * grip),
    );
    // Give the driver time to react before reaching the braking point.
    const buffer = gap - required - speed * 0.48;
    if (buffer < margin) {
      best = corner;
      remaining = gap;
      margin = buffer;
    }
  }
  if (!best) return;
  const target = best.speed * Math.sqrt(grip);
  return {
    direction: best.direction,
    metres: Math.ceil(remaining / 5) * 5,
    kph: Math.round((target * 3.6) / 5) * 5,
    tight: best.radius < 60,
    brake: speed > target + 1.5 && margin <= 0,
  };
}
