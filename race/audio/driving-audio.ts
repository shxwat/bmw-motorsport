import { EngineMix } from './engines.ts';
import type { BmwModelId } from '../vehicle/roster.ts';
import type { PhysicsCar } from '../physics/engine.ts';

export class DrivingAudio {
  ctx?: AudioContext;
  master?: GainNode;
  private engines?: EngineMix;
  private tread?: BiquadFilterNode;
  private squeal?: BiquadFilterNode;
  road?: GainNode;
  rumble?: GainNode;
  wind?: GainNode;
  scrub?: GainNode;
  muted = false;
  start() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext()),
        master = (this.master = ctx.createGain());
      master.gain.value = this.muted ? 0 : 0.38;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -15;
      compressor.ratio.value = 4;
      master.connect(compressor);
      compressor.connect(ctx.destination);
      this.engines = new EngineMix(master);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) void ctx.suspend();
        else void ctx.resume();
      });
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate),
        data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const layer = (type: BiquadFilterType, frequency: number, q: number) => {
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = frequency;
        filter.Q.value = q;
        const g = ctx.createGain();
        g.gain.value = 0;
        noise.connect(filter);
        filter.connect(g);
        g.connect(master);
        return { g, filter };
      };
      const tyre = layer('bandpass', 480, 0.86),
        skid = layer('bandpass', 1170, 8);
      this.tread = tyre.filter;
      this.road = tyre.g;
      this.squeal = skid.filter;
      this.scrub = skid.g;
      this.rumble = layer('lowpass', 290, 0.95).g;
      this.wind = layer('bandpass', 830, 0.48).g;
      noise.start();
    }
    if (!document.hidden) void this.ctx.resume();
  }
  get previewRpm() {
    return this.engines?.previewRpm ?? 0;
  }
  rev(model: BmwModelId) {
    if (this.muted) return;
    this.start();
    this.engines!.rev(model);
  }
  stopRev() {
    this.engines?.stopRev();
  }
  toggle() {
    this.muted = !this.muted;
    if (this.muted) this.stopRev();
    this.start();
    this.master!.gain.setTargetAtTime(this.muted ? 0 : 0.38, this.ctx!.currentTime, 0.08);
    return this.muted;
  }
  update(cars: readonly PhysicsCar[], throttle = 0, wet = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engines!.update(cars, throttle);
    const active = !!cars.length;
    const { speed, slip, boost } = cars[0]?.state ?? { speed: 0, slip: 0, boost: 0 };
    const contact = cars[0]?.grounded >= 2;
    const surface = contact ? cars[0]?.surface : undefined;
    const loose = surface === 'dirt' || surface === 'mud';
    const water = surface === 'water';
    const rolling = Math.min(1, Math.abs(speed) / 28);
    this.tread!.frequency.setTargetAtTime(
      (water ? 1550 : loose ? 310 : 420) + Math.abs(speed) * 13,
      t,
      0.08,
    );
    this.rumble!.gain.setTargetAtTime(
      loose ? rolling * (0.17 + 0.04 * Math.sin(t * 33) + 0.026 * Math.sin(t * 77)) : 0,
      t,
      0.035,
    );
    this.road!.gain.setTargetAtTime(
      contact
        ? Math.min(0.18, Math.abs(speed) * (water ? 0.009 : loose ? 0.0035 : wet ? 0.0027 : 0.0015))
        : 0,
      t,
      0.14,
    );
    this.wind!.gain.setTargetAtTime(
      water
        ? rolling * 0.13
        : active
          ? Math.min(0.085, Math.pow(Math.abs(speed) / 80, 2) * 0.085 + boost * 0.075)
          : 0,
      t,
      0.25,
    );
    const scrub = contact
      ? Math.max(
          slip,
          // A tyre begins to scrub under sustained lateral load before the
          // entire car breaks loose. Wet asphalt softens that warning.
          Math.max(0, Math.abs(cars[0].lateralG) - 0.65) * (wet ? 2.6 : 3.2),
          Math.abs(cars[0].wheelSpin[2]),
          Math.abs(cars[0].wheelSpin[3]),
          cars[0].handbrakeEngaged ? rolling * 6 : 0,
        )
      : 0;
    this.squeal!.frequency.setTargetAtTime(860 + rolling * 280 + Math.min(6, scrub) * 48, t, 0.035);
    this.scrub!.gain.setTargetAtTime(
      contact && !water && !loose && Math.abs(speed) > 7
        ? Math.min(0.29, Math.max(0, scrub - 0.85) * 0.071)
        : 0,
      t,
      0.06,
    );
  }
  crash(strength: number) {
    this.start();
    const ctx = this.ctx!,
      t = ctx.currentTime,
      buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.28), ctx.sampleRate),
      data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++)
      data[i] = (Math.random() * 2 - 1) * Math.exp((-i / data.length) * 6);
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1600;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.65, strength * 0.025), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.master!);
    noise.start(t);
    noise.stop(t + 0.3);
  }
  victory() {
    this.start();
    const ctx = this.ctx!,
      t = ctx.currentTime;
    for (const [i, frequency] of [523.25, 659.25, 783.99, 1046.5].entries()) {
      const osc = ctx.createOscillator(),
        gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.001, t + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.25, t + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.45);
      osc.connect(gain);
      gain.connect(this.master!);
      osc.start(t + i * 0.12);
      osc.stop(t + i * 0.12 + 0.5);
    }
  }
  landing(perfect: boolean) {
    this.start();
    const ctx = this.ctx!,
      t = ctx.currentTime;
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain();
    oscillator.frequency.setValueAtTime(perfect ? 78 : 58, t);
    oscillator.frequency.exponentialRampToValueAtTime(26, t + 0.24);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(perfect ? 0.22 : 0.4, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    oscillator.connect(gain);
    gain.connect(this.master!);
    oscillator.start(t);
    oscillator.stop(t + 0.32);
  }
  whoosh() {
    this.start();
    const ctx = this.ctx!,
      t = ctx.currentTime;
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(170, t);
    oscillator.frequency.exponentialRampToValueAtTime(34, t + 1.1);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.7, t + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    oscillator.connect(gain);
    gain.connect(this.master!);
    oscillator.start(t);
    oscillator.stop(t + 1.25);
  }
  beep(frequency = 440) {
    this.start();
    const o = this.ctx!.createOscillator(),
      g = this.ctx!.createGain(),
      t = this.ctx!.currentTime;
    o.frequency.value = frequency;
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(g);
    g.connect(this.master!);
    o.start(t);
    o.stop(t + 0.15);
  }
  horn() {
    this.start();
    const ctx = this.ctx!,
      t = ctx.currentTime;
    for (const frequency of [405, 510]) {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(frequency * 0.96, t);
      o.frequency.linearRampToValueAtTime(frequency, t + 0.022);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.26, t + 0.018);
      g.gain.setTargetAtTime(0, t + 0.31, 0.025);
      o.connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + 0.5);
    }
  }
  /** Plastic thock, cardboard crunch, oil-drum clang or a portable toilet going over. */
  prop(kind: 'cone' | 'box' | 'drum' | 'toilet', strength: number) {
    this.start();
    const ctx = this.ctx!,
      t = ctx.currentTime,
      level = Math.min(1, 0.35 + strength / 30);
    if (kind === 'drum') {
      for (const [frequency, decay] of [
        [211, 0.9],
        [348, 0.6],
        [517, 0.45],
      ]) {
        const o = ctx.createOscillator(),
          g = ctx.createGain();
        o.frequency.value = frequency * (0.95 + Math.random() * 0.1);
        g.gain.setValueAtTime(0.14 * level, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + decay);
        o.connect(g);
        g.connect(this.master!);
        o.start(t);
        o.stop(t + decay);
      }
    }
    const length = kind === 'toilet' ? 0.6 : 0.16,
      buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate),
      data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++)
      data[i] =
        (Math.random() * 2 - 1) * Math.exp((-i / data.length) * (kind === 'toilet' ? 3 : 7));
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = { cone: 900, box: 520, drum: 1400, toilet: 380 }[kind];
    filter.Q.value = kind === 'cone' ? 3 : 0.9;
    const gain = ctx.createGain();
    gain.gain.value = (kind === 'toilet' ? 0.9 : 0.45) * level;
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.master!);
    noise.start(t);
  }
}
