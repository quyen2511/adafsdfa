import { useGame } from '../state/store';

/** Every sound is synthesised with WebAudio, so there are no samples to load or license. */
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfx!: GainNode;
  private music!: GainNode;
  private wet!: GainNode;
  private noise!: AudioBuffer;
  private wanted = false;
  private step = 0;
  private nextAt = 0;
  private loop: ReturnType<typeof setInterval> | null = null;

  /** Browsers only allow sound after a gesture. */
  unlock = () => {
    if (!this.ctx) this.build();
    if (this.ctx!.state === 'suspended') void this.ctx!.resume();
  };

  private build() {
    const ctx = (this.ctx = new AudioContext());
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -14; out.ratio.value = 4;
    out.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(out);
    this.music = ctx.createGain(); this.music.connect(out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Small-room reverb from decaying noise.
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.6, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * (1 - i / b.length) ** 3.2; }
    const rev = ctx.createConvolver(); rev.buffer = ir;
    this.wet = ctx.createGain(); this.wet.gain.value = 0.22;
    this.wet.connect(rev);
    const back = ctx.createGain(); rev.connect(back); back.connect(this.sfx);
    this.applyVolumes();
    useGame.subscribe((s, p) => { if (s.settings !== p.settings) this.applyVolumes(); });
    if (this.wanted) this.startLoop();
  }
  private applyVolumes() {
    const { music, sfx } = useGame.getState().settings;
    this.sfx.gain.setTargetAtTime(sfx ** 1.6, this.ctx!.currentTime, 0.03);
    this.music.gain.setTargetAtTime(music ** 1.6 * 0.6, this.ctx!.currentTime, 0.08);
  }
  private get live() { return this.ctx?.state === 'running' && !document.hidden ? this.ctx : null; }

  // ---- building blocks ----
  private env(t: number, peak: number, attack: number, decay: number, to: AudioNode = this.sfx, wet = false) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(to);
    if (wet) g.connect(this.wet);
    return g;
  }
  private hiss(t: number, type: BiquadFilterType, f0: number, f1: number, q: number, peak: number, attack: number, decay: number, to?: AudioNode, wet = false) {
    const c = this.ctx!, src = c.createBufferSource(), f = c.createBiquadFilter();
    src.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
    src.connect(f); f.connect(this.env(t, peak, attack, decay, to, wet));
    src.start(t, Math.random() * 1.2, attack + decay + 0.05);
  }
  private tone(t: number, freq: number, type: OscillatorType, peak: number, attack: number, decay: number, to?: AudioNode, wet = false, glide = freq) {
    const o = this.ctx!.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (glide !== freq) o.frequency.exponentialRampToValueAtTime(glide, t + attack + decay);
    o.connect(this.env(t, peak, attack, decay, to, wet));
    o.start(t); o.stop(t + attack + decay + 0.05);
  }
  /** Clay chip against clay chip: a click and a few short inharmonic partials. */
  private clink(t: number, level: number) {
    const base = 2300 + Math.random() * 900;
    this.hiss(t, 'highpass', 4500, 6500, 0.6, 0.16 * level, 0.001, 0.018);
    [1, 1.52, 2.31, 3.27].forEach((m, i) => this.tone(t, base * m, 'sine', (0.11 * level) / (i + 1), 0.001, 0.045 + 0.03 / (i + 1), undefined, true));
  }

  // ---- game sounds ----
  card() { const c = this.live; if (c) this.hiss(c.currentTime, 'bandpass', 1700 + Math.random() * 500, 4600, 0.8, 0.3, 0.018, 0.1); }
  flip() {
    const c = this.live; if (!c) return;
    this.hiss(c.currentTime, 'bandpass', 900, 3600, 0.9, 0.24, 0.03, 0.07);
    this.hiss(c.currentTime + 0.12, 'lowpass', 2600, 500, 0.7, 0.5, 0.002, 0.05);
  }
  chip(count: number) {
    const c = this.live; if (!c) return;
    let t = c.currentTime + 0.12;
    for (let i = 0; i < count; i++) { this.clink(t, 0.6 + Math.random() * 0.5); t += 0.028 + Math.random() * 0.045; }
  }
  pot() {
    const c = this.live; if (!c) return;
    this.hiss(c.currentTime, 'bandpass', 700, 2200, 0.5, 0.2, 0.18, 0.3);
    for (let i = 0; i < 15; i++) this.clink(c.currentTime + 0.08 + i * 0.036 + Math.random() * 0.03, 0.35 + Math.random() * 0.45);
  }
  check() { const c = this.live; if (!c) return; for (const d of [0, 0.13]) { this.tone(c.currentTime + d, 170, 'sine', 0.6, 0.002, 0.07, undefined, true, 95); this.hiss(c.currentTime + d, 'lowpass', 1200, 300, 0.7, 0.35, 0.001, 0.03); } }
  fold() { const c = this.live; if (c) this.hiss(c.currentTime, 'bandpass', 2600, 700, 0.6, 0.26, 0.04, 0.2); }
  turn() { const c = this.live; if (!c) return; [76, 83].forEach((n, i) => this.tone(c.currentTime + i * 0.11, hz(n), 'sine', 0.16, 0.006, 0.38, undefined, true)); }
  tick() { const c = this.live; if (c) this.tone(c.currentTime, 1250, 'square', 0.035, 0.001, 0.035); }
  notify() { const c = this.live; if (c) this.tone(c.currentTime, 880, 'sine', 0.08, 0.004, 0.14, undefined, true, 1175); }
  pop() { const c = this.live; if (c) this.tone(c.currentTime, 320, 'sine', 0.22, 0.004, 0.11, undefined, false, 860); }
  /** A wet bite and some chewing. The last one is a gulp. */
  bite(last: boolean) {
    const c = this.live; if (!c) return;
    const t = c.currentTime;
    this.hiss(t, 'lowpass', 2400, 260, 2.5, 0.6, 0.006, 0.13);
    this.tone(t, 210, 'sine', 0.35, 0.004, 0.1, undefined, false, 80);
    if (last) { this.tone(t + 0.42, 150, 'sine', 0.6, 0.02, 0.2, undefined, true, 430); return; }
    for (let i = 0; i < 4; i++) this.hiss(t + 0.24 + i * 0.165, 'bandpass', 500 + Math.random() * 300, 1300, 3, 0.4, 0.02, 0.07);
  }
  /** A burp, then a sad trombone. */
  sick() {
    const c = this.live; if (!c) return;
    const t = c.currentTime;
    for (let i = 0; i < 13; i++) this.tone(t + i * 0.034, 105 - i * 2.5, 'sawtooth', 0.16, 0.004, 0.045, undefined, true, 62);
    [58, 57, 56, 55].forEach((n, i) => this.tone(t + 0.55 + i * 0.24, hz(n), 'sawtooth', 0.075, 0.03, i === 3 ? 0.75 : 0.2, undefined, true, hz(n) * (i === 3 ? 0.93 : 0.985)));
  }
  allIn() {
    const c = this.live; if (!c) return;
    const t = c.currentTime;
    this.tone(t, 92, 'sine', 0.95, 0.004, 1.1, undefined, true, 34);
    this.hiss(t, 'lowpass', 3200, 120, 0.8, 0.6, 0.004, 0.6, undefined, true);
    this.hiss(t + 0.1, 'bandpass', 300, 5200, 1.4, 0.16, 1.0, 0.25, undefined, true);
    [38, 45, 50, 53].forEach((n) => this.tone(t + 0.02, hz(n), 'sawtooth', 0.055, 0.05, 1.5, undefined, true));
    this.chip(12);
  }
  win(mine: boolean) {
    const c = this.live; if (!c) return;
    const t = c.currentTime + 0.15;
    (mine ? [62, 66, 69, 74, 78, 81, 86] : [62, 69, 74]).forEach((n, i) => {
      this.tone(t + i * 0.085, hz(n), 'triangle', 0.17, 0.006, 0.8, undefined, true);
      this.tone(t + i * 0.085, hz(n) * 2, 'sine', 0.05, 0.004, 0.5, undefined, true);
    });
    if (mine) [50, 57, 62, 66, 69].forEach((n) => this.tone(t + 0.62, hz(n), 'sawtooth', 0.045, 0.08, 1.9, undefined, true));
  }

  // ---- music: slow generative lounge, ii-V-I-vi ----
  startMusic() { this.wanted = true; if (this.ctx) this.startLoop(); }
  stopMusic() { this.wanted = false; if (this.loop) clearInterval(this.loop); this.loop = null; }
  private startLoop() {
    if (this.loop) return;
    this.nextAt = 0;
    this.loop = setInterval(() => {
      const c = this.live;
      if (!c || useGame.getState().settings.music === 0) { this.nextAt = 0; return; }
      if (this.nextAt < c.currentTime) this.nextAt = c.currentTime + 0.1;
      while (this.nextAt < c.currentTime + 0.4) { this.beat(this.step++, this.nextAt); this.nextAt += 60 / 76 / 2; }
    }, 120);
  }
  private beat(step: number, t: number) {
    const CHORDS = [[50, 65, 69, 72, 76], [43, 65, 69, 71, 76], [48, 64, 67, 71, 74], [45, 64, 67, 72, 74]]; // Dm9 G13 Cmaj9 Am11
    const bar = Math.floor(step / 8) % 4, i = step % 8, chord = CHORDS[bar]!, swing = i % 2 ? 0.07 : 0;
    const keys = (n: number, at: number, level: number, len: number) => {
      this.tone(at, hz(n), 'sine', level, 0.012, len, this.music);
      this.tone(at, hz(n) * 2, 'sine', level * 0.22, 0.004, len * 0.35, this.music);
    };
    if (i === 0 || (i === 5 && Math.random() < 0.55)) chord.slice(1).forEach((n, k) => keys(n, t + swing + k * 0.012, i ? 0.05 : 0.085, i ? 1 : 2.6));
    if (i % 2 === 0) {
      const next = CHORDS[(bar + 1) % 4]![0]!, walk = [chord[0]!, chord[0]! + 7, chord[0]! + 12, next + (Math.random() < 0.5 ? 1 : -1)][i / 2]!;
      this.tone(t, hz(walk - (walk > 52 ? 12 : 0)), 'triangle', 0.24, 0.012, 0.52, this.music);
    }
    this.hiss(t + swing, 'highpass', 7000, 9000, 0.5, i % 4 === 2 ? 0.05 : 0.02, 0.012, i % 4 === 2 ? 0.16 : 0.06, this.music);
    if (Math.random() < 0.2) { const n = chord[1 + Math.floor(Math.random() * 4)]! + 12; keys(n, t + swing, 0.055, 0.9); }
  }
}
export const audio = new AudioEngine();
for (const e of ['pointerdown', 'keydown']) addEventListener(e, audio.unlock, { passive: true });
