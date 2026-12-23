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
  private stopped = false;
  private gear = 1;
  private cutUntil = 0;
  private last = 0;
  private load = 0;
  readonly model: BmwModelId;
  constructor(model: BmwModelId, output: GainNode, samples: Map<string, Promise<AudioBuffer>>) {
    this.model = model;
    const ctx = output.context;
    this.pan = ctx.createStereoPanner();
    this.filter = ctx.createBiquadFilter();
    this.filter.Q.value = 0.45;
    const presence = ctx.createBiquadFilter();
    presence.type = 'highshelf';
    presence.frequency.value = 780;
    presence.gain.value = 5.5;
    this.filter.connect(presence).connect(this.pan).connect(output);
    for (const [key, anchor] of recordings[model]) {
      let buffer = samples.get(key);
      if (!buffer) {
        buffer = fetch('/engines/' + key + '.wav').then(async (response) => {
          if (!response.ok) throw new Error(response.statusText);
          return ctx.decodeAudioData(await response.arrayBuffer());
        });
        samples.set(key, buffer);
      }
      // Start each layer silent. A late download must never restart a retired car.
      buffer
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
          samples.delete(key);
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
      this.cutUntil = t + (gear > this.gear ? 0.087 : 0.041);
      this.gear = gear;
    }
    this.load += (load - this.load) * (1 - Math.exp(-(t - this.last) / 0.095));
    this.last = t;
    load = this.load;
    const cut = t < this.cutUntil;
    this.filter.frequency.setTargetAtTime(cut ? 1100 : 1100 + rpm * 0.28 + load * 5800, t, 0.048);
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
        weight * gain * (cut ? 0.27 : 0.48 + 0.52 * load),
        t,
        cut ? 0.012 : 0.032,
      );
    }
  }
  stop(t: number) {
    this.stopped = true;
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
  private preview?: Voice;
  private previewStart?: number;
  private output: GainNode;
  constructor(output: GainNode) {
    this.output = output;
  }
  rev(model: BmwModelId) {
    this.stopRev();
    this.preview = new Voice(model, this.output, this.samples);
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
  update(cars: readonly PhysicsCar[], throttle: number) {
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
        voice = new Voice(car.powertrain.model, this.output, this.samples);
        this.voices.set(car, voice);
      }
      const s = car.state;
      if (car === listener) {
        voice.mix(t, s.rpm, s.gear, Math.max(throttle, s.boost), 1.24, 0, 1);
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
