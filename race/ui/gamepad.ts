import type { DriveInput } from '../vehicle/state.ts';

// Reserve the centre of the left stick for drift and remap the remaining
// travel to the full steering range. Standard triggers report 0..1 pressure.
export function stickAxis(raw: number, deadZone = 0.105) {
  const x = Math.min(1, Math.max(0, (Math.abs(raw) - deadZone) / (1 - deadZone)));
  return x ? Math.sign(raw) * x : 0;
}

type Pad = Pick<Gamepad, 'axes' | 'buttons'>;
export function padControls(pad: Pad) {
  const digital = (i: number) => !!pad.buttons[i]?.pressed;
  const pressure = (i: number) => stickAxis(pad.buttons[i]?.value ?? 0, 0.035);
  const drive: DriveInput = {
    throttle: pressure(7),
    brake: pressure(6),
    steer: digital(15) ? -1 : digital(14) ? 1 : -stickAxis(pad.axes[0] ?? 0),
    analog: !digital(14) && !digital(15),
    handbrake: digital(2),
    nitro: digital(0),
  };
  return {
    drive,
    active: !!(drive.throttle || drive.brake || drive.steer || drive.handbrake || drive.nitro),
    rear: digital(1),
    camera: digital(3),
    reset: digital(8),
    menu: digital(9),
  };
}

/** Read one standard controller per frame, rather than once per physics substep. */
export class GamepadReader {
  private index = -1;
  private previous?: ReturnType<typeof padControls>;
  private connected() {
    try {
      return navigator.getGamepads?.() ?? [];
    } catch {
      // Embedded browsers can deny this API even when it is present.
      return [];
    }
  }

  constructor() {
    this.index = this.connected().findIndex((pad) => pad?.connected && pad.mapping === 'standard');
    window.addEventListener('gamepadconnected', ({ gamepad }) => {
      if (gamepad.mapping === 'standard') this.index = gamepad.index;
    });
    window.addEventListener('gamepaddisconnected', ({ gamepad }) => {
      if (gamepad.index === this.index) this.index = -1;
    });
  }

  read() {
    if (this.index < 0) {
      this.previous = undefined;
      return;
    }
    const pad = this.connected()[this.index];
    if (!pad?.connected || pad.mapping !== 'standard') {
      this.previous = undefined;
      return;
    }
    const now = padControls(pad),
      before = this.previous;
    this.previous = now;
    return {
      ...now,
      camera: now.camera && !before?.camera,
      reset: now.reset && !before?.reset,
      menu: now.menu && !before?.menu,
    };
  }
}
