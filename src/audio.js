// BGM: the bundled track (public/audio/light_beneath_the_surface.mp3), looped without its trailing silence.
// SFX: synthesized with the Web Audio API, tuned to the BGM
// (about 65 BPM, B-flat major; soft low metallophone voices in a long, space-like reverb).

const BGM_URL = `${import.meta.env.BASE_URL}audio/light_beneath_the_surface.mp3`;
const BPM = 65;
const EIGHTH = 60 / BPM / 2;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
// B-flat major pentatonic (Bb C D F G) across octaves, as offsets from Bb
const SCALE = [0, 2, 4, 7, 9];
const scaleNote = (i, base = 58) => base + SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5);
const BB = 58; // Bb3

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.on = true;
    this.clackDist = 0;
    this.bgmLevel = 0.18;
    this.bgmLoading = false;
    this.bgmSource = null;
    // start downloading the BGM right away (decoded once audio is unlocked)
    this.bgmFetch = fetch(BGM_URL)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null);
  }

  /** Must be called from a user gesture. Safe to call many times. */
  unlock() {
    if (!this.ctx) this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    if (this.ctx && !this.bgmSource && !this.bgmLoading) this.startBgm();
  }

  init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 1 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);

    this.bgm = ctx.createGain();
    this.bgm.gain.value = 0;
    this.bgm.connect(this.master);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.7;
    this.sfx.connect(this.master);

    // small room reverb for the SFX so they sit in the track
    const conv = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 3.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    }
    conv.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.42;
    this.wet.connect(conv).connect(this.sfx);

    const nlen = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const nd = buf.getChannelData(0);
    for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const bbuf = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const bd = bbuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < nlen; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      bd[i] = last * 3.5;
    }

    // running rumble
    const src = ctx.createBufferSource();
    src.buffer = bbuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 160;
    this.rumble = ctx.createGain();
    this.rumble.gain.value = 0;
    src.connect(lp).connect(this.rumble).connect(this.sfx);
    src.start();
    this.rumbleFilter = lp;
  }

  async startBgm() {
    this.bgmLoading = true;
    const bytes = await this.bgmFetch;
    if (!bytes || !this.ctx) return;
    let buffer;
    try {
      buffer = await this.ctx.decodeAudioData(bytes.slice(0));
    } catch {
      return;
    }
    // trim the silent tail so the loop restarts right after the music ends
    const data = buffer.getChannelData(0);
    let end = data.length - 1;
    while (end > 0 && Math.abs(data[end]) < 0.004) end--;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = Math.min(buffer.duration, end / buffer.sampleRate + 0.15);
    src.connect(this.bgm);
    src.start();
    this.bgmSource = src;
    this.bgm.gain.setTargetAtTime(this.bgmLevel, this.ctx.currentTime, 0.6);
  }

  setOn(on) {
    this.on = on;
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.12);
  }

  env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  out(node, wet = true) {
    node.connect(this.sfx);
    if (wet) node.connect(this.wet);
  }

  noise(t, len, type, f0, f1, vol, q = 1, wet = false) {
    const c = this.ctx;
    const n = c.createBufferSource();
    n.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + len * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    n.connect(f).connect(g);
    this.out(g, wet);
    n.start(t, Math.random());
    n.stop(t + len + 0.05);
  }

  thump(t, f0, f1, vol, len = 0.18) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = c.createGain();
    this.env(g, t, 0.003, vol, len);
    o.connect(g);
    this.out(g, false);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  /** Low metallophone: a soft sine with inharmonic bar partials and a long ring. */
  bell(t, freq, vol = 0.1, len = 2.4) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    // slow shimmer
    const trem = c.createOscillator();
    trem.frequency.value = 3.2;
    const tg = c.createGain();
    tg.gain.value = 0.12;
    const amp = c.createGain();
    amp.gain.value = 0.88;
    trem.connect(tg).connect(amp.gain);
    for (const [m, v, d] of [
      [1, 1, 1],
      [2.76, 0.28, 0.35],
      [5.4, 0.08, 0.15],
      [0.5, 0.18, 0.8],
    ]) {
      const o = c.createOscillator();
      o.frequency.value = freq * m;
      const og = c.createGain();
      og.gain.setValueAtTime(v, t);
      og.gain.exponentialRampToValueAtTime(v * 0.02, t + len * d);
      o.connect(og).connect(amp);
      o.start(t);
      o.stop(t + len + 0.1);
    }
    amp.connect(g);
    this.out(g);
    trem.start(t);
    trem.stop(t + len + 0.1);
  }

  /** Airy pad swell: two detuned sines, slow attack. */
  pad(t, freq, vol = 0.04, len = 2) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + len * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    for (const det of [-7, 7]) {
      const o = c.createOscillator();
      o.frequency.value = freq;
      o.detune.value = det;
      o.connect(g);
      o.start(t);
      o.stop(t + len + 0.1);
    }
    this.out(g);
  }

  /** Soft breath of air (filtered noise) rising or falling. */
  air(t, len, up = true, vol = 0.08) {
    this.noise(t, len, 'bandpass', up ? 300 : 2400, up ? 2400 : 260, vol, 0.7, true);
  }

  ready() {
    return this.ctx && this.ctx.state === 'running';
  }

  // ---------- train ambience
  updateRun(speed, traveled) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.rumble.gain.setTargetAtTime(0.03 + speed * 0.14, now, 0.25);
    this.rumbleFilter.frequency.setTargetAtTime(110 + speed * 140, now, 0.25);
    this.clackDist += traveled;
    if (this.clackDist > 25) {
      this.clackDist = 0;
      if (speed > 0.15 && this.ready()) {
        this.clack(now, speed);
        this.clack(now + 0.11 / Math.max(speed, 0.3), speed * 0.85);
      }
    }
  }

  clack(t, vol) {
    this.noise(t, 0.08, 'bandpass', 320, 280, 0.22 * vol, 2.5);
    this.thump(t, 80, 45, 0.18 * vol, 0.08);
  }

  brake(duration) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    // the train slows: a long falling air sound and a low hum settling on Bb
    this.noise(t, duration, 'lowpass', 900, 180, 0.08, 0.7);
    this.pad(t + duration * 0.4, midi(BB - 12), 0.05, duration * 0.8);
    this.air(t + duration + 0.05, 1.2, false, 0.06);
  }

  /** Arrival: a slow, rising four-note metallophone phrase (Bb D F A). */
  chime() {
    if (!this.ready()) return;
    const t = this.ctx.currentTime + 0.05;
    [BB, BB + 4, BB + 7, BB + 11].forEach((n, i) => this.bell(t + i * EIGHTH * 0.75, midi(n), 0.12, 3));
    this.pad(t, midi(BB - 12), 0.04, 3.5);
  }

  door(opening) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    const notes = opening ? [BB + 7, BB + 12] : [BB + 12, BB + 7];
    notes.forEach((n, i) => this.bell(t + i * EIGHTH * 0.6, midi(n), 0.08, 1.8));
    // the leaves slide on air and settle with a soft thud
    this.air(t + 0.25, 1.0, opening, 0.07);
    this.thump(t + 1.15, 90, 45, 0.16, 0.3);
  }

  /** Camera drifts in to a screen: rising air into a low bell. */
  swoop(inward = true) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    this.air(t, 0.45, inward, 0.09);
    if (inward) {
      this.bell(t + 0.4, midi(BB), 0.1, 2.2);
      this.bell(t + 0.4, midi(BB + 7), 0.05, 2.2);
    }
  }

  blip(kind, index = 0) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    if (kind === 'move') {
      // one soft bar note, walking up the pentatonic scale
      this.bell(t, midi(scaleNote(index, BB + 5)), 0.07, 1.2);
    } else if (kind === 'select') {
      this.bell(t, midi(BB + 12), 0.1, 2);
      this.bell(t + EIGHTH * 0.25, midi(BB + 16), 0.08, 2);
      this.pad(t, midi(BB), 0.03, 1.6);
    } else if (kind === 'open') {
      this.air(t, 0.35, true, 0.06);
      [BB + 7, BB + 12].forEach((n, i) => this.bell(t + 0.06 + i * 0.07, midi(n), 0.06, 1.4));
    } else if (kind === 'close') {
      this.air(t, 0.35, false, 0.05);
      [BB + 9, BB + 4].forEach((n, i) => this.bell(t + i * 0.07, midi(n), 0.05, 1.2));
    } else if (kind === 'copy') {
      this.bell(t, midi(BB + 16), 0.07, 1.4);
      this.bell(t + EIGHTH * 0.25, midi(BB + 19), 0.06, 1.6);
    }
  }
}
