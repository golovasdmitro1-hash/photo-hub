// Піксельні частинки: вогонь, дим, уламки, трасери, ударні хвилі, спалахи.
const MAX = 3200;
export const K = { FIRE: 0, SMOKE: 1, DEBRIS: 2, SPARK: 3, TRAIL: 4, DUST: 5, WATER: 6, EMBER: 7, FLAME: 8, DSMOKE: 9, BULLET: 10, JAM: 11, GOLD: 12 };

const RAMP = {
  [K.FIRE]: ['#5a2a1a', '#a8341a', '#e2621c', '#ffa030', '#ffd860', '#fff6c0'],
  [K.SMOKE]: ['rgba(150,148,142,0.35)', 'rgba(170,168,162,0.6)', '#b7b4ad', '#cfcdc6', '#e2e0da'],
  [K.DSMOKE]: ['rgba(70,66,62,0.35)', 'rgba(62,58,55,0.6)', '#4a4643', '#3a3634', '#2c2927'],
  [K.TRAIL]: ['rgba(200,200,196,0.25)', 'rgba(214,214,210,0.5)', '#dcdcd8', '#eeeeea'],
  [K.DEBRIS]: ['#2a2420', '#3d342c'],
  [K.SPARK]: ['#ff9a30', '#ffd860', '#ffffff'],
  [K.DUST]: ['rgba(170,150,110,0.3)', 'rgba(184,162,122,0.6)', '#c2aa80'],
  [K.WATER]: ['rgba(210,235,245,0.4)', '#d8eef5', '#ffffff'],
  [K.EMBER]: ['#a8341a', '#ff7a1a', '#ffc040'],
  [K.FLAME]: ['#ff7a1a', '#ffc840', '#fff8d0'],
  [K.BULLET]: ['#ffb040', '#ffe890'],
  [K.JAM]: ['#3aa0ff', '#9ad8ff', '#ffffff'],
  [K.GOLD]: ['#c89020', '#ffd040', '#fff4b0'],
};
export const EMISSIVE = new Set([K.FIRE, K.SPARK, K.EMBER, K.FLAME, K.BULLET, K.JAM, K.GOLD]);

export class FX {
  constructor() {
    this.x = new Float32Array(MAX); this.y = new Float32Array(MAX); this.z = new Float32Array(MAX);
    this.vx = new Float32Array(MAX); this.vy = new Float32Array(MAX); this.vz = new Float32Array(MAX);
    this.life = new Float32Array(MAX); this.max = new Float32Array(MAX);
    this.k = new Uint8Array(MAX); this.s = new Uint8Array(MAX);
    this.n = 0;
    this.rings = [];
    this.flashes = [];
    this.burns = [];
    this.balls = [];
    this.shake = 0;
    this.wind = [3, -1.2];
    this.seed = 1;
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }
  clear() { this.n = 0; this.rings.length = 0; this.flashes.length = 0; this.burns.length = 0; this.balls.length = 0; }

  add(k, x, y, z, vx, vy, vz, life, s = 1) {
    if (this.n >= MAX) return;
    const i = this.n++;
    this.k[i] = k; this.x[i] = x; this.y[i] = y; this.z[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.max[i] = life; this.s[i] = s;
  }

  burst(k, x, y, z, n, spd, life, up = 0, s = 1) {
    for (let j = 0; j < n; j++) {
      const a = this.rnd() * Math.PI * 2, v = spd * (0.3 + this.rnd() * 0.7);
      this.add(k, x, y, z, Math.cos(a) * v, Math.sin(a) * v * 0.8, up * (0.4 + this.rnd() * 0.8), life * (0.6 + this.rnd() * 0.6), s);
    }
  }

  ring(x, y, r, color, dur = 0.35) { this.rings.push({ x, y, r, color, t: 0, dur }); }
  flash(x, y, r, color, dur, z = 0) { this.flashes.push({ x, y: y - z * 0.6, r, color, t: 0, dur }); }

  ball(x, y, r, dur, z = 0) { this.balls.push({ x, y: y - z * 0.6, r, t: 0, dur }); }

  boom(x, y, size) {
    const s = size;
    this.ball(x, y, 3 + s * 2.6, 0.32 + s * 0.12);
    this.flash(x, y, 14 + s * 9, '#ffb060', 0.25 + s * 0.12);
    this.burst(K.FIRE, x, y, 0.5, 8 + s * 8, 7 + s * 5, 0.45 + s * 0.15, 6);
    this.burst(K.SPARK, x, y, 1, 4 + s * 4, 18 + s * 8, 0.35, 10);
    this.burst(K.DSMOKE, x, y, 1, 6 + s * 6, 3 + s * 2, 2.2 + s * 0.8, 4, s > 1 ? 2 : 1);
    this.burst(K.DEBRIS, x, y, 1, 4 + s * 5, 9 + s * 5, 1.2, 14);
    this.burst(K.DUST, x, y, 0, 4 + s * 3, 6 + s * 3, 1, 0);
    this.ring(x, y, 4 + s * 3.5, 'rgba(255,240,200,0.85)', 0.3 + s * 0.05);
    this.shake = Math.max(this.shake, 0.6 + s * 0.9);
  }

  airburst(x, y, z, size = 1) {
    this.ball(x, y, 2 + size * 1.5, 0.25, z);
    this.flash(x, y, 10 + size * 6, '#ffc070', 0.25, z);
    this.burst(K.FIRE, x, y, z, 6 + size * 5, 6, 0.4, 2);
    this.burst(K.SPARK, x, y, z, 6 + size * 3, 14, 0.4, 4);
    this.burst(K.SMOKE, x, y, z, 5 + size * 2, 2.5, 1.6, 1);
    this.burst(K.DEBRIS, x, y, z, 5, 6, 1.6, 2);
    this.ring(x, y - z * 0.6, 3 + size, 'rgba(255,255,255,0.8)', 0.22);
  }

  update(dt) {
    const g = 26;
    const [wx, wy] = this.wind;
    let n = this.n;
    for (let i = 0; i < n; i++) {
      const L = (this.life[i] -= dt);
      if (L <= 0) {
        n--;
        this.k[i] = this.k[n]; this.x[i] = this.x[n]; this.y[i] = this.y[n]; this.z[i] = this.z[n];
        this.vx[i] = this.vx[n]; this.vy[i] = this.vy[n]; this.vz[i] = this.vz[n];
        this.life[i] = this.life[n]; this.max[i] = this.max[n]; this.s[i] = this.s[n];
        i--;
        continue;
      }
      const k = this.k[i];
      if (k === K.SMOKE || k === K.DSMOKE || k === K.TRAIL || k === K.DUST || k === K.EMBER) {
        const drag = 1 - Math.min(1, dt * 1.6);
        this.vx[i] = this.vx[i] * drag + wx * dt * 1.2;
        this.vy[i] = this.vy[i] * drag + wy * dt * 1.2;
        this.vz[i] = this.vz[i] * drag + (k === K.DUST ? 0 : 3.2 * dt);
      } else if (k === K.DEBRIS) {
        this.vz[i] -= g * dt;
        if (this.z[i] <= 0 && this.vz[i] < 0) { this.z[i] = 0; this.vz[i] = 0; this.vx[i] *= 0.4; this.vy[i] *= 0.4; }
      } else if (k === K.FIRE) {
        const drag = 1 - Math.min(1, dt * 4);
        this.vx[i] *= drag; this.vy[i] *= drag;
        this.vz[i] = this.vz[i] * drag + 4 * dt;
      } else if (k === K.SPARK || k === K.JAM || k === K.GOLD) {
        this.vz[i] -= g * 0.6 * dt;
      }
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.z[i] = Math.max(0, this.z[i] + this.vz[i] * dt);
    }
    this.n = n;
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < r.dur);
    for (const b of this.balls) b.t += dt;
    this.balls = this.balls.filter((b) => b.t < b.dur);
    for (const f of this.flashes) f.t += dt;
    this.flashes = this.flashes.filter((f) => f.t < f.dur);
    for (const b of this.burns) {
      b.t -= dt;
      if (this.rnd() < dt * 14) this.add(K.FIRE, b.x + (this.rnd() - 0.5) * 2, b.y + (this.rnd() - 0.5) * 2, 0.5, 0, 0, 3, 0.5);
      if (this.rnd() < dt * 7) this.add(K.DSMOKE, b.x, b.y, 2, 0, 0, 3, 3, this.rnd() < 0.5 ? 2 : 1);
    }
    this.burns = this.burns.filter((b) => b.t > 0);
    this.shake = Math.max(0, this.shake - dt * 4);
  }

  color(i) {
    const r = RAMP[this.k[i]];
    const t = this.life[i] / this.max[i];
    return r[Math.min(r.length - 1, Math.floor(t * r.length))];
  }

  size(i) {
    const k = this.k[i];
    const t = 1 - this.life[i] / this.max[i];
    if (k === K.SMOKE || k === K.DSMOKE) return this.s[i] + (t > 0.35 ? 1 : 0) + (t > 0.75 && this.s[i] > 1 ? 1 : 0);
    if (k === K.TRAIL) return t > 0.5 ? 2 : 1;
    return this.s[i];
  }

  // Події симуляції → ефекти.
  handle(e) {
    const r = () => this.rnd();
    switch (e.k) {
      case 'boom': this.boom(e.x, e.y, 1); break;
      case 'bigboom': this.boom(e.x, e.y, 2.2); this.burns.push({ x: e.x, y: e.y, t: 6 + r() * 4 }); break;
      case 'smallboom': this.boom(e.x, e.y, 0.4); break;
      case 'airburst': this.airburst(e.x, e.y, e.z || 4, e.kind === 'ball' || e.kind === 'cruise' ? 2 : 1); break;
      case 'puff': this.burst(K.SMOKE, e.x, e.y, 6, 5, 2, 1.2, 1); this.burst(K.SPARK, e.x, e.y, 6, 3, 8, 0.3, 2); break;
      case 'dlaunch': this.burst(K.DUST, e.x, e.y, 0, 5, 5, 0.8); this.burst(K.SMOKE, e.x, e.y, 1, 3, 2, 0.8, 2); break;
      case 'mlaunch':
        this.flash(e.x, e.y, 18, '#ffb060', 0.4);
        this.burst(K.SMOKE, e.x, e.y, 0, 18, 9, 2.4, 3, 2);
        this.burst(K.FLAME, e.x, e.y, 1, 8, 10, 0.35, 6);
        this.shake = Math.max(this.shake, 0.5);
        break;
      case 'samlaunch':
        this.flash(e.x, e.y, 10, '#fff0c0', 0.25);
        this.burst(K.SMOKE, e.x, e.y, 0, 10, 6, 1.6, 2);
        this.burst(K.FLAME, e.x, e.y, 1, 4, 6, 0.25, 4);
        break;
      case 'tracer': {
        const dx = e.tx - e.x, dy = e.ty - e.y, L = Math.hypot(dx, dy) || 1;
        const spd = 210;
        for (let j = 0; j < 4; j++) {
          const jx = (r() - 0.5) * 6, jy = (r() - 0.5) * 6;
          const vx = ((dx + jx) / L) * spd, vy = ((dy + jy) / L) * spd;
          this.add(K.BULLET, e.x, e.y - 1.5, 2, vx, vy, 0, L / spd + j * 0.03, 1);
        }
        this.flash(e.x, e.y, 5, '#ffd080', 0.08);
        break;
      }
      case 'jam': this.burst(K.JAM, e.x, e.y, 5, 8, 10, 0.5, 4); this.ring(e.x, e.y - 3, 4, 'rgba(120,200,255,0.9)', 0.35); break;
      case 'build': case 'sell': this.burst(K.DUST, e.x, e.y, 0, 10, 7, 1); break;
      case 'built': this.ring(e.x, e.y, 6, 'rgba(255,255,255,0.8)', 0.4); this.burst(K.GOLD, e.x, e.y, 3, 6, 8, 0.5, 6); break;
      case 'upgrade': this.ring(e.x, e.y, 7, 'rgba(255,220,90,0.95)', 0.5); this.burst(K.GOLD, e.x, e.y, 3, 12, 10, 0.7, 8); break;
      case 'capture': this.ring(e.x, e.y, 22, e.side === 0 ? 'rgba(90,170,255,0.95)' : 'rgba(255,90,90,0.95)', 0.9); this.burst(K.GOLD, e.x, e.y, 4, 20, 14, 0.9, 10); break;
      case 'convoy': this.burst(K.DUST, e.x, e.y, 0, 8, 5, 1.2); break;
      default: break;
    }
  }
}
