export type CommentaryEvent =
  | 'start'
  | 'cone'
  | 'box'
  | 'drum'
  | 'toilet'
  | 'big-air'
  | 'barrel'
  | 'perfect'
  | 'crash'
  | 'wrecked'
  | 'near-miss'
  | 'overtake'
  | 'overtaken'
  | 'last'
  | 'first'
  | 'recover'
  | 'horn'
  | 'win'
  | 'lose'
  | 'mud'
  | 'water'
  | 'shortcut'
  | 'perfect-start'
  | 'wheelspin';
export const LINES: Record<CommentaryEvent, string[]> = {
  start: [
    'Green flag. Watch the pack into turn one.',
    'Green flag. Leave space at the first corner.',
  ],
  cone: ['Cone clipped. Watch the edge.', 'Cone down. Stay on the line.'],
  box: ['Debris ahead.', 'Contact with a crate.'],
  drum: ['Drum loose on the course.', 'Watch the debris.'],
  toilet: ['Trackside impact.', 'Debris on the racing line.'],
  'big-air': ['Settle the car before turn-in.', 'Wheels down. Back on the power.'],
  barrel: ['Roll complete. Check the exit.', 'Clean rotation.'],
  perfect: ['Good landing. Boost available.', 'Good touchdown.'],
  crash: ['Contact. Check the damage meter.', 'Impact registered.'],
  wrecked: ['Heavy impact. Recover when clear.', 'Heavy damage. Check the car.'],
  'near-miss': ['Close pass. Boost gained.', 'That was tight.'],
  overtake: ['Position gained.', 'Good move.'],
  overtaken: ['Position lost.', 'They’re through.'],
  last: ['Keep the pack in reach.', 'Use the tow on the straight.'],
  first: ['You lead. Cover the inside.', 'P1. Bring it home.'],
  recover: ['Back on track. Watch the traffic.', 'Clear to drive.'],
  horn: ['Horn acknowledged.'],
  win: ['You took the flag.'],
  lose: ['Chequered flag.'],
  mud: ['Mud. Easy on the throttle.', 'Low grip. Steady on the power.'],
  water: ['Standing water. Keep it straight.', 'Water crossing. Light inputs.'],
  shortcut: ['Alternate route. Watch the merge.'],
  'perfect-start': ['Good launch.', 'Strong start.'],
  wheelspin: ['Traction control active.', 'Early throttle. Let it hook up.'],
};
const COOLDOWN: Partial<Record<CommentaryEvent, number>> = {
  cone: 4,
  'near-miss': 6,
  overtake: 8,
  overtaken: 8,
  crash: 5,
  horn: 10,
  mud: 12,
  water: 12,
  shortcut: 15,
};
/** Picks a non-repeating line per event, respecting a global and a per-event cooldown. */
export class Commentator {
  private readonly last = new Map<CommentaryEvent, number>();
  private readonly lastLine = new Map<CommentaryEvent, number>();
  private busyUntil = 0;
  constructor(
    private readonly show: (line: string) => void,
    private readonly random = Math.random,
  ) {}
  reset() {
    this.last.clear();
    this.busyUntil = 0;
  }
  /** Pace notes and priority notices take precedence over routine radio calls. */
  say(event: CommentaryEvent, time: number, priority = false) {
    if (!priority && time < this.busyUntil) return;
    if (time - (this.last.get(event) ?? -Infinity) < (COOLDOWN[event] ?? 0)) return;
    const pool = LINES[event];
    let pick = Math.floor(this.random() * pool.length);
    if (pool.length > 1 && pick === this.lastLine.get(event)) pick = (pick + 1) % pool.length;
    this.last.set(event, time);
    this.lastLine.set(event, pick);
    this.busyUntil = time + 2.4;
    this.show(pool[pick]);
    return pool[pick];
  }
}
