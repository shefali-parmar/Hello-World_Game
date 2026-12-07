/** Tiny synthesised sound effects — no audio files needed. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  /** Must be called from a user gesture (browsers block audio before one). */
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    }
    void this.ctx.resume();
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType = 'triangle', gain = 0.5, slideTo?: number) {
    if (!this.ctx || !this.master || this.muted) return;
    const t0 = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  select() {
    this.tone(880, 0, 0.09, 'sine', 0.35);
  }

  deselect() {
    this.tone(520, 0, 0.08, 'sine', 0.25);
  }

  wrong() {
    this.tone(180, 0, 0.22, 'sawtooth', 0.22, 120);
    this.tone(150, 0.12, 0.28, 'sawtooth', 0.22, 90);
  }

  correct(level: number) {
    // Each group found plays a slightly higher arpeggio.
    const root = 523.25 * Math.pow(2, (level * 2) / 12);
    [1, 1.26, 1.5, 2].forEach((m, i) => this.tone(root * m, i * 0.075, 0.45, 'triangle', 0.45));
    this.tone(root * 4, 0.3, 0.6, 'sine', 0.18);
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => this.tone(f, i * 0.11, 0.5, 'triangle', 0.4));
    this.tone(2093, 0.8, 1.2, 'sine', 0.15);
  }

  shuffle() {
    for (let i = 0; i < 5; i++) this.tone(600 + Math.random() * 500, i * 0.035, 0.05, 'sine', 0.12);
  }
}
