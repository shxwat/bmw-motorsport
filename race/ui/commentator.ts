/** Trackside commentary: short, rude, and never the same line twice in a row. */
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
    'Lights out and away we go! Somebody check the insurance.',
    'Twelve BMWs, zero indicators used. Classic.',
    'And they’re off! Mostly forward, too.',
  ],
  cone: [
    'That cone had a family.',
    'Cone down! The orange menace has been dealt with.',
    'Bowling for cones. Strike!',
    'The marshals will be thrilled about that.',
  ],
  box: [
    'Those boxes said FRAGILE. In capital letters.',
    'There goes grandma’s china. All of it.',
    'Amazon delivery has entered the chat.',
    'Cardboard: 0. Bavarian engineering: 1.',
  ],
  drum: [
    'Oil drums everywhere! That’s a bonus round.',
    'Somebody tell the environmental officer. Actually, don’t.',
    'Clang! That one’s going in the highlight reel.',
  ],
  toilet: [
    'OH NO. SOMEBODY WAS IN THERE.',
    'The portaloo has left the building. With the occupant.',
    'Bhai, kya kar raha hai? That was OCCUPIED!',
    'He just wanted five minutes of peace!',
  ],
  'big-air': [
    'LOOK AT THAT HANG TIME!',
    'Houston, we have a BMW.',
    'Air traffic control is on the phone.',
    'Gravity has filed a formal complaint.',
  ],
  barrel: [
    'A full barrel roll! Absolutely no reason to do that. Love it.',
    'Spin cycle complete!',
    'He’s doing it on purpose now.',
  ],
  perfect: [
    'Stuck it like a gymnast!',
    'Perfect landing! Mummy would be proud. Mummy is not watching.',
    'Four wheels down, zero dignity lost.',
  ],
  crash: [
    'Ooh, that’s going to need some T-Cut.',
    'Panel beaters across the country just stood up.',
    'BENT FENDER BODY SHOP thanks you for your business.',
    'That’s not a racing line, that’s a crime scene.',
  ],
  wrecked: [
    'That car now identifies as modern art.',
    'Press R. Seriously. Press R.',
    'The insurance company has blocked his number.',
  ],
  'near-miss': [
    'Close enough to swap phone numbers!',
    'Millimetres! Absolute millimetres!',
    'Somebody needs a fresh pair of trousers.',
  ],
  overtake: ['Up the inside! Cheeky!', 'And through! See you later!', 'Ice cold pass.'],
  overtaken: [
    'Got mugged right there.',
    'Did you leave the handbrake on?',
    'Overtaken by a car built before you were born.',
  ],
  last: [
    'Dead last. But you’re first from the back!',
    'P12. A bold strategy. Let’s see if it pays off.',
  ],
  first: ['Leading the race! Don’t look in the mirrors.', 'P1! Everyone else is a spectator now.'],
  recover: [
    'And the marshals put him back on the road. Again.',
    'Checkpoint! Like it never happened. It did happen.',
  ],
  horn: [
    'That horn carries all the way to the pits!',
    'Honking won’t make them move, mate.',
    'Beep beep, coming through!',
  ],
  win: ['WHAT A DRIVE! Put him on a stamp!', 'Victory! Somebody hand this driver a chai.'],
  mud: [
    'Mud bath! That is a premium spa treatment.',
    'He is going to need a pressure washer and a priest.',
    'Kichad mein BMW! Mummy will not be happy.',
  ],
  water: [
    'SPLASH! Free car wash, courtesy of the river.',
    'Is it a car or a boat? Nobody knows.',
    'Hydroplaning like a pro. Or a duck.',
  ],
  shortcut: [
    'He has found the secret road! Cheeky!',
    'Shortcut! The rule book says nothing about this. Probably.',
    'Bhai jugaad route le liya! Legend!',
  ],
  'perfect-start': [
    'WHAT A LAUNCH! Reaction time of a cat on chai!',
    'Perfect start! He was gone before the lights knew it.',
  ],
  wheelspin: ['Too early! All smoke, no go.', 'Jumped the start and cooked the tyres. Classic.'],
  lose: ['Not the win, but the bodyshop will remember you.', 'Next time, maybe use the brakes.'],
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
  /** Returns the spoken line, or undefined when the booth is still talking or cooling down. */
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
