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

  // ---------------------------------------------------------------------------
  // Optional recorded engine sample.
  //
  // If a real engine recording is present it's used for the rev instead of the
  // synth. Nothing is bundled: recordings of a specific car are somebody's
  // copyrighted work, so this only picks up a file that has been deliberately
  // added, and the project's own asset licensing note in the README applies to
  // it the same way it does to the car model.
  //
  // Drop a permissively-licensed clip (CC0 or similar — Freesound has them) at
  // public/audio/engine-rev.mp3 and it will be preferred automatically. If the
  // file isn't there, the fetch fails quietly and the synth is used.
  // ---------------------------------------------------------------------------
  private revSample: AudioBuffer | null = null;
  private revSampleTried = false;

  public async loadEngineSample(url = '/audio/engine-rev.mp3'): Promise<boolean> {
    if (this.revSampleTried) return this.revSample !== null;
    this.revSampleTried = true;
    this.init();
    if (!this.ctx) return false;
    try {
      const res = await fetch(url);
      if (!res.ok) return false;
      // A dev server with SPA fallback answers a missing file with index.html
      // and a 200, so status alone doesn't tell us the file exists. Checking
      // the type avoids downloading and trying to decode a whole HTML page
      // just to have it throw.
      const type = res.headers.get('content-type') ?? '';
      if (!type.startsWith('audio/') && !type.includes('octet-stream')) return false;
      this.revSample = await this.ctx.decodeAudioData(await res.arrayBuffer());
      return true;
    } catch {
      // Absent or undecodable file is the normal case, not an error.
      return false;
    }
  }

  private playRevSample(): boolean {
    if (!this.ctx || !this.revSample) return false;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.revSample;
    // Slight random pitch so repeat presses don't sound identical.
    src.playbackRate.setValueAtTime(0.96 + Math.random() * 0.08, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.9, now);
    src.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    return true;
  }

  /**
   * S63 rev blip.
   *
   * The earlier version summed a few plain oscillators, which gives a smooth
   * tone — but a V8's character isn't a tone, it's a train of discrete
   * exhaust pulses. Three things here produce that instead:
   *
   * - A custom PeriodicWave with a full harmonic series, rather than a
   *   sawtooth. The relative harmonic weights are what make it read as an
   *   exhaust rather than a synth lead.
   * - Amplitude modulation at the firing frequency (4 pulses per revolution
   *   on a V8), which is the actual source of the "burble".
   * - Slight detune between two banks. The S63 is a cross-plane V8, so the
   *   banks don't fire evenly — that unevenness is exactly what separates a
   *   BMW/Mercedes burble from a flat-plane Ferrari scream.
   *
   * Then an overrun crackle on the way down, because a hot-vee turbo motor
   * pops on a closed throttle and that's half of what the car sounds like.
   */
  public playV8Rev() {
    this.ensureAudio();
    if (!this.ctx) return;
    // A real recording wins over the synth when one has been supplied.
    if (this.playRevSample()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const duration = 1.6;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.5, now + 0.16);
    master.gain.setValueAtTime(0.5, now + 0.62);
    master.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    // Exhaust body resonance, plus a lowpass that opens as it revs — a real
    // engine gets brighter under load, not just louder.
    const bodyRes = ctx.createBiquadFilter();
    bodyRes.type = 'peaking';
    bodyRes.frequency.setValueAtTime(230, now);
    bodyRes.Q.setValueAtTime(1.6, now);
    bodyRes.gain.setValueAtTime(9, now);

    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(340, now);
    tone.frequency.exponentialRampToValueAtTime(4200, now + 0.5);
    tone.frequency.exponentialRampToValueAtTime(500, now + duration);
    tone.Q.setValueAtTime(0.8, now);

    master.connect(bodyRes);
    bodyRes.connect(tone);
    tone.connect(ctx.destination);

    // Harmonic weights for the exhaust note. Strong low orders with a long
    // tail of upper harmonics is what gives it grain instead of purity.
    const real = new Float32Array(17);
    const imag = new Float32Array(17);
    const weights = [0, 1.0, 0.82, 0.66, 0.72, 0.44, 0.5, 0.3, 0.34,
                     0.22, 0.24, 0.16, 0.17, 0.11, 0.12, 0.08, 0.09];
    for (let i = 0; i < weights.length; i++) imag[i] = weights[i];
    const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });

    // Rev sweep: idle, hard pull to the limiter, then fall back.
    const idleHz = 58;
    const peakHz = 232;
    ([0, 1] as const).forEach((bank) => {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(wave);
      // The two banks sit a few cents apart. Identical banks phase-lock and
      // the burble disappears.
      const detune = bank === 0 ? -7 : 9;
      osc.detune.setValueAtTime(detune, now);
      osc.frequency.setValueAtTime(idleHz, now);
      osc.frequency.exponentialRampToValueAtTime(peakHz, now + 0.46);
      osc.frequency.setValueAtTime(peakHz, now + 0.62);
      osc.frequency.exponentialRampToValueAtTime(idleHz * 1.15, now + duration);

      const bankGain = ctx.createGain();
      bankGain.gain.setValueAtTime(0.5, now);
      osc.connect(bankGain);
      bankGain.connect(master);
      osc.start(now);
      osc.stop(now + duration);
    });

    // Sub-octave rumble, felt more than heard.
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(idleHz / 2, now);
    sub.frequency.exponentialRampToValueAtTime(peakHz / 2, now + 0.46);
    sub.frequency.exponentialRampToValueAtTime(idleHz / 2, now + duration);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.34, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + duration);

    // Firing-pulse modulation — the burble itself. A V8 fires four times per
    // revolution, so this tracks the rev sweep at 4x.
    const pulse = ctx.createOscillator();
    pulse.type = 'sawtooth';
    pulse.frequency.setValueAtTime(idleHz * 4, now);
    pulse.frequency.exponentialRampToValueAtTime(peakHz * 4, now + 0.46);
    pulse.frequency.exponentialRampToValueAtTime(idleHz * 4, now + duration);
    const pulseDepth = ctx.createGain();
    // Deep at idle, shallower at high rpm as the pulses blur together.
    pulseDepth.gain.setValueAtTime(0.5, now);
    pulseDepth.gain.linearRampToValueAtTime(0.22, now + 0.46);
    pulse.connect(pulseDepth);
    pulseDepth.connect(master.gain);
    pulse.start(now);
    pulse.stop(now + duration);

    // Induction/turbo spool.
    const turbo = ctx.createOscillator();
    turbo.type = 'sine';
    turbo.frequency.setValueAtTime(1300, now);
    turbo.frequency.exponentialRampToValueAtTime(6200, now + 0.55);
    turbo.frequency.exponentialRampToValueAtTime(900, now + duration);
    const turboGain = ctx.createGain();
    turboGain.gain.setValueAtTime(0.0001, now);
    turboGain.gain.linearRampToValueAtTime(0.05, now + 0.5);
    turboGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    turbo.connect(turboGain);
    turboGain.connect(ctx.destination);
    turbo.start(now);
    turbo.stop(now + duration);

    // Overrun crackle as the revs drop.
    const crackleStart = now + 0.72;
    for (let i = 0; i < 9; i++) {
      const t = crackleStart + i * 0.055 + Math.random() * 0.035;
      if (t > now + duration) break;
      const len = 0.05;
      const frames = Math.floor(ctx.sampleRate * len);
      const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let j = 0; j < frames; j++) {
        d[j] = (Math.random() * 2 - 1) * Math.exp(-j / (frames * 0.16));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900 + Math.random() * 1500, t);
      bp.Q.setValueAtTime(2.2, t);
      const g = ctx.createGain();
      // Crackles thin out as the revs fall away.
      g.gain.setValueAtTime(0.34 * (1 - i / 10), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.connect(bp); bp.connect(g); g.connect(ctx.destination);
      src.start(t);
      src.stop(t + len);
    }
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
