// Процедурний звук через WebAudio: мотори, вибухи, зенітки, перешкоди.
class AudioSys {
  constructor() { this.ctx = null; this.vol = 0.8; this.muted = false; }

  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { this.ctx = null; return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.vol;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.connect(this.master);

    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // Мотор дрона.
    this.motorGain = c.createGain();
    this.motorGain.gain.value = 0;
    this.motorFilter = c.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.frequency.value = 1400;
    this.motorFilter.Q.value = 2;
    this.oscs = [];
    for (const [type, det, g] of [['sawtooth', 0, 0.5], ['sawtooth', 7, 0.4], ['square', -5, 0.15]]) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = 120;
      o.detune.value = det * 10;
      const gg = c.createGain();
      gg.gain.value = g;
      o.connect(gg).connect(this.motorFilter);
      o.start();
      this.oscs.push(o);
    }
    const lfo = c.createOscillator();
    lfo.frequency.value = 23;
    const lfoG = c.createGain();
    lfoG.gain.value = 0.25;
    const trem = c.createGain();
    trem.gain.value = 0.75;
    lfo.connect(lfoG).connect(trem.gain);
    lfo.start();
    this.lfo = lfo;
    this.motorFilter.connect(trem).connect(this.motorGain).connect(this.master);

    // Шум перешкод, вітер, писк перехоплювача.
    const loop = (gain, type, freq, q) => {
      const s = c.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = c.createGain();
      g.gain.value = gain;
      s.connect(f).connect(g).connect(this.master);
      s.start();
      return { g, f };
    };
    this.stat = loop(0, 'bandpass', 2600, 0.6);
    this.wind = loop(0, 'lowpass', 380, 0.7);
    this.buzzO = c.createOscillator();
    this.buzzO.type = 'sawtooth';
    this.buzzO.frequency.value = 320;
    this.buzzG = c.createGain();
    this.buzzG.gain.value = 0;
    this.buzzO.connect(this.buzzG).connect(this.master);
    this.buzzO.start();
  }

  setVolume(v) {
    this.vol = v;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : v, this.ctx.currentTime, 0.05);
  }
  toggleMute() { this.muted = !this.muted; this.setVolume(this.vol); return this.muted; }
  suspend() { this.ctx?.suspend?.(); }
  resume() { this.ctx?.resume?.(); }

  motor(on, load, kind) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = kind === 'fpv' ? 190 : kind === 'heavy' ? 72 : 105;
    const f = base * (0.85 + load * 0.55);
    this.oscs.forEach((o) => o.frequency.setTargetAtTime(f, t, 0.08));
    this.lfo.frequency.setTargetAtTime(f / 5.3, t, 0.1);
    this.motorFilter.frequency.setTargetAtTime(700 + load * 2600, t, 0.1);
    this.motorGain.gain.setTargetAtTime(on ? 0.05 + load * 0.05 : 0, t, on ? 0.12 : 0.05);
  }
  staticLevel(v) {
    if (!this.ctx) return;
    this.stat.g.gain.setTargetAtTime(Math.min(0.35, v * 0.35), this.ctx.currentTime, 0.05);
  }
  windLevel(v) {
    if (!this.ctx) return;
    this.wind.g.gain.setTargetAtTime(0.02 + v * 0.06, this.ctx.currentTime, 0.2);
    this.wind.f.frequency.setTargetAtTime(300 + v * 500, this.ctx.currentTime, 0.2);
  }
  buzz(v) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.buzzG.gain.setTargetAtTime(Math.min(0.06, v * 0.06), t, 0.1);
    this.buzzO.frequency.setTargetAtTime(300 + v * 120 + Math.sin(t * 9) * 15, t, 0.05);
  }
  stopLoops() {
    this.motor(false, 0, 'bomber');
    this.staticLevel(0);
    this.buzz(0);
    this.windLevel(0);
  }

  boom(dist, size = 1, delayed = true) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + (delayed ? Math.min(dist / 343, 2.5) : 0);
    const vol = Math.min(1, (size * 0.9) / (1 + dist / 70));
    if (vol < 0.01) return;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(dist < 120 ? 3200 : 1100, t);
    f.frequency.exponentialRampToValueAtTime(110, t + 1.3);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4 + size * 0.5);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random());
    s.stop(t + 2.6 + size * 0.5);
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.6);
    const og = c.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(vol * 1.3, t + 0.01);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    o.connect(og).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.9);
  }
  shot(dist, heavy = false) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + Math.min(dist / 343, 2);
    const vol = Math.min(0.5, (heavy ? 1.2 : 0.35) / (1 + dist / 60));
    if (vol < 0.008) return;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = heavy ? 'lowpass' : 'bandpass';
    f.frequency.value = heavy ? 700 : 1300;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (heavy ? 1.2 : 0.09));
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random());
    s.stop(t + (heavy ? 1.3 : 0.12));
  }
  blip(freq = 1200, dur = 0.06, vol = 0.08, type = 'sine') {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  drop() { this.blip(900, 0.04, 0.12, 'square'); setTimeout(() => this.blip(500, 0.05, 0.08, 'square'), 40); }
  ui() { this.blip(1500, 0.05, 0.05); }
  warn() { this.blip(880, 0.12, 0.07, 'square'); }
  kill() { this.blip(1200, 0.08, 0.08); setTimeout(() => this.blip(1700, 0.12, 0.08), 90); }
}

export const audio = new AudioSys();
