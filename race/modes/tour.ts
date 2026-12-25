import type { RaceModeId } from './config.ts';
import { readSetting, saveSetting } from '../storage.ts';

export type RoundRecord = { position: number; lap: number; score: number };
export type Tour = Record<string, RoundRecord>;

export function stars(position: number) {
  return position === 1
    ? 3
    : position >= 2 && position <= 3
      ? 2
      : position >= 4 && position <= 12
        ? 1
        : 0;
}

export function parseTour(raw: string | null, tracks: string[]): Tour {
  const tour: Tour = {};
  try {
    const data = JSON.parse(raw || '{}');
    for (const id of tracks) {
      const record = data?.[id];
      if (!record) continue;
      const { position, lap, score } = record;
      tour[id] = {
        position: Number.isInteger(position) && position > 0 && position <= 12 ? position : 0,
        lap: Number.isFinite(lap) && lap > 0 ? lap : 0,
        score: Number.isSafeInteger(score) && score > 0 ? score : 0,
      };
    }
  } catch {
    /* Old or partial saves can be safely replaced. */
  }
  return tour;
}

export function awardFinish(
  previous: RoundRecord | undefined,
  mode: RaceModeId,
  position: number,
  lap: number,
  score: number,
): RoundRecord {
  const best = previous ?? { position: 0, lap: 0, score: 0 };
  if (mode === 'trial') return best;
  if (mode === 'stunt') return { ...best, score: Math.max(best.score, score) };
  return {
    ...best,
    position: Math.min(position, best.position || 12),
    lap: Math.min(best.lap || Infinity, lap),
  };
}

export function createTour(ids: string[]) {
  const key = 'm-drive-tour-v1';
  const tour = parseTour(readSetting(key), ids);
  return {
    record: (id: string) => tour[id],
    stars: () => ids.reduce((count, id) => count + stars(tour[id]?.position), 0),
    finish(id: string, mode: RaceModeId, position: number, lap: number, score: number) {
      const before = tour[id];
      const result = awardFinish(before, mode, position, lap, score);
      tour[id] = result;
      saveSetting(key, JSON.stringify(tour));
      return { result, earned: stars(result.position) - stars(before?.position) };
    },
  };
}
