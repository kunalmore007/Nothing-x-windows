import type { CustomEqBands } from '../types/nothing';

class AudioFeedbackEngine {
  private ctx: AudioContext | null = null;
  private ringInterval: number | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /**
   * Plays a crisp studio acoustic test chord routed through a real 3-band EQ
   * so the user can audition their Bass / Mid / Treble & Bass Enhance settings.
   */
  playEqAudition(bands: CustomEqBands, bassEnhance: boolean, bassEnhanceLevel: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    const bassFilter = ctx.createBiquadFilter();
    bassFilter.type = 'lowshelf';
    bassFilter.frequency.value = 110;
    bassFilter.gain.value = bands.bass + (bassEnhance ? bassEnhanceLevel * 1.1 : 0);

    const midFilter = ctx.createBiquadFilter();
    midFilter.type = 'peaking';
    midFilter.frequency.value = 1000;
    midFilter.Q.value = 1.0;
    midFilter.gain.value = bands.mid;

    const trebleFilter = ctx.createBiquadFilter();
    trebleFilter.type = 'highshelf';
    trebleFilter.frequency.value = 6500;
    trebleFilter.gain.value = bands.treble;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.16, now + 0.05);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    bassFilter.connect(midFilter);
    midFilter.connect(trebleFilter);
    trebleFilter.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Rich harmonic intervals spanning sub-bass, mid, and treble
    const freqs = [98.0, 293.66, 440.0, 659.25, 1318.51];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const voiceGain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      voiceGain.gain.setValueAtTime(idx === 0 ? 0.42 : 0.2 / (idx * 0.55 + 0.5), now);
      osc.connect(voiceGain);
      voiceGain.connect(bassFilter);
      osc.start(now);
      osc.stop(now + 1.2);
    });
  }

  /**
   * Starts high-clarity panned locator chirp for Find My Buds (left, right, or both).
   */
  startLocatorChirp(side: 'left' | 'right' | 'both'): void {
    this.stopLocatorChirp();
    const triggerPulse = () => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.setValueAtTime(side === 'left' ? -1 : side === 'right' ? 1 : 0, now);
        panner.connect(ctx.destination);
      }

      [0, 0.16].forEach((offset, step) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(step === 0 ? 2850 : 3420, now + offset);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.14, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.12);
        osc.connect(gain);
        gain.connect(panner ?? ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.14);
      });
    };

    triggerPulse();
    this.ringInterval = window.setInterval(triggerPulse, 950);
  }

  stopLocatorChirp(): void {
    if (this.ringInterval !== null) {
      window.clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
  }
}

export const audioFeedback = new AudioFeedbackEngine();
