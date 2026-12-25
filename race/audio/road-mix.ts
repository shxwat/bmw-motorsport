import type { PhysicsCar } from '../physics/engine.ts';

type Loop = 'tarmac' | 'gravel' | 'spray' | 'skid' | 'wind';
type Cue = 'grid' | 'collision' | 'suspension' | 'horn' | 'crowd';
const loops: Loop[] = ['tarmac', 'gravel', 'spray', 'skid', 'wind'];
const cues: Cue[] = ['grid', 'collision', 'suspension', 'horn', 'crowd'];

type RollingCar = Pick<
  PhysicsCar,
  'grounded' | 'state' | 'surface' | 'lateralG' | 'slipAngles' | 'wheelSpin' | 'handbrakeEngaged'
>;

/** Mix by actual contact conditions. The air layer alone continues over a crest. */
export function roadLevels(car: RollingCar, wet: boolean) {
  const { speed, slip, boost } = car.state;
  const v = Math.abs(speed);
  const contact = car.grounded >= 2;
  const surface = car.surface;
  const loose = surface === 'mud' || surface === 'dirt';
  const ford = surface === 'water';
  const rolling = contact ? Math.min(1, v / 24) : 0;
  const spin = Math.max(Math.abs(car.wheelSpin[2]), Math.abs(car.wheelSpin[3]));
  const slipAngle = Math.max(
    Math.abs(car.slipAngles[0]),
    Math.abs(car.slipAngles[1]),
    Math.abs(car.slipAngles[2]),
    Math.abs(car.slipAngles[3]),
  );
  const scrub = Math.max(
    Math.min(1, (slip - 0.85) / 5),
    Math.min(1, (slipAngle - 0.048) * 6),
    Math.min(0.42, (Math.abs(car.lateralG) - 0.72) * 0.75),
    Math.min(0.52, (spin - 1.4) * 0.12),
    car.handbrakeEngaged ? 1 : 0,
  );
  return {
    tarmac: rolling * (loose || ford ? 0.065 : wet ? 0.21 : 0.32),
    spray: rolling * (ford ? 1 : wet ? 0.41 : surface === 'mud' ? 0.22 : 0),
    gravel: loose ? rolling * (surface === 'mud' ? 0.61 : 0.92) : 0,
    skid:
      contact && !loose && !ford && v > 4 ? scrub * (wet ? 0.22 : 0.45) * Math.min(1, v / 12) : 0,
    wind: Math.min(0.64, (v / 82) ** 1.68 * 0.63 + boost * 0.17),
  };
}

/** Short pre-crossfaded beds use one persistent source each. Cues reuse decoded
 * buffers. No per-frame allocations of audio nodes or streaming during a pass. */
export class RoadMix {
  private readonly output: GainNode;
  private readonly buffers = new Map<Cue | Loop, AudioBuffer>();
  private readonly beds = new Map<Loop, { source: AudioBufferSourceNode; gain: GainNode }>();
  private loading = false;
  constructor(output: GainNode) {
    this.output = output;
  }

  prepare() {
    if (this.loading) return;
    this.loading = true;
    const ctx = this.output.context;
    for (const key of [...cues, ...loops]) {
      void fetch('/foley/' + key + '.mp3')
        .then((response) => {
          if (!response.ok) throw new Error(response.statusText);
          return response.arrayBuffer();
        })
        .then((bytes) => ctx.decodeAudioData(bytes))
        .then((buffer) => {
          this.buffers.set(key, buffer);
        })
        .catch(() => console.warn('Missing sound effect', key));
    }
  }

  update(car: RollingCar | undefined, wet: boolean) {
    if (!car && !this.beds.size) return;
    const ctx = this.output.context;
    const t = ctx.currentTime;
    const levels = car ? roadLevels(car, wet) : undefined;
    const speed = Math.abs(car?.state.speed ?? 0);
    for (const key of loops) {
      const buffer = this.buffers.get(key);
      if (!buffer) continue;
      let bed = this.beds.get(key);
      if (!levels) {
        if (bed) {
          bed.gain.gain.setTargetAtTime(0, t, 0.018);
          bed.source.stop(t + 0.14);
          this.beds.delete(key);
        }
        continue;
      }
      if (!bed) {
        const source = ctx.createBufferSource(),
          gain = ctx.createGain();
        source.buffer = buffer;
        source.loop = true;
        gain.gain.value = 0;
        source.connect(gain).connect(this.output);
        source.start();
        bed = { source, gain };
        this.beds.set(key, bed);
      }
      const pitch =
        key === 'skid'
          ? 0.77 + 0.2 * Math.min(1, speed / 40)
          : 0.67 + 0.62 * Math.min(1, speed / 56);
      bed.source.playbackRate.setTargetAtTime(pitch, t, 0.07);
      bed.gain.gain.setTargetAtTime(
        levels[key],
        t,
        key === 'skid' ? 0.036 : key === 'wind' ? 0.18 : 0.072,
      );
    }
  }

  play(key: Cue | Loop, level: number, rate = 1, duration?: number) {
    const buffer = this.buffers.get(key);
    if (!buffer) return;
    const ctx = this.output.context,
      t = ctx.currentTime;
    const source = ctx.createBufferSource(),
      gain = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    gain.gain.value = level;
    source.connect(gain).connect(this.output);
    source.start();
    if (duration) {
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(level, t + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      source.stop(t + duration);
    }
  }
}
