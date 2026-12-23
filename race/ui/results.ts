import { finishStamp, finishLabel } from '../modes/sectors.ts';
import type { RaceMode } from '../modes/config.ts';
import { formatTime } from '../vehicle/state.ts';
import { element as $ } from './dom.ts';

interface Result {
  name: string;
  finished: boolean;
  finishTime: number;
  distance: number;
  score: number;
}

export function standings(isStunt: boolean, time: number, score: number, rivals: Result[]) {
  const leaderTime = Math.min(time, ...rivals.filter((r) => r.finished).map((r) => r.finishTime));
  const entries = [
    ...rivals.map((r) => ({ ...r, you: false })),
    { name: 'YOU', finished: true, finishTime: time, score, distance: 0, you: true },
  ];
  return entries
    .sort((a, b) => {
      if (isStunt) return b.score - a.score || Number(b.you) - Number(a.you);
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (!a.finished) return b.distance - a.distance;
      return a.finishTime - b.finishTime || Number(b.you) - Number(a.you);
    })
    .map((entry) => ({
      name: entry.name,
      you: entry.you,
      value: isStunt
        ? entry.score.toLocaleString() + ' PTS'
        : entry.finished
          ? finishLabel(entry.finishTime, leaderTime)
          : 'ON TRACK',
    }));
}

function resultTitle(placement: number, isStunt: boolean, score: number) {
  if (placement !== 1) return `P${placement}. Keep pushing.`;
  if (!isStunt) return 'VICTORY.';
  return score > 0 ? 'AIRBORNE KING.' : 'TAKE THE LEAP.';
}

export function showResults(
  raceMode: RaceMode,
  rivals: Result[],
  player: {
    score: number;
    landings: number;
    name: string;
    time: number;
    topSpeed: number;
    sectors: readonly number[];
  },
) {
  const { score, landings, name, time, topSpeed, sectors } = player;
  const isStunt = raceMode.id === 'stunt';
  const rows = standings(isStunt, time, score, rivals);
  const placement = rows.findIndex((r) => r.you) + 1;
  $('modal').hidden = false;
  $('modal-eyebrow').textContent = `${raceMode.label} / COMPLETE`;
  $('modal-title').textContent = resultTitle(placement, isStunt, score);
  $('modal-copy').textContent = isStunt
    ? `${score.toLocaleString()} PTS · ${landings} landings · ${raceMode.seconds} seconds`
    : `${finishStamp(time)} race time · ${Math.round(topSpeed * 3.6)} km/h top speed · ${name}`;
  $('resume').hidden = true;
  $('splits').innerHTML = isStunt
    ? ''
    : sectors.map((seconds, i) => `<div>S${i + 1}<b>${formatTime(seconds)}</b></div>`).join('');
  $('results').innerHTML = rows
    .map(
      (r, i) =>
        `<div class="${r.you ? 'you' : ''}"><span>${String(i + 1).padStart(2, '0')} &nbsp; ${r.name}</span><b>${r.value}</b></div>`,
    )
    .join('');
  $('results').querySelector('.you')?.scrollIntoView({ block: 'nearest' });
  return placement;
}
