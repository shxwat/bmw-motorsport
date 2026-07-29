/**
 * Web Audio API Sound Synthesizer for BMW F90 M5 Competition Studio.
 * Generates V8 engine revs, exhaust backfire pops, and tire screeching sounds
 * without needing external audio file assets.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private isInitialized = false;

  private init() {
    if (this.isInitialized && this.ctx) return;
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioContextClass) {
      this.ctx = new AudioContextClass();
      this.isInitialized = true;
    }
  }

  public ensureAudio() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  /**
   * Synthesizes a deep S63 4.4L Twin-Turbo V8 engine rev with turbo spool.
   */
  public playV8Rev() {
    this.ensureAudio();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const duration = 1.4;

    // Sub rumble + fundamental V8 order harmonics
    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.01, now);
    masterGain.gain.linearRampToValueAtTime(0.45, now + 0.4);
    masterGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + 0.45);
    filter.frequency.exponentialRampToValueAtTime(140, now + duration);

    masterGain.connect(filter);
    filter.connect(this.ctx.destination);

    // V8 firing order frequencies (4 pulses per revolution)
    const baseFreqs = [52, 104, 156, 208, 312];
    baseFreqs.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 3.2, now + 0.42);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.85, now + duration);

      const oscGain = this.ctx!.createGain();
      oscGain.gain.value = 1 / (idx + 1);
      osc.connect(oscGain);
      oscGain.connect(masterGain);

      osc.start(now);
      osc.stop(now + duration);
    });

    // Twin-Turbo spool whistle
    const turboOsc = this.ctx.createOscillator();
    turboOsc.type = 'sine';
    turboOsc.frequency.setValueAtTime(1200, now);
    turboOsc.frequency.exponentialRampToValueAtTime(5400, now + 0.5);
    turboOsc.frequency.exponentialRampToValueAtTime(800, now + duration);

    const turboGain = this.ctx.createGain();
    turboGain.gain.setValueAtTime(0.001, now);
    turboGain.gain.linearRampToValueAtTime(0.06, now + 0.45);
    turboGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    turboOsc.connect(turboGain);
    turboGain.connect(this.ctx.destination);
    turboOsc.start(now);
    turboOsc.stop(now + duration);
  }

  /**
   * Synthesizes aggressive quad exhaust backfire pops/crackles.
   */
  public playExhaustBackfire() {
    this.ensureAudio();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const popCount = 6;

    for (let i = 0; i < popCount; i++) {
      const delay = i * 0.09 + Math.random() * 0.04;
      const t = now + delay;

      // Burst noise for backfire pop
      const bufferSize = this.ctx.sampleRate * 0.08;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let j = 0; j < bufferSize; j++) {
        data[j] = (Math.random() * 2 - 1) * Math.exp(-j / (bufferSize * 0.25));
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const popFilter = this.ctx.createBiquadFilter();
      popFilter.type = 'bandpass';
      popFilter.frequency.setValueAtTime(200 + Math.random() * 400, t);
      popFilter.Q.setValueAtTime(1.5, t);

      const popGain = this.ctx.createGain();
      popGain.gain.setValueAtTime(0.6, t);
      popGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

      noise.connect(popFilter);
      popFilter.connect(popGain);
      popGain.connect(this.ctx.destination);

      noise.start(t);
      noise.stop(t + 0.08);
    }
  }

  /**
   * Synthesizes tire screeching / skidding sound for drift mode.
   */
  public playTireScreech(duration = 2.4) {
    this.ensureAudio();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const screechNoise = this.ctx.createBufferSource();
    screechNoise.buffer = buffer;

    const filter1 = this.ctx.createBiquadFilter();
    filter1.type = 'bandpass';
    filter1.frequency.setValueAtTime(1100, now);
    filter1.frequency.linearRampToValueAtTime(1450, now + 1.2);
    filter1.frequency.linearRampToValueAtTime(950, now + duration);
    filter1.Q.setValueAtTime(6.0, now);

    // Sustain scales with the requested duration rather than the old fixed
    // 1.8s hold, so a long donut screeches for its whole length instead of
    // fading out a third of the way through.
    const screechGain = this.ctx.createGain();
    screechGain.gain.setValueAtTime(0.01, now);
    screechGain.gain.linearRampToValueAtTime(0.35, now + 0.2);
    screechGain.gain.linearRampToValueAtTime(0.32, now + Math.max(0.4, duration - 0.5));
    screechGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    screechNoise.connect(filter1);
    filter1.connect(screechGain);
    screechGain.connect(this.ctx.destination);

    screechNoise.start(now);
    screechNoise.stop(now + duration);
  }

  // ---------------------------------------------------------------------------
  // Continuous engine, for driving.
  //
  // The one-shot rev above is fine for a showcase button, but retriggering it
  // on a timer while driving is what made the engine sound fake — you hear the
  // same 1.4 s sweep restart over and over, unrelated to what the car is doing.
  // This instead keeps an oscillator bank running for as long as the engine is
  // on and slides its pitch and gain with revs, so the note actually tracks the
  // throttle.
  //
  // The stack is modelled on how a V8 sounds rather than on a single tone: a
  // low firing-order fundamental with its harmonic stack (that stack is what
  // gives a V8 its burble instead of a flat drone), an intake/exhaust noise bed
  // that grows with load, and a turbo whistle that only comes in on boost.
  // ---------------------------------------------------------------------------
  private engineOn = false;
  private engineOscs: OscillatorNode[] = [];
  private engineGains: GainNode[] = [];
  private engineMaster: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  /** Harmonic stack: V8 firing order gives strong even harmonics. */
  private static readonly ENGINE_HARMONICS = [1, 2, 3, 4, 6, 8];

  public startEngine() {
    this.ensureAudio();
    if (!this.ctx || this.engineOn) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    this.engineMaster = ctx.createGain();
    this.engineMaster.gain.setValueAtTime(0.0001, now);
    this.engineMaster.gain.linearRampToValueAtTime(0.5, now + 0.35);

    const shaper = ctx.createBiquadFilter();
    shaper.type = 'lowpass';
    shaper.frequency.setValueAtTime(2600, now);
    this.engineMaster.connect(shaper);
    shaper.connect(ctx.destination);

    SoundEngine.ENGINE_HARMONICS.forEach((mult, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(48 * mult, now);
      const g = ctx.createGain();
      // Upper harmonics fall away, or the note turns into a buzz.
      g.gain.setValueAtTime(0.9 / (i + 1.6), now);
      osc.connect(g);
      g.connect(this.engineMaster!);
      osc.start(now);
      this.engineOscs.push(osc);
      this.engineGains.push(g);
    });

    // Intake/exhaust noise bed, looped.
    const frames = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < frames; i++) d[i] = Math.random() * 2 - 1;
    this.noiseSource = ctx.createBufferSource();
    this.noiseSource.buffer = buf;
    this.noiseSource.loop = true;
    this.noiseFilter = ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseFilter.frequency.setValueAtTime(420, now);
    this.noiseFilter.Q.setValueAtTime(0.9, now);
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.setValueAtTime(0.05, now);
    this.noiseSource.connect(this.noiseFilter);
    this.noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect(ctx.destination);
    this.noiseSource.start(now);

    // Turbo whistle, silent off boost.
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.setValueAtTime(1800, now);
    this.turboGain = ctx.createGain();
    this.turboGain.gain.setValueAtTime(0.0001, now);
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(ctx.destination);
    this.turboOsc.start(now);

    this.engineOn = true;
  }

  /**
   * @param rpm01    0..1 across the rev range.
   * @param throttle 0..1, how hard it's being driven.
   */
  public setEngineState(rpm01: number, throttle: number) {
    if (!this.ctx || !this.engineOn) return;
    const now = this.ctx.currentTime;
    const r = Math.min(1, Math.max(0, rpm01));
    // Idle ~620 rpm to ~7200 at redline, expressed as a firing frequency.
    const fundamental = 26 + r * 132;

    // Short ramps rather than instant sets: stepping a frequency produces an
    // audible click, and this is called every frame.
    this.engineOscs.forEach((osc, i) => {
      const mult = SoundEngine.ENGINE_HARMONICS[i];
      osc.frequency.linearRampToValueAtTime(fundamental * mult, now + 0.06);
    });

    if (this.engineMaster) {
      const level = 0.22 + 0.4 * r + 0.16 * throttle;
      this.engineMaster.gain.linearRampToValueAtTime(level, now + 0.08);
    }
    if (this.noiseFilter && this.noiseGain) {
      this.noiseFilter.frequency.linearRampToValueAtTime(380 + r * 1500, now + 0.08);
      this.noiseGain.gain.linearRampToValueAtTime(0.03 + 0.09 * throttle * r, now + 0.08);
    }
    if (this.turboOsc && this.turboGain) {
      this.turboOsc.frequency.linearRampToValueAtTime(1500 + r * 4200, now + 0.1);
      // Only on boost, and only once there are revs to make boost with.
      this.turboGain.gain.linearRampToValueAtTime(0.0001 + 0.035 * throttle * r * r, now + 0.1);
    }
  }

  public stopEngine() {
    if (!this.ctx || !this.engineOn) return;
    const now = this.ctx.currentTime;
    this.engineMaster?.gain.linearRampToValueAtTime(0.0001, now + 0.25);
    this.noiseGain?.gain.linearRampToValueAtTime(0.0001, now + 0.25);
    this.turboGain?.gain.linearRampToValueAtTime(0.0001, now + 0.25);
    const stopAt = now + 0.4;
    this.engineOscs.forEach((o) => o.stop(stopAt));
    this.noiseSource?.stop(stopAt);
    this.turboOsc?.stop(stopAt);
    this.engineOscs = [];
    this.engineGains = [];
    this.engineMaster = null;
    this.noiseSource = null;
    this.noiseFilter = null;
    this.noiseGain = null;
    this.turboOsc = null;
    this.turboGain = null;
    this.engineOn = false;
  }
}

export const soundEngine = new SoundEngine();
