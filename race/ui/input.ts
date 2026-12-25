import { DriverControls } from '../physics/handling.ts';
import type { DriveInput } from '../vehicle/state.ts';

type Action = 'left' | 'right' | 'throttle' | 'brake' | 'handbrake' | 'nitro' | 'rear';

const bindings = new Map<string, Action>([
  ['a', 'left'],
  ['arrowleft', 'left'],
  ['d', 'right'],
  ['arrowright', 'right'],
  ['w', 'throttle'],
  ['arrowup', 'throttle'],
  ['s', 'brake'],
  ['arrowdown', 'brake'],
  [' ', 'handbrake'],
  ['shift', 'nitro'],
  ['n', 'nitro'],
  ['v', 'rear'],
]);

/** Keep WASD in the same physical position across keyboard layouts and modifier changes. */
export function controlKey(event: Pick<KeyboardEvent, 'code' | 'key'>) {
  if (/^Key[WASDNVCLRH]$/.test(event.code)) return event.code.slice(3).toLowerCase();
  if (event.code.startsWith('Arrow')) return event.code.toLowerCase();
  return event.key.toLowerCase();
}

export class DrivingInput {
  // One entry per physical key or pointer. Map order tracks the most recent direction.
  private readonly sources = new Map<string | number, Action>();
  private readonly held = new Set<Action>();
  private readonly buttons = new Map<Action, HTMLButtonElement>();
  private readonly autoThrottle: boolean;
  readonly pedals = new DriverControls();
  private controller?: DriveInput;
  private padRear = false;
  setController(drive?: DriveInput, rear = false) {
    this.controller = drive;
    this.padRear = rear;
  }
  rearView() {
    return this.padRear || this.held.has('rear');
  }

  constructor(autoThrottle: boolean) {
    this.autoThrottle = autoThrottle;
  }

  private update(source: string | number, action?: Action) {
    if (this.sources.get(source) === action) return;
    this.sources.delete(source);
    if (action) this.sources.set(source, action);
    this.held.clear();
    for (const active of this.sources.values()) {
      if (active === 'left') this.held.delete('right');
      if (active === 'right') this.held.delete('left');
      this.held.add(active);
    }
    this.syncButtons();
  }

  private syncButtons() {
    for (const [action, button] of this.buttons) {
      button.classList.toggle('pressed', this.held.has(action));
    }
  }

  press(key: string) {
    const action = bindings.get(key);
    if (!action) return false;
    this.update(key, action);
    return true;
  }

  release(key: string) {
    this.update(key);
  }

  bindButtons(takeControl: () => void) {
    document.querySelectorAll<HTMLButtonElement>('[data-drive]').forEach((button) => {
      const action = button.dataset.drive as Action;
      this.buttons.set(action, button);
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        takeControl();
        this.update(event.pointerId, action);
      });
      if (action === 'left' || action === 'right') {
        // Capture delivers moves to the original button even after a thumb crosses the pad.
        button.addEventListener('pointermove', (event) => {
          if (!this.sources.has(event.pointerId)) return;
          const target = document.elementFromPoint(event.clientX, event.clientY);
          if (target === this.buttons.get('left')) this.update(event.pointerId, 'left');
          if (target === this.buttons.get('right')) this.update(event.pointerId, 'right');
        });
      }
      const release = (event: PointerEvent) => this.update(event.pointerId);
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('lostpointercapture', release);
    });
  }

  clear() {
    this.setController();
    this.pedals.reset();
    this.sources.clear();
    this.held.clear();
    this.syncButtons();
  }

  // Automatic acceleration must never count towards launch timing.
  heldThrottle() {
    return this.held.has('throttle') || (this.controller?.throttle ?? 0) > 0.12;
  }

  read(): DriveInput {
    const pad = this.controller;
    const brake = this.held.has('brake') ? 1 : (pad?.brake ?? 0);
    const steeringKey = this.held.has('right') ? -1 : this.held.has('left') ? 1 : 0;
    return {
      throttle:
        this.held.has('throttle') || (this.autoThrottle && !pad && !brake)
          ? 1
          : (pad?.throttle ?? 0),
      brake,
      // Cars face local +Z. Negative yaw turns toward the driver's right.
      steer: steeringKey || pad?.steer || 0,
      analog: !steeringKey && !!pad?.analog,
      handbrake: this.held.has('handbrake') || !!pad?.handbrake,
      nitro: this.held.has('nitro') || !!pad?.nitro,
    };
  }
}
