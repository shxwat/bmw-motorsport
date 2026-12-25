import { shots } from '../camera/replay.ts';
import { element as $ } from './dom.ts';

export function replayControls(enter: () => void, leave: () => void) {
  const seek = $<HTMLInputElement>('replay-seek');
  const toggle = $('replay-toggle');
  const speed = $('replay-speed');
  const angle = $('replay-angle');
  const rates = [1, 0.5, 0.25];
  let playing = false,
    time = 0,
    shot = 0,
    rate = 0,
    dirty = false;

  function play(value: boolean) {
    playing = value;
    toggle.textContent = playing ? 'Pause' : 'Play';
  }
  function reset(duration: number) {
    shot = rate = time = 0;
    seek.max = String(duration);
    seek.value = '0';
    speed.textContent = '1×';
    angle.textContent = shots[shot];
    dirty = true;
    play(true);
  }
  function cycle() {
    shot = (shot + 1) % shots.length;
    angle.textContent = shots[shot];
    dirty = true;
  }
  $('watch-replay').onclick = enter;
  $('replay-done').onclick = leave;
  toggle.onclick = () => {
    if (time >= Number(seek.max)) time = 0;
    play(!playing);
  };
  angle.onclick = cycle;
  seek.oninput = () => {
    play(false);
    time = Number(seek.value);
    dirty = true;
  };
  speed.onclick = () => {
    rate = (rate + 1) % rates.length;
    speed.textContent = rates[rate] + '×';
  };
  return {
    reset,
    pause: () => play(false),
    shortcut(key: string) {
      if (key === 'escape') leave();
      if (key === 'c') cycle();
      if (key === ' ') toggle.click();
    },
    update(dt: number, duration: number) {
      const draw = dirty || playing;
      dirty = false;
      if (playing) {
        time = Math.min(duration, time + dt * rates[rate]);
        seek.value = String(time);
        if (time >= duration) play(false);
      }
      if (draw)
        $('replay-clock').textContent = time.toFixed(1) + ' / ' + duration.toFixed(1) + ' s';
      return { draw, time, shot, playing, rate: rates[rate] };
    },
  };
}
