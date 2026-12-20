// Симуляція бою: економіка, будівлі, дрони й ракети, ППО, колони, захоплення міст.
import { BLD, AIR, HIT_AA, HIT_SAM, JAM, CONVOY, CITY_INCOME, UPG } from './data.js';
import { dist, clamp, segCircleLen, rng, angTo } from './util.js';
import { territory, stampCrater, burnHouse, stampRuin } from './map.js';

let NID = 1;
const PRIO = { ball: 4, cruise: 3, kam: 2, scout: 1.6, fpv: 1.2 };
const ALT = { kam: 6, scout: 9, fpv: 3, cruise: 3, ball: 0 };

export class Sim {
  constructor(map, mission, opts = {}) {
    this.map = map;
    this.m = mission;
    this.R = rng((mission.map.seed || 1) * 7 + 3);
    this.time = 0;
    this.dayLen = 200;
    this.day0 = mission.day ?? 0.25;
    this.cities = map.cities;
    for (const c of this.cities) {
      c.owner = c.side;
      c.integ = 100;
      c.lastHit = -99;
      c.msgT = -99;
      c.fires = 0;
    }
    this.sides = [0, 1].map((s) => ({
      money: mission.money ? mission.money[s] : 600,
      income: 0,
      mult: 1,
      known: new Map(),
      stats: { shot: 0, lost: 0, launched: 0, kills: 0, bLost: 0, captured: 0, citiesLost: 0, spent: 0 },
    }));
    this.blds = [];
    this.air = [];
    this.conv = [];
    this.shots = [];
    this.events = [];
    this.fx = [];
    this.waveI = 0;
    this.visT = 0;
    this.alertT = -99;
    this.over = null;
    this.opts = opts;
    this.ter = territory(map, this.cities);
    this.terVer = 1;
    const enemyCap = this.capital(1), playerCap = this.capital(0);
    for (const s of mission.start || []) {
      const list = this.citiesOf(s.side, true);
      const c = list[s.c] || list[0];
      if (!c) continue;
      const foe = s.side === 0 ? enemyCap : playerCap;
      const ad = s.t === 'aa' || s.t === 'sam' || s.t === 'ew' || s.t === 'radar';
      const dx = foe ? foe.x - c.x : 0, dy = foe ? foe.y - c.y : (s.side === 0 ? -1 : 1);
      const L = Math.hypot(dx, dy) || 1;
      const dir = s.t === 'depot' ? null : ad ? [dx / L, dy / L] : [-dx / L, -dy / L];
      const p = this.findSpot(s.side, s.t, c, dir, s.t === 'depot' ? c.r + 5 : c.r + 4, s.t === 'depot' ? c.r + 14 : c.r + 18, true);
      if (p) this.addBld(s.side, s.t, p[0], p[1], true);
    }
  }

  // ——— Довідкові ———
  citiesOf(side, initial) { return this.cities.filter((c) => (initial ? c.side : c.owner) === side); }
  capital(side) { return this.cities.find((c) => c.cap && c.side === side); }
  phase() { return (this.time / this.dayLen + this.day0) % 1; }
  daylight() {
    const p = this.phase();
    if (p < 0.5) return 1;
    if (p < 0.62) return 1 - (p - 0.5) / 0.12;
    if (p < 0.88) return 0;
    return (p - 0.88) / 0.12;
  }
  night() { return this.daylight() < 0.4; }
  range(b) { return (BLD[b.type].range || 0) * (b.lvl > 1 ? UPG.range : 1); }
  det(b) { return (BLD[b.type].det || 0) * (b.lvl > 1 ? UPG.det : 1); }
  maxAmmo(b) { return (BLD.sam.ammo || 4) + (b.lvl > 1 ? UPG.ammo : 0); }
  upgCost(b) { return Math.round(BLD[b.type].cost * UPG.cost); }
  repairCost(b) { return Math.ceil(((b.maxHp - b.hp) / b.maxHp) * BLD[b.type].cost * 0.4); }
  sellValue(b) { return Math.round((BLD[b.type].cost + (b.lvl > 1 ? this.upgCost(b) : 0)) * 0.5); }
  ownerAt(x, y) {
    const { W, H } = this.map;
    x = clamp(Math.floor(x), 0, W - 1); y = clamp(Math.floor(y), 0, H - 1);
    return this.ter.own[y * W + x];
  }
  emit(e) { this.events.push(e); }
  sfx(e) { this.fx.push(e); }

  sees(side, x, y, low) {
    const night = this.night();
    for (const c of this.cities) {
      if (c.owner !== side) continue;
      let r = 22 + c.lvl * 5;
      if (night) r *= 0.75;
      if (low) r *= 0.5;
      const dx = x - c.x, dy = y - c.y;
      if (dx * dx + dy * dy < r * r) return true;
    }
    for (const b of this.blds) {
      if (b.side !== side || !b.done) continue;
      let r = this.det(b);
      if (b.type === 'radar') { if (low) r *= 0.8; } else { if (night) r *= 0.8; if (low) r *= 0.5; }
      const dx = x - b.x, dy = y - b.y;
      if (dx * dx + dy * dy < r * r) return true;
    }
    for (const u of this.air) {
      if (u.side !== side || u.dead) continue;
      let r = u.kind === 'scout' ? AIR.scout.det : 8;
      if (low) r *= 0.6;
      const dx = x - u.x, dy = y - u.y;
      if (dx * dx + dy * dy < r * r) return true;
    }
    for (const v of this.conv) {
      if (v.side !== side) continue;
      const p = v.pos[0];
      if (!p) continue;
      const dx = x - p[0], dy = y - p[1];
      if (dx * dx + dy * dy < 196) return true;
    }
    return false;
  }

  // ——— Будівлі ———
  canPlace(side, type, x, y) {
    const { W, H, buildable } = this.map;
    x = Math.round(x); y = Math.round(y);
    if (x < 5 || y < 5 || x >= W - 5 || y >= H - 5) return { ok: false, why: 'Занадто близько до краю' };
    for (let yy = y - 3; yy <= y + 3; yy++) {
      for (let xx = x - 3; xx <= x + 3; xx++) {
        if (!buildable[yy * W + xx]) return { ok: false, why: 'Тут не можна будувати' };
      }
    }
    if (this.ter.own[y * W + x] !== side) return { ok: false, why: 'Лише на своїй території' };
    for (const b of this.blds) if (Math.abs(b.x - x) < 9 && Math.abs(b.y - y) < 9) return { ok: false, why: 'Занадто близько до іншого об’єкта' };
    return { ok: true };
  }

  findSpot(side, type, city, dir, dmin, dmax, ignoreMoney) {
    let best = null, bs = -1e9;
    const da = dir ? Math.atan2(dir[1], dir[0]) : 0;
    for (let k = 0; k < 90; k++) {
      const a = dir ? da + (this.R() - 0.5) * 2.4 : this.R() * Math.PI * 2;
      const d = dmin + this.R() * (dmax - dmin);
      const x = Math.round(city.x + Math.cos(a) * d), y = Math.round(city.y + Math.sin(a) * d);
      if (!this.canPlace(side, type, x, y).ok) continue;
      let s = this.R() * 2 - Math.abs(d - (dmin + dmax) / 2) * 0.08;
      if (dir) s += Math.cos(a - da) * 5;
      for (const b of this.blds) if (b.side === side && b.type === type && dist(b.x, b.y, x, y) < 40) s -= 4;
      if (s > bs) { bs = s; best = [x, y]; }
    }
    return best;
  }

  addBld(side, type, x, y, instant) {
    const D = BLD[type];
    const b = {
      id: NID++, side, type, x: Math.round(x), y: Math.round(y), lvl: 1, hp: D.hp, maxHp: D.hp,
      done: !!instant, prog: instant ? 1 : 0, cd: 0, cd2: 0, ammo: D.ammo || 0, reload: 0,
      aim: side === 0 ? -Math.PI / 2 : Math.PI / 2, mode: 'all', queue: [], seen: [side === 0, side === 1], hitT: -9, kills: 0, pulse: 0, fireT: -9,
    };
    this.blds.push(b);
    return b;
  }

  build(side, type, x, y) {
    const D = BLD[type];
    const S = this.sides[side];
    if (S.money < D.cost) return { ok: false, why: 'Бракує ресурсів' };
    const c = this.canPlace(side, type, x, y);
    if (!c.ok) return c;
    S.money -= D.cost;
    S.stats.spent += D.cost;
    const b = this.addBld(side, type, x, y, false);
    this.sfx({ k: 'build', x: b.x, y: b.y, side });
    return { ok: true, b };
  }

  upgrade(b) {
    const S = this.sides[b.side];
    const c = this.upgCost(b);
    if (b.lvl > 1 || !b.done) return { ok: false, why: 'Вже покращено' };
    if (S.money < c) return { ok: false, why: 'Бракує ресурсів' };
    S.money -= c;
    S.stats.spent += c;
    b.lvl = 2;
    const nh = Math.round(BLD[b.type].hp * UPG.hp);
    b.hp += nh - b.maxHp;
    b.maxHp = nh;
    this.sfx({ k: 'upgrade', x: b.x, y: b.y, side: b.side });
    return { ok: true };
  }

  repair(b) {
    const S = this.sides[b.side];
    const c = this.repairCost(b);
    if (b.hp >= b.maxHp) return { ok: false, why: 'Ціле' };
    if (S.money < c) return { ok: false, why: 'Бракує ресурсів' };
    S.money -= c;
    b.hp = b.maxHp;
    this.sfx({ k: 'upgrade', x: b.x, y: b.y, side: b.side });
    return { ok: true };
  }

  sell(b) {
    this.sides[b.side].money += this.sellValue(b);
    this.removeBld(b);
    this.sfx({ k: 'sell', x: b.x, y: b.y });
  }

  removeBld(b) {
    const i = this.blds.indexOf(b);
    if (i >= 0) this.blds.splice(i, 1);
    b.dead = true;
    for (const S of this.sides) S.known.delete(b.id);
  }

  damageBld(b, dmg, by) {
    if (b.dead) return;
    b.hp -= dmg;
    b.hitT = this.time;
    if (b.hp <= 0) {
      this.removeBld(b);
      stampRuin(this.map, b.x, b.y, b.id);
      this.sfx({ k: 'bigboom', x: b.x, y: b.y });
      if (by === 0 || by === 1) this.sides[by].stats.kills++;
      this.sides[b.side].stats.bLost++;
      this.emit({ t: 'bldDead', b, by });
    }
  }

  // ——— Удари ———
  threats(side) {
    const out = [];
    for (const [, k] of this.sides[side].known) {
      if (k.type === 'aa' || k.type === 'sam' || k.type === 'ew') out.push(k);
    }
    return out;
  }

  route(side, sx, sy, tx, ty, kind) {
    const th = this.threats(side).filter((t) => !(t.type === 'ew' && (kind === 'cruise' || kind === 'ball')));
    const W = this.map.W, H = this.map.H;
    const score = (pts) => {
      let L = 0, E = 0, px = sx, py = sy;
      for (const [x, y] of pts) {
        L += Math.hypot(x - px, y - py);
        for (const t of th) E += segCircleLen(px, py, x, y, t.x, t.y, t.r) * (t.type === 'sam' ? 3 : t.type === 'aa' ? 2.2 : 1.6);
        px = x; py = y;
      }
      return L + E * 2.2;
    };
    let best = [[tx, ty]], bs = score(best);
    if (!th.length) return best;
    const dx = tx - sx, dy = ty - sy, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    for (const f of [0.2, 0.4, 0.65]) {
      for (const sgn of [-1, 1]) {
        for (const t of [0.3, 0.55, 0.75]) {
          const wx = clamp(sx + dx * t + nx * len * f * sgn, 4, W - 4), wy = clamp(sy + dy * t + ny * len * f * sgn, 4, H - 4);
          const pts = [[wx, wy], [tx, ty]];
          const s = score(pts);
          if (s < bs) { bs = s; best = pts; }
        }
      }
    }
    return best;
  }

  launchers(side, kind) {
    const from = AIR[kind].from;
    return this.blds.filter((b) => b.side === side && b.done && b.type === from);
  }

  launch(side, kind, tx, ty, qty = 1, ref = null, free = false) {
    const A = AIR[kind];
    let L = this.launchers(side, kind);
    if (!L.length) return { n: 0, why: A.from === 'base' ? 'Потрібна Дронова база' : 'Потрібна Ракетна установка' };
    if (kind === 'fpv') {
      L = L.filter((b) => dist(b.x, b.y, tx, ty) <= A.range * (b.lvl > 1 ? 1.2 : 1));
      if (!L.length) return { n: 0, why: `Ціль далі ${A.range} від дронової бази` };
    }
    L.sort((a, b) => dist(a.x, a.y, tx, ty) + a.queue.length * 20 - dist(b.x, b.y, tx, ty) - b.queue.length * 20);
    const S = this.sides[side];
    let n = 0;
    for (let k = 0; k < qty; k++) {
      if (!free && S.money < A.cost) break;
      if (!free) { S.money -= A.cost; S.stats.spent += A.cost; }
      const spread = qty > 1 && kind !== 'fpv' ? 3 : 0;
      L[k % L.length].queue.push({ kind, tx: tx + (this.R() - 0.5) * spread, ty: ty + (this.R() - 0.5) * spread, ref });
      n++;
    }
    if (!n) return { n: 0, why: 'Бракує ресурсів' };
    S.stats.launched += n;
    return { n };
  }

  spawnAir(b, o) {
    const A = AIR[o.kind];
    const u = {
      id: NID++, side: b.side, kind: o.kind, x: b.x, y: b.y - 1, z: 0, ang: angTo(b.x, b.y, o.tx, o.ty), spd: A.speed,
      tx: o.tx, ty: o.ty, ref: o.ref, path: null, pi: 0, t: 0, dead: false, jam: 0, ewTried: new Set(), engaged: 0,
      seen: [b.side === 0, b.side === 1], home: [b.x, b.y], loiter: 0, alerted: false, trail: 0,
    };
    if (o.kind === 'ball') {
      u.sx = b.x; u.sy = b.y; u.len = Math.max(10, dist(b.x, b.y, o.tx, o.ty)); u.prog = 0;
    } else if (o.kind === 'fpv') {
      u.path = [[o.tx, o.ty]];
    } else {
      u.path = this.route(b.side, b.x, b.y, o.tx, o.ty, o.kind);
    }
    this.air.push(u);
    b.fireT = this.time;
    this.sfx({ k: A.from === 'silo' ? 'mlaunch' : 'dlaunch', x: b.x, y: b.y, kind: o.kind, side: b.side });
  }

  updAir(u, dt) {
    u.t += dt;
    const A = AIR[u.kind];
    if (u.jam > 0) {
      u.jam += dt;
      u.ang += dt * 5 * (u.id % 2 ? 1 : -1);
      u.x += Math.cos(u.ang) * u.spd * 0.6 * dt;
      u.y += Math.sin(u.ang) * u.spd * 0.6 * dt;
      u.z = Math.max(0, ALT[u.kind] * (1 - u.jam / 2.2));
      if (u.jam > 2.2) this.crash(u);
      return;
    }
    if (u.kind === 'ball') {
      u.prog += (u.spd * dt) / u.len;
      const p = Math.min(1, u.prog);
      u.x = u.sx + (u.tx - u.sx) * p;
      u.y = u.sy + (u.ty - u.sy) * p;
      u.z = Math.sin(p * Math.PI) * Math.min(70, u.len * 0.35);
      u.ang = angTo(u.sx, u.sy, u.tx, u.ty);
      if (p >= 1) this.impact(u);
      return;
    }
    let tx, ty;
    if (u.kind === 'fpv' && u.ref && u.ref.conv) {
      const v = u.ref.conv;
      const p = v.dead ? null : v.pos.find((q, k) => v.trucks[k]);
      if (p) { tx = p[0]; ty = p[1]; u.tx = tx; u.ty = ty; } else { tx = u.tx; ty = u.ty; }
    } else if (u.kind === 'scout' && u.pi >= u.path.length) {
      // Кружляє над ціллю, потім летить додому.
      u.loiter += dt;
      if (u.loiter < A.loiter) {
        const a = u.loiter * 1.2 + u.id;
        tx = u.tx + Math.cos(a) * 11; ty = u.ty + Math.sin(a) * 11;
      } else {
        tx = u.home[0]; ty = u.home[1];
        if (dist(u.x, u.y, tx, ty) < 3) { u.dead = true; u.gone = true; return; }
      }
    } else {
      const p = u.path[Math.min(u.pi, u.path.length - 1)];
      tx = p[0]; ty = p[1];
    }
    const d = dist(u.x, u.y, tx, ty);
    const step = u.spd * dt;
    const want = angTo(u.x, u.y, tx, ty);
    let da = ((want - u.ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    u.ang += clamp(da, -dt * 6, dt * 6);
    if (d <= step + 0.5) {
      u.x = tx; u.y = ty;
      if (u.kind === 'scout') { if (u.pi < u.path.length) u.pi++; }
      else if (u.kind === 'fpv') this.impact(u);
      else { u.pi++; if (u.pi >= u.path.length) this.impact(u); }
    } else {
      u.x += ((tx - u.x) / d) * step;
      u.y += ((ty - u.y) / d) * step;
    }
    u.z = ALT[u.kind] + (u.kind === 'kam' ? Math.sin(u.t * 3 + u.id) * 0.6 : 0);
    if (u.kind === 'fpv' && u.t > 16) this.crash(u);
  }

  impact(u) {
    if (u.dead) return;
    u.dead = true;
    const A = AIR[u.kind];
    this.explode(u.x, u.y, A.r, A.dmg, A.city, u.side, u.kind);
  }

  crash(u) {
    if (u.dead) return;
    u.dead = true;
    this.sides[u.side].stats.lost++;
    this.sides[1 - u.side].stats.shot++;
    const A = AIR[u.kind];
    this.explode(u.x, u.y, Math.max(1.5, A.r * 0.6), A.dmg * 0.25, A.city * 0.3, u.side, 'crash');
  }

  killAir(u, by) {
    if (u.dead) return;
    u.dead = true;
    this.sides[u.side].stats.lost++;
    this.sides[by].stats.shot++;
    this.sfx({ k: 'airburst', x: u.x, y: u.y, z: u.z, kind: u.kind, side: u.side });
    this.emit({ t: 'airKill', u, by });
  }

  explode(x, y, r, dmg, cityDmg, side, kind) {
    const big = kind === 'ball' || kind === 'cruise';
    this.sfx({ k: kind === 'crash' ? 'smallboom' : big ? 'bigboom' : 'boom', x, y, kind });
    for (const b of this.blds.slice()) {
      if (b.side === side) continue;
      const d = dist(b.x, b.y, x, y);
      if (d > r + 3.5) continue;
      const f = d <= 2.5 ? 1 : clamp(1 - (d - 2.5) / (r + 2), 0.3, 1);
      this.damageBld(b, dmg * f, side);
    }
    for (const c of this.cities) {
      if (c.owner === side) continue;
      if (dist(c.x, c.y, x, y) > c.r + 1.5) continue;
      if (cityDmg > 0) this.hitCity(c, cityDmg, side, x, y);
    }
    for (const v of this.conv) {
      if (v.side === side || v.dead) continue;
      v.pos.forEach((p, k) => {
        if (v.trucks[k] && p && dist(p[0], p[1], x, y) < r + 1.8) {
          v.trucks[k] = false;
          this.sfx({ k: 'smallboom', x: p[0], y: p[1] });
        }
      });
      if (!v.trucks.some(Boolean)) {
        v.dead = true;
        this.emit({ t: 'convoyDead', v, by: side });
      }
    }
    const cr = kind === 'ball' ? 4.5 : kind === 'cruise' ? 3.4 : kind === 'kam' ? 2.6 : 1.6;
    stampCrater(this.map, x, y, cr, Math.floor(x * 13 + y * 7 + this.time * 10));
  }

  hitCity(c, dmg, side, x, y) {
    c.integ = Math.max(0, c.integ - dmg);
    c.lastHit = this.time;
    const n = Math.max(1, Math.round(dmg / 4));
    let k = 0;
    const cands = c.houses.filter((h) => !h.burnt && dist(h.x, h.y, x, y) < 7);
    for (const h of cands) {
      if (k >= n) break;
      burnHouse(this.map, h);
      k++;
    }
    c.fires = Math.min(8, c.fires + 1);
    if (this.time - c.msgT > 10) {
      c.msgT = this.time;
      this.emit({ t: 'cityHit', c, by: side, integ: c.integ });
    }
  }

  // ——— Колони ———
  convoyFrom(side, to) {
    let best = null, bl = 1e9;
    for (const a of to.adj) {
      const from = this.cities[a.c];
      if (from.owner !== side) continue;
      if (a.road.len < bl) { bl = a.road.len; best = { from, road: a.road }; }
    }
    return best;
  }

  sendConvoy(side, to) {
    if (to.owner === side) return { ok: false, why: 'Місто вже наше' };
    const src = this.convoyFrom(side, to);
    if (!src) return { ok: false, why: 'Немає дороги від вашого міста' };
    if (this.conv.some((v) => v.side === side && v.to === to.id && !v.dead)) return { ok: false, why: 'Колона вже в дорозі' };
    const S = this.sides[side];
    if (S.money < CONVOY.cost) return { ok: false, why: 'Бракує ресурсів' };
    S.money -= CONVOY.cost;
    S.stats.spent += CONVOY.cost;
    const r = src.road;
    let pts = r.pts;
    if (r.a !== src.from.id) pts = pts.slice().reverse();
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const v = { id: NID++, side, from: src.from.id, to: to.id, pts, cum, d: 0, total: cum[cum.length - 1], trucks: [true, true, true], pos: [], ang: [0, 0, 0], seen: [side === 0, side === 1], dead: false, conv: true };
    v.conv = v;
    this.posConvoy(v);
    this.conv.push(v);
    this.sfx({ k: 'convoy', x: src.from.x, y: src.from.y, side });
    this.emit({ t: 'convoySent', v, to, side });
    return { ok: true, v };
  }

  posAt(v, d) {
    d = clamp(d, 0, v.total);
    let k = 1;
    while (k < v.cum.length - 1 && v.cum[k] < d) k++;
    const a = v.pts[k - 1], b = v.pts[k];
    const seg = v.cum[k] - v.cum[k - 1] || 1;
    const t = (d - v.cum[k - 1]) / seg;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[1] - a[1], b[0] - a[0])];
  }

  posConvoy(v) {
    for (let k = 0; k < 3; k++) {
      const p = this.posAt(v, v.d - k * 4);
      v.pos[k] = [p[0], p[1]];
      v.ang[k] = p[2];
    }
  }

  updConvoy(v, dt) {
    v.d += CONVOY.speed * dt;
    this.posConvoy(v);
    if (v.d >= v.total) this.arrive(v);
  }

  arrive(v) {
    v.dead = true;
    const c = this.cities[v.to];
    const n = v.trucks.filter(Boolean).length;
    if (c.owner === v.side) { c.integ = Math.min(100, c.integ + 10); return; }
    if (c.owner === 2 || c.integ <= 25 + n * 10) {
      this.capture(c, v.side);
    } else {
      c.integ = Math.max(0, c.integ - 6 * n);
      c.lastHit = this.time;
      this.sfx({ k: 'boom', x: c.x, y: c.y });
      this.emit({ t: 'assaultFail', c, side: v.side, need: 25 + n * 10 });
    }
  }

  capture(c, side) {
    const old = c.owner;
    c.owner = side;
    c.integ = Math.max(c.integ, 35);
    c.lastHit = this.time - 5;
    this.ter = territory(this.map, this.cities);
    this.terVer++;
    for (const b of this.blds.slice()) {
      if (b.side === side) continue;
      if (this.ownerAt(b.x, b.y) !== b.side) {
        this.removeBld(b);
        stampRuin(this.map, b.x, b.y, b.id);
        this.sfx({ k: 'bigboom', x: b.x, y: b.y });
        this.sides[b.side].stats.bLost++;
      }
    }
    this.sides[side].stats.captured++;
    if (old === 0 || old === 1) this.sides[old].stats.citiesLost++;
    this.sfx({ k: 'capture', x: c.x, y: c.y, side });
    this.emit({ t: 'captured', c, side, old });
  }

  // ——— ППО ———
  updAA(b, dt) {
    b.cd -= dt;
    const R = this.range(b);
    const night = this.night();
    let tgt = null, bd = 1e9;
    for (const u of this.air) {
      if (u.side === b.side || u.dead || u.kind === 'ball') continue;
      const d = dist(u.x, u.y, b.x, b.y);
      if (d > R) continue;
      const low = AIR[u.kind].low;
      if ((low || (night && d > R * 0.8)) && !u.seen[b.side]) continue;
      if (d < bd) { bd = d; tgt = u; }
    }
    if (!tgt) return;
    const want = angTo(b.x, b.y, tgt.x, tgt.y);
    const da = ((want - b.aim + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    b.aim += clamp(da, -dt * 8, dt * 8);
    if (b.cd > 0 || Math.abs(da) > 0.5) return;
    b.cd = BLD.aa.cd * (b.lvl > 1 ? UPG.cd : 1);
    b.fireT = this.time;
    this.sfx({ k: 'tracer', x: b.x, y: b.y, tx: tgt.x, ty: tgt.y - tgt.z * 0.5, side: b.side });
    let p = HIT_AA[tgt.kind] * (bd < R * 0.5 ? 1.4 : 1) * (b.lvl > 1 ? 1.15 : 1);
    if (this.R() < p) { b.kills++; this.killAir(tgt, b.side); }
  }

  updSAM(b, dt) {
    const max = this.maxAmmo(b);
    if (b.ammo < max) {
      b.reload += dt;
      if (b.reload >= BLD.sam.reload * (b.lvl > 1 ? UPG.reload : 1)) { b.ammo++; b.reload = 0; }
    } else b.reload = 0;
    b.cd -= dt;
    if (b.cd > 0 || b.ammo <= 0) return;
    const R = this.range(b);
    const S = this.sides[b.side];
    if (S.money < BLD.sam.shot) return;
    let tgt = null, bs = -1e9;
    for (const u of this.air) {
      if (u.side === b.side || u.dead || u.jam > 0) continue;
      if (b.mode === 'missiles' && u.kind !== 'cruise' && u.kind !== 'ball') continue;
      if (u.engaged >= (u.kind === 'ball' ? 2 : 1)) continue;
      if (!u.seen[b.side]) continue;
      const d = dist(u.x, u.y, b.x, b.y);
      if (d > R) continue;
      const s = PRIO[u.kind] * 100 - d;
      if (s > bs) { bs = s; tgt = u; }
    }
    if (!tgt) return;
    b.aim = angTo(b.x, b.y, tgt.x, tgt.y);
    S.money -= BLD.sam.shot;
    S.stats.spent += BLD.sam.shot;
    b.ammo--;
    b.cd = 0.7;
    b.fireT = this.time;
    tgt.engaged++;
    const slot = b.ammo;
    this.shots.push({ id: NID++, side: b.side, x: b.x, y: b.y - 2, z: 0, ang: b.aim, tgt, spd: 82, p: HIT_SAM[tgt.kind] * (b.lvl > 1 ? 1.1 : 1), t: 0, lost: false, src: b, slot });
    this.sfx({ k: 'samlaunch', x: b.x, y: b.y, side: b.side });
  }

  updEW(b, dt) {
    b.pulse += dt;
    const R = this.range(b);
    for (const u of this.air) {
      if (u.side === b.side || u.dead || u.jam > 0 || !(u.kind in JAM)) continue;
      if (u.ewTried.has(b.id)) continue;
      if (dist(u.x, u.y, b.x, b.y) > R) continue;
      u.ewTried.add(b.id);
      if (this.R() < JAM[u.kind] * (b.lvl > 1 ? 1.15 : 1)) {
        u.jam = 0.001;
        b.kills++;
        this.sfx({ k: 'jam', x: u.x, y: u.y, side: b.side });
      }
    }
  }

  updShot(s, dt) {
    s.t += dt;
    const u = s.tgt;
    if (!s.lost && (u.dead || u.jam > 0)) { s.lost = true; s.lostT = s.t; if (!u.dead) u.engaged--; }
    if (s.lost) {
      s.x += Math.cos(s.ang) * s.spd * dt;
      s.y += Math.sin(s.ang) * s.spd * dt;
      if (s.t - s.lostT > 0.6) { s.dead = true; this.sfx({ k: 'puff', x: s.x, y: s.y }); }
      return;
    }
    const lead = Math.min(0.6, dist(s.x, s.y, u.x, u.y) / s.spd);
    let vx = 0, vy = 0;
    if (u.kind === 'ball') { vx = ((u.tx - u.sx) / u.len) * u.spd; vy = ((u.ty - u.sy) / u.len) * u.spd; }
    else { vx = Math.cos(u.ang) * u.spd; vy = Math.sin(u.ang) * u.spd; }
    const ax = u.x + vx * lead, ay = u.y + vy * lead;
    s.ang = angTo(s.x, s.y, ax, ay);
    const d = dist(s.x, s.y, u.x, u.y);
    const step = s.spd * dt;
    s.x += Math.cos(s.ang) * Math.min(step, d);
    s.y += Math.sin(s.ang) * Math.min(step, d);
    s.z += (u.z - s.z) * Math.min(1, dt * 4);
    if (d < 2.5) {
      if (this.R() < s.p) {
        s.dead = true;
        s.src.kills++;
        this.killAir(u, s.side);
      } else {
        s.lost = true; s.lostT = s.t; u.engaged--;
        this.emit({ t: 'samMiss', u, side: s.side });
      }
    }
    if (s.t > 7) { s.dead = true; if (!s.lost) u.engaged--; }
  }

  // ——— Сценарні хвилі (місія оборони) ———
  runWaves() {
    const W = this.m.waves;
    if (!W) return;
    while (this.waveI < W.length && this.time >= W[this.waveI].t) {
      const w = W[this.waveI++];
      const mine = this.citiesOf(0);
      if (!mine.length) return;
      const cap = this.capital(0);
      const pickCity = () => (w.focus === 'cap' && cap && cap.owner === 0 ? cap : mine[Math.floor(this.R() * mine.length)]);
      const tgtIn = (c) => { const a = this.R() * 6.28, r = this.R() * c.r * 0.7; return [c.x + Math.cos(a) * r, c.y + Math.sin(a) * r]; };
      for (let k = 0; k < (w.kam || 0); k++) { const [x, y] = tgtIn(pickCity()); this.launch(1, 'kam', x, y, 1, null, true); }
      const valuable = this.blds.filter((b) => b.side === 0 && b.done);
      for (let k = 0; k < (w.cruise || 0); k++) {
        if (valuable.length && this.R() < 0.6) { const b = valuable[Math.floor(this.R() * valuable.length)]; this.launch(1, 'cruise', b.x, b.y, 1, null, true); }
        else { const [x, y] = tgtIn(pickCity()); this.launch(1, 'cruise', x, y, 1, null, true); }
      }
      for (let k = 0; k < (w.ball || 0); k++) { const c = cap && cap.owner === 0 ? cap : pickCity(); this.launch(1, 'ball', c.x, c.y, 1, null, true); }
    }
  }

  // ——— Огляд і знання ———
  updVis() {
    for (const u of this.air) {
      if (u.dead) continue;
      const low = AIR[u.kind].low;
      u.seen[0] = u.side === 0 || this.sees(0, u.x, u.y, low);
      u.seen[1] = u.side === 1 || this.sees(1, u.x, u.y, low);
    }
    for (const b of this.blds) {
      const o = 1 - b.side;
      const s = this.sees(o, b.x, b.y, false);
      b.seen[o] = s;
      if (s) this.sides[o].known.set(b.id, { id: b.id, x: b.x, y: b.y, type: b.type, lvl: b.lvl, side: b.side, r: this.range(b) || 6 });
    }
    for (const v of this.conv) {
      if (v.dead) continue;
      const p = v.pos[0];
      v.seen[1 - v.side] = this.sees(1 - v.side, p[0], p[1], false);
    }
    // Повітряна тривога для гравця.
    let n = 0, sx = 0, sy = 0;
    for (const u of this.air) {
      if (u.side === 0 || u.dead || !u.seen[0] || u.alerted) continue;
      u.alerted = true;
      n++; sx += u.x; sy += u.y;
    }
    if (n && this.time - this.alertT > 14) {
      this.alertT = this.time;
      this.emit({ t: 'raid', n, x: sx / n, y: sy / n });
    }
  }

  economy(dt) {
    for (let s = 0; s < 2; s++) {
      const S = this.sides[s];
      let inc = 0;
      for (const c of this.cities) if (c.owner === s) inc += CITY_INCOME[c.lvl] * (0.35 + 0.65 * (c.integ / 100));
      for (const b of this.blds) if (b.side === s && b.done && b.type === 'factory') inc += (BLD.factory.income + (b.lvl > 1 ? UPG.income : 0)) * (0.4 + 0.6 * (b.hp / b.maxHp));
      inc *= S.mult;
      S.income = inc;
      S.money += inc * dt;
    }
    for (const c of this.cities) {
      if (this.time - c.lastHit > 10 && c.integ < 100) c.integ = Math.min(100, c.integ + 0.5 * dt);
      if (this.time - c.lastHit > 20 && c.fires > 0 && this.R() < dt * 0.1) c.fires--;
    }
  }

  checkEnd() {
    if (this.over) return;
    const w = this.m.win || { type: 'conquest' };
    const capP = this.capital(0), capE = this.capital(1);
    const lostCap = capP && capP.owner !== 0;
    if (w.type === 'demo') return;
    if (lostCap) { this.finish(false, 'Ворог захопив нашу столицю'); return; }
    if (w.type === 'survive') {
      const mine = this.citiesOf(0, true);
      const avg = mine.reduce((a, c) => a + (c.owner === 0 ? c.integ : 0), 0) / Math.max(1, mine.length);
      this.avgInteg = avg;
      if (avg < 25) { this.finish(false, 'Міста зруйновано'); return; }
      if (this.time >= w.time) this.finish(true, 'Ми вистояли!', avg >= 80 ? 3 : avg >= 55 ? 2 : 1);
    } else if (w.type === 'destroy') {
      const left = this.blds.filter((b) => b.type === 'depot' && b.side === 1).length;
      this.goalLeft = left;
      if (!left) this.finish(true, 'Усі склади знищено!', this.time <= w.stars[0] ? 3 : this.time <= w.stars[1] ? 2 : 1);
    } else if (w.type === 'capture') {
      const need = w.cities.map((n) => this.cities.find((c) => c.name === n)).filter(Boolean);
      this.goalLeft = need.filter((c) => c.owner !== 0).length;
      if (!this.goalLeft) this.finish(true, 'Міста звільнено!', this.time <= 420 ? 3 : this.time <= 660 ? 2 : 1);
    } else {
      if (capE && capE.owner !== 1) this.finish(true, 'Ворожу столицю взято!', this.time <= 600 ? 3 : this.time <= 900 ? 2 : 1);
    }
  }

  finish(win, reason, stars = 0) {
    this.over = { win, reason, stars: win ? stars : 0, time: this.time };
    this.emit({ t: 'over', win, reason });
  }

  update(dt) {
    if (this.over && this.m.win.type !== 'demo') return;
    this.time += dt;
    this.runWaves();
    this.economy(dt);
    this.visT -= dt;
    if (this.visT <= 0) { this.visT = 0.2; this.updVis(); }
    for (const b of this.blds) {
      if (!b.done) {
        b.prog += dt / BLD[b.type].build;
        if (b.prog >= 1) { b.done = true; b.prog = 1; this.sfx({ k: 'built', x: b.x, y: b.y, side: b.side }); this.emit({ t: 'built', b }); }
        continue;
      }
      if (b.queue.length) {
        b.cd2 -= dt;
        if (b.cd2 <= 0) {
          const o = b.queue.shift();
          this.spawnAir(b, o);
          b.cd2 = b.type === 'silo' ? 2.4 : 0.75;
        }
      }
      if (b.type === 'aa') this.updAA(b, dt);
      else if (b.type === 'sam') this.updSAM(b, dt);
      else if (b.type === 'ew') this.updEW(b, dt);
      else if (b.type === 'radar') b.aim += dt * 1.6;
    }
    for (const u of this.air) if (!u.dead) this.updAir(u, dt);
    for (const s of this.shots) if (!s.dead) this.updShot(s, dt);
    for (const v of this.conv) if (!v.dead) this.updConvoy(v, dt);
    if (this.air.some((u) => u.dead)) this.air = this.air.filter((u) => !u.dead);
    if (this.shots.some((s) => s.dead)) this.shots = this.shots.filter((s) => !s.dead);
    if (this.conv.some((v) => v.dead)) this.conv = this.conv.filter((v) => !v.dead);
    this.checkEnd();
  }
}
