// Рендер: піксельна карта, об'єкти, частинки, нічне освітлення, підписи.
import { BLD, AIR, SIDES } from './data.js';
import { clamp, hash2, mix, hex } from './util.js';
import { spr, sprRot, shadowRot, ring, disc, light, whiteOf, fireball, SAM_SLOTS } from './sprites.js';
import { K, EMISSIVE } from './fx.js';

const NIGHT = [86, 98, 152], DUSK = [255, 180, 136], WHITE = [255, 255, 255];
const SIDE_RGB = SIDES.map((s) => hex(s.a));

export class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.cam = { x: 144, y: 400, z: 2.5 };
    this.lc = document.createElement('canvas');
    this.lx = this.lc.getContext('2d');
    this.inset = { top: 60, bottom: 120, left: 0, right: 0 };
    this.frame = 0;
    this.resize();
  }

  setWorld(map, sim, fx) {
    this.map = map; this.sim = sim; this.fx = fx;
    this.lc.width = map.W; this.lc.height = map.H;
    this.miniBase = null;
    this.miniVer = -1;
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cw = window.innerWidth; this.ch = window.innerHeight;
    this.cv.width = Math.round(this.cw * this.dpr);
    this.cv.height = Math.round(this.ch * this.dpr);
    this.cv.style.width = this.cw + 'px';
    this.cv.style.height = this.ch + 'px';
    if (this.map) this.clampCam();
  }

  get S() { return Math.max(1, Math.round(this.cam.z * this.dpr)); }
  minZoom() {
    if (!this.map) return 1;
    const h = this.ch - this.inset.top - this.inset.bottom;
    return Math.max(0.5, Math.min(this.cw / this.map.W, h / this.map.H) * 0.95);
  }
  maxZoom() { return 9; }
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
    const S = this.S;
    const X = Math.round(this.ox + (x - c.width / 2) * S), Y = Math.round(this.oy + (y - c.height / 2) * S);
    if (X > this.cv.width || Y > this.cv.height || X + c.width * S < 0 || Y + c.height * S < 0) return;
    if (alpha !== undefined) this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(c, X, Y, c.width * S, c.height * S);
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
  inView(x, y, m = 20) { return x > this.vx0 - m && x < this.vx1 + m && y > this.vy0 - m && y < this.vy1 + m; }

  ambient() {
    const dl = this.sim.daylight();
    const d = 1 - dl;
    if (d <= 0.01) return null;
    const c = d < 0.5 ? mix(WHITE, DUSK, d * 2) : mix(DUSK, NIGHT, (d - 0.5) * 2);
    return { d, c };
  }

  draw(view, t) {
    const { ctx, map, sim, fx } = this;
    if (!map) return;
    this.frame++;
    const S = this.S;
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
    this.drawWater(t);
    ctx.drawImage(sim.ter.canvas, this.ox, this.oy, map.W * S, map.H * S);

    const amb = this.ambient();
    this.drawRanges(view);
    this.drawBuildings(view, t);
    this.drawConvoys(t);
    this.drawCityFires();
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
    if (amb) this.drawNight(amb, t);
    this.drawOverlays(view, t);
    this.drawLabels(view, t);
    this.drawThreats(view, t);
  }

  drawWater(t) {
    const { map } = this;
    const S = this.S;
    const ctx = this.ctx;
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
      for (const b of sim.blds) if (b.side === 0 && (b.type === 'aa' || b.type === 'sam' || b.type === 'ew')) show(b, false);
    }
    if (sel && sel.kind === 'bld' && !sel.obj.dead) show(sel.obj, true);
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
      const vis = b.side === 0 || b.seen[0] || sim.opts.reveal;
      if (!vis) continue;
      if (!b.done) {
        this.sp(spr('site', b.side), b.x, b.y);
        const h = Math.ceil(b.prog * 7);
        this.sp(spr(b.type, b.side), b.x, b.y, 0.25 + b.prog * 0.4);
        this.px(b.x - 4, b.y + 5, 'rgba(0,0,0,0.6)', 9, 1);
        this.px(b.x - 4, b.y + 5, '#f2c53a', Math.max(1, b.prog * 9), 1);
        if (this.frame % 20 < 10) this.px(b.x - 3 + (h % 7), b.y - 3, '#ffd860');
        continue;
      }
      const hurt = sim.time - b.hitT < 0.12 && sim.time >= b.hitT;
      this.sp(hurt ? whiteOf(b.type, b.side) : spr(b.type, b.side), b.x, b.y);
      this.drawBldParts(b, t);
      if (b.lvl > 1) { this.px(b.x + 3, b.y - 5, '#ffd040'); this.px(b.x + 4, b.y - 5, '#ffd040'); }
      const sel = view.sel && view.sel.obj === b;
      if (b.hp < b.maxHp || sel) {
        const w = 9;
        this.px(b.x - 4.5, b.y - 6.5, 'rgba(0,0,0,0.7)', w, 1);
        const f = b.hp / b.maxHp;
        this.px(b.x - 4.5, b.y - 6.5, f > 0.6 ? '#5fe06a' : f > 0.3 ? '#f2c53a' : '#ff5050', Math.max(0.5, w * f), 1);
      }
      if (b.hp < b.maxHp * 0.5 && fxChance(this.fx, 0.25)) this.fx.add(K.DSMOKE, b.x + (this.fx.rnd() - 0.5) * 4, b.y, 2, 0, 0, 3, 2.5, 1);
      if (b.type === 'factory' && fxChance(this.fx, 0.2)) this.fx.add(K.SMOKE, b.x + 4, b.y - 5, 3, 0, 0, 2, 2.5, 1);
    }
  }

  drawBldParts(b, t) {
    const { sim } = this;
    if (b.type === 'aa') {
      const c = Math.cos(b.aim), s = Math.sin(b.aim);
      for (let k = 1; k <= 3; k++) this.px(Math.round(b.x + c * k) - 0.5, Math.round(b.y + s * k) - 0.5, k === 3 ? '#17191c' : '#3b4148');
      if (sim.time - b.fireT < 0.08) this.px(Math.round(b.x + c * 4) - 0.5, Math.round(b.y + s * 4) - 0.5, '#ffe080');
    } else if (b.type === 'sam') {
      const max = sim.maxAmmo(b);
      for (let k = 0; k < max; k++) {
        const [sx, sy] = SAM_SLOTS[k];
        const X = b.x - 5.5 + sx, Y = b.y - 5.5 + sy;
        if (k < b.ammo) { this.px(X, Y, '#ffffff'); this.px(X, Y + 1, '#c9ccce'); } else this.px(X, Y, '#2a2d30');
      }
    } else if (b.type === 'radar') {
      const c = Math.cos(b.aim), s = Math.sin(b.aim);
      for (let k = -3; k <= 3; k++) this.px(Math.round(b.x + c * k) - 0.5, Math.round(b.y - 0.5 + s * k) - 0.5, Math.abs(k) === 3 ? '#eef1f2' : '#98a0a6');
    } else if (b.type === 'ew') {
      const p = (b.pulse * 0.8) % 1;
      this.sp(ring(3 + p * (sim.range(b) - 3), 'rgba(120,200,255,0.7)', true), b.x, b.y - 3, (1 - p) * 0.6);
      if (Math.floor(t * 2) % 2) this.px(b.x - 0.5, b.y - 4.5, '#ff4030');
    } else if (b.type === 'silo') {
      if (b.queue.length && Math.floor(t * 3) % 2) this.px(b.x - 0.5, b.y - 5.5, '#ff4030');
    } else if (b.type === 'base') {
      if (b.queue.length) this.px(b.x - 0.5, b.y - 0.5, Math.floor(t * 4) % 2 ? '#ffd040' : '#ff4030');
    }
  }

  drawCityFires() {
    const { fx } = this;
    for (const c of this.sim.cities) {
      if (!c.fires || !this.inView(c.x, c.y, 30)) continue;
      if (!c.burnt || c.burntN !== c.houses.length + (c.fires | 0)) { c.burnt = c.houses.filter((h) => h.burnt); c.burntN = c.houses.length + (c.fires | 0); }
      if (!c.burnt.length) continue;
      const p = c.fires * 0.08;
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
        this.sp(sprRot('truck', v.side, v.ang[k]), p[0], p[1]);
        if (fxChance(this.fx, 0.18)) this.fx.add(K.DUST, p[0] - Math.cos(v.ang[k]) * 2, p[1] - Math.sin(v.ang[k]) * 2, 0, 0, 0, 0, 0.9, 1);
      });
    }
  }

  airVisible(u) { return u.side === 0 || u.seen[0] || this.sim.opts.reveal; }

  drawAirShadows() {
    for (const u of this.sim.air) {
      if (!this.airVisible(u) || !this.inView(u.x, u.y) || u.z < 1) continue;
      const name = u.kind === 'ball' ? 'ball' : u.kind;
      this.sp(shadowRot(name, u.side, u.ang), u.x + u.z * 0.35, u.y + u.z * 0.25);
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
      } else if (u.jam > 0 && fxChance(fx, 0.6)) {
        fx.add(K.DSMOKE, u.x, u.y, u.z, 0, 0, 0, 1, 1);
        if (fxChance(fx, 0.3)) fx.add(K.JAM, u.x, u.y, u.z, (fx.rnd() - 0.5) * 8, (fx.rnd() - 0.5) * 8, 2, 0.3, 1);
      }
      if (!this.inView(u.x, sy)) continue;
      const name = u.kind;
      this.sp(sprRot(name, u.side, u.ang), u.x, sy);
      if (u.kind === 'kam' && Math.floor(t * 4 + u.id) % 3 === 0) this.px(u.x - Math.cos(u.ang) * 3 - 0.5, sy - Math.sin(u.ang) * 3 - 0.5, u.side === 0 ? '#9fd0ff' : '#ff6060');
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
      const s = fx.size(i);
      ctx.fillStyle = fx.color(i);
      if (k === K.BULLET) {
        const vx = fx.vx[i], vy = fx.vy[i], L = Math.hypot(vx, vy) || 1;
        ctx.fillRect(Math.round(this.ox + x * S), Math.round(this.oy + y * S), S, S);
        ctx.fillRect(Math.round(this.ox + (x - (vx / L) * 1.2) * S), Math.round(this.oy + (y - (vy / L) * 1.2) * S), S, S);
        continue;
      }
      ctx.fillRect(Math.round(this.ox + (x - s / 2) * S), Math.round(this.oy + (y - s / 2) * S), s * S, s * S);
    }
  }

  drawNight(amb, t) {
    const { lx, lc, map, sim, fx, ctx } = this;
    const S = this.S;
    const d = amb.d;
    lx.globalCompositeOperation = 'source-over';
    lx.fillStyle = `rgb(${amb.c[0] | 0},${amb.c[1] | 0},${amb.c[2] | 0})`;
    lx.fillRect(0, 0, map.W, map.H);
    lx.globalCompositeOperation = 'lighter';
    const L = (x, y, r, col, a) => {
      if (!this.inView(x, y, r + 2)) return;
      const c = light(r, col);
      lx.globalAlpha = a;
      lx.drawImage(c, Math.round(x - r), Math.round(y - r));
    };
    for (const c of sim.cities) {
      const pw = c.integ / 100;
      L(c.x, c.y, c.r + 7, '#a8803c', d * (0.35 + pw * 0.5));
    }
    for (const b of sim.blds) {
      if (b.side !== 0 && !b.seen[0] && !sim.opts.reveal) continue;
      L(b.x, b.y, 7, '#8a8a70', d * 0.6);
      if (sim.time - b.fireT < 0.15) L(b.x, b.y, 12, '#ffc070', d);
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
    for (const b of fx.burns) L(b.x, b.y, 10, '#e07028', d * 0.8);
    for (const b of fx.balls) L(b.x, b.y, b.r * 3, '#ffa040', d * (1 - b.t / b.dur));
    lx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(lc, this.ox, this.oy, map.W * S, map.H * S);
    ctx.globalCompositeOperation = 'lighter';
    // Вікна (частина гасне, якщо місто побите).
    for (const c of sim.cities) {
      if (!this.inView(c.x, c.y, c.r + 4)) continue;
      const pw = c.integ / 100;
      c.lights.forEach(([x, y], k) => {
        const h = hash2(x, y, 5);
        if (h > pw * 0.9 + 0.08) return;
        const fl = hash2(k, Math.floor(t * 0.5 + h * 10), 3) < 0.04 ? 0.3 : 1;
        ctx.globalAlpha = d * 0.85 * fl;
        this.px(x, y, h < 0.3 ? '#ffe9a8' : h < 0.6 ? '#ffd37a' : '#ffbb66');
      });
    }
    ctx.globalAlpha = Math.min(1, d * 1.1);
    this.drawParticles(true);
    for (const b of fx.balls) {
      const k = b.t / b.dur;
      this.sp(fireball(b.r * (k < 0.25 ? 0.6 + k * 1.6 : 1 - (k - 0.25) * 0.5), k), b.x, b.y, d * 0.6);
    }
    for (const b of sim.blds) {
      if (b.side !== 0 && !b.seen[0] && !sim.opts.reveal) continue;
      if (!b.done) continue;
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
    const { sim } = this;
    const sel = view.sel;
    const blink = Math.floor(t * 3) % 2;
    if (sel && !sel.obj.dead) {
      const o = sel.obj;
      const r = sel.kind === 'city' ? o.r + 3 : 6;
      const col = '#ffffff';
      const k = 2;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const cx = o.x + sx * r, cy = o.y + sy * r;
        for (let i = 0; i <= k; i++) {
          this.px(cx - 0.5 - sx * i, cy - 0.5, col);
          this.px(cx - 0.5, cy - 0.5 - sy * i, col);
        }
      }
    }
    if (view.ghost) {
      const g = view.ghost;
      this.sp(spr(g.type, 0), g.x, g.y, 0.75);
      if (!g.ok) this.sp(whiteOf(g.type, 0), g.x, g.y, blink ? 0.45 : 0.25);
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
  }

  drawLabels(view, t) {
    const { ctx, sim } = this;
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
      const name = (c.cap ? '★ ' : '') + c.name;
      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = 'rgba(8,10,14,0.85)';
      ctx.strokeText(name, sx2, sy);
      ctx.fillStyle = SIDES[c.owner].light;
      ctx.fillText(name, sx2, sy);
      const sel = view.sel && view.sel.obj === c;
      if (c.integ < 99.5 || sel || this.cam.z > 3.2) {
        const bw = Math.round(30 * dpr), bh = Math.max(2, Math.round(3 * dpr));
        const bx = sx2 - (bw >> 1), by = sy + Math.round(2 * dpr);
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(bx - dpr, by - dpr, bw + 2 * dpr, bh + 2 * dpr);
        const f = c.integ / 100;
        ctx.fillStyle = f > 0.6 ? '#5fe06a' : f > 0.35 ? '#f2c53a' : '#ff5050';
        ctx.fillRect(bx, by, Math.round(bw * f), bh);
        if (c.owner !== 2) {
          const thr = 55 / 100;
          if (c.owner === 1) { ctx.fillStyle = '#ffffff'; ctx.fillRect(bx + Math.round(bw * thr), by - dpr, Math.max(1, dpr), bh + 2 * dpr); }
        }
      }
      const inc = sim.conv.find((v) => v.to === c.id);
      if (inc && Math.floor(t * 2) % 2) {
        ctx.fillStyle = inc.side === 0 ? '#9fd0ff' : '#ff8080';
        ctx.fillText('⚑', sx2 + Math.round((ctx.measureText(name).width / 2) + 8 * dpr), sy);
      }
    }
  }

  drawThreats(view, t) {
    const { ctx, sim } = this;
    const dpr = this.dpr;
    const top = this.inset.top + 8, bot = this.ch - this.inset.bottom - 8, left = 10, right = this.cw - 10;
    const cx = this.cw / 2, cy = (top + bot) / 2;
    const groups = new Map();
    for (const u of sim.air) {
      if (u.side === 0 || !u.seen[0]) continue;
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
      if (b.side === 0) dot(b.x, b.y, '#cfe6ff', 2);
      else if (sim.sides[0].known.has(b.id)) dot(b.x, b.y, '#ff9090', 2);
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
