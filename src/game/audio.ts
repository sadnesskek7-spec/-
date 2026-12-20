/**
 * Tiny zero-asset audio engine: synthesized sound effects and an ambient
 * generative soundtrack. Everything is created lazily after a user gesture,
 * so browsers never complain about autoplay.
 */

const MUSIC_ROOTS = [146.83, 110.0, 123.47]; // D3, A2, B2
const PAD_RATIOS = [1, 1.5, 2, 3];
const MUSIC_PATTERN = [
  0, -1, 4, 2, -1, 7, 4, -1, 9, -1, 7, 4, 2, -1, 0, -1, 12, -1, 9, 7, -1, 4, 2, -1, 0, 2, 4, -1, 7, 4,
  2, -1,
];

export class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private enabled = true;
  private paused = false;
  private mood = 0;
  private padOsc: OscillatorNode[] = [];

  /** Must be called from a user gesture at least once. */
  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    this.applyLevels();
    this.ensureMusic();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.ctx) {
      if (enabled) {
        if (this.ctx.state === "suspended") void this.ctx.resume();
        this.ensureMusic();
      }
      this.applyLevels();
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyLevels();
  }

  setMood(mood: number): void {
    this.mood = Math.max(0, Math.min(MUSIC_ROOTS.length - 1, Math.floor(mood)));
    const root = MUSIC_ROOTS[this.mood];
    this.padOsc.forEach((osc, index) => {
      const ratio = PAD_RATIOS[index] ?? 1;
      try {
        osc.frequency.setTargetAtTime(root * ratio, this.ctx?.currentTime ?? 0, 0.4);
      } catch {
        /* context may be closed */
      }
    });
  }

  dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    for (const osc of this.padOsc) {
      try {
        osc.stop();
      } catch {
        /* already stopped */
      }
    }
    this.padOsc = [];
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.master = null;
    this.musicGain = null;
  }

  // ---------------------------------------------------------------- SFX

  uiClick(): void {
    this.s(700, 880, 0.07, "triangle", 0.05);
  }

  uiConfirm(): void {
    this.s(600, 880, 0.12, "triangle", 0.08);
    this.s(880, 1180, 0.16, "sine", 0.06, 0.07);
  }

  jump(): void {
    this.s(310, 650, 0.16, "triangle", 0.12);
  }

  doubleJump(): void {
    this.s(520, 900, 0.14, "triangle", 0.11);
    this.s(900, 1320, 0.13, "sine", 0.055, 0.03);
  }

  collect(combo: number): void {
    const step = Math.min(6, Math.max(0, combo - 1)) * 2;
    const base = 880 * Math.pow(2, step / 12);
    this.s(base, base * 1.02, 0.15, "sine", 0.1);
    this.s(base * 1.5, base * 1.5, 0.2, "sine", 0.055, 0.055);
  }

  stomp(): void {
    this.s(180, 62, 0.18, "triangle", 0.19);
    this.s(520, 190, 0.08, "square", 0.035);
  }

  hurt(): void {
    this.s(370, 110, 0.3, "triangle", 0.13);
    this.s(180, 70, 0.24, "sawtooth", 0.04);
  }

  dash(): void {
    this.s(300, 920, 0.15, "sawtooth", 0.045);
    this.s(880, 210, 0.2, "triangle", 0.07, 0.02);
  }

  spring(): void {
    this.s(250, 980, 0.22, "triangle", 0.13);
    this.s(520, 1560, 0.2, "sine", 0.055, 0.05);
  }

  checkpoint(): void {
    this.s(523.25, 523.25, 0.34, "sine", 0.095);
    this.s(783.99, 783.99, 0.5, "triangle", 0.07, 0.095);
    this.s(1046.5, 1046.5, 0.48, "sine", 0.05, 0.19);
  }

  relic(): void {
    [587.33, 739.99, 880, 1174.66].forEach((note, index) => {
      this.s(note, note, 0.62, "sine", 0.09, index * 0.085);
    });
  }

  glass(breaking: boolean): void {
    this.s(breaking ? 420 : 1360, breaking ? 100 : 840, breaking ? 0.24 : 0.15, "triangle", 0.07);
    if (breaking) this.s(840, 220, 0.24, "square", 0.017, 0.03);
  }

  fall(): void {
    this.s(740, 150, 0.4, "sine", 0.1);
  }

  respawn(): void {
    this.s(300, 760, 0.26, "sine", 0.09);
    this.s(760, 1140, 0.22, "sine", 0.055, 0.07);
  }

  win(): void {
    const notes = [0, 4, 7, 12, 16, 19];
    notes.forEach((n, i) => {
      const f = 523.25 * Math.pow(2, n / 12);
      this.s(f, f * 1.01, 0.42, "triangle", 0.095, i * 0.105);
      this.s(f * 2, f * 2, 0.3, "sine", 0.03, i * 0.105);
    });
  }

  fail(): void {
    const notes = [0, -3, -7, -12];
    notes.forEach((n, i) => {
      const f = 440 * Math.pow(2, n / 12);
      this.s(f, f * 0.97, 0.5, "triangle", 0.085, i * 0.16);
    });
  }

  // ------------------------------------------------------------- internals

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === "undefined") return null;

    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      this.master = master;

      const musicGain = ctx.createGain();
      musicGain.gain.value = 0;
      musicGain.connect(master);
      this.musicGain = musicGain;

      this.applyLevels();
      return ctx;
    } catch {
      return null;
    }
  }

  private applyLevels(): void {
    if (!this.ctx || !this.master || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.enabled ? 0.9 : 0, now, 0.04);
    this.musicGain.gain.setTargetAtTime(this.paused ? 0.008 : 0.058, now, 0.25);
  }

  private ensureMusic(): void {
    const ctx = this.ctx;
    const musicGain = this.musicGain;
    if (!ctx || !musicGain || this.musicTimer !== null) return;

    const root = MUSIC_ROOTS[this.mood];
    const padGain = ctx.createGain();
    padGain.gain.value = 0.1;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 520;
    filter.Q.value = 0.4;
    padGain.connect(filter);
    filter.connect(musicGain);

    PAD_RATIOS.forEach((ratio, index) => {
      const osc = ctx.createOscillator();
      osc.type = index === 0 ? "triangle" : "sine";
      osc.frequency.value = root * ratio;
      osc.detune.value = index % 2 === 0 ? 3 : -4;
      const gain = ctx.createGain();
      gain.gain.value = index === 3 ? 0.05 : 0.16;
      osc.connect(gain);
      gain.connect(padGain);
      osc.start();
      this.padOsc.push(osc);
    });

    this.musicTimer = window.setInterval(() => this.tickMusic(), 620);
  }

  private tickMusic(): void {
    const ctx = this.ctx;
    const musicGain = this.musicGain;
    if (!ctx || !musicGain || !this.enabled || this.paused) return;

    const semi = MUSIC_PATTERN[this.musicStep % MUSIC_PATTERN.length];
    this.musicStep += 1;
    if (semi === undefined || semi < 0) return;

    const root = MUSIC_ROOTS[this.mood];
    const freq = root * 4 * Math.pow(2, semi / 12);
    this.blip(musicGain, freq, freq, 0.75, "sine", 0.26, 0, 0.02);
    this.blip(musicGain, freq * 2, freq * 2, 0.4, "sine", 0.06, 0.01, 0.02);
  }

  private s(
    from: number,
    to: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    this.blip(this.master, from, to, duration, type, volume, delay, 0.012);
  }

  private blip(
    destination: AudioNode | null,
    from: number,
    to: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    attack = 0.012,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !destination || !this.enabled) return;

    const start = ctx.currentTime + Math.max(0, delay);
    const end = start + Math.max(0.03, duration);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, from), start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), end);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(end + 0.05);
  }
}
