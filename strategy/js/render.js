// Рендер: піксельна карта, об'єкти, частинки, погода, нічне освітлення з прожекторами, підписи.
import { BLD, AIR, SIDES, WX } from './data.js';
import { clamp, hash2, mix, hex, rng } from './util.js';
import { spr, sprRot, shadowRot, shadowOf, ring, disc, light, beam, whiteOf, fireball, cloud, fogTile, setHi } from './sprites.js';
import { Detail, CS as DCS } from './detail.js';
import { K, EMISSIVE } from './fx.js';

const NIGHT = [86, 98, 152], DUSK = [255, 180, 136], WHITE = [255, 255, 255];
const SIDE_RGB = SIDES.map((s) => hex(s.a));
const CAR_COLS = ['#d8d4cc', '#b8403a', '#3d6fb0', '#e0c050', '#2f3338', '#8fa0a8', '#6f9a58'];
const WX_DARK = { clear: 0, cloudy: 0.06, rain: 0.16, fog: 0.1, storm: 0.3 };

export class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.cam = { x: 144, y: 400, z: 2.5 };
    this.lc = document.createElement('canvas');
    this.lx = this.lc.getContext('2d');
    this.inset = { top: 60, bottom: 120, left: 0, right: 0 };
    this.frame = 0;
    this.rain = [];
    this.rainA = 0; this.fogA = 0; this.wxDark = 0; this.cloudA = 0.3;
    this.lastT = 0;
    this.fog = fogTile(77);
    this.resize();
  }

  setWorld(map, sim, fx) {
    this.map = map; this.sim = sim; this.fx = fx;
    this.lc.width = map.W; this.lc.height = map.H;
    if (!map.detail) map.detail = new Detail(map);
    this.detail = map.detail;
    map.onDirty = (a, b, c, d) => this.detail.dirty(a, b, c, d);
    this.miniBase = null;
    this.miniVer = -1;
    this.lastSimT = sim.time;
    const R = rng((map.spec.seed || 1) * 31 + 5);
    // Хмари.
    this.clouds = [];
    for (let i = 0; i < 11; i++) {
      const w = 46 + Math.floor(R() * 46), h = 28 + Math.floor(R() * 22);
      this.clouds.push({ seed: 100 + i * 17 + (map.spec.seed % 97), w, h, x: R() * (map.W + 120) - 60, y: R() * (map.H + 80) - 40, a: 0, i, spd: 0.7 + R() * 0.6 });
    }
    // Машини на дорогах.
    this.cars = [];
    for (const r of map.roads) {
      if (!r.cum) { r.cum = [0]; for (let k = 1; k < r.pts.length; k++) r.cum.push(r.cum[k - 1] + Math.hypot(r.pts[k][0] - r.pts[k - 1][0], r.pts[k][1] - r.pts[k - 1][1])); }
      const n = Math.min(4, Math.max(1, Math.round(r.len / 45)));
      for (let k = 0; k < n; k++) this.cars.push({ r, d: R() * r.len, dir: R() < 0.5 ? 1 : -1, spd: 4 + R() * 4, col: CAR_COLS[Math.floor(R() * CAR_COLS.length)], wait: 0 });
    }
    const wx = WX[sim.wx.type];
    this.rainA = wx.rain || 0; this.fogA = wx.fog || 0; this.wxDark = WX_DARK[sim.wx.type]; this.cloudA = wx.clouds;
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cw = window.innerWidth; this.ch = window.innerHeight;
    this.cv.width = Math.round(this.cw * this.dpr);
    this.cv.height = Math.round(this.ch * this.dpr);
    this.cv.style.width = this.cw + 'px';
    this.cv.style.height = this.ch + 'px';
    this.vig = null;
    this.rain = [];
    if (this.map) this.clampCam();
  }

  get S() { return Math.max(1, Math.round(this.cam.z * this.dpr)); }
  minZoom() {
    if (!this.map) return 1;
    const h = this.ch - this.inset.top - this.inset.bottom;
    return Math.max(0.5, Math.min(this.cw / this.map.W, h / this.map.H) * 0.95);
  }
  maxZoom() { return 16; }
  setZoom(z, fx, fy) {
    const before = fx !== undefined ? this.toWorld(fx, fy) : null;
    this.cam.z = clamp(z, this.minZoom(), this.maxZoom());
    if (before) {
      const after = this.toWorld(fx, fy);
      this.cam.x += before[0] - after[0];
      this.cam.y += before[1] - after[1];
    }
    this.clampCam();
  }
  clampCam() {
    const m = this.map;
    const vw = this.cw / this.cam.z, vh = (this.ch - this.inset.top - this.inset.bottom) / this.cam.z;
    const mg = 16;
    this.cam.x = vw >= m.W + mg * 2 ? m.W / 2 : clamp(this.cam.x, vw / 2 - mg, m.W - vw / 2 + mg);
    this.cam.y = vh >= m.H + mg * 2 ? m.H / 2 : clamp(this.cam.y, vh / 2 - mg, m.H - vh / 2 + mg);
  }
  // Зсув світу в пікселях пристрою.
  origin() {
    const S = this.S;
    const shake = this.fx ? this.fx.shake : 0;
    const sx = shake ? (Math.random() - 0.5) * shake * this.dpr * 2 : 0;
    const sy = shake ? (Math.random() - 0.5) * shake * this.dpr * 2 : 0;
    const cy = this.inset.top + (this.ch - this.inset.top - this.inset.bottom) / 2;
    return [Math.round(this.cw * this.dpr / 2 - this.cam.x * S + sx), Math.round(cy * this.dpr - this.cam.y * S + sy)];
  }
  toWorld(cssx, cssy) {
    const S = this.S;
    const cy = this.inset.top + (this.ch - this.inset.top - this.inset.bottom) / 2;
    const ox = this.cw * this.dpr / 2 - this.cam.x * S, oy = cy * this.dpr - this.cam.y * S;
    return [(cssx * this.dpr - ox) / S, (cssy * this.dpr - oy) / S];
  }
  toScreen(wx, wy) {
    const S = this.S;
    const cy = this.inset.top + (this.ch - this.inset.top - this.inset.bottom) / 2;
    const ox = this.cw * this.dpr / 2 - this.cam.x * S, oy = cy * this.dpr - this.cam.y * S;
    return [(ox + wx * S) / this.dpr, (oy + wy * S) / this.dpr];
  }

  // Спрайт із центром у світовій точці.
  sp(c, x, y, alpha) {
    const S = this.S, k = c.k || 1;
    const w = c.width / k, h = c.height / k;
    const X = Math.round(this.ox + (x - w / 2) * S), Y = Math.round(this.oy + (y - h / 2) * S);
    if (X > this.cv.width || Y > this.cv.height || X + w * S < 0 || Y + h * S < 0) return;
    if (alpha !== undefined) this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(c, X, Y, Math.round(w * S), Math.round(h * S));
    if (alpha !== undefined) this.ctx.globalAlpha = 1;
  }
  px(x, y, color, w = 1, h = 1) {
    const S = this.S;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(this.ox + x * S), Math.round(this.oy + y * S), Math.ceil(w * S), Math.ceil(h * S));
  }
  line(x0, y0, x1, y1, color, dash = 0, w = 1) {
    const L = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.ceil(L));
    this.ctx.fillStyle = color;
    const S = this.S;
    let lx = -1e9, ly = -1e9;
    for (let i = 0; i <= n; i++) {
      if (dash && Math.floor(i / dash) % 2) continue;
      const x = Math.floor(x0 + ((x1 - x0) * i) / n), y = Math.floor(y0 + ((y1 - y0) * i) / n);
      if (x === lx && y === ly) continue;
      lx = x; ly = y;
      this.ctx.fillRect(this.ox + x * S, this.oy + y * S, S * w, S * w);
    }
  }
  // Ствол: при наближенні — тонкий і плавний, інакше — квадратики світу.
  barrel(x, y, ang, len, col, tip) {
    const c = Math.cos(ang), s = Math.sin(ang);
    if (this.hi === 1) {
      for (let k = 1; k <= len; k++) this.px(Math.round(x + c * k) - 0.5, Math.round(y + s * k) - 0.5, k === len ? tip : col);
      return;
    }
    const q = this.u, th = 0.5;
    for (let k = 0.6; k <= len + 0.01; k += q) this.px(Math.round((x + c * k) / q) * q - th / 2, Math.round((y + s * k) / q) * q - th / 2, k > len - 0.8 ? tip : col, th, th);
  }
  dot(x, y, col, sz) {
    if (this.hi === 1) { this.px(Math.round(x) - 0.5, Math.round(y) - 0.5, col); return; }
    const q = Math.max(this.u, sz * 0.5);
    this.px(x - q / 2, y - q / 2, col, q, q);
  }
  inView(x, y, m = 20) { return x > this.vx0 - m && x < this.vx1 + m && y > this.vy0 - m && y < this.vy1 + m; }
  vis(b) { return b.side === 0 || b.seen[0] || this.sim.opts.reveal; }
  typeOf(b) { return b.type === 'fake' && b.side !== 0 && !this.sim.opts.reveal ? 'sam' : b.type; }

  ambient() {
    const dl = this.sim.daylight();
    const night = 1 - dl;
    const wd = this.wxDark;
    if (night <= 0.01 && wd <= 0.01) return null;
    let c = night < 0.5 ? mix(WHITE, DUSK, night * 2) : mix(DUSK, NIGHT, (night - 0.5) * 2);
    if (wd > 0) c = mix(c, [c[0] * 0.6, c[1] * 0.66, c[2] * 0.76], Math.min(1, wd * 2.2));
    return { d: Math.max(night, wd), night, c };
  }

  // Плавні переходи погоди.
  updWeather(dt) {
    const wx = WX[this.sim.wx.type];
    const ap = (v, to, k) => v + (to - v) * Math.min(1, dt * k);
    this.rainA = ap(this.rainA, wx.rain || 0, 0.5);
    this.fogA = ap(this.fogA, wx.fog || 0, 0.35);
    this.wxDark = ap(this.wxDark, WX_DARK[this.sim.wx.type], 0.4);
    this.cloudA = ap(this.cloudA, wx.clouds, 0.3);
  }

  draw(view, t) {
    const { ctx, map, sim, fx } = this;
    if (!map) return;
    this.frame++;
    const rdt = Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    const sdt = Math.max(0, Math.min(0.5, sim.time - this.lastSimT));
    this.lastSimT = sim.time;
    this.updWeather(rdt);
    const S = this.S;
    // Деталізація: при наближенні — дрібніші пікселі землі й згладжені спрайти.
    this.det = S >= 8;
    this.hi = S >= 14 ? 4 : S >= 6 ? 2 : 1;
    this.u = 1 / this.hi;
    setHi(this.hi);
    [this.ox, this.oy] = this.origin();
    const W = this.cv.width, H = this.cv.height;
    [this.vx0, this.vy0] = [(-this.ox) / S, (-this.oy) / S];
    [this.vx1, this.vy1] = [(W - this.ox) / S, (H - this.oy) / S];
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = map.spec.sea === 'none' ? '#1a2416' : '#14304f';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(map.canvas, this.ox, this.oy, map.W * S, map.H * S);
    if (this.det) this.drawDetail();
    this.drawWater(t);
    ctx.drawImage(sim.ter.canvas, this.ox, this.oy, map.W * S, map.H * S);

    const amb = this.ambient();
    this.drawPowerLines();
    this.drawRanges(view);
    this.drawCars(sdt, amb);
    this.drawBuildings(view, t);
    this.drawConvoys(t);
    this.drawCityFires();
    this.drawClouds(sdt, true);
    this.drawAirShadows();
    this.drawParticles(false);
    this.drawAir(t);
    this.drawShots();
    for (const b of fx.balls) {
      const k = b.t / b.dur;
      this.sp(fireball(b.r * (k < 0.25 ? 0.6 + k * 1.6 : 1 - (k - 0.25) * 0.5), k), b.x, b.y);
    }
    for (const r of fx.rings) {
      const k = r.t / r.dur;
      this.sp(ring(r.r * (0.3 + k * 0.9), r.color), r.x, r.y, 1 - k * 0.8);
    }
    this.drawBolts();
    this.drawClouds(0, false);
    this.drawFog(t);
    if (amb) this.drawNight(amb, t);
    this.drawRain(rdt);
    if (fx.flashAll > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(200,215,255,${(fx.flashAll * 0.35).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
    this.drawVignette();
    this.drawOverlays(view, t);
    this.drawLabels(view, t);
    this.drawThreats(view, t);
    setHi(1);
    if (this.det) this.detail.work(this.detMiss > 6 ? 12 : 7);
  }

  // Детальні шматки землі; ще не готові заповнюються поступово (під ними — звичайна карта).
  drawDetail() {
    const { ctx, detail } = this;
    const S = this.S;
    const a = Math.max(0, Math.floor(this.vx0 / DCS)), b = Math.min(detail.cw - 1, Math.floor(this.vx1 / DCS));
    const c = Math.max(0, Math.floor(this.vy0 / DCS)), d = Math.min(detail.ch - 1, Math.floor(this.vy1 / DCS));
    const mx = this.cam.x / DCS - 0.5, my = this.cam.y / DCS - 0.5;
    const list = [];
    for (let cy = c; cy <= d; cy++) for (let cx = a; cx <= b; cx++) list.push([cx, cy, (cx - mx) ** 2 + (cy - my) ** 2]);
    list.sort((p, q) => p[2] - q[2]);
    detail.want.length = 0;
    let miss = 0;
    const sz = DCS * S;
    for (const [cx, cy] of list) {
      const e = detail.get(cx, cy);
      if (e) ctx.drawImage(e.cv, Math.round(this.ox + cx * sz), Math.round(this.oy + cy * sz), sz, sz);
      else miss++;
    }
    this.detMiss = miss;
  }

  drawWater(t) {
    const { map } = this;
    const S = this.S;
    const ctx = this.ctx;
    if (this.det) {
      // Дрібні відблиски на воді.
      const q = S / 4;
      ctx.fillStyle = 'rgba(225,242,255,0.8)';
      for (const [x, y, p] of map.sparkles) {
        if (!this.inView(x, y, 2)) continue;
        const v = Math.sin(t * 1.7 + p * 3.1);
        if (v > 0.8) ctx.fillRect(Math.round(this.ox + (x + 0.25) * S), Math.round(this.oy + (y + 0.5) * S), Math.ceil(q * (v > 0.93 ? 3 : 2)), Math.ceil(q));
      }
      return;
    }
    ctx.fillStyle = 'rgba(220,240,255,0.85)';
    for (const [x, y, p] of map.sparkles) {
      if (!this.inView(x, y, 2)) continue;
      const v = Math.sin(t * 1.7 + p * 3.1);
      if (v > 0.93) ctx.fillRect(this.ox + x * S, this.oy + y * S, S, S);
      else if (v > 0.82) ctx.fillRect(this.ox + x * S, this.oy + y * S + (S >> 1), S, Math.max(1, S >> 2));
    }
    ctx.fillStyle = 'rgba(235,248,252,0.9)';
    for (const [x, y, p] of map.foam) {
      if (!this.inView(x, y, 2)) continue;
      if (Math.sin(t * 1.3 + p) > 0.55) ctx.fillRect(this.ox + x * S, this.oy + y * S, S, S);
    }
  }

  // ЛЕП: від електростанції до найближчого свого міста, з опорами.
  drawPowerLines() {
    const { sim } = this;
    for (const b of sim.blds) {
      if (b.type !== 'power' || !b.done || !this.vis(b)) continue;
      let best = null, bd = 1e9;
      for (const c of sim.cities) {
        if (c.owner !== b.side) continue;
        const d = Math.hypot(c.x - b.x, c.y - b.y);
        if (d < bd) { bd = d; best = c; }
      }
      if (!best || bd > 120) continue;
      const x0 = b.x + 3, y0 = b.y - 2;
      const dx = best.x - x0, dy = best.y - y0, L = Math.hypot(dx, dy);
      const ex = best.x - (dx / L) * (best.r - 2), ey = best.y - (dy / L) * (best.r - 2);
      if (!this.inView((x0 + ex) / 2, (y0 + ey) / 2, L / 2 + 10)) continue;
      this.line(x0, y0, ex, ey, 'rgba(22,24,26,0.5)', 0);
      const n = Math.floor(L / 8);
      for (let i = 1; i < n; i++) {
        const px = x0 + (dx / L) * i * 8, py = y0 + (dy / L) * i * 8;
        if (Math.hypot(px - best.x, py - best.y) < best.r) break;
        this.px(Math.round(px) - 0.5, Math.round(py) - 0.5, '#2a2c2e');
        this.px(Math.round(px) + 0.5, Math.round(py) + 0.5, 'rgba(0,0,0,0.3)');
      }
    }
  }

  drawCars(dt, amb) {
    const { sim } = this;
    const night = amb ? amb.night : 0;
    for (const c of this.cars) {
      const r = c.r;
      if (c.wait > 0) c.wait -= dt;
      else c.d += c.dir * c.spd * dt;
      if (c.d > r.len) { c.d = r.len; c.dir = -1; c.wait = 2 + Math.random() * 6; }
      if (c.d < 0) { c.d = 0; c.dir = 1; c.wait = 2 + Math.random() * 6; }
      let k = 1;
      while (k < r.cum.length - 1 && r.cum[k] < c.d) k++;
      const a = r.pts[k - 1], b = r.pts[k];
      const seg = r.cum[k] - r.cum[k - 1] || 1;
      const f = (c.d - r.cum[k - 1]) / seg;
      const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
      c.x = x; c.y = y;
      c.hx = ((b[0] - a[0]) / seg) * c.dir; c.hy = ((b[1] - a[1]) / seg) * c.dir;
      const own = sim.ownerAt(x, y);
      c.hide = own === 1 && !sim.opts.reveal && !sim.sees(0, x, y, false);
      if (!c.hide) for (const ct of sim.cities) if ((ct.x - x) ** 2 + (ct.y - y) ** 2 < (ct.r - 1) ** 2) { c.hide = true; break; }
      if (c.hide || !this.inView(x, y, 2)) continue;
      const horiz = Math.abs(c.hx) > Math.abs(c.hy);
      if (this.det) {
        // Машинка з дахом і склом, по своїй смузі.
        const lane = (r.main ? 0.5 : 0.3) * c.dir;
        const lx = x - c.hy * lane, ly = y + c.hx * lane;
        const L = 1.25, Wd = 0.6;
        const w = horiz ? L : Wd, h = horiz ? Wd : L;
        const X = Math.round((lx - w / 2) * 4) / 4, Y = Math.round((ly - h / 2) * 4) / 4;
        this.px(X + 0.25, Y + 0.25, 'rgba(0,0,0,0.3)', w, h);
        this.px(X, Y, c.col, w, h);
        const fx = c.hx > 0.3 ? 1 : c.hx < -0.3 ? -1 : 0, fy = c.hy > 0.3 ? 1 : c.hy < -0.3 ? -1 : 0;
        this.px(X + (horiz ? (fx > 0 ? w - 0.5 : 0.25) : 0.1), Y + (horiz ? 0.1 : fy > 0 ? h - 0.5 : 0.25), 'rgba(40,60,80,0.85)', horiz ? 0.25 : 0.4, horiz ? 0.4 : 0.25);
        if (night > 0.5) this.px(lx + c.hx * 0.7 - 0.12, ly + c.hy * 0.7 - 0.12, '#fff0b0', 0.25, 0.25);
        continue;
      }
      const lane = c.dir > 0 ? 0.5 : -0.5;
      const lx = x - c.hy * lane, ly = y + c.hx * lane;
      this.px(Math.floor(lx), Math.floor(ly), c.col, horiz ? 2 : 1, horiz ? 1 : 2);
      if (night > 0.5) this.px(Math.floor(lx + c.hx * 1.5), Math.floor(ly + c.hy * 1.5), '#fff0b0', 0.5, 0.5);
    }
  }

  drawRanges(view) {
    const { sim } = this;
    const sel = view.sel;
    const show = (b, strong) => {
      const r = b.type === 'radar' ? sim.det(b) : sim.range(b);
      if (!r) return;
      const col = SIDES[b.side].a;
      this.sp(disc(r, strong ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.05)'), b.x, b.y);
      this.sp(ring(r, col, true), b.x, b.y, strong ? 0.95 : 0.5);
    };
    if (view.mode === 'build') {
      for (const b of sim.blds) if (b.side === 0 && (b.type === 'aa' || b.type === 'sam' || b.type === 'ew' || b.type === 'intc' || b.type === 'mfg')) show(b, false);
    }
    if (sel && sel.kind === 'bld' && !sel.obj.dead && (sel.obj.side === 0 || sel.obj.type !== 'fake')) show(sel.obj, true);
    if (view.ghost) {
      const D = BLD[view.ghost.type];
      const r = view.ghost.type === 'radar' ? D.det : D.range;
      if (r) {
        this.sp(disc(r, view.ghost.ok ? 'rgba(120,255,140,0.12)' : 'rgba(255,90,90,0.12)'), view.ghost.x, view.ghost.y);
        this.sp(ring(r, view.ghost.ok ? '#8dff9c' : '#ff6b6b', true), view.ghost.x, view.ghost.y);
      }
    }
    if (view.mode === 'strike' && view.strikeKind === 'fpv') {
      for (const b of sim.blds) if (b.side === 0 && b.type === 'base' && b.done) this.sp(ring(AIR.fpv.range * (b.lvl > 1 ? 1.2 : 1), '#ffd24a', true), b.x, b.y, 0.8);
    }
  }

  drawBuildings(view, t) {
    const { sim } = this;
    for (const b of sim.blds) {
      if (!this.inView(b.x, b.y)) continue;
      if (!this.vis(b)) continue;
      const ty = this.typeOf(b);
      if (!b.done) {
        this.sp(spr('site', b.side), b.x, b.y);
        const h = Math.ceil(b.prog * 7);
        this.sp(spr(ty === 'mfg' ? 'truck' : ty, b.side), b.x, b.y, 0.25 + b.prog * 0.4);
        this.px(b.x - 4, b.y + 5, 'rgba(0,0,0,0.6)', 9, 1);
        this.px(b.x - 4, b.y + 5, '#f2c53a', Math.max(1, b.prog * 9), 1);
        if (this.frame % 20 < 10) this.px(b.x - 3 + (h % 7), b.y - 3, '#ffd860');
        continue;
      }
      const hurt = sim.time - b.hitT < 0.12 && sim.time >= b.hitT;
      if (ty === 'mfg') {
        this.sp(shadowRot('mfg', b.side, b.hd), b.x + 1, b.y + 1);
        this.sp(sprRot('mfg', b.side, b.hd), b.x, b.y);
        const c = Math.cos(b.aim), s = Math.sin(b.aim);
        const gx = b.x - Math.cos(b.hd) * 1.2, gy = b.y - Math.sin(b.hd) * 1.2;
        this.barrel(gx, gy, b.aim, 2, '#202326', '#202326');
        if (sim.time - b.fireT < 0.06) this.dot(gx + c * 3, gy + s * 3, '#fff0a0', 1);
        if (b.dest && fxChance(this.fx, 0.3)) this.fx.add(K.DUST, b.x - Math.cos(b.hd) * 3, b.y - Math.sin(b.hd) * 3, 0, 0, 0, 0, 0.8, 1);
      } else {
        this.sp(shadowOf(ty, b.side), b.x + 1, b.y + 1);
        this.sp(hurt ? whiteOf(ty, b.side) : spr(ty, b.side), b.x, b.y, b.type === 'fake' && b.side === 0 ? 0.85 : undefined);
        this.drawBldParts(b, ty, t);
      }
      if (b.lvl > 1) { const q = this.hi > 1 ? 0.5 : 1; this.px(b.x + 3, b.y - 6, '#ffd040', q * 2, q); }
      const rk = b.rank || 0;
      for (let i = 0; i < rk; i++) this.sp(spr('chev', 0), b.x - 4, b.y - 6 + i * 2);
      const sel = view.sel && view.sel.obj === b;
      if (b.hp < b.maxHp || sel) {
        const w = 9, th = this.hi > 1 ? 0.5 : 1;
        this.px(b.x - 4.5, b.y - 7.5, 'rgba(0,0,0,0.7)', w, th);
        const f = b.hp / b.maxHp;
        this.px(b.x - 4.5, b.y - 7.5, f > 0.6 ? '#5fe06a' : f > 0.3 ? '#f2c53a' : '#ff5050', Math.max(0.5, w * f), th);
      }
      if (b.hp < b.maxHp * 0.5 && fxChance(this.fx, 0.25)) this.fx.add(K.DSMOKE, b.x + (this.fx.rnd() - 0.5) * 4, b.y, 2, 0, 0, 3, 2.5, 1);
      if (b.hp < b.maxHp * 0.3 && fxChance(this.fx, 0.2)) this.fx.add(K.FIRE, b.x + (this.fx.rnd() - 0.5) * 5, b.y + (this.fx.rnd() - 0.5) * 4, 0.5, 0, 0, 2.5, 0.5, 1);
      if (b.type === 'factory' && fxChance(this.fx, 0.2 * sim.pf(b.side))) this.fx.add(K.SMOKE, b.x + 3.5, b.y - 5.5, 3, 0, 0, 2, 2.5, 1);
      if (b.type === 'power' && fxChance(this.fx, 0.35 * (b.hp / b.maxHp))) this.fx.add(K.STEAM, b.x - 2.5 + (this.fx.rnd() - 0.5) * 2, b.y - 2, 4, 0, 0, 3, 3, this.fx.rnd() < 0.5 ? 2 : 1);
    }
  }

  drawBldParts(b, ty, t) {
    const { sim } = this;
    if (ty === 'aa') {
      const c = Math.cos(b.aim), s = Math.sin(b.aim);
      const rec = sim.time - b.fireT < 0.08 ? 0.6 : 0;
      this.barrel(b.x - c * rec, b.y - s * rec, b.aim, 3, '#3b4148', '#17191c');
      if (rec) this.dot(b.x + c * 4, b.y + s * 4, '#ffe080', 1);
    } else if (ty === 'sam') {
      const n = b.type === 'fake' ? 4 : b.ammo;
      this.sp(sprRot('sam_l' + Math.min(6, n), b.side, b.aim), b.x, b.y - 1);
      if (b.type !== 'fake' && sim.time - b.fireT < 0.12) this.px(b.x - 0.5 - Math.cos(b.aim) * 4, b.y - 1.5 - Math.sin(b.aim) * 4, '#fff0c0');
    } else if (ty === 'radar') {
      this.sp(sprRot('dish', b.side, b.aim), b.x, b.y);
    } else if (ty === 'ew') {
      const p = (b.pulse * 0.8) % 1;
      this.sp(ring(3 + p * (sim.range(b) - 3), 'rgba(120,200,255,0.7)', true), b.x, b.y - 3, (1 - p) * 0.6);
      if (Math.floor(t * 2) % 2) this.px(b.x - 0.5, b.y - 5.5, '#ff4030');
    } else if (ty === 'silo') {
      if (b.queue.length && Math.floor(t * 3) % 2) this.px(b.x - 0.5, b.y - 3.5, '#ff4030');
    } else if (ty === 'base') {
      if (b.queue.length) this.px(b.x - 0.5, b.y - 1.5, Math.floor(t * 4) % 2 ? '#ffd040' : '#ff4030');
    } else if (ty === 'intc') {
      const max = sim.maxAmmo(b);
      for (let k = 0; k < Math.min(3, max); k++) this.px(b.x - 2.5 + k * 2, b.y - 2.5, k < b.ammo ? SIDES[b.side].a : '#262b32');
      if (Math.floor(t * 2 + b.id) % 2) this.px(b.x - 0.5, b.y + 0.5, '#ffffff');
    }
  }

  drawCityFires() {
    const { fx } = this;
    for (const c of this.sim.cities) {
      if (!c.fires || !this.inView(c.x, c.y, 30)) continue;
      if (!c.burnt || c.burntN !== c.houses.length + (c.fires | 0)) { c.burnt = c.houses.filter((h) => h.burnt); c.burntN = c.houses.length + (c.fires | 0); }
      if (!c.burnt.length) continue;
      const p = c.fires * 0.08 * (this.rainA > 0.5 ? 0.6 : 1);
      if (fx.rnd() < p) {
        const h = c.burnt[Math.floor(fx.rnd() * c.burnt.length)];
        const x = h.x + fx.rnd() * h.w, y = h.y + fx.rnd() * h.h;
        fx.add(K.FIRE, x, y, 0.5, 0, 0, 2.5, 0.6, 1);
        if (fx.rnd() < 0.6) fx.add(K.DSMOKE, x, y, 2, 0, 0, 2.5, 3.5, fx.rnd() < 0.5 ? 2 : 1);
      }
    }
  }

  drawConvoys(t) {
    for (const v of this.sim.conv) {
      if (v.side !== 0 && !v.seen[0] && !this.sim.opts.reveal) continue;
      v.pos.forEach((p, k) => {
        if (!v.trucks[k] || !p) return;
        if (!this.inView(p[0], p[1])) return;
        this.sp(shadowRot('truck', v.side, v.ang[k]), p[0] + 0.7, p[1] + 0.7);
        this.sp(sprRot('truck', v.side, v.ang[k]), p[0], p[1]);
        if (fxChance(this.fx, 0.18)) this.fx.add(K.DUST, p[0] - Math.cos(v.ang[k]) * 2, p[1] - Math.sin(v.ang[k]) * 2, 0, 0, 0, 0, 0.9, 1);
      });
    }
  }

  // Хмари: тіні на землі (shadow=true) або самі хмари поверх.
  drawClouds(dt, shadow) {
    const { map, ctx, sim } = this;
    if (!this.clouds) return;
    const S = this.S;
    const n = this.clouds.length;
    const want = this.cloudA * n;
    const dark = sim.wx.type === 'rain' || sim.wx.type === 'storm';
    const [wx, wy] = this.fx.wind;
    const zk = clamp(1.5 - this.cam.z / 5, 0.3, 1);
    const dayk = sim.daylight();
    if (shadow) { ctx.save(); ctx.beginPath(); ctx.rect(Math.round(this.ox), Math.round(this.oy), map.W * S, map.H * S); ctx.clip(); }
    for (const c of this.clouds) {
      if (shadow) {
        const target = c.i < want ? Math.min(1, want - c.i) : 0;
        c.a += (target - c.a) * Math.min(1, dt * 0.5);
        c.x += wx * c.spd * dt * 0.9; c.y += wy * c.spd * dt * 0.9;
        if (c.x - c.w / 2 > map.W + 40) { c.x = -c.w / 2 - 30; c.y = Math.random() * map.H; }
        if (c.y + c.h / 2 < -40) c.y = map.H + c.h / 2 + 20;
        if (c.y - c.h / 2 > map.H + 40) c.y = -c.h / 2 - 20;
      }
      if (c.a < 0.02) continue;
      const key = dark ? 'dk' : 'lt';
      if (!c[key]) c[key] = cloud(c.seed, c.w, c.h, dark);
      const im = c[key];
      if (shadow) {
        const x = c.x + 14, y = c.y + 20;
        if (!this.inView(x, y, c.w)) continue;
        ctx.globalAlpha = c.a * (0.16 + 0.06 * dayk);
        ctx.drawImage(im.shadow, Math.round(this.ox + (x - c.w / 2) * S), Math.round(this.oy + (y - c.h / 2) * S), c.w * S, c.h * S);
      } else {
        if (!this.inView(c.x, c.y, c.w)) continue;
        ctx.globalAlpha = c.a * (dark ? 0.62 : 0.5) * zk;
        ctx.drawImage(im.img, Math.round(this.ox + (c.x - c.w / 2) * S), Math.round(this.oy + (c.y - c.h / 2) * S), c.w * S, c.h * S);
      }
    }
    ctx.globalAlpha = 1;
    if (shadow) ctx.restore();
  }

  drawFog(t) {
    if (this.fogA < 0.02) return;
    const { ctx } = this;
    const S = this.S;
    const ts = 96;
    const offx = (t * 2.2) % ts, offy = (t * 0.8) % ts;
    ctx.globalAlpha = this.fogA * 0.22;
    ctx.fillStyle = '#dfe5ea';
    ctx.fillRect(0, 0, this.cv.width, this.cv.height);
    ctx.globalAlpha = this.fogA * 0.42;
    const x0 = Math.floor((this.vx0 - offx) / ts) * ts + offx, y0 = Math.floor((this.vy0 - offy) / ts) * ts + offy;
    for (let y = y0; y < this.vy1; y += ts) {
      for (let x = x0; x < this.vx1; x += ts) {
        ctx.drawImage(this.fog, Math.round(this.ox + x * S), Math.round(this.oy + y * S), ts * S, ts * S);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawRain(dt) {
    const { ctx, fx } = this;
    const dpr = this.dpr;
    const want = Math.round(this.rainA * 260);
    while (this.rain.length < want) this.rain.push({ x: Math.random() * this.cw, y: Math.random() * this.ch, l: 6 + Math.random() * 8, v: 420 + Math.random() * 200 });
    if (this.rain.length > want) this.rain.length = want;
    if (!want) return;
    const sl = 0.22;
    ctx.strokeStyle = `rgba(190,210,240,${(0.25 + this.rainA * 0.2).toFixed(2)})`;
    ctx.lineWidth = Math.max(1, dpr * 0.8);
    ctx.beginPath();
    for (const d of this.rain) {
      d.y += d.v * dt; d.x += d.v * sl * dt;
      if (d.y > this.ch) { d.y = -d.l; d.x = Math.random() * (this.cw + 60) - 60; }
      if (d.x > this.cw) d.x -= this.cw + 60;
      ctx.moveTo(d.x * dpr, d.y * dpr);
      ctx.lineTo((d.x - d.l * sl) * dpr, (d.y - d.l) * dpr);
    }
    ctx.stroke();
    // Бризки на землі.
    const n = Math.round(this.rainA * 6);
    for (let i = 0; i < n; i++) {
      const x = this.vx0 + Math.random() * (this.vx1 - this.vx0), y = this.vy0 + Math.random() * (this.vy1 - this.vy0);
      fx.add(K.SPLASH, x, y, 0, 0, 0, 0, 0.25, 1);
    }
  }

  drawBolts() {
    for (const b of this.fx.bolts) {
      const k = b.t / b.dur;
      if (Math.floor(b.t * 30) % 3 === 2) continue;
      const col = k < 0.5 ? '#ffffff' : '#c8d8ff';
      for (let i = 1; i < b.pts.length; i++) this.line(b.pts[i - 1][0], b.pts[i - 1][1], b.pts[i][0], b.pts[i][1], col);
      for (let i = 1; i < b.br.length; i++) this.line(b.br[i - 1][0], b.br[i - 1][1], b.br[i][0], b.br[i][1], '#aabfff');
    }
  }

  drawVignette() {
    const W = this.cv.width, H = this.cv.height;
    if (!this.vig || this.vig.width !== W || this.vig.height !== H) {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(4,8,16,0.42)');
      x.fillStyle = g;
      x.fillRect(0, 0, W, H);
      this.vig = c;
    }
    this.ctx.drawImage(this.vig, 0, 0);
  }

  airVisible(u) { return u.side === 0 || u.seen[0] || this.sim.opts.reveal; }
  airSprite(u) {
    if (u.kind === 'decoy' && u.side !== 0 && !u.ident[0] && !this.sim.opts.reveal) return 'kam';
    return u.kind;
  }

  drawAirShadows() {
    for (const u of this.sim.air) {
      if (!this.airVisible(u) || !this.inView(u.x, u.y) || u.z < 1) continue;
      this.sp(shadowRot(this.airSprite(u), u.side, u.ang), u.x + u.z * 0.35, u.y + u.z * 0.25);
    }
  }

  drawAir(t) {
    const { fx } = this;
    for (const u of this.sim.air) {
      if (!this.airVisible(u)) continue;
      const sy = u.y - u.z * 0.6;
      // Сліди.
      if (u.kind === 'cruise') {
        fx.add(K.TRAIL, u.x - Math.cos(u.ang) * 3, u.y - Math.sin(u.ang) * 3, u.z, 0, 0, 0, 1.1, 1);
        if (fxChance(fx, 0.5)) fx.add(K.FLAME, u.x - Math.cos(u.ang) * 3.5, u.y - Math.sin(u.ang) * 3.5, u.z, 0, 0, 0, 0.08, 1);
      } else if (u.kind === 'ball') {
        fx.add(K.TRAIL, u.x - Math.cos(u.ang) * 2, u.y - Math.sin(u.ang) * 2, u.z, 0, 0, 0, 1.8, 1);
        fx.add(K.FLAME, u.x - Math.cos(u.ang) * 2.5, u.y - Math.sin(u.ang) * 2.5, u.z, 0, 0, 0, 0.1, 1);
      } else if (u.kind === 'intr') {
        if (fxChance(fx, 0.5)) fx.add(K.TRAIL, u.x - Math.cos(u.ang) * 2, u.y - Math.sin(u.ang) * 2, u.z, 0, 0, 0, 0.5, 1);
      } else if (u.jam > 0 && fxChance(fx, 0.6)) {
        fx.add(K.DSMOKE, u.x, u.y, u.z, 0, 0, 0, 1, 1);
        if (fxChance(fx, 0.3)) fx.add(K.JAM, u.x, u.y, u.z, (fx.rnd() - 0.5) * 8, (fx.rnd() - 0.5) * 8, 2, 0.3, 1);
      }
      if (!this.inView(u.x, sy)) continue;
      const name = this.airSprite(u);
      const ghost = u.kind === 'decoy' && u.side !== 0 && u.ident[0];
      this.sp(sprRot(name, u.side, u.ang), u.x, sy, ghost ? 0.55 : undefined);
      if (ghost && Math.floor(t * 2) % 2) this.px(u.x - 0.5, sy - 5.5, '#ffffff');
      if ((u.kind === 'kam' || u.kind === 'decoy') && Math.floor(t * 4 + u.id) % 3 === 0) this.px(u.x - Math.cos(u.ang) * 3 - 0.5, sy - Math.sin(u.ang) * 3 - 0.5, u.side === 0 ? '#9fd0ff' : '#ff6060');
    }
  }

  drawShots() {
    const { fx } = this;
    for (const s of this.sim.shots) {
      const sy = s.y - s.z * 0.6;
      fx.add(K.TRAIL, s.x, s.y, s.z, 0, 0, 0, 0.9, 1);
      if (!this.inView(s.x, sy)) continue;
      this.sp(sprRot('sam_m', s.side, s.ang), s.x, sy);
      this.px(s.x - Math.cos(s.ang) * 1.5 - 0.5, sy - Math.sin(s.ang) * 1.5 - 0.5, '#ffd060');
    }
  }

  drawParticles(emissiveOnly) {
    const { fx, ctx } = this;
    const S = this.S;
    for (let i = 0; i < fx.n; i++) {
      const k = fx.k[i];
      if (emissiveOnly && !EMISSIVE.has(k)) continue;
      const x = fx.x[i], y = fx.y[i] - fx.z[i] * 0.6;
      if (!this.inView(x, y, 4)) continue;
      const s = fx.size(i) * (this.hi === 4 ? 0.6 : this.hi === 2 ? 0.8 : 1);
      ctx.fillStyle = fx.color(i);
      if (k === K.BULLET || k === K.MBULLET) {
        const vx = fx.vx[i], vy = fx.vy[i], L = Math.hypot(vx, vy) || 1;
        ctx.fillRect(Math.round(this.ox + x * S), Math.round(this.oy + y * S), S, S);
        ctx.fillRect(Math.round(this.ox + (x - (vx / L) * 1.2) * S), Math.round(this.oy + (y - (vy / L) * 1.2) * S), S, S);
        continue;
      }
      ctx.fillRect(Math.round(this.ox + (x - s / 2) * S), Math.round(this.oy + (y - s / 2) * S), s * S, s * S);
    }
  }

  // Кут прожектора: стежить за ціллю або повільно нишпорить небом.
  beamAng(b) {
    if (this.sim.time - (b.track || -9) < 1.2) return b.aim;
    const base = b.side === 0 ? -Math.PI / 2 : Math.PI / 2;
    return base + Math.sin(b.sweep * 0.9 + b.id) * 1.1;
  }

  drawNight(amb, t) {
    const { lx, lc, map, sim, fx, ctx } = this;
    const S = this.S;
    const d = amb.d, night = amb.night;
    lx.globalCompositeOperation = 'source-over';
    lx.fillStyle = `rgb(${amb.c[0] | 0},${amb.c[1] | 0},${amb.c[2] | 0})`;
    lx.fillRect(0, 0, map.W, map.H);
    lx.globalCompositeOperation = 'lighter';
    const L = (x, y, r, col, a) => {
      if (!this.inView(x, y, r + 2) || a <= 0.01) return;
      const c = light(r, col);
      lx.globalAlpha = Math.min(1, a);
      lx.drawImage(c, Math.round(x - r), Math.round(y - r));
    };
    const pfOf = (c) => (c.owner < 2 ? sim.pf(c.owner) : 1);
    for (const c of sim.cities) {
      const pw = (c.integ / 100) * (0.2 + 0.8 * pfOf(c));
      L(c.x, c.y, c.r + 7, '#a8803c', night * (0.3 + pw * 0.55));
    }
    const beams = [];
    for (const b of sim.blds) {
      if (!this.vis(b) || !b.done) continue;
      L(b.x, b.y, 7, '#8a8a70', d * 0.6);
      if (sim.time - b.fireT < 0.15) L(b.x, b.y, 12, '#ffc070', d);
      if ((b.type === 'aa' || b.type === 'mfg') && night > 0.3) {
        const a = this.beamAng(b);
        const len = 34;
        if (this.inView(b.x, b.y, len)) {
          lx.globalAlpha = Math.min(1, night * 0.95);
          lx.drawImage(beam(len, a, '#fff0c8'), Math.round(b.x - len), Math.round(b.y - len));
          beams.push([b, a, len]);
        }
      }
      if (b.type === 'power' && b.side === 0) L(b.x - 2, b.y - 3, 5, '#ffd080', night * 0.5);
    }
    for (const f of fx.flashes) {
      const k = 1 - f.t / f.dur;
      L(f.x, f.y, f.r, f.color, Math.min(1, k * 1.4) * Math.max(d, 0.25));
    }
    for (const u of sim.air) {
      if (!this.airVisible(u)) continue;
      if (u.kind === 'cruise' || u.kind === 'ball') L(u.x, u.y - u.z * 0.6, u.kind === 'ball' ? 9 : 6, '#ffa050', d);
      else if (u.jam > 0) L(u.x, u.y - u.z * 0.6, 4, '#5ab0ff', d);
    }
    for (const s of sim.shots) L(s.x, s.y - s.z * 0.6, 5, '#ffe0a0', d);
    for (let i = 0; i < fx.n; i += 2) {
      const k = fx.k[i];
      if (k === K.FIRE) L(fx.x[i], fx.y[i] - fx.z[i] * 0.6, 5, '#d06020', d * 0.5);
    }
    if (night > 0.5 && this.cars) {
      for (const c of this.cars) if (!c.hide && c.x !== undefined) L(c.x + c.hx * 3, c.y + c.hy * 3, 3, '#c8b070', night * 0.5);
    }
    for (const b of fx.burns) L(b.x, b.y, 10, '#e07028', d * 0.8);
    for (const b of fx.balls) L(b.x, b.y, b.r * 3, '#ffa040', d * (1 - b.t / b.dur));
    lx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'multiply';
    if (this.det) ctx.imageSmoothingEnabled = true;
    ctx.drawImage(lc, this.ox, this.oy, map.W * S, map.H * S);
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = 'lighter';
    // Видимі промені в повітрі.
    for (const [b, a, len] of beams) {
      ctx.globalAlpha = night * 0.13;
      ctx.drawImage(beam(len, a, '#fff0c8'), Math.round(this.ox + (b.x - len) * S), Math.round(this.oy + (b.y - len) * S), (len * 2 + 1) * S, (len * 2 + 1) * S);
    }
    // Вікна (гаснуть, якщо місто побите або бракує енергії).
    for (const c of sim.cities) {
      if (!this.inView(c.x, c.y, c.r + 4)) continue;
      const pw = (c.integ / 100) * (0.15 + 0.85 * pfOf(c));
      c.lights.forEach(([x, y], k) => {
        const h = hash2(x, y, 5);
        if (h > pw * 0.9 + 0.08) return;
        const fl = hash2(k, Math.floor(t * 0.5 + h * 10), 3) < 0.04 ? 0.3 : 1;
        ctx.globalAlpha = night * 0.85 * fl;
        if (this.det) this.px(x + 0.25 + (h > 0.5 ? 0.25 : 0), y + 0.5, h < 0.3 ? '#ffe9a8' : h < 0.6 ? '#ffd37a' : '#ffbb66', 0.5, 0.25);
        else this.px(x, y, h < 0.3 ? '#ffe9a8' : h < 0.6 ? '#ffd37a' : '#ffbb66');
      });
    }
    ctx.globalAlpha = Math.min(1, d * 1.1);
    this.drawParticles(true);
    for (const b of fx.balls) {
      const k = b.t / b.dur;
      this.sp(fireball(b.r * (k < 0.25 ? 0.6 + k * 1.6 : 1 - (k - 0.25) * 0.5), k), b.x, b.y, d * 0.6);
    }
    for (const b of sim.blds) {
      if (!this.vis(b) || !b.done) continue;
      if (Math.floor(t * 1.5 + b.id) % 2) this.px(b.x + 3.5, b.y - 4.5, b.side === 0 ? '#60b0ff' : '#ff4040');
    }
    for (const u of sim.air) {
      if (!this.airVisible(u)) continue;
      const sy = u.y - u.z * 0.6;
      if (Math.floor(t * 3 + u.id) % 2) this.px(u.x - 0.5, sy - 0.5, u.side === 0 ? '#70c0ff' : '#ff5050');
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  drawOverlays(view, t) {
    const { sim, fx } = this;
    const sel = view.sel;
    const blink = Math.floor(t * 3) % 2;
    // Активні здібності.
    const S0 = sim.sides[0];
    if (S0.shelterT > sim.time) {
      const k = Math.sin(t * 6) * 0.5 + 0.5;
      for (const c of sim.cities) if (c.owner === 0 && this.inView(c.x, c.y, c.r + 8)) this.sp(ring(c.r + 3, '#7cc8ff', true), c.x, c.y, 0.5 + k * 0.4);
    }
    for (const s of S0.sats) {
      this.sp(ring(s.r, '#9cffc4', true), s.x, s.y, 0.55);
      const left = s.until - sim.time;
      if (left < 3 && blink) this.sp(ring(s.r, '#ffffff', true), s.x, s.y, 0.4);
    }
    for (const s of fx.scans) {
      const a = (s.t / s.dur) * Math.PI * 4;
      this.line(s.x, s.y, s.x + Math.cos(a) * s.r, s.y + Math.sin(a) * s.r, 'rgba(160,255,200,0.7)');
    }
    if (sel && !sel.obj.dead) {
      const o = sel.obj;
      const r = sel.kind === 'city' ? o.r + 3 : 7;
      const col = '#ffffff';
      const k = 2;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const cx = o.x + sx * r, cy = o.y + sy * r;
        for (let i = 0; i <= k; i++) {
          this.px(cx - 0.5 - sx * i, cy - 0.5, col);
          this.px(cx - 0.5, cy - 0.5 - sy * i, col);
        }
      }
      if (sel.kind === 'bld' && o.dest) {
        this.line(o.x, o.y, o.dest[0], o.dest[1], 'rgba(140,220,255,0.8)', 2);
        this.sp(ring(2 + (blink ? 1 : 0), '#8cdcff'), o.dest[0], o.dest[1]);
      }
    }
    if (view.ghost) {
      const g = view.ghost;
      const ty = g.type === 'mfg' ? 'truck' : g.type;
      this.sp(spr(ty, 0), g.x, g.y, 0.75);
      if (!g.ok) this.sp(whiteOf(ty, 0), g.x, g.y, blink ? 0.45 : 0.25);
    }
    if (view.satGhost) {
      const g = view.satGhost;
      this.sp(disc(70, 'rgba(150,255,190,0.08)'), g.x, g.y);
      this.sp(ring(70, '#9cffc4', true), g.x, g.y, 0.9);
    }
    if (view.moveHint) {
      const m = view.moveHint;
      this.sp(ring(3, m.ok ? '#8dff9c' : '#ff6b6b'), m.x, m.y);
    }
    if (view.target) {
      const tg = view.target;
      for (const r of tg.routes || []) {
        let px = r.from[0], py = r.from[1];
        for (const [x, y] of r.pts) {
          this.line(px, py, x, y, 'rgba(255,220,90,0.85)', 2);
          px = x; py = y;
        }
      }
      const rr = 4 + (blink ? 1 : 0);
      this.sp(ring(rr, '#ffd24a'), tg.x, tg.y);
      this.px(tg.x - 0.5, tg.y - rr - 2.5, '#ffd24a', 1, 2);
      this.px(tg.x - 0.5, tg.y + rr + 0.5, '#ffd24a', 1, 2);
      this.px(tg.x - rr - 2.5, tg.y - 0.5, '#ffd24a', 2, 1);
      this.px(tg.x + rr + 0.5, tg.y - 0.5, '#ffd24a', 2, 1);
    }
    // Маршрути наших колон.
    for (const v of sim.conv) {
      if (v.side !== 0) continue;
      const c = sim.cities[v.to];
      const p = v.pos[0];
      if (p) this.line(p[0], p[1], c.x, c.y, 'rgba(140,200,255,0.6)', 2);
    }
    // Відома ціль масованого удару.
    if (view.massMark && view.massMark.until > sim.time) {
      const m = view.massMark;
      this.sp(ring(10 + (blink ? 2 : 0), '#ff4040', true), m.x, m.y, 0.9);
    }
  }

  drawLabels(view, t) {
    const { ctx, sim, fx } = this;
    const dpr = this.dpr;
    const small = this.cam.z < 2;
    const fs = Math.round((small ? 10 : 11.5) * dpr);
    ctx.font = `600 ${fs}px "Pixelify Sans", "Press Start 2P", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    for (const c of sim.cities) {
      if (!this.inView(c.x, c.y, 40)) continue;
      const [sx, sy0] = this.toScreen(c.x + 0.5, c.y - c.r - 2);
      const sx2 = Math.round(sx * dpr), sy = Math.round(sy0 * dpr);
      const dark = c.owner < 2 && sim.pf(c.owner) < 0.6 && sim.night();
      const name = (c.cap ? '★ ' : '') + c.name;
      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = 'rgba(8,10,14,0.85)';
      ctx.strokeText(name, sx2, sy);
      ctx.fillStyle = SIDES[c.owner].light;
      ctx.fillText(name, sx2, sy);
      if (dark && c.owner === 0 && Math.floor(t * 1.5) % 2) {
        ctx.fillStyle = '#ffd24a';
        ctx.fillText('⚡', sx2 - Math.round(ctx.measureText(name).width / 2 + 8 * dpr), sy);
      }
      const sel = view.sel && view.sel.obj === c;
      if (c.integ < 99.5 || sel || this.cam.z > 3.2) {
        const bw = Math.round(30 * dpr), bh = Math.max(2, Math.round(3 * dpr));
        const bx = sx2 - (bw >> 1), by = sy + Math.round(2 * dpr);
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(bx - dpr, by - dpr, bw + 2 * dpr, bh + 2 * dpr);
        const f = c.integ / 100;
        ctx.fillStyle = f > 0.6 ? '#5fe06a' : f > 0.35 ? '#f2c53a' : '#ff5050';
        ctx.fillRect(bx, by, Math.round(bw * f), bh);
        if (c.owner === 1) { ctx.fillStyle = '#ffffff'; ctx.fillRect(bx + Math.round(bw * 0.55), by - dpr, Math.max(1, dpr), bh + 2 * dpr); }
      }
      const inc = sim.conv.find((v) => v.to === c.id);
      if (inc && Math.floor(t * 2) % 2) {
        ctx.fillStyle = inc.side === 0 ? '#9fd0ff' : '#ff8080';
        ctx.fillText('⚑', sx2 + Math.round((ctx.measureText(name).width / 2) + 8 * dpr), sy);
      }
    }
    // Спливні написи (премії, звання).
    ctx.font = `700 ${Math.round(11 * dpr)}px "Pixelify Sans", monospace`;
    for (const tx of fx.texts) {
      const k = tx.t / tx.dur;
      const [sx, sy] = this.toScreen(tx.x, tx.y - k * 6);
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = 'rgba(8,10,14,0.85)';
      ctx.strokeText(tx.text, Math.round(sx * dpr), Math.round(sy * dpr));
      ctx.fillStyle = tx.color;
      ctx.fillText(tx.text, Math.round(sx * dpr), Math.round(sy * dpr));
    }
    ctx.globalAlpha = 1;
  }

  drawThreats(view, t) {
    const { ctx, sim } = this;
    const dpr = this.dpr;
    const top = this.inset.top + 8, bot = this.ch - this.inset.bottom - 8, left = 10, right = this.cw - 10;
    const cx = this.cw / 2, cy = (top + bot) / 2;
    const groups = new Map();
    for (const u of sim.air) {
      if (u.side === 0 || !u.seen[0] || u.kind === 'intr') continue;
      const [x, y] = this.toScreen(u.x, u.y - u.z * 0.6);
      if (x > left && x < right && y > top && y < bot) continue;
      const a = Math.atan2(y - cy, x - cx);
      const key = Math.round((a / (Math.PI * 2)) * 12);
      const g = groups.get(key) || { a: 0, n: 0 };
      g.a += a; g.n++;
      groups.set(key, g);
    }
    if (!groups.size) return;
    ctx.font = `700 ${Math.round(10 * dpr)}px "Pixelify Sans", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pulse = 0.7 + Math.sin(t * 8) * 0.3;
    for (const g of groups.values()) {
      const a = g.a / g.n;
      const ca = Math.cos(a), sa = Math.sin(a);
      const kx = ca > 0 ? (right - cx) / ca : (left - cx) / ca;
      const ky = sa > 0 ? (bot - cy) / sa : (top - cy) / sa;
      const k = Math.min(Math.abs(kx), Math.abs(ky)) - 12;
      const x = (cx + ca * k) * dpr, y = (cy + sa * k) * dpr;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#ff3b3b';
      const s = 7 * dpr;
      ctx.beginPath();
      ctx.moveTo(s * 1.4, 0); ctx.lineTo(-s * 0.6, -s); ctx.lineTo(-s * 0.6, s); ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.lineWidth = 3 * dpr;
      const tx = x - ca * 16 * dpr, ty = y - sa * 16 * dpr;
      ctx.strokeText(String(g.n), tx, ty);
      ctx.fillText(String(g.n), tx, ty);
    }
  }

  // Мінікарта.
  drawMini(mc) {
    const { map, sim } = this;
    if (!map) return;
    const mx = mc.getContext('2d');
    const w = mc.width, h = mc.height;
    if (!this.miniBase || this.miniVer !== sim.terVer || this.frame % 120 === 0) {
      const b = this.miniBase || document.createElement('canvas');
      b.width = w; b.height = h;
      const bx = b.getContext('2d');
      bx.imageSmoothingEnabled = true;
      bx.drawImage(map.canvas, 0, 0, w, h);
      bx.globalAlpha = 0.55;
      bx.drawImage(sim.ter.canvas, 0, 0, w, h);
      bx.globalAlpha = 1;
      this.miniBase = b;
      this.miniVer = sim.terVer;
    }
    mx.imageSmoothingEnabled = false;
    mx.drawImage(this.miniBase, 0, 0);
    const kx = w / map.W, ky = h / map.H;
    const dot = (x, y, c, s = 2) => { mx.fillStyle = c; mx.fillRect(Math.round(x * kx - s / 2), Math.round(y * ky - s / 2), s, s); };
    for (const c of sim.cities) {
      mx.fillStyle = 'rgba(0,0,0,0.7)';
      mx.fillRect(Math.round(c.x * kx) - 3, Math.round(c.y * ky) - 3, 6, 6);
      dot(c.x, c.y, SIDES[c.owner].a, c.cap ? 5 : 4);
    }
    for (const b of sim.blds) {
      if (b.side === 0) dot(b.x, b.y, b.type === 'power' ? '#ffd24a' : '#cfe6ff', 2);
      else if (sim.sides[0].known.has(b.id)) dot(b.x, b.y, '#ff9090', 2);
    }
    for (const s of sim.sides[0].sats) {
      mx.strokeStyle = 'rgba(160,255,200,0.8)';
      mx.beginPath(); mx.arc(s.x * kx, s.y * ky, s.r * kx, 0, Math.PI * 2); mx.stroke();
    }
    const blink = Math.floor(performance.now() / 250) % 2;
    for (const u of sim.air) {
      if (u.side === 0) dot(u.x, u.y, '#8fd0ff', 2);
      else if (u.seen[0] && blink) dot(u.x, u.y, '#ff3030', 3);
    }
    for (const v of sim.conv) {
      if (v.side === 0 || v.seen[0]) { const p = v.pos[0]; dot(p[0], p[1], v.side === 0 ? '#ffffff' : '#ff6060', 3); }
    }
    const [ax, ay] = this.toWorld(0, this.inset.top);
    const [bx2, by2] = this.toWorld(this.cw, this.ch - this.inset.bottom);
    mx.strokeStyle = '#ffffff';
    mx.lineWidth = 1;
    mx.strokeRect(Math.round(ax * kx) + 0.5, Math.round(ay * ky) + 0.5, Math.round((bx2 - ax) * kx), Math.round((by2 - ay) * ky));
  }
}

function fxChance(fx, p) { return fx.rnd() < p; }

export { SIDE_RGB };
