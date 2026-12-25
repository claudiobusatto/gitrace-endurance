// Every sound is made here with Web Audio, so there are no audio files. All
// changes are scheduled on the context's clock.

import type { RaceSnapshot } from '../engine/sim';
import { mix } from './mix';

const LEVEL = 0.5;

export class Sound {
  private ctx: AudioContext | null = null;
  private muted: boolean;
  private master!: GainNode;
  private tone!: BiquadFilterNode; // closes in slow motion
  private noise!: AudioBuffer;
  private oscs: { o: OscillatorNode; ratio: number }[] = [];
  private engine!: GainNode;
  private throat!: BiquadFilterNode;
  private pack!: GainNode;
  private crowd!: GainNode;
  private beat = 0; // time of the next heartbeat
  private tick = 0; // time of the next refuelling tick
  private prev: RaceSnapshot | null = null;

  constructor(muted: boolean) {
    this.muted = muted;
  }

  /** Browsers only allow sound after a click, so call this from one. */
  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (!this.ctx) this.build(new AudioContext());
    if (!document.hidden) void this.ctx?.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : LEVEL, this.ctx.currentTime, 0.03);
  }

  /** A hidden tab stops the race, so it must stop the engine note too. */
  setHidden(hidden: boolean): void {
    if (hidden) void this.ctx?.suspend();
    else void this.ctx?.resume();
  }

  close(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.prev = null;
    this.oscs = [];
  }

  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    const t = ctx.currentTime;
    const limit = ctx.createDynamicsCompressor();
    limit.connect(ctx.destination);
    this.master = this.gain(this.muted ? 0 : LEVEL, limit);
    this.tone = this.filter('lowpass', 12000, 0.3, this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.engine = this.gain(0, this.tone);
    this.throat = this.filter('lowpass', 500, 2, this.engine);
    for (const [type, ratio, level] of [['sawtooth', 1, 0.3], ['sawtooth', 1.007, 0.26], ['square', 0.5, 0.22], ['triangle', 2, 0.12]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(60 * ratio, t);
      o.connect(this.gain(level, this.throat));
      o.start(t);
      this.oscs.push({ o, ratio });
    }
    this.pack = this.gain(0, this.tone);
    this.hiss(this.filter('bandpass', 190, 1.2, this.pack), t);
    this.crowd = this.gain(0, this.tone);
    this.hiss(this.filter('bandpass', 950, 0.7, this.crowd), t, 0.8);
  }

  private gain(level: number, to: AudioNode): GainNode {
    const g = this.ctx!.createGain();
    g.gain.value = level;
    g.connect(to);
    return g;
  }

  private filter(type: BiquadFilterType, hz: number, q: number, to: AudioNode): BiquadFilterNode {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(to);
    return f;
  }

  private hiss(to: AudioNode, at: number, rate = 1, stop?: number): void {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(to);
    s.start(at);
    if (stop !== undefined) s.stop(stop);
  }

  /** One struck note that fades away. */
  private note(hz: number, at: number, length: number, level: number, type: OscillatorType = 'sine', to = hz): void {
    const g = this.gain(0, this.master);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0005, at + length);
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(hz, at);
    if (to !== hz) o.frequency.exponentialRampToValueAtTime(to, at + length);
    o.connect(g);
    o.start(at);
    o.stop(at + length);
  }

  /** A burst of noise whose pitch slides. */
  private whoosh(from: number, to: number, at: number, length: number, level: number, q = 1.5): void {
    const g = this.gain(0, this.master);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + length * 0.2);
    g.gain.linearRampToValueAtTime(0, at + length);
    const f = this.filter('bandpass', from, q, g);
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + length);
    this.hiss(f, at, 1, at + length);
  }

  /** Follow the race. Call with every new snapshot. */
  update(snap: RaceSnapshot, ear: string | undefined): void {
    const ctx = this.ctx;
    if (!ctx || this.prev === snap) return;
    const t = ctx.currentTime;
    const m = mix(snap, ear);
    const ease = (p: AudioParam, v: number, by = 0.08) => p.setTargetAtTime(v, t, by);

    const hz = (48 + 62 * m.rev) * (0.45 + 0.55 * m.slow);
    for (const { o, ratio } of this.oscs) ease(o.frequency, hz * ratio, 0.06);
    ease(this.throat.frequency, 260 + 620 * m.rev, 0.06);
    ease(this.engine.gain, 0.34 * m.engine, 0.12);
    ease(this.pack.gain, 0.55 * m.pack, 0.2);
    ease(this.crowd.gain, 0.3 * m.crowd, snap.phase === 'checkered' ? 0.25 : 0.5);
    ease(this.tone.frequency, m.slow < 0.9 ? 700 : 12000, 0.1);

    if (m.pulse > 0 && t >= this.beat) {
      this.note(95, t, 0.22, 0.55, 'sine', 42);
      this.beat = t + 1 / m.pulse;
    }

    const was = this.prev;
    this.prev = snap;
    if (!was) return;

    if (was.phase === 'grid' && snap.phase === 'racing') this.note(880, t, 0.5, 0.2, 'square');
    const p = snap.player;
    const q = was.player;
    if (p?.boosting && !q?.boosting) this.whoosh(300, 3200, t, 0.9, 0.7);
    if (p?.slinging && !q?.slinging) this.whoosh(600, 1800, t, 0.5, 0.5);
    if (p?.refuelling && t >= this.tick) {
      this.note(420 + 500 * (p.fuel / p.tank), t, 0.07, 0.14, 'triangle');
      this.whoosh(2400, 1800, t, 0.14, 0.12);
      this.tick = t + 0.16;
    }
    if (q?.refuelling && p && !p.refuelling) this.whoosh(900, 200, t, 0.35, 0.5);

    const b = snap.banner;
    if (b && b.id !== was.banner?.id) {
      if (b.tone === 'final') for (const i of [0, 1, 2]) for (const [r, v] of [[1, 0.2], [2.76, 0.12], [5.4, 0.06]]) this.note(740 * r, t + i * 0.32, 1.3, v);
      if (b.tone === 'up') [523, 659, 784].forEach((f, i) => this.note(f, t + i * 0.09, 0.3, 0.2, 'triangle'));
      if (b.tone === 'down') [440, 330].forEach((f, i) => this.note(f, t + i * 0.15, 0.4, 0.2, 'triangle'));
      if (b.tone === 'photo') this.whoosh(1400, 120, t, 0.8, 0.6);
      if (b.tone === 'result') for (const i of [0, 0.07]) this.whoosh(5000, 3000, t + i, 0.04, 0.9, 0.7); // shutter
    }
    if (was.phase === 'racing' && snap.phase === 'checkered') this.whoosh(500, 1300, t, 2.4, 0.5, 0.6); // the crowd rises
    if (was.phase !== 'podium' && snap.phase === 'podium') {
      [523, 659, 784, 1047].forEach((f, i) => this.note(f, t + i * 0.13, i === 3 ? 1.1 : 0.3, 0.2, 'triangle'));
    }
  }
}
