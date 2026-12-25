import { RoadMix } from './road-mix.ts';
import { EngineMix } from './engines.ts';
import type { BmwModelId } from '../vehicle/roster.ts';
import type { PhysicsCar } from '../physics/engine.ts';

export class DrivingAudio {
  ctx?: AudioContext;
  master?: GainNode;
  private engines?: EngineMix;
  private road?: RoadMix;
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
      this.road = new RoadMix(master);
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
  prepareRace() {
    this.start();
    this.road!.prepare();
  }
  update(cars: readonly PhysicsCar[], throttle = 0, wet = false) {
    if (!this.ctx) return;
    this.engines!.update(cars, throttle);
    this.road!.update(cars[0], wet);
  }
  playback(model: BmwModelId, rpm: number, gear: number, throttle: number, rate: number) {
    this.engines?.playback(model, rpm, gear, throttle, rate);
  }
  crash(strength: number) {
    this.road?.play(
      'collision',
      Math.min(1.6, strength * 0.105),
      1.15 - Math.min(0.29, strength * 0.015),
    );
  }
  victory() {
    this.road?.play('crowd', 0.99);
  }
  landing(perfect: boolean) {
    this.road?.play('suspension', perfect ? 0.74 : 1.36, perfect ? 1.12 : 0.91);
  }
  whoosh() {
    this.road?.play('wind', 0.85, 1.45, 1.25);
  }
  startSignal(go = false) {
    this.road?.play('grid', go ? 0.58 : 0.48, go ? 1.22 : 0.73);
  }
  horn() {
    this.road?.play('horn', 0.68);
  }
  prop(kind: 'cone' | 'box' | 'drum' | 'toilet', strength: number) {
    const lighter = kind === 'cone' || kind === 'box';
    const gain = Math.min(0.72, 0.18 + strength / 37);
    const rate = { cone: 1.75, box: 1.17, drum: 1.22, toilet: 0.92 }[kind];
    this.road?.play(lighter ? 'suspension' : 'collision', gain, rate);
  }
}
