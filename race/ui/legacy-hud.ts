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
}
/** Cached road map and rate-limited DOM updates, isolated from physics and rendering. */
export function createLegacyHud(track: Track) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const map = $<HTMLCanvasElement>('map'),
    mapCtx = map.getContext('2d')!;
  const minX = Math.min(...track.samples.map((q) => q.p.x)),
    maxX = Math.max(...track.samples.map((q) => q.p.x)),
    minZ = Math.min(...track.samples.map((q) => q.p.z)),
    maxZ = Math.max(...track.samples.map((q) => q.p.z));
  const mapScale = Math.min(170 / (maxX - minX), 155 / (maxZ - minZ));
  function mapPoint(x: number, z: number) {
    return [120 + (x - (minX + maxX) / 2) * mapScale, 100 + (z - (minZ + maxZ) / 2) * mapScale];
  }
  const mapBase = document.createElement('canvas');
  mapBase.width = 240;
  mapBase.height = 200;
  const baseMapCtx = mapBase.getContext('2d')!;
  baseMapCtx.clearRect(0, 0, 240, 200);
  baseMapCtx.lineJoin = 'round';
  baseMapCtx.beginPath();
  track.samples.forEach((q, i) => {
    const [x, y] = mapPoint(q.p.x, q.p.z);
    if (i === 0) baseMapCtx.moveTo(x, y);
    else baseMapCtx.lineTo(x, y);
  });
  baseMapCtx.closePath();
  baseMapCtx.strokeStyle = '#16252bd9';
  baseMapCtx.lineWidth = 11;
  baseMapCtx.stroke();
  baseMapCtx.strokeStyle = '#bdccc977';
  baseMapCtx.lineWidth = 3;
  baseMapCtx.stroke();
  function drawMap(state: VehicleState, rivals: HudRival[]) {
    mapCtx.clearRect(0, 0, 240, 200);
    mapCtx.drawImage(mapBase, 0, 0);
    const dot = (x: number, z: number, color: string, r: number) => {
      const [mx, my] = mapPoint(x, z);
      mapCtx.beginPath();
      mapCtx.arc(mx, my, r, 0, Math.PI * 2);
      mapCtx.fillStyle = color;
      mapCtx.fill();
    };
    rivals.forEach((r) => dot(r.root.position.x, r.root.position.z, '#ecb397', 3));
    dot(state.x, state.z, '#d5ff63', 5);
    const [sx, sy] = mapPoint(0, 0);
    mapCtx.fillStyle = '#fff';
    mapCtx.fillRect(sx - 3, sy - 1, 6, 2);
  }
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
      if (hudTimer > 0.075) {
        hudTimer = 0;
        $('speed').textContent = String(Math.round(Math.abs(state.speed) * 3.6)).padStart(3, '0');
        $('gear').textContent = state.gear < 0 ? 'R' : String(state.gear);
        $('rpm').style.width = `${Math.min(100, (state.rpm / frame.redline) * 100)}%`;
        $('rpm-text').textContent = `${Math.round(state.rpm)} RPM`;
        $('timer').textContent = formatTime(stunt ? Math.max(0, raceMode.seconds - time) : time);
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
          const first = Math.max(0, Math.min(order.length - 5, lastPlace - 3));
          row.root.hidden = i < first || i >= first + 5;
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
        drawMap(state, rivals);
      }
      return lastPlace;
    },
  };
}
