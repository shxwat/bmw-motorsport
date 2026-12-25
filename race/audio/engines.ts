import type { BmwModelId } from '../vehicle/roster.ts';
import { engines } from '../physics/powertrain.ts';
import type { PhysicsCar } from '../physics/engine.ts';

// Approximate playback anchors for phase-matched excerpts. See /engines/credits.html.
export const MAX_RATE = 1.85;
export const recordings: Record<BmwModelId, [string, number][]> = {
  m4: [
    ['m40', 1140],
    ['m41', 3080],
    ['m42', 5200],
    ['m43', 6600],
    ['m44', 7480],
  ],
  m5: [
    ['m50', 795],
    ['m51', 1380],
    ['m52', 3020],
    ['f90alt0', 3980],
    ['f100', 5180],
    ['f101', 6570],
  ],
  m3: [
    ['m30', 1080],
    ['m31', 1270],
    ['e360', 4490],
    ['e361', 5690],
    ['e362', 6660],
  ],
  e30: [
    ['e300', 1060],
    ['e301', 1680],
    ['e302', 2610],
    ['e303', 3620],
    ['e304', 5080],
  ],
  z4: [
    ['m51', 1380],
    ['z40', 1930],
    ['z43', 3580],
    ['z41', 4310],
    ['z44', 4900],
  ],
  gtr: [
    ['m50', 910],
    ['z40', 2350],
    ['z43', 4280],
    ['z42', 4910],
    ['z44', 5760],
  ],
};

class Voice {
  readonly filter: BiquadFilterNode;
  readonly pan: StereoPannerNode;
  readonly layers: { src: AudioBufferSourceNode; volume: GainNode; anchor: number }[] = [];
  private shift?: AudioBuffer;
  private exhaust?: { source: AudioBufferSourceNode; level: GainNode };
  private blipUntil = 0;
  private stopped = false;
  private gear = 1;
  private cutUntil = 0;
  private last = 0;
  private load = 0;
  readonly model: BmwModelId;
  constructor(
    model: BmwModelId,
    output: GainNode,
    samples: Map<string, Promise<AudioBuffer>>,
    close = false,
  ) {
    this.model = model;
    const ctx = output.context;
    this.pan = ctx.createStereoPanner();
    this.filter = ctx.createBiquadFilter();
    this.filter.Q.value = 0.45;
    const presence = ctx.createBiquadFilter();
    presence.type = 'highshelf';
    presence.frequency.value = 780;
    presence.gain.value = 2.5;
    this.filter.connect(presence).connect(this.pan).connect(output);
    const sample = (key: string) => {
      let result = samples.get(key);
      if (!result) {
        result = fetch('/engines/' + key + '.wav')
          .then(async (response) => {
            if (!response.ok) throw new Error(response.statusText);
            return ctx.decodeAudioData(await response.arrayBuffer());
          })
          .catch((error) => {
            samples.delete(key);
            throw error;
          });
        samples.set(key, result);
      }
      return result;
    };
    if (close) {
      sample('shift')
        .then((buffer) => {
          if (!this.stopped) this.shift = buffer;
        })
        .catch(() => console.warn('Shift recording unavailable'));
      if (model === 'm4' || model === 'm3')
        sample('exhaust')
          .then((buffer) => {
            if (this.stopped) return;
            const source = ctx.createBufferSource(),
              level = ctx.createGain();
            source.buffer = buffer;
            source.loop = true;
            level.gain.value = 0;
            source.connect(level).connect(this.filter);
            source.start();
            this.exhaust = { source, level };
          })
          .catch(() => console.warn('Exhaust recording unavailable'));
    }
    for (const [key, anchor] of recordings[model]) {
      sample(key)
        .then((data) => {
          if (this.stopped) return;
          const src = ctx.createBufferSource(),
            volume = ctx.createGain();
          volume.gain.value = 0;
          src.buffer = data;
          src.loop = true;
          src.connect(volume).connect(this.filter);
          src.start(0, Math.random() * data.duration);
          this.layers.push({ src, volume, anchor });
          this.layers.sort((a, b) => a.anchor - b.anchor);
        })
        .catch(() => {
          console.warn('Unavailable engine sample', key);
        });
    }
  }
  mix(
    t: number,
    rpm: number,
    gear: number,
    load: number,
    gain: number,
    pan: number,
    doppler: number,
  ) {
    if (this.gear !== gear) {
      const up = gear > this.gear,
        duration = engines[this.model].shift;
      this.cutUntil = t + (up ? duration * 0.8 : 0.025);
      if (this.gear > 0 && gear > 0 && this.last > 0) {
        if (!up && rpm > 1650) this.blipUntil = t + duration + 0.01;
        if (up && this.shift && this.load > 0.5 && rpm > 3200) {
          const ctx = this.pan.context,
            pop = ctx.createBufferSource(),
            amp = ctx.createGain();
          pop.buffer = this.shift;
          pop.playbackRate.value = 1.12 - duration * 1.2;
          amp.gain.value = gain * this.load * 0.62;
          pop.connect(amp).connect(this.pan);
          pop.start(t);
        }
      }
      this.gear = gear;
    }
    if (t < this.blipUntil) load = Math.max(Math.min(0.56, rpm / 8500), load);
    this.load +=
      (load - this.load) * (1 - Math.exp(-(t - this.last) / (load > this.load ? 0.045 : 0.082)));
    this.last = t;
    load = this.load;
    const cut = t < this.cutUntil;
    const revs = Math.min(1, rpm / engines[this.model].limit);
    this.filter.frequency.setTargetAtTime(cut ? 820 : 860 + rpm * 0.25 + load * 6500, t, 0.03);
    // Isolate the close exhaust rasp from the low, cabin-recorded inline six.
    if (this.exhaust) {
      this.exhaust.source.playbackRate.setTargetAtTime(0.46 + 0.86 * revs, t, 0.026);
      this.exhaust.level.gain.setTargetAtTime(
        cut ? 0 : gain * revs * (0.025 + 0.25 * load),
        t,
        0.021,
      );
    }
    this.pan.pan.setTargetAtTime(pan, t, 0.05);
    for (let i = 0; i < this.layers.length; i++) {
      const { src, volume, anchor } = this.layers[i];
      const next = this.layers[i + (rpm >= anchor ? 1 : -1)];
      const blend = next ? Math.min(1, Math.log(rpm / anchor) / Math.log(next.anchor / anchor)) : 0;
      const weight = blend >= 1 ? 0 : Math.cos(blend * Math.PI * 0.5);
      src.playbackRate.setTargetAtTime(
        Math.max(0.43, Math.min(MAX_RATE, (rpm / anchor) * doppler)),
        t,
        0.028,
      );
      volume.gain.setTargetAtTime(
        weight * gain * (cut ? 0.19 : 0.34 + 0.66 * load),
        t,
        cut ? 0.012 : 0.032,
      );
    }
  }
  stop(t: number) {
    this.stopped = true;
    this.exhaust?.level.gain.setTargetAtTime(0, t, 0.018);
    this.exhaust?.source.stop(t + 0.12);
    for (const { src, volume } of this.layers) {
      volume.gain.setTargetAtTime(0, t, 0.022);
      src.stop(t + 0.14);
    }
  }
}

export class EngineMix {
  private samples = new Map<string, Promise<AudioBuffer>>();
  private voices = new Map<PhysicsCar, Voice>();
  private nearby: PhysicsCar[] = [];
  previewRpm = 0;
  private replay?: Voice;
  private preview?: Voice;
  private previewStart?: number;
  private output: GainNode;
  constructor(output: GainNode) {
    this.output = output;
  }
  rev(model: BmwModelId) {
    this.stopRev();
    this.preview = new Voice(model, this.output, this.samples, true);
  }
  stopRev() {
    this.preview?.stop(this.output.context.currentTime);
    this.previewRpm = 0;
    this.preview = undefined;
    this.previewStart = undefined;
  }
  private updateRev(t: number) {
    const voice = this.preview;
    if (!voice?.layers.length) return;
    this.previewStart ??= t;
    const elapsed = t - this.previewStart;
    if (elapsed > 2.85) {
      this.stopRev();
      return;
    }
    const { idle, limit } = engines[voice.model];
    const rise = Math.min(1, Math.max(0, (elapsed - 0.18) / 1.17));
    const lift = Math.max(0, elapsed - 1.35);
    const rpm = idle + (limit * 0.94 - idle) * rise * Math.exp(-lift * 2.25);
    this.previewRpm = rpm;
    voice.mix(
      t,
      rpm,
      1,
      lift === 0 && rise > 0 ? 1 : 0,
      1.15 * Math.min(1, (2.85 - elapsed) * 3),
      0,
      1,
    );
  }
  playback(model: BmwModelId, rpm: number, gear: number, throttle: number, rate: number) {
    const t = this.output.context.currentTime;
    if (this.replay?.model !== model) {
      this.replay?.stop(t);
      this.replay = new Voice(model, this.output, this.samples, true);
    }
    this.replay.mix(t, rpm, gear, throttle, 0.83, 0, Math.sqrt(rate));
  }
  update(cars: readonly PhysicsCar[], throttle: number) {
    if (this.replay) {
      this.replay.stop(this.output.context.currentTime);
      this.replay = undefined;
    }
    const t = this.output.context.currentTime;
    if (cars.length && this.preview) this.stopRev();
    if (this.preview) this.updateRev(t);
    const listener = cars[0];
    const nearby = this.nearby;
    nearby.length = 0;
    if (listener) {
      const distance = (car: PhysicsCar) =>
        car.current.position.distanceToSquared(listener.current.position);
      for (const car of cars) if (car === listener || distance(car) < 65 ** 2) nearby.push(car);
      // Keep existing voices through close three-way passes.
      const score = (car: PhysicsCar) => distance(car) * (this.voices.has(car) ? 0.8 : 1);
      nearby.sort((a, b) => score(a) - score(b));
      nearby.length = Math.min(4, nearby.length);
    }
    for (const [car, voice] of this.voices) {
      if (!nearby.includes(car) || voice.model !== car.powertrain.model) {
        voice.stop(t);
        this.voices.delete(car);
      }
    }
    for (const car of nearby) {
      let voice = this.voices.get(car);
      if (!voice) {
        voice = new Voice(car.powertrain.model, this.output, this.samples, car === listener);
        this.voices.set(car, voice);
      }
      const s = car.state;
      if (car === listener) {
        const load = Math.max(throttle, s.boost);
        // Spin is excess tread speed (m/s). Keep audible flare out of the
        // torque calculation to avoid positive feedback on slippery exits.
        const profile = engines[voice.model],
          spin = car.wheelSpin;
        const extra = spin
          ? Math.max(
              0,
              (spin[2] + spin[3]) * 0.5 * (1 - profile.drive) +
                (spin[0] + spin[1]) * 0.5 * profile.drive,
            )
          : 0;
        const flare = (s.rpm * extra) / Math.max(12, Math.abs(s.speed));
        voice.mix(t, Math.min(profile.limit, s.rpm + flare * load), s.gear, load, 1.24, 0, 1);
        continue;
      }
      const dx = s.x - listener.state.x,
        dz = s.z - listener.state.z;
      const d = Math.max(1, Math.hypot(dx, dz));
      const radial = ((s.vx - listener.state.vx) * dx + (s.vz - listener.state.vz) * dz) / d;
      const pan = -(dx * listener.right.x + dz * listener.right.z) / d;
      const level = (0.48 * Math.max(0, 1 - d / 65)) / (1 + d * 0.075);
      voice.mix(
        t,
        s.rpm,
        s.gear,
        Math.min(1, Math.max(0, s.acceleration * 0.18)),
        level,
        pan,
        343 / (343 + Math.max(-95, Math.min(95, radial))),
      );
    }
  }
}
