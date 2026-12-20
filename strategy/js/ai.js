// Штучний суперник: будує ППО й економіку, шле рої дронів, ракети, розвідників і колони.
import { BLD, AIR, CONVOY } from './data.js';
import { dist } from './util.js';

const VALUE = { factory: 5, silo: 5, base: 4.5, radar: 4, sam: 3, ew: 2.4, aa: 2, depot: 3 };

export class AI {
  constructor(sim, side, cfg) {
    this.sim = sim;
    this.side = side;
    this.cfg = cfg;
    this.t = 0;
    this.next = 1.5;
    this.raidT = 30 + sim.R() * 15;
    this.misT = 110 + sim.R() * 30;
    this.scoutT = 45 + sim.R() * 20;
    this.convT = 20;
    sim.sides[side].mult = cfg.diff || 1;
  }

  update(dt) {
    this.t += dt;
    if (this.t < this.next) return;
    this.next = this.t + 1.0 + this.sim.R() * 0.7;
    this.think();
  }

  think() {
    const S = this.sim, me = this.side, foe = 1 - me, cfg = this.cfg;
    const M = S.sides[me];
    const mine = S.citiesOf(me);
    if (!mine.length) return;
    const T = S.time;
    const R = () => S.R();
    const foeCities = S.cities.filter((c) => c.owner === foe);
    const foeCap = S.capital(foe);
    const myB = S.blds.filter((b) => b.side === me);
    const count = (t) => myB.filter((b) => b.type === t).length;
    const front = (c) => foeCities.reduce((m, f) => Math.min(m, dist(c.x, c.y, f.x, f.y)), 1e9);
    const byFront = mine.slice().sort((a, b) => front(a) - front(b));
    const cap = S.cities.find((c) => c.cap && c.side === me && c.owner === me) || byFront[byFront.length - 1];
    const diff = cfg.diff || 1;

    // 1. FPV по ворожих колонах поблизу.
    for (const v of S.conv) {
      if (v.side !== foe || v.dead || !v.seen[me]) continue;
      const p = v.pos.find((q, k) => v.trucks[k]);
      if (!p) continue;
      const inFlight = S.air.filter((u) => u.side === me && u.kind === 'fpv' && u.ref && u.ref.conv === v).length;
      const alive = v.trucks.filter(Boolean).length;
      if (inFlight < alive && M.money >= AIR.fpv.cost) S.launch(me, 'fpv', p[0], p[1], 1, v);
    }

    // 2. Будівництво.
    if (cfg.build) {
      const wants = [];
      if (!count('base') && cfg.raids) wants.push(['base', 100, cap, false]);
      byFront.forEach((c, i) => {
        const near = myB.filter((b) => (b.type === 'aa' || b.type === 'sam') && dist(b.x, b.y, c.x, c.y) < 34).length;
        const need = (c.cap ? 2 : 1) + (T > 240 ? 1 : 0);
        if (near < need) wants.push(['aa', 72 - i * 4 - near * 10, c, true]);
      });
      if (count('factory') < Math.min(mine.length, 1 + Math.floor(T / 110))) wants.push(['factory', 56, cap, false]);
      if (!count('radar') && T > 35) wants.push(['radar', 62, byFront[0], true]);
      if (count('sam') < 1 + Math.floor(T / 220) && T > 55) wants.push(['sam', 60, count('sam') ? byFront[0] : cap, true]);
      if (count('ew') < Math.floor((T - 60) / 140) + 1 && T > 80) wants.push(['ew', 50, byFront[Math.min(1, byFront.length - 1)], true]);
      if (cfg.missiles && !count('silo') && T > 95) wants.push(['silo', 54, cap, false]);
      if (count('base') < 2 && T > 260 && cfg.raids) wants.push(['base', 44, byFront[Math.min(1, byFront.length - 1)], false]);
      for (const b of myB) {
        if (b.done && b.hp < b.maxHp * 0.5 && M.money >= S.repairCost(b) + 60) { S.repair(b); break; }
      }
      wants.sort((a, b) => b[1] - a[1]);
      const reserve = cfg.raids ? 70 : 0;
      for (const [type, , city] of wants.slice(0, 2)) {
        if (M.money < BLD[type].cost + reserve) continue;
        const ad = type === 'aa' || type === 'sam' || type === 'ew' || type === 'radar';
        let dir = null;
        if (foeCap) {
          const dx = foeCap.x - city.x, dy = foeCap.y - city.y, L = Math.hypot(dx, dy) || 1;
          dir = ad ? [dx / L, dy / L] : [-dx / L, -dy / L];
        }
        const p = S.findSpot(me, type, city, dir, city.r + 4, city.r + 20);
        if (p) { S.build(me, type, p[0], p[1]); break; }
      }
      if (M.money > 700 && R() < 0.3) {
        const up = myB.filter((b) => b.done && b.lvl === 1 && (b.type === 'aa' || b.type === 'sam' || b.type === 'factory'));
        if (up.length) S.upgrade(up[Math.floor(R() * up.length)]);
      }
    }

    // Ціль для тиску: найслабше вороже місто, сусіднє з нашим.
    let focus = null;
    for (const c of foeCities) {
      if (!S.convoyFrom(me, c)) continue;
      if (!focus || c.integ < focus.integ) focus = c;
    }
    this.focus = focus;

    // 3. Нальоти дронів.
    if (cfg.raids && count('base') && T >= this.raidT) {
      const dl = S.daylight();
      const p = S.phase();
      const duskSoon = dl > 0.6 && p > 0.4 && p < 0.5;
      if (!(duskSoon && R() < 0.7)) {
        const maxN = Math.round((3 + T / 60) * diff);
        const n = Math.min(maxN, Math.floor((M.money * 0.75) / AIR.kam.cost));
        if (n >= 2) {
          const known = [...S.sides[me].known.values()].filter((k) => k.side === foe);
          let tx, ty;
          if (known.length && (R() < 0.55 || !focus)) {
            let tot = 0;
            for (const k of known) tot += VALUE[k.type] || 1;
            let r = R() * tot, pick = known[0];
            for (const k of known) { r -= VALUE[k.type] || 1; if (r <= 0) { pick = k; break; } }
            tx = pick.x; ty = pick.y;
          } else {
            const c = focus || foeCities[Math.floor(R() * foeCities.length)];
            if (c) { tx = c.x + (R() - 0.5) * c.r; ty = c.y + (R() - 0.5) * c.r; }
          }
          if (tx !== undefined) {
            S.launch(me, 'kam', tx, ty, n);
            this.raidT = T + (38 + R() * 30) / Math.sqrt(diff);
          }
        }
      }
    }

    // 4. Ракети.
    if (cfg.missiles && count('silo') && T >= this.misT && M.money > 420) {
      const known = [...S.sides[me].known.values()].filter((k) => k.side === foe && (k.type === 'sam' || k.type === 'factory' || k.type === 'silo' || k.type === 'radar' || k.type === 'base'));
      let tx, ty;
      if (known.length) { const k = known[Math.floor(R() * known.length)]; tx = k.x; ty = k.y; } else if (focus) { tx = focus.x; ty = focus.y; } else if (foeCap) { tx = foeCap.x; ty = foeCap.y; }
      if (tx !== undefined) {
        const kind = M.money > 700 && R() < 0.4 ? 'ball' : 'cruise';
        S.launch(me, kind, tx, ty, 1);
        this.misT = T + (32 + R() * 28) / Math.sqrt(diff);
      }
    }

    // 5. Розвідка.
    if (cfg.raids && count('base') && T >= this.scoutT && M.money > 90 && foeCities.length) {
      const c = foeCities[Math.floor(R() * foeCities.length)];
      S.launch(me, 'scout', c.x + (R() - 0.5) * 30, c.y + (R() - 0.5) * 30, 1);
      this.scoutT = T + 50 + R() * 40;
    }

    // 6. Колони.
    if (cfg.convoys && T >= this.convT && M.money >= CONVOY.cost + 30) {
      const cands = S.cities.filter((c) => c.owner !== me && S.convoyFrom(me, c) && !S.conv.some((v) => v.side === me && v.to === c.id));
      cands.sort((a, b) => (a.owner === 2 ? 0 : a.integ) - (b.owner === 2 ? 0 : b.integ));
      const c = cands[0];
      if (c && (c.owner === 2 || c.integ <= 46)) {
        S.sendConvoy(me, c);
        this.convT = T + 12;
      }
    }
  }
}
