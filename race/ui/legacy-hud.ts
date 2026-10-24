import type { Track } from '../track/path.ts';
import { formatTime, type VehicleState, type LapProgress } from '../vehicle/legacy-model.ts';
interface HudRival {
  root: { position: { x: number; z: number } };
  distance: number;
  speed: number;
  name: string;
  color: string;
}
interface HudFrame {
  state: VehicleState;
  progress: LapProgress;
  time: number;
  mode: string;
  rivals: HudRival[];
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

  return {
    update(frame: HudFrame, dt: number) {
      const { state, progress, time, mode, rivals } = frame;
      let lastPlace: number | undefined;
      hudTimer += dt;
      if (hudTimer > 0.075) {
        hudTimer = 0;
        $('speed').textContent = String(Math.round(Math.abs(state.speed) * 3.6)).padStart(3, '0');
        $('gear').textContent = state.gear < 0 ? 'R' : String(state.gear);
        $('rpm').style.width = `${Math.min(100, (state.rpm / 7200) * 100)}%`;
        $('rpm-text').textContent = `${Math.round(state.rpm)} RPM`;
        $('timer').textContent = formatTime(time);
        $('lap').innerHTML = `${Math.min(2, progress.laps + 1)} <small>/ 2</small>`;
        lastPlace =
          mode === 'intro' || mode === 'countdown'
            ? 4
            : 1 + rivals.filter((r) => r.distance > progress.progress).length;
        $('position').innerHTML = `${lastPlace}<small>/ 4</small>`;
        const order = [
          {
            name: 'YOU',
            distance: progress.progress,
            speed: state.speed,
            color: '#f6f1e7',
            you: true,
          },
          ...rivals.map((r) => ({
            name: r.name,
            distance: r.distance,
            speed: r.speed,
            color: r.color,
            you: false,
          })),
        ].sort((a, b) => b.distance - a.distance);
        $('classification').innerHTML = order
          .map(
            (r, i) =>
              `<div class="${r.you ? 'is-player' : ''}" style="--driver:${r.color}"><b>${i + 1}</b><span>${r.name}</span><em>${i === 0 ? 'LEADER' : '+' + ((order[0].distance - r.distance) / Math.max(10, r.speed)).toFixed(1)}</em></div>`,
          )
          .join('');
        $('lap-progress').style.width =
          `${mode === 'finished' ? 100 : ((Math.max(0, progress.progress) % track.length) / track.length) * 100}%`;
        $('nitro-fill').style.width = `${state.nitro * 100}%`;
        $('nitro-label').textContent =
          state.boost > 0.25 ? 'NITRO ACTIVE' : state.boostLocked ? 'RECHARGING' : 'NITRO';
        $('damage-value').textContent = `${Math.round((1 - state.damage) * 100)}%`;
        $('damage-fill').style.width = `${(1 - state.damage) * 100}%`;
        $('damage-meter').classList.toggle('critical', state.damage > 0.65);
        $('rpm-text').classList.toggle('shift', state.rpm > 6500);
        $('rpm').classList.toggle('shift', state.rpm > 6500);
        drawMap(state, rivals);
      }
      return lastPlace;
    },
  };
}
