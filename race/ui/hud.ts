import { createRadar } from './radar.ts';
import { cornerAdvice, surveyCorners } from '../modes/corner-guide.ts';
import type { CircuitTheme } from '../track/circuits.ts';
import { element as $ } from './dom.ts';
import type { RaceMode } from '../modes/config.ts';
import type { Track } from '../track/path.ts';
import { formatTime, type VehicleState, type LapProgress } from '../vehicle/state.ts';
interface HudRival {
  root: { position: { x: number; z: number } };
  distance: number;
  speed: number;
  name: string;
  color: string;
  physical?: { stunt: { score: number } };
}
interface HudFrame {
  state: VehicleState;
  progress: LapProgress;
  time: number;
  mode: string;
  rivals: HudRival[];
  raceMode: RaceMode;
  score: number;
  redline: number;
  grip: number;
  coach: boolean;
  trialDelta?: number;
}
/** Cached road map and rate-limited DOM updates, isolated from physics and rendering. */
export function createHud(track: Track, theme: CircuitTheme) {
  const drawMap = createRadar($<HTMLCanvasElement>('map'), track);
  const corners = surveyCorners(track, theme);
  const ticks = Array.from({ length: 53 }, (_, i) => {
    const a = (i * 5 * Math.PI) / 180,
      inner = i % 4 === 0 ? 81 : 86;
    return (
      'M' +
      (110 + 89 * Math.cos(a)) +
      ' ' +
      (110 + 89 * Math.sin(a)) +
      'L' +
      (110 + inner * Math.cos(a)) +
      ' ' +
      (110 + inner * Math.sin(a))
    );
  }).join(' ');
  $('gauge-ticks').setAttribute('d', ticks);
  let hudTimer = 0;
  const classification = $('classification');
  const rows = new Map<string, { root: HTMLDivElement; rank: HTMLElement; gap: HTMLElement }>();
  const html = (id: string, content: string) => {
    const element = $(id);
    if (element.innerHTML !== content) element.innerHTML = content;
  };

  return {
    update(frame: HudFrame, dt: number) {
      const { state, progress, time, mode, rivals, raceMode, score } = frame;
      const stunt = raceMode.seconds > 0;
      let lastPlace: number | undefined;
      hudTimer += dt;
      if (hudTimer >= 0.05) {
        hudTimer = 0;
        $('speed').textContent = String(Math.round(Math.abs(state.speed) * 3.6)).padStart(3, '0');
        $('gear').textContent = state.gear < 0 ? 'R' : String(state.gear);
        $('rpm').setAttribute(
          'stroke-dasharray',
          Math.round(Math.min(1, state.rpm / frame.redline) * 260) + ' 360',
        );
        $('rpm-text').textContent = `${Math.round(state.rpm)} RPM`;
        $('timer').textContent = formatTime(stunt ? Math.max(0, raceMode.seconds - time) : time);
        if (raceMode.id === 'trial') {
          const gap = frame.trialDelta;
          const delta = $('trial-delta');
          delta.textContent =
            gap === undefined ? 'FIRST RUN' : (gap > 0 ? '+' : '') + gap.toFixed(2) + ' s';
          delta.classList.toggle('ahead', gap !== undefined && gap <= 0);
        }
        $('lap-label').textContent = stunt ? 'SCORE' : 'LAP';
        $('timer-label').textContent = stunt ? 'TIME LEFT' : 'RACE TIME';
        html(
          'lap',
          stunt
            ? `${score.toLocaleString()} <small>PTS</small>`
            : `${Math.min(raceMode.laps, progress.laps + 1)} <small>/ ${raceMode.laps}</small>`,
        );
        lastPlace =
          mode === 'intro' || mode === 'countdown'
            ? rivals.length + 1
            : 1 +
              rivals.filter((r) =>
                stunt ? (r.physical?.stunt.score || 0) > score : r.distance > progress.progress,
              ).length;
        html('position', `${lastPlace}<small>/ ${rivals.length + 1}</small>`);
        const order = [
          {
            name: 'YOU',
            distance: progress.progress,
            speed: state.speed,
            color: '#f6f1e7',
            you: true,
            gridIndex: rivals.length,
            score,
          },
          ...rivals.map((r, index) => ({
            name: r.name,
            distance: r.distance,
            speed: r.speed,
            color: r.color,
            you: false,
            gridIndex: index,
            score: r.physical?.stunt.score || 0,
          })),
        ].sort((a, b) =>
          mode === 'intro' || mode === 'countdown'
            ? a.gridIndex - b.gridIndex
            : stunt
              ? b.score - a.score
              : b.distance - a.distance,
        );
        for (const [i, r] of order.entries()) {
          let row = rows.get(r.name);
          if (!row) {
            const root = document.createElement('div'),
              rank = document.createElement('b'),
              name = document.createElement('span'),
              gap = document.createElement('em');
            root.className = r.you ? 'is-player' : '';
            root.style.setProperty('--driver', r.color);
            name.textContent = r.name;
            root.append(rank, name, gap);
            row = { root, rank, gap };
            rows.set(r.name, row);
          }
          const first = Math.max(0, Math.min(order.length - 3, lastPlace - 2));
          row.root.hidden = i < first || i >= first + 3;
          const rank = String(i + 1),
            gap = stunt
              ? `${r.score.toLocaleString()} PTS`
              : i === 0
                ? 'LEADER'
                : '+' + ((order[0].distance - r.distance) / Math.max(10, r.speed)).toFixed(1);
          if (row.rank.textContent !== rank) row.rank.textContent = rank;
          if (row.gap.textContent !== gap) row.gap.textContent = gap;
          if (classification.children[i] !== row.root)
            classification.insertBefore(row.root, classification.children[i] || null);
        }
        $('lap-progress').style.width =
          `${mode === 'finished' ? 100 : stunt ? Math.min(100, (time / raceMode.seconds) * 100) : ((Math.max(0, progress.progress) % track.length) / track.length) * 100}%`;
        $('nitro-fill').style.width = `${state.nitro * 100}%`;
        $('nitro-label').textContent =
          state.boost > 0.25
            ? 'NITRO ACTIVE'
            : (state.draft ?? 0) > 0.16
              ? 'SLIPSTREAM +' + Math.round((state.draft ?? 0) * 14) + '%/S'
              : state.boostLocked
                ? 'RECHARGING'
                : 'NITRO';
        $('damage-value').textContent = `${Math.round((1 - state.damage) * 100)}%`;
        $('damage-fill').style.width = `${(1 - state.damage) * 100}%`;
        $('damage-meter').classList.toggle('critical', state.damage > 0.65);
        $('rpm-text').classList.toggle('shift', state.rpm > frame.redline * 0.91);
        $('rpm').classList.toggle('shift', state.rpm > frame.redline * 0.91);
        const near = drawMap(state, rivals);
        $('near-left').hidden = !near.left;
        $('near-right').hidden = !near.right;
        const advice =
          frame.coach && mode === 'racing' && state.speed > 6 && !stunt
            ? cornerAdvice(corners, track.length, progress.progress, state.speed, frame.grip)
            : undefined;
        const corner = $('corner');
        corner.hidden = !advice;
        if (advice) {
          corner.classList.toggle('left', advice.direction === 'left');
          corner.classList.toggle('brake', advice.brake);
          $('corner-range').textContent = advice.brake ? 'BRAKE' : advice.metres + ' m';
          $('corner-speed').textContent = advice.kph + ' KM/H';
        }
      }
      return lastPlace;
    },
  };
}
