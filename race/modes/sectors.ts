/** Signed race distance keeps reversing across a timing line from registering twice. */
export class SectorClock {
  private next = 1;
  private last = 0;
  private best = [Infinity, Infinity, Infinity];
  readonly times: number[] = [];
  constructor(length: number) {
    this.length = length;
  }
  private length: number;
  cross(distance: number, time: number) {
    if (distance < (this.next * this.length) / 3) return;
    const index = (this.next - 1) % 3;
    if (index === 0) this.times.length = 0;
    const seconds = time - this.last;
    const delta = seconds - this.best[index];
    this.times.push(seconds);
    this.best[index] = Math.min(this.best[index], seconds);
    this.last = time;
    this.next++;
    return { index, seconds, delta };
  }
}

/** Interpolate progress within one simulation step to order close finishes. */
export function crossingTime(before: number, after: number, line: number, end: number, dt: number) {
  if (after <= before || before > line || after < line) return end;
  return end - (dt * (after - line)) / (after - before);
}
export function finishStamp(seconds: number) {
  const ms = Math.round(seconds * 1000);
  return [
    String(Math.floor(ms / 60000)).padStart(2, '0'),
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') + '.' + String(ms % 1000).padStart(3, '0'),
  ].join(':');
}

/** Keep a sub-millisecond photo finish legible when two clock stamps round alike. */
export function finishLabel(seconds: number, leader: number) {
  const stamp = finishStamp(seconds);
  if (seconds > leader && stamp === finishStamp(leader)) return stamp + ' (under 1 ms behind)';
  return stamp;
}
