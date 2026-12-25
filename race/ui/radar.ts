import type { Track } from '../track/path.ts';
import type { VehicleState } from '../vehicle/state.ts';

// Map the next few hundred metres into a heading-up display. Cache the
// path in world metres so drawing does not re-sample the racing spline.
export function createRadar(canvas: HTMLCanvasElement, track: Track) {
  const context = canvas.getContext('2d')!;
  const course = new Path2D();
  for (const { p } of track.samples) course.lineTo(p.x, p.z);
  course.closePath();
  const arrow = new Path2D('M0 -16L12 13 0 8 -12 13Z');
  const start = track.at(0);
  return (
    state: VehicleState,
    rivals: { color: string; root: { position: { x: number; z: number } } }[],
  ) => {
    const c = context;
    c.clearRect(0, 0, 360, 360);
    c.save();
    c.translate(180, 232);
    c.rotate(state.yaw);
    c.scale(0.77, 0.77);
    c.translate(-state.x, -state.z);
    c.lineJoin = 'round';
    for (const [width, color] of [
      [22, '#05080ac4'],
      [15, '#ffffffbf'],
      [11, '#555e66'],
    ] as const) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke(course);
    }
    c.beginPath();
    c.moveTo(start.p.x - 14 * start.right.x, start.p.z - 14 * start.right.z);
    c.lineTo(start.p.x + 14 * start.right.x, start.p.z + 14 * start.right.z);
    c.lineWidth = 5;
    c.strokeStyle = '#fff';
    c.stroke();
    let left = false,
      right = false;
    const f = Math.sin(state.yaw),
      g = Math.cos(state.yaw);
    for (const r of rivals) {
      const { x, z } = r.root.position;
      const dx = x - state.x,
        dz = z - state.z;
      if (dx * dx + dz * dz > 110000) continue;
      c.beginPath();
      c.arc(x, z, 6, 0, 2 * Math.PI);
      c.fillStyle = '#fff';
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = '#111820';
      c.stroke();
      const ahead = -dx * f - dz * g,
        side = dx * g - dz * f;
      if (ahead > -7 && ahead < 3.5 && Math.abs(side) < 4.6) {
        if (side < 0) left = true;
        else right = true;
      }
    }
    c.restore();
    c.save();
    c.translate(180, 232);
    c.strokeStyle = '#15171a';
    c.lineWidth = 5;
    c.stroke(arrow);
    c.fillStyle = '#ff6022';
    c.fill(arrow);
    c.restore();
    return { left, right };
  };
}
