import { MathUtils } from 'three';
import type { Track } from '../track/path.ts';
import { paved } from '../track/sections.ts';

type Profile = { speed: Float32Array; line: Float32Array; straight: Uint8Array };
const dryPlans = new WeakMap<Track, Profile>();
const wetPlans = new WeakMap<Track, Profile>();

/** One speed profile for the whole field. Work backwards from each apex with
 * v² = u² + 2as. The second pass carries a braking zone across start/finish. */
function buildProfile(track: Track, wet: boolean) {
  const n = track.samples.length,
    step = track.length / n;
  const speed = new Float32Array(n);
  const line = new Float32Array(n);
  const straight = new Uint8Array(n);
  const braking = new Float32Array(n);
  const curve = new Float32Array(n);
  const half = Math.round(9 / step);
  for (let i = 0; i < n; i++) {
    const a = track.samples[(i + n - half) % n].t,
      b = track.samples[(i + half) % n].t;
    const turn = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z) / (2 * half * step);
    curve[i] = turn;
    const q = track.samples[i];
    const scale = track.offroad ? (paved(q.distance) ? 0.9 : 0.61) : wet ? 0.74 : 1;
    const crest = Math.max(0.0001, (a.y - b.y) / (2 * half * step));
    speed[i] = Math.min(
      59,
      Math.sqrt((8.1 * scale) / Math.max(0.001, Math.abs(turn))),
      Math.sqrt(6.8 / crest),
    );
    braking[i] = Math.max(2.9, 6.2 * scale + 9.81 * q.t.y);
  }
  const span = Math.round(58 / step);
  const run = Math.round(85 / step);
  for (let i = 0; i < n; i++) {
    const before = curve[(i + n - span) % n],
      after = curve[(i + span) % n];
    line[i] = Math.tanh((curve[i] - 0.41 * before - 0.59 * after) * 72) * 3.4;
    straight[i] = 1;
    for (let j = 0; j < run; j++) {
      if (Math.abs(curve[(i + j) % n]) > 0.0038) {
        straight[i] = 0;
        break;
      }
    }
  }
  for (let i = 2 * n - 1; i >= 0; i--) {
    const j = i % n,
      next = speed[(j + 1) % n];
    speed[j] = Math.min(speed[j], Math.sqrt(next * next + 2 * step * braking[j]));
  }
  return { speed, line, straight };
}

export function racePlan(track: Track, distance: number, wet = false) {
  const plans = wet ? wetPlans : dryPlans;
  let plan = plans.get(track);
  if (!plan) {
    plan = buildProfile(track, wet);
    plans.set(track, plan);
  }
  const n = plan.speed.length;
  const station = ((((distance % track.length) + track.length) % track.length) * n) / track.length;
  const i = Math.floor(station),
    next = (i + 1) % n;
  const speed = MathUtils.lerp(plan.speed[i], plan.speed[next], station - i);
  const ahead = Math.round((9 * n) / track.length);
  const future = MathUtils.lerp(
    plan.speed[(i + ahead) % n],
    plan.speed[(next + ahead) % n],
    station - i,
  );
  return {
    speed,
    braking: Math.max(0, (speed * speed - future * future) / ((2 * ahead * track.length) / n)),
    lane: MathUtils.lerp(plan.line[i], plan.line[next], station - i),
    straight: !!plan.straight[i],
  };
}
