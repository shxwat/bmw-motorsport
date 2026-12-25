import type { GhostLap, TimeTrial } from '../modes/time-trial.ts';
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

export function showResults(
  raceMode: RaceMode,
  rivals: Result[],
  player: {
    score: number;
    landings: number;
    time: number;
    topSpeed: number;
    sectors: readonly number[];
  },
) {
  const { score, landings, time, topSpeed, sectors } = player;
  const isStunt = raceMode.id === 'stunt';
  const rows = standings(isStunt, time, score, rivals);
  const placement = rows.findIndex((r) => r.you) + 1;
  $('modal').hidden = false;
  $('modal-eyebrow').textContent = `${raceMode.label} / COMPLETE`;
  $('modal-title').textContent = placement === 1 ? 'Victory' : `P${placement} / ${rows.length}`;
  $('modal-copy').textContent = isStunt
    ? `${score.toLocaleString()} PTS · ${landings} landings · ${raceMode.seconds} seconds`
    : `${finishStamp(time)} race time · ${Math.round(topSpeed * 3.6)} km/h top speed`;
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

export function showTrialResult(
  result: ReturnType<TimeTrial['save']> | 'practice',
  time: number,
  topSpeed: number,
  sectors: readonly number[],
  previous?: GhostLap,
) {
  const titles = {
    saved: 'Personal best',
    slower: 'Lap complete',
    practice: 'Practice lap',
    'storage-full': 'Lap complete',
    incomplete: 'Incomplete lap',
  };
  const delta = previous ? Math.round(time * 1000) / 1000 - previous.duration : undefined;
  $('modal').hidden = false;
  $('modal-eyebrow').textContent = 'TIME TRIAL / ' + titles[result];
  $('modal-title').textContent = finishStamp(time);
  $('modal-copy').textContent =
    Math.round(topSpeed * 3.6) +
    ' km/h top speed' +
    (delta === undefined ? '' : '  ·  ' + (delta > 0 ? '+' : '') + delta.toFixed(3) + ' s vs best');
  $('resume').hidden = $('next-event').hidden = true;
  $('results').replaceChildren();
  $('splits').innerHTML = sectors
    .map((seconds, i) => {
      const gap = previous ? seconds - previous.sectorTime(i) : undefined;
      const split =
        gap === undefined
          ? ''
          : `<small class="${gap <= 0 ? 'ahead' : 'behind'}">${gap > 0 ? '+' : ''}${gap.toFixed(2)} s</small>`;
      return `<div>S${i + 1}<b>${formatTime(seconds)}</b>${split}</div>`;
    })
    .join('');
  const copy = {
    saved: 'Ghost saved · Race it on your next run',
    slower: 'Personal best · ' + (previous ? finishStamp(previous.duration) : '—'),
    practice: 'Practice runs do not replace your ghost',
    'storage-full': 'Ghost unavailable · Browser storage is full or disabled',
    incomplete: 'Ghost unavailable · Missed timing point',
  };
  $('award').textContent = copy[result];
  $('award').hidden = false;
}
