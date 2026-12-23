import { DriverControls } from '../physics/handling.ts';
import type { DriveInput } from '../vehicle/state.ts';

const driveKeys = new Set([
  'w',
  'a',
  's',
  'd',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  ' ',
  'shift',
  'n',
]);

export class DrivingInput {
  private readonly keys = new Set<string>();
  private readonly touch = new Set<string>();
  readonly pedals = new DriverControls();
  private readonly autoThrottle: boolean;
  constructor(autoThrottle: boolean) {
    this.autoThrottle = autoThrottle;
  }

  press(key: string) {
    if (!driveKeys.has(key)) return false;
    this.keys.add(key);
    return true;
  }

  release(key: string) {
    this.keys.delete(key);
  }

  bindButtons(takeControl: () => void) {
    document.querySelectorAll<HTMLButtonElement>('[data-drive]').forEach((button) => {
      const key = button.dataset.drive!;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        takeControl();
        this.touch.add(key);
        button.classList.add('pressed');
      });
      const release = () => {
        this.touch.delete(key);
        button.classList.remove('pressed');
      };
      for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
        button.addEventListener(event, release);
    });
  }

  clear() {
    this.pedals.reset();
    this.keys.clear();
    this.touch.clear();
    document
      .querySelectorAll('[data-drive].pressed')
      .forEach((button) => button.classList.remove('pressed'));
  }

  // Automatic acceleration must never count towards launch timing.
  heldThrottle() {
    return this.keys.has('w') || this.keys.has('arrowup') || this.touch.has('throttle');
  }

  read(): DriveInput {
    const { keys, touch } = this;
    const brake = keys.has('s') || keys.has('arrowdown') || touch.has('brake');
    return {
      // On touch screens the car accelerates by itself until the brake is held.
      throttle: this.heldThrottle() || (this.autoThrottle && !brake) ? 1 : 0,
      brake: brake ? 1 : 0,
      steer:
        (keys.has('a') || keys.has('arrowleft') || touch.has('left') ? 1 : 0) -
        (keys.has('d') || keys.has('arrowright') || touch.has('right') ? 1 : 0),
      handbrake: keys.has(' ') || touch.has('handbrake'),
      nitro: keys.has('shift') || keys.has('n') || touch.has('nitro'),
    };
  }
}
