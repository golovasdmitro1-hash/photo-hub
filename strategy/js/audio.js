// Процедурний звук на WebAudio: вибухи, зенітки, пуски ракет, сирена.
export const Sound = {
  ctx: null, master: null, noise: null, on: true, last: {},

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.on ? 0.55 : 0;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      const n = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, n, n);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    } catch (e) { this.ctx = null; }
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); },
  setOn(v) { this.on = v; if (this.master) this.master.gain.value = v ? 0.55 : 0; },

  // Фоновий шум дощу: гучність залежить від сили дощу.
  setRain(k) {
    if (!this.ctx) return;
    if (!this.rainSrc) {
      const s = this.ctx.createBufferSource();
      s.buffer = this.noise; s.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.4;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      s.connect(f).connect(g).connect(this.master);
      s.start();
      this.rainSrc = s; this.rainG = g;
    }
    const v = Math.max(0, Math.min(1, k)) * 0.09;
    this.rainG.gain.setTargetAtTime(v, this.ctx.currentTime, 0.6);
  },

  env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  },
  out(vol, pan) {
    const g = this.ctx.createGain();
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan || 0));
      g.connect(p).connect(this.master);
    } else g.connect(this.master);
    g.gain.value = vol;
    return g;
  },
  noiseHit(t, dur, f0, f1, type, peak, dest, q = 0.7) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = 0.6 + Math.random() * 0.5;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, 0.005, peak, dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  },
  tone(t, type, f0, f1, dur, peak, dest) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, 0.01, peak, dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  },

  play(kind, vol = 1, pan = 0) {
    if (!this.ctx || !this.on || vol < 0.02) return;
    const now = this.ctx.currentTime;
    const gap = { tracer: 0.07, boom: 0.05, smallboom: 0.05, airburst: 0.05, dlaunch: 0.12, click: 0.03, coin: 0.12, ilaunch: 0.1, thunder: 0.5 }[kind] || 0.02;
    if (this.last[kind] && now - this.last[kind] < gap) return;
    this.last[kind] = now;
    const o = this.out(vol, pan);
    const t = now + 0.005;
    switch (kind) {
      case 'boom':
        this.noiseHit(t, 0.7, 1400, 120, 'lowpass', 0.9, o);
        this.tone(t, 'sine', 90, 35, 0.5, 0.7, o);
        break;
      case 'bigboom':
        this.noiseHit(t, 1.4, 1100, 60, 'lowpass', 1, o);
        this.tone(t, 'sine', 70, 25, 1.0, 0.9, o);
        this.noiseHit(t + 0.08, 0.9, 3000, 300, 'bandpass', 0.25, o, 0.4);
        break;
      case 'smallboom':
        this.noiseHit(t, 0.35, 1800, 200, 'lowpass', 0.5, o);
        break;
      case 'airburst':
        this.noiseHit(t, 0.12, 4000, 1200, 'highpass', 0.5, o);
        this.noiseHit(t + 0.02, 0.5, 1500, 150, 'lowpass', 0.6, o);
        break;
      case 'tracer':
        for (let i = 0; i < 4; i++) this.noiseHit(t + i * 0.045, 0.035, 2400, 900, 'bandpass', 0.45, o, 1.2);
        break;
      case 'samlaunch':
        this.noiseHit(t, 0.9, 500, 2400, 'bandpass', 0.6, o, 0.8);
        this.noiseHit(t, 0.25, 900, 200, 'lowpass', 0.5, o);
        break;
      case 'mlaunch':
        this.noiseHit(t, 1.6, 300, 1800, 'bandpass', 0.8, o, 0.6);
        this.tone(t, 'sawtooth', 70, 140, 1.2, 0.12, o);
        break;
      case 'dlaunch':
        this.tone(t, 'sawtooth', 110, 170, 0.45, 0.12, o);
        this.noiseHit(t, 0.3, 700, 300, 'bandpass', 0.15, o);
        break;
      case 'jam':
        this.tone(t, 'square', 1200, 300, 0.35, 0.08, o);
        break;
      case 'built':
        this.tone(t, 'square', 660, 660, 0.09, 0.07, o);
        this.tone(t + 0.09, 'square', 990, 990, 0.14, 0.07, o);
        break;
      case 'capture':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(t + i * 0.1, 'square', f, f, 0.16, 0.07, o));
        break;
      case 'lost':
        [392, 330, 262].forEach((f, i) => this.tone(t + i * 0.13, 'triangle', f, f * 0.98, 0.2, 0.12, o));
        break;
      case 'siren': {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.13, t + 0.3);
        g.gain.setValueAtTime(0.13, t + 2.2);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
        osc.frequency.setValueAtTime(420, t);
        osc.frequency.linearRampToValueAtTime(820, t + 1.2);
        osc.frequency.linearRampToValueAtTime(460, t + 2.6);
        osc.connect(g).connect(o);
        osc.start(t); osc.stop(t + 2.9);
        break;
      }
      case 'click':
        this.tone(t, 'square', 880, 700, 0.04, 0.05, o);
        break;
      case 'thunder':
        this.noiseHit(t, 2.6, 900, 40, 'lowpass', 1, o, 0.5);
        this.noiseHit(t + 0.15, 1.8, 400, 30, 'lowpass', 0.8, o, 0.5);
        break;
      case 'tech':
        [659, 784, 988, 1318].forEach((f, i) => this.tone(t + i * 0.08, 'triangle', f, f, 0.18, 0.08, o));
        break;
      case 'abil':
        this.tone(t, 'sawtooth', 220, 880, 0.35, 0.06, o);
        this.tone(t + 0.05, 'square', 440, 1320, 0.25, 0.04, o);
        break;
      case 'rank':
        [784, 1046].forEach((f, i) => this.tone(t + i * 0.09, 'square', f, f, 0.12, 0.06, o));
        break;
      case 'powerdown':
        this.tone(t, 'sawtooth', 300, 40, 1.1, 0.12, o);
        this.noiseHit(t, 0.3, 3000, 800, 'bandpass', 0.2, o);
        break;
      case 'warn':
        [880, 660, 880, 660].forEach((f, i) => this.tone(t + i * 0.18, 'square', f, f, 0.14, 0.07, o));
        break;
      case 'ilaunch':
        this.noiseHit(t, 0.25, 1600, 3200, 'bandpass', 0.18, o, 1);
        break;
      case 'coin':
        this.tone(t, 'square', 1320, 1320, 0.05, 0.03, o);
        this.tone(t + 0.05, 'square', 1760, 1760, 0.07, 0.03, o);
        break;
      case 'error':
        this.tone(t, 'square', 220, 180, 0.12, 0.07, o);
        break;
      default: break;
    }
  },
};
