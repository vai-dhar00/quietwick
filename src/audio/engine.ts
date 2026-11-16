// Procedural ambience. Every sound here is synthesised in the browser with the
// Web Audio API — there are no audio files, so nothing is licensed, downloaded
// or streamed. The mixer only ever follows saved preferences: if you muted it,
// it stays muted across rooms, sessions and reloads.

import type { AudioPrefs } from '../core/types';

export interface LayerDef {
  id: string;
  name: string;
  hint: string;
  glyph: string;
}

export const LAYERS: LayerDef[] = [
  { id: 'rain', name: 'Rainfall', hint: 'Steady, full rain', glyph: '🌧' },
  { id: 'patter', name: 'Gentle window patter', hint: 'Separate soft drops on glass and leaves', glyph: '💧' },
  { id: 'thunder', name: 'Thunder', hint: 'Distant, occasional', glyph: '⛈' },
  { id: 'fire', name: 'Fireplace', hint: 'Low roar and crackle', glyph: '🔥' },
  { id: 'wind', name: 'Wind', hint: 'Slow gusts', glyph: '🍃' },
  { id: 'birds', name: 'Forest birds', hint: 'Sparse birdsong', glyph: '🐦' },
  { id: 'waves', name: 'Ocean', hint: 'Long, slow swells', glyph: '🌊' },
  { id: 'cafe', name: 'Café', hint: 'Murmur and cups', glyph: '☕' },
  { id: 'keys', name: 'Keyboard', hint: 'Someone typing nearby', glyph: '⌨' },
  { id: 'train', name: 'Night train', hint: 'Rumble and rail joints', glyph: '🚆' },
  { id: 'pages', name: 'Pages', hint: 'A page turns now and then', glyph: '📖' },
  { id: 'white', name: 'White noise', hint: 'Even hiss', glyph: '◻' },
  { id: 'brown', name: 'Brown noise', hint: 'Deep and soft', glyph: '◼' },
  { id: 'music', name: 'Music', hint: 'Generative slow chords', glyph: '🎹' },
  { id: 'vinyl', name: 'Record player', hint: 'Crackle and a slow, slightly warped tune', glyph: '💿' },
];

export const PRESETS: { name: string; layers: Record<string, number> }[] = [
  { name: 'Gentle Rain', layers: { patter: 0.45 } },
  { name: 'Deep Focus', layers: { brown: 0.45, rain: 0.25 } },
  { name: 'Rainy Evening', layers: { rain: 0.6, thunder: 0.3, music: 0.3 } },
  { name: 'Cozy Library', layers: { rain: 0.35, pages: 0.4, fire: 0.25, music: 0.2 } },
  { name: 'Quiet Night', layers: { wind: 0.25, music: 0.35 } },
  { name: 'Nature Escape', layers: { birds: 0.5, wind: 0.3, waves: 0.25 } },
  { name: 'Café Corner', layers: { cafe: 0.5, keys: 0.2, music: 0.25 } },
  { name: 'Night Train', layers: { train: 0.55, rain: 0.2 } },
  { name: 'Minimal Silence', layers: {} },
];

type Stop = () => void;
interface Running {
  gain: GainNode;
  stop: Stop;
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private running = new Map<string, Running>();
  private prefs: AudioPrefs | null = null;
  private buffers: Record<string, AudioBuffer> = {};
  private unlocked = false;
  failed = false;
  private listeners = new Set<() => void>();

  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** True once a user gesture has allowed audio to start. */
  get ready() {
    return this.unlocked && !!this.ctx;
  }

  /** Whether anything is audibly playing right now. */
  get audible() {
    const p = this.prefs;
    return !!p && this.ready && !p.muted && p.master > 0 && Object.values(p.layers).some((v) => v > 0.001);
  }

  /** Call from a user gesture. Browsers refuse to start audio before one. */
  unlock() {
    if (this.unlocked || this.failed) return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) throw new Error('Web Audio is not available');
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 3;
      comp.attack.value = 0.02;
      // A fast limiter after the gentle compressor, so stacked layers or a loud event can never spike.
      const limit = this.ctx.createDynamicsCompressor();
      limit.threshold.value = -6;
      limit.knee.value = 0;
      limit.ratio.value = 20;
      limit.attack.value = 0.002;
      limit.release.value = 0.12;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.master.connect(comp).connect(limit).connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.makeBuffers();
      this.unlocked = true;
      if (this.prefs) this.sync(this.prefs);
      this.listeners.forEach((l) => l());
    } catch (err) {
      console.warn('[Quietwick] audio unavailable:', err);
      this.failed = true;
      this.listeners.forEach((l) => l());
    }
  }

  private makeBuffers() {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 4;
    const mk = (fill: (d: Float32Array) => void) => {
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      fill(b.getChannelData(0));
      return b;
    };
    this.buffers.white = mk((d) => {
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    });
    this.buffers.pink = mk((d) => {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    });
    this.buffers.brown = mk((d) => {
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      }
      // cross-fade the loop point so it never clicks
      const f = 2048;
      for (let i = 0; i < f; i++) d[len - f + i] = d[len - f + i] * (1 - i / f) + d[i] * (i / f);
    });
  }

  /** Apply saved preferences. Safe to call any time, before or after unlock. */
  sync(prefs: AudioPrefs) {
    this.prefs = prefs;
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const on = !prefs.muted && prefs.master > 0;
    const anyLayer = Object.values(prefs.layers).some((v) => v > 0.001);
    // Headroom: every extra active layer lowers the overall level a little, so mixing is not just "louder".
    const active = Object.values(prefs.layers).filter((v) => v > 0.001).length;
    const headroom = 1 / (1 + 0.18 * Math.max(0, active - 1));
    this.master.gain.setTargetAtTime(on ? prefs.master * headroom : 0, ctx.currentTime, 0.12);
    for (const def of LAYERS) {
      const v = on ? prefs.layers[def.id] ?? 0 : 0;
      const run = this.running.get(def.id);
      if (v > 0.001) {
        if (!run) this.start(def.id, v);
        else run.gain.gain.setTargetAtTime(v, ctx.currentTime, 0.25);
      } else if (run) {
        run.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
        this.running.delete(def.id);
        setTimeout(() => {
          run.stop();
          run.gain.disconnect();
        }, 1600);
      }
    }
    // Do not burn CPU when nothing is audible.
    if (on && anyLayer) void ctx.resume();
    else setTimeout(() => !this.audible && this.running.size === 0 && ctx.state === 'running' && void ctx.suspend(), 2400);
    this.listeners.forEach((l) => l());
  }

  private noise(kind: 'white' | 'pink' | 'brown'): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.buffers[kind];
    s.loop = true;
    s.loopStart = Math.random() * 2;
    s.start(0, Math.random() * 3);
    return s;
  }

  private filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  private lfo(rate: number, depth: number, target: AudioParam): OscillatorNode {
    const o = this.ctx!.createOscillator();
    o.frequency.value = rate;
    const g = this.ctx!.createGain();
    g.gain.value = depth;
    o.connect(g).connect(target);
    o.start();
    return o;
  }

  /** Run `fn` at irregular intervals while a layer is alive. */
  private every(minS: number, maxS: number, fn: () => void): Stop {
    let alive = true;
    let id: ReturnType<typeof setTimeout>;
    const next = () => {
      id = setTimeout(() => {
        if (!alive) return;
        // Skip while suspended so events do not pile up and fire all at once.
        if (this.ctx?.state === 'running') fn();
        next();
      }, (minS + Math.random() * (maxS - minS)) * 1000);
    };
    next();
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }

  /**
   * Schedule a stream of events on the audio clock, a couple of seconds ahead.
   * `gen` places one event at time `t` and returns the gap to the next. Because the
   * events are queued in advance, a busy page or a throttled background tab cannot
   * thin them out or bunch them up.
   */
  private ahead(gen: (t: number) => number): Stop {
    const ctx = this.ctx!;
    let next = ctx.currentTime + 0.15;
    const run = () => {
      if (ctx.state !== 'running') {
        next = Math.max(next, ctx.currentTime + 0.15);
        return;
      }
      if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
      while (next < ctx.currentTime + 2.6) next += Math.max(0.01, gen(next));
    };
    run();
    const iv = setInterval(run, 500);
    return () => clearInterval(iv);
  }

  private burst(dest: AudioNode, o: { kind?: 'white' | 'pink' | 'brown'; type?: BiquadFilterType; freq: number; q?: number; dur: number; peak: number; attack?: number; sweepTo?: number; at?: number }) {
    const ctx = this.ctx!;
    const t = Math.max(ctx.currentTime, o.at ?? 0);
    const s = ctx.createBufferSource();
    s.buffer = this.buffers[o.kind ?? 'white'];
    const f = this.filter(o.type ?? 'bandpass', o.freq, o.q ?? 1);
    if (o.sweepTo) f.frequency.exponentialRampToValueAtTime(o.sweepTo, t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.peak, t + (o.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 3, o.dur + 0.05);
  }

  private tone(dest: AudioNode, freq: number, dur: number, peak: number, type: OscillatorType = 'sine', when = 0, glideTo?: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private start(id: string, vol: number) {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.gain.setTargetAtTime(vol, ctx.currentTime, 0.6);
    out.connect(this.master!);
    const nodes: (AudioScheduledSourceNode | null)[] = [];
    const stops: Stop[] = [];
    const src = (k: 'white' | 'pink' | 'brown') => {
      const s = this.noise(k);
      nodes.push(s);
      return s;
    };
    const osc = (o: OscillatorNode) => {
      nodes.push(o);
      return o;
    };

    switch (id) {
      case 'rain': {
        const g = ctx.createGain();
        g.gain.value = 0.55;
        src('pink').connect(this.filter('highpass', 500)).connect(this.filter('lowpass', 7500)).connect(g).connect(out);
        const g2 = ctx.createGain();
        g2.gain.value = 0.2;
        src('white').connect(this.filter('bandpass', 2600, 0.6)).connect(g2).connect(out);
        osc(this.lfo(0.13, 0.08, g.gain));
        stops.push(
          this.ahead((t) => {
            this.burst(out, { freq: 3000 + Math.random() * 3000, q: 6, dur: 0.03, peak: 0.05, at: t });
            return 0.05 + Math.random() * 0.25;
          }),
        );
        break;
      }
      case 'patter': {
        // A different texture from Rainfall, not a quieter copy of it: almost no continuous hiss,
        // just separate small drops — glassy ticks and the odd rounder drip — with space between them.
        const bed = ctx.createGain();
        bed.gain.value = 0.06;
        src('pink').connect(this.filter('bandpass', 900, 0.5)).connect(bed).connect(out);
        const pans = [-0.7, -0.25, 0.2, 0.65].map((v) => {
          const pn = ctx.createStereoPanner();
          pn.pan.value = v;
          pn.connect(out);
          return pn;
        });
        const drop = (t: number, scale = 1) => {
          const dest = pans[Math.floor(Math.random() * pans.length)];
          if (Math.random() < 0.72) {
            // a glassy tick: a very short, narrow band of noise
            this.burst(dest, { type: 'bandpass', freq: 1800 + Math.random() * 2400, q: 8 + Math.random() * 6, dur: 0.018 + Math.random() * 0.022, peak: (0.5 + Math.random() * 0.7) * scale, attack: 0.002, at: t });
          } else {
            // a rounder drip, falling slightly in pitch
            const f = 900 + Math.random() * 800;
            this.tone(dest, f, 0.06 + Math.random() * 0.05, (0.1 + Math.random() * 0.1) * scale, 'sine', Math.max(0, t - ctx.currentTime), f * 0.72);
          }
        };
        let flurryAt = ctx.currentTime + 6 + Math.random() * 8;
        stops.push(
          this.ahead((t) => {
            drop(t);
            if (t > flurryAt) {
              // now and then a few drops arrive close together, as when a gust shakes a branch
              const n = 3 + Math.floor(Math.random() * 3);
              for (let i = 1; i <= n; i++) drop(t + i * (0.06 + Math.random() * 0.07), 0.8);
              flurryAt = t + 6 + Math.random() * 8;
            }
            return 0.07 + Math.random() * 0.35;
          }),
        );
        stops.push(() => pans.forEach((pn) => pn.disconnect()));
        break;
      }
      case 'thunder':
        stops.push(
          this.every(14, 40, () => {
            const peak = 0.35 + Math.random() * 0.4;
            this.burst(out, { kind: 'brown', type: 'lowpass', freq: 160, dur: 3.5 + Math.random() * 2.5, peak, attack: 0.25 });
            setTimeout(() => this.ctx?.state === 'running' && this.burst(out, { kind: 'brown', type: 'lowpass', freq: 90, dur: 3, peak: peak * 0.6, attack: 0.5 }), 900);
          }),
        );
        break;
      case 'fire': {
        const g = ctx.createGain();
        g.gain.value = 0.5;
        src('brown').connect(this.filter('lowpass', 420)).connect(g).connect(out);
        osc(this.lfo(0.31, 0.12, g.gain));
        stops.push(this.every(0.04, 0.5, () => this.burst(out, { freq: 1200 + Math.random() * 3200, q: 3, dur: 0.02 + Math.random() * 0.05, peak: 0.08 + Math.random() * 0.22 })));
        break;
      }
      case 'wind': {
        const f = this.filter('bandpass', 420, 1.1);
        const g = ctx.createGain();
        g.gain.value = 0.55;
        src('pink').connect(f).connect(g).connect(out);
        osc(this.lfo(0.07, 230, f.frequency));
        osc(this.lfo(0.11, 0.3, g.gain));
        break;
      }
      case 'birds':
        stops.push(
          this.every(1.2, 6, () => {
            const base = 2200 + Math.random() * 2400;
            const n = 2 + Math.floor(Math.random() * 4);
            for (let i = 0; i < n; i++) this.tone(out, base * (1 + Math.random() * 0.15), 0.09 + Math.random() * 0.08, 0.1, 'sine', i * (0.11 + Math.random() * 0.06), base * (0.8 + Math.random() * 0.6));
          }),
        );
        break;
      case 'waves': {
        const f = this.filter('lowpass', 700);
        const g = ctx.createGain();
        g.gain.value = 0.38;
        src('pink').connect(f).connect(g).connect(out);
        osc(this.lfo(0.085, 0.3, g.gain));
        osc(this.lfo(0.085, 380, f.frequency));
        const g2 = ctx.createGain();
        g2.gain.value = 0.12;
        src('brown').connect(g2).connect(out);
        break;
      }
      case 'cafe': {
        for (const [freq, rate] of [[320, 2.3], [560, 3.7], [900, 5.1]] as const) {
          const g = ctx.createGain();
          g.gain.value = 0.22;
          src('pink').connect(this.filter('bandpass', freq, 2.2)).connect(g).connect(out);
          osc(this.lfo(rate, 0.14, g.gain));
          osc(this.lfo(rate * 0.37, 0.07, g.gain));
        }
        stops.push(this.every(3, 11, () => this.tone(out, 2600 + Math.random() * 1500, 0.25, 0.035, 'sine')));
        stops.push(this.every(6, 20, () => this.burst(out, { freq: 700, q: 0.8, dur: 0.5, peak: 0.07, attack: 0.1 })));
        break;
      }
      case 'keys':
        stops.push(
          this.every(0.35, 2.2, () => {
            const n = 2 + Math.floor(Math.random() * 9);
            for (let i = 0; i < n; i++)
              setTimeout(() => this.ctx?.state === 'running' && this.burst(out, { type: 'bandpass', freq: 1700 + Math.random() * 900, q: 2.5, dur: 0.028, peak: 0.16 + Math.random() * 0.1 }), i * (85 + Math.random() * 70));
          }),
        );
        break;
      case 'train': {
        const g = ctx.createGain();
        g.gain.value = 0.6;
        src('brown').connect(this.filter('lowpass', 210)).connect(g).connect(out);
        osc(this.lfo(0.6, 0.1, g.gain));
        const clack = () => {
          this.burst(out, { type: 'bandpass', freq: 190, q: 2, dur: 0.09, peak: 0.5 });
          setTimeout(() => this.ctx?.state === 'running' && this.burst(out, { type: 'bandpass', freq: 160, q: 2, dur: 0.09, peak: 0.4 }), 150);
        };
        const iv = setInterval(() => this.ctx?.state === 'running' && clack(), 1150);
        stops.push(() => clearInterval(iv));
        break;
      }
      case 'vinyl': {
        // A record that has been played a great many times: surface crackle and a slow music-box tune.
        stops.push(this.every(0.04, 0.35, () => this.burst(out, { type: 'highpass', freq: 3800, q: 0.7, dur: 0.012, peak: 0.05 + Math.random() * 0.07, attack: 0.001 })));
        const scale = [392, 440, 523.25, 587.33, 659.25, 783.99, 880];
        let step = 0;
        stops.push(
          this.every(1.3, 2.1, () => {
            step = (step + [1, 2, -1, 3, -2][Math.floor(Math.random() * 5)] + scale.length) % scale.length;
            const f = scale[step] * 0.5;
            this.tone(out, f, 2.6, 0.09, 'triangle', 0, f * 0.994);
            if (Math.random() < 0.4) this.tone(out, f * 1.5, 2.2, 0.05, 'sine', 0.12);
          }),
        );
        break;
      }
      case 'pages':
        stops.push(this.every(7, 26, () => this.burst(out, { kind: 'pink', type: 'bandpass', freq: 1400, sweepTo: 4200, q: 0.9, dur: 0.42, peak: 0.3, attack: 0.07 })));
        stops.push(this.every(4, 15, () => {
          for (let i = 0; i < 5; i++) setTimeout(() => this.ctx?.state === 'running' && this.burst(out, { type: 'bandpass', freq: 3200, q: 1.5, dur: 0.09, peak: 0.035, attack: 0.02 }), i * 130);
        }));
        break;
      case 'white': {
        const g = ctx.createGain();
        g.gain.value = 0.2;
        src('white').connect(this.filter('lowpass', 9000)).connect(g).connect(out);
        break;
      }
      case 'brown': {
        const g = ctx.createGain();
        g.gain.value = 0.75;
        src('brown').connect(g).connect(out);
        break;
      }
      case 'music':
        stops.push(this.startMusic(out));
        break;
    }

    this.running.set(id, {
      gain: out,
      stop: () => {
        stops.forEach((s) => s());
        nodes.forEach((n) => {
          try {
            n?.stop();
          } catch {
            /* already stopped */
          }
        });
      },
    });
  }

  /** Slow generative chords with soft plucks. Original; nothing sampled. */
  private startMusic(out: GainNode): Stop {
    const ctx = this.ctx!;
    const lp = this.filter('lowpass', 1500, 0.5);
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.46;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    lp.connect(out);
    lp.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(out);
    const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
    // i – VI – III – VII in A minor, voiced as seventh chords, plus a relative-major turn.
    const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65], [50, 53, 57, 60], [52, 55, 59, 62]];
    const scale = [69, 72, 74, 76, 79, 81, 84];
    const BAR = 5.6;
    let bar = 0;
    let nextAt = ctx.currentTime + 0.15;
    const pad = (midi: number, t: number, dur: number) => {
      for (const det of [-5, 4]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = hz(midi);
        o.detune.value = det;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.055, t + 1.6);
        g.gain.setValueAtTime(0.055, t + dur - 1.8);
        g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
        o.connect(g).connect(lp);
        o.start(t);
        o.stop(t + dur + 0.7);
      }
    };
    const pluck = (midi: number, t: number, vel: number) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = hz(midi);
      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.value = hz(midi) * 2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vel, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      const g2 = ctx.createGain();
      g2.gain.value = 0.25;
      o.connect(g);
      o2.connect(g2).connect(g);
      g.connect(lp);
      o.start(t);
      o2.start(t);
      o.stop(t + 2.3);
      o2.stop(t + 2.3);
    };
    const schedule = () => {
      if (ctx.state !== 'running') {
        nextAt = Math.max(nextAt, ctx.currentTime + 0.2);
        return;
      }
      // Look well ahead: background tabs only get a timer about once a second.
      while (nextAt < ctx.currentTime + 4) {
        const ch = chords[bar % chords.length];
        ch.forEach((m, i) => pad(m - (i === 0 ? 12 : 0), nextAt, BAR));
        const steps = 8;
        for (let s = 0; s < steps; s++) {
          if (Math.random() < 0.42) {
            const pool = scale.filter((n) => ch.some((c) => (n - c) % 12 === 0 || (n - c) % 12 === 7 || (n - c) % 12 === 2));
            const note = (pool.length ? pool : scale)[Math.floor(Math.random() * (pool.length || scale.length))];
            pluck(note - (Math.random() < 0.3 ? 12 : 0), nextAt + (s / steps) * BAR + (s % 2 ? 0.04 : 0), 0.05 + Math.random() * 0.05);
          }
        }
        nextAt += BAR;
        bar++;
      }
    };
    schedule();
    const iv = setInterval(schedule, 700);
    return () => clearInterval(iv);
  }

  /**
   * Measure what is actually coming out, for tests and the mixer's level check.
   * `burstiness` is the variation between short frames: steady hiss is low, separate drops are high.
   */
  measure(ms = 3000): Promise<{ rms: number; peak: number; burstiness: number; centroid: number; frames: number }> {
    return new Promise((resolve) => {
      const an = this.analyser;
      const ctx = this.ctx;
      // A suspended context outputs nothing; its analyser would only show a stale buffer.
      if (!an || !ctx || ctx.state !== 'running') return resolve({ rms: 0, peak: 0, burstiness: 0, centroid: 0, frames: 0 });
      const time = new Float32Array(an.fftSize);
      const freq = new Uint8Array(an.frequencyBinCount);
      const frames: number[] = [];
      let peak = 0;
      let cNum = 0;
      let cDen = 0;
      const iv = setInterval(() => {
        if (ctx.state !== 'running') return;
        an.getFloatTimeDomainData(time);
        let sq = 0;
        for (let i = 0; i < time.length; i++) {
          sq += time[i] * time[i];
          peak = Math.max(peak, Math.abs(time[i]));
        }
        frames.push(Math.sqrt(sq / time.length));
        an.getByteFrequencyData(freq);
        for (let i = 1; i < freq.length; i++) {
          cNum += freq[i] * i;
          cDen += freq[i];
        }
      }, 25);
      setTimeout(() => {
        clearInterval(iv);
        const mean = frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length);
        const sd = Math.sqrt(frames.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, frames.length));
        resolve({
          rms: Math.sqrt(frames.reduce((a, b) => a + b * b, 0) / Math.max(1, frames.length)),
          peak,
          burstiness: mean > 1e-6 ? sd / mean : 0,
          centroid: cDen ? (cNum / cDen) * (ctx.sampleRate / an.fftSize) : 0,
          frames: frames.length,
        });
      }, ms);
    });
  }

  /** Short notification sounds. Silent when muted or when cues are switched off. */
  cue(name: 'complete' | 'break' | 'half' | 'soft' | 'coin') {
    const p = this.prefs;
    if (!this.ctx || !this.master || !p || p.muted || !p.cues || p.master <= 0) return;
    void this.ctx.resume();
    const g = this.ctx.createGain();
    g.gain.value = 0.9;
    g.connect(this.master);
    setTimeout(() => g.disconnect(), 4000);
    const bell = (f: number, when: number, peak = 0.22, dur = 1.6) => {
      this.tone(g, f, dur, peak, 'sine', when);
      this.tone(g, f * 2.01, dur * 0.6, peak * 0.25, 'triangle', when);
    };
    if (name === 'complete') [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => bell(f, i * 0.16));
    else if (name === 'break') [783.99, 587.33].forEach((f, i) => bell(f, i * 0.22, 0.18));
    else if (name === 'half') bell(659.25, 0, 0.1, 1.2);
    else if (name === 'coin') [987.77, 1318.5].forEach((f, i) => bell(f, i * 0.07, 0.1, 0.5));
    else bell(440, 0, 0.08, 0.8);
  }
}

export const audio = new AudioEngine();
if (typeof window !== 'undefined') (window as unknown as { __qwAudio?: AudioEngine }).__qwAudio = audio;
