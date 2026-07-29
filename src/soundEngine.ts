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
}

export const soundEngine = new SoundEngine();
