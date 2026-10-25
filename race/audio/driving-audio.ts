/** Phase-continuous exhaust harmonics, intake, wind and tyre scrub. Starts on interaction. */
export class DrivingAudio {
  ctx?: AudioContext;
  master?: GainNode;
  banks: OscillatorNode[] = [];
  tone?: BiquadFilterNode;
  gain?: GainNode;
  road?: GainNode;
  wind?: GainNode;
  scrub?: GainNode;
  muted = false;
  private previousGear = 1;
  private shiftUntil = 0;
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
      const tone = (this.tone = ctx.createBiquadFilter());
      tone.type = 'lowpass';
      tone.frequency.value = 1000;
      tone.Q.value = 0.5;
      const gain = (this.gain = ctx.createGain());
      gain.gain.value = 0.08;
      const drive = ctx.createWaveShaper();
      const curve = new Float32Array(2048);
      for (let i = 0; i < curve.length; i++)
        curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * 2.2);
      drive.curve = curve;
      drive.oversample = '2x';
      gain.connect(drive);
      drive.connect(tone);
      tone.connect(master);
      const real = new Float32Array(20),
        imag = new Float32Array(20);
      for (let i = 1; i < 20; i++) imag[i] = (i % 2 ? 0.85 : 0.48) / Math.pow(i, 0.85);
      const firing = ctx.createPeriodicWave(real, imag);
      for (let i = 0; i < 3; i++) {
        const o = ctx.createOscillator();
        if (i < 2) o.setPeriodicWave(firing);
        else o.type = 'sine';
        o.frequency.value = 50;
        o.detune.value = i === 1 ? -4 : 0;
        const level = ctx.createGain();
        level.gain.value = i === 2 ? 0.5 : 0.32;
        o.connect(level);
        level.connect(gain);
        o.start();
        this.banks.push(o);
      }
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
        return g;
      };
      this.road = layer('bandpass', 480, 0.6);
      this.wind = layer('highpass', 1800, 0.4);
      this.scrub = layer('bandpass', 2200, 2.8);
      noise.start();
    }
    void this.ctx.resume();
  }
  toggle() {
    this.muted = !this.muted;
    this.start();
    this.master!.gain.setTargetAtTime(this.muted ? 0 : 0.38, this.ctx!.currentTime, 0.08);
    return this.muted;
  }
  update(
    rpm: number,
    throttle: number,
    speed: number,
    slip: number,
    active: boolean,
    gear = 1,
    boost = 0,
  ) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (gear !== this.previousGear && active && speed > 5) {
      this.shiftUntil = t + 0.085;
      this.previousGear = gear;
    }
    const shift = t < this.shiftUntil ? 0.24 : 1,
      rev = (rpm / 60) * (1 + boost * 0.18);
    this.banks.forEach((o, i) =>
      o.frequency.setTargetAtTime(Math.max(18, rev * (i === 2 ? 1 : i === 1 ? 2 : 4)), t, 0.035),
    );
    this.tone!.frequency.setTargetAtTime(540 + rpm * 0.12 + throttle * 500, t, 0.055);
    this.gain!.gain.setTargetAtTime((active ? 0.15 + throttle * 0.21 : 0.015) * shift, t, 0.025);
    this.road!.gain.setTargetAtTime(
      active ? Math.min(0.105, Math.abs(speed) * 0.0017) : 0,
      t,
      0.14,
    );
    this.wind!.gain.setTargetAtTime(
      active ? Math.min(0.085, Math.pow(Math.abs(speed) / 80, 2) * 0.085 + boost * 0.075) : 0,
      t,
      0.25,
    );
    this.scrub!.gain.setTargetAtTime(
      active && Math.abs(speed) > 7 ? Math.min(0.15, Math.max(0, slip - 0.7) * 0.035) : 0,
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
  /** Two-tone musical air horn playing the first phrase of La Cucaracha (traditional). */
  horn() {
    this.start();
    const ctx = this.ctx!,
      t = ctx.currentTime;
    const notes: [number, number][] = [
      [392, 0.12],
      [392, 0.12],
      [392, 0.12],
      [523.25, 0.3],
      [659.25, 0.4],
      [392, 0.12],
      [392, 0.12],
      [392, 0.12],
      [523.25, 0.3],
      [659.25, 0.5],
    ];
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2400;
    tone.connect(this.master!);
    let at = t;
    for (const [frequency, length] of notes) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.exponentialRampToValueAtTime(0.16, at + 0.015);
      gain.gain.setValueAtTime(0.16, at + length - 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, at + length);
      gain.connect(tone);
      for (const detune of [-8, 8]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = frequency;
        o.detune.value = detune;
        o.connect(gain);
        o.start(at);
        o.stop(at + length + 0.02);
      }
      at += length + 0.03;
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
