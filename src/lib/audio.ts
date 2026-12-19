import type { AudioCue } from '../types';

/**
 * Web Audio API Gala Sound Engine — works 100% offline with zero external MP3 dependencies.
 * Also supports playing custom uploaded audio files per category.
 */
class GalaAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientNodes: AudioNode[] = [];
  private ambientInterval: number | null = null;
  private tensionInterval: number | null = null;
  private customAudioEl: HTMLAudioElement | null = null;
  private muted = false;
  private volume = 0.7;

  private ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, out: this.masterGain! };
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.value = this.volume;
    }
    if (this.customAudioEl) {
      this.customAudioEl.volume = this.muted ? 0 : this.volume;
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain) {
      this.masterGain.gain.value = muted ? 0 : this.volume;
    }
    if (this.customAudioEl) {
      this.customAudioEl.muted = muted;
    }
  }

  playCue(cue: AudioCue, customUrl?: string) {
    if (cue === 'stop_all') {
      this.stopAll();
      return;
    }
    try {
      switch (cue) {
        case 'drumroll':
          this.playDrumroll();
          break;
        case 'fanfare':
          this.playFanfare();
          break;
        case 'applause':
          this.playApplause();
          break;
        case 'tension':
          this.playTensionPulse();
          break;
        case 'chime':
          this.playChime();
          break;
        case 'tick':
          this.playTick();
          break;
        case 'ambient_toggle':
          if (this.ambientInterval) {
            this.stopAmbient();
          } else {
            this.startAmbient();
          }
          break;
        case 'custom_category':
          if (customUrl) {
            this.playCustom(customUrl);
          } else {
            this.playChime();
          }
          break;
      }
    } catch {
      // Autoplay policies may block until first user click on TV
    }
  }

  playDrumroll(duration = 2.4) {
    const { ctx, out } = this.ensureContext();
    const now = ctx.currentTime;
    const hitCount = 34;

    for (let i = 0; i < hitCount; i++) {
      const t = now + (i / hitCount) * duration;
      const intensity = 0.08 + (i / hitCount) * 0.28;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110 + (i % 2) * 18, t);
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.055);
      gain.gain.setValueAtTime(intensity, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.08);

      // Subtle snare noise
      this.playNoiseBurst(t, 0.045, intensity * 0.55, 1600 + (i / hitCount) * 1200);
    }

    // Final timpani hit
    const finalT = now + duration;
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(140, finalT);
    boom.frequency.exponentialRampToValueAtTime(42, finalT + 0.45);
    boomGain.gain.setValueAtTime(0.55, finalT);
    boomGain.gain.exponentialRampToValueAtTime(0.001, finalT + 0.5);
    boom.connect(boomGain);
    boomGain.connect(out);
    boom.start(finalT);
    boom.stop(finalT + 0.52);
  }

  playFanfare() {
    const { ctx, out } = this.ensureContext();
    const now = ctx.currentTime;

    const chordSeq = [
      { time: 0.0, notes: [523.25, 659.25, 783.99], dur: 0.22 }, // C5 major
      { time: 0.22, notes: [523.25, 659.25, 783.99], dur: 0.16 },
      { time: 0.38, notes: [587.33, 739.99, 880.0], dur: 0.2 }, // D5 major
      { time: 0.6, notes: [523.25, 659.25, 783.99, 1046.5], dur: 1.5 }, // Triumphant C5+C6
    ];

    chordSeq.forEach(({ time, notes, dur }) => {
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = idx === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + time);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2400, now + time);
        filter.frequency.exponentialRampToValueAtTime(900, now + time + dur);

        gain.gain.setValueAtTime(0.001, now + time);
        gain.gain.linearRampToValueAtTime(0.14, now + time + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + time + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc.start(now + time);
        osc.stop(now + time + dur + 0.05);
      });
    });

    // Sparkle shimmer on top
    [1318.5, 1567.98, 2093.0].forEach((freq, i) => {
      const t = now + 0.65 + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  }

  playApplause() {
    const { ctx, out } = this.ensureContext();
    const now = ctx.currentTime;
    const duration = 2.6;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      const flutter = 0.5 + 0.5 * Math.sin(i / 280);
      data[i] = (Math.random() * 2 - 1) * env * flutter * 0.45;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.Q.setValueAtTime(0.9, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.35, now);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(now);
  }

  playChime() {
    const { ctx, out } = this.ensureContext();
    const now = ctx.currentTime;
    [659.25, 987.77, 1318.5].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      gain.gain.setValueAtTime(0.11, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.55);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.6);
    });
  }

  playTick() {
    const { ctx, out } = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.05);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playTensionPulse() {
    this.stopTension();
    const { ctx, out } = this.ensureContext();
    let step = 0;
    const playBeat = () => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(step % 2 === 0 ? 68 : 60, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
      gain.gain.setValueAtTime(step % 2 === 0 ? 0.34 : 0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.24);
      step++;
    };
    playBeat();
    this.tensionInterval = window.setInterval(playBeat, 650);
  }

  stopTension() {
    if (this.tensionInterval) {
      clearInterval(this.tensionInterval);
      this.tensionInterval = null;
    }
  }

  startAmbient() {
    this.stopAmbient();
    const { ctx, out } = this.ensureContext();
    const chords = [
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [110.0, 164.81, 196.0, 261.63],  // Am7
      [146.83, 220.0, 261.63, 329.63], // Dm7
      [98.0, 146.83, 196.0, 246.94],   // G6
    ];
    let idx = 0;

    const triggerPad = () => {
      const now = ctx.currentTime;
      const notes = chords[idx % chords.length];
      idx++;
      notes.forEach((freq) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(620, now);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.045, now + 1.2);
        gain.gain.linearRampToValueAtTime(0.001, now + 4.4);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 4.5);
        this.ambientNodes.push(osc);
      });
    };

    triggerPad();
    this.ambientInterval = window.setInterval(triggerPad, 4000);
  }

  stopAmbient() {
    if (this.ambientInterval) {
      clearInterval(this.ambientInterval);
      this.ambientInterval = null;
    }
    this.ambientNodes = [];
  }

  playCustom(url: string) {
    this.stopCustom();
    this.customAudioEl = new Audio(url);
    this.customAudioEl.volume = this.muted ? 0 : this.volume;
    this.customAudioEl.muted = this.muted;
    this.customAudioEl.play().catch(() => {});
  }

  stopCustom() {
    if (this.customAudioEl) {
      this.customAudioEl.pause();
      this.customAudioEl = null;
    }
  }

  stopAll() {
    this.stopAmbient();
    this.stopTension();
    this.stopCustom();
  }

  private playNoiseBurst(startTime: number, dur: number, amp: number, freq: number) {
    if (!this.ctx || !this.masterGain) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(amp, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime);
  }
}

export const audioEngine = new GalaAudioEngine();
