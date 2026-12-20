// Процедурна піксельна карта: море, ріки, поля з лісосмугами, гори, міста й дороги.
import { rng, makeNoise, clamp, smooth, dist, hash2, bayer, hex, Heap, segInter } from './util.js';
import { NAMES, CITY_R, SIDES } from './data.js';

export const MW = 384, MH = 640;
export const T = { SEA: 0, SAND: 1, GRASS: 2, FIELD: 3, FOREST: 4, HILL: 5, MOUNT: 6, RIVER: 7, ROAD: 8, BRIDGE: 9, URBAN: 10, HOUSE: 11, TREES: 12, PAVE: 13 };

const P = {
  sea: ['#193b61', '#1f4772', '#265583', '#2e6794', '#3a7ca8'].map(hex),
  foam: hex('#d3ebf0'),
  sand: hex('#d8c48e'), sand2: hex('#c8b27a'),
  grass: hex('#6c9746'), grass2: hex('#78a24f'), meadow: hex('#86ae58'), reed: hex('#5d8a43'),
  crops: [
    ['#d4b65a', '#c3a44b'], ['#e2c441', '#8d6a2c'], ['#8d6b48', '#7a5b3c'], ['#9bbf5e', '#88ad50'],
    ['#b4ac64', '#a19955'], ['#7dac4e', '#6d9a42'], ['#c9b46a', '#b8a35b'], ['#a3b85a', '#93a74e'],
  ].map((a) => a.map(hex)),
  cropW: [0.2, 0.13, 0.15, 0.15, 0.08, 0.11, 0.1, 0.08],
  forest: ['#243f1e', '#2f5227', '#3c6531', '#4d783b'].map(hex),
  rock: ['#655f57', '#7d766b', '#958c7e', '#aea595'].map(hex),
  snow: hex('#e8eef0'), snowS: hex('#aebccb'),
  river: hex('#3576a6'), river2: hex('#4787b3'),
  road: hex('#d2c08f'), roadE: hex('#9c8660'), asphalt: hex('#6f6c67'), asphaltL: hex('#8a8680'), bridge: hex('#735e47'), rail: hex('#3f342a'),
  urban: hex('#7f9a58'), urban2: hex('#8fa064'), yard: hex('#a39f84'), pave: hex('#bab3a0'),
  roofs: ['#b4553c', '#9b4532', '#c67a50', '#a8644a', '#8c8c92', '#6b7884', '#ad885b', '#c4a06a', '#7c5a45'].map(hex),
  roofsBig: ['#8b8f96', '#a4a7aa', '#6d7884', '#9a8f86'].map(hex),
  street: hex('#77756f'), avenue: hex('#6a6965'), park: hex('#5f8f45'),
  metal: hex('#8e959c'), tank: hex('#c6c9c4'), barn: hex('#9c3f30'),
};
export const PAL = P;
// Міські клітинки: 1 — вулиця, 2 — проспект, 3 — парк, 4 — бруківка.
export const U = { STREET: 1, AVE: 2, PARK: 3, PAVE: 4 };

export function genMap(spec) {
  const W = MW, H = MH, N = W * H;
  const R = rng(spec.seed * 9973 + 17);
  const nA = makeNoise(spec.seed + 1), nB = makeNoise(spec.seed + 2), nC = makeNoise(spec.seed + 3), nD = makeNoise(spec.seed + 4);
  const type = new Uint8Array(N);
  const elev = new Float32Array(N);
  const coast = new Float32Array(N);
  const riverD = new Float32Array(N).fill(99);
  const fieldId = new Uint16Array(N);
  const asphalt = new Uint8Array(N);
  const vor = new Uint8Array(N);

  // Рельєф і берегова лінія.
  const mc = { tl: [0, 0], tr: [W, 0], bl: [0, H], br: [W, H] }[spec.mount] || null;
  let eMax = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let e = nA.fbm(x / 85, y / 85, 5);
      if (mc) {
        const d = Math.hypot((x - mc[0]) / W, (y - mc[1]) / (H * 0.7));
        const mw = smooth(0.62, 0.1, d);
        const ridge = 1 - Math.abs(nB.fbm(x / 36, y / 36, 4) * 2 - 1);
        e = e * 0.55 + mw * (0.16 + ridge * 0.6);
      } else e *= 0.72;
      elev[i] = e;
      if (e > eMax) eMax = e;
      let cd = 99;
      if (spec.sea === 'left' || spec.sea === 'right') {
        const xx = spec.sea === 'left' ? x : W - 1 - x;
        const cx = W * 0.15 + (nC.fbm(y / 75, 0.5, 4) - 0.5) * W * 0.34 + (nC.n2(x / 9, y / 9) - 0.5) * 6;
        cd = xx - cx;
      }
      coast[i] = cd;
    }
  }

  // Річка.
  const riverPts = [];
  if (spec.river === 'v') {
    const x0 = W * (0.44 + R() * 0.14);
    for (let y = -8; y <= H + 8; y += 2) riverPts.push([x0 + (nD.fbm(y / 110, 3.7, 3) - 0.5) * W * 0.6 + Math.sin(y / 31 + spec.seed) * 4, y]);
  } else if (spec.river === 'h') {
    const y0 = H * (0.48 + R() * 0.04);
    for (let x = -8; x <= W + 8; x += 2) riverPts.push([x, y0 + (nD.fbm(x / 90, 8.1, 3) - 0.5) * H * 0.14 + Math.sin(x / 27 + spec.seed) * 3]);
  }
  // Відстань до ламаної русла (не до окремих точок — інакше береги «намистинками»).
  for (let k = 0; k < riverPts.length - 1; k++) {
    const [ax, ay] = riverPts[k], [bx, by] = riverPts[k + 1];
    const w = 1.5 + 1.3 * (k / riverPts.length);
    const rr = Math.ceil(w + 8);
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-6;
    for (let yy = Math.floor(Math.min(ay, by) - rr); yy <= Math.max(ay, by) + rr; yy++) {
      if (yy < 0 || yy >= H) continue;
      for (let xx = Math.floor(Math.min(ax, bx) - rr); xx <= Math.max(ax, bx) + rr; xx++) {
        if (xx < 0 || xx >= W) continue;
        const px = xx + 0.5, py = yy + 0.5;
        const t = clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1);
        const d = Math.hypot(ax + dx * t - px, ay + dy * t - py) - w;
        const i = yy * W + xx;
        if (d < riverD[i]) riverD[i] = d;
      }
    }
  }

  // Поля: розмічені клітинки з різними культурами і лісосмугами між ними.
  const FC = 21, gw = Math.ceil(W / FC) + 1, gh = Math.ceil(H / FC) + 1;
  const seeds = [];
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let r = R(), c = 0;
      while (c < P.cropW.length - 1 && r > P.cropW[c]) { r -= P.cropW[c]; c++; }
      seeds.push({ x: gx * FC + R() * FC * 0.9, y: gy * FC + R() * FC * 0.9, crop: c, dir: Math.floor(R() * 3) });
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (coast[i] < 0) { type[i] = T.SEA; continue; }
      if (riverD[i] < 0) { type[i] = T.RIVER; continue; }
      const e = elev[i];
      if (e > 0.74) { type[i] = T.MOUNT; continue; }
      if (coast[i] < 2.2 + nA.n2(x / 5, y / 5) * 2) { type[i] = T.SAND; continue; }
      const m = nB.fbm(x / 46 + 50, y / 46 - 30, 4);
      if (m > 0.6 || (e > 0.55 && m > 0.5)) { type[i] = T.FOREST; continue; }
      if (e > 0.6) { type[i] = T.HILL; continue; }
      if (riverD[i] < 3 + nC.n2(x / 7, y / 7) * 4 || coast[i] < 7) { type[i] = T.GRASS; continue; }
      // Найближче насіння поля.
      const gx0 = Math.floor(x / FC), gy0 = Math.floor(y / FC);
      let d1 = 1e9, d2 = 1e9, i1 = 0, i2 = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const gy = gy0 + dy;
        if (gy < 0 || gy >= gh) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const gx = gx0 + dx;
          if (gx < 0 || gx >= gw) continue;
          const s = seeds[gy * gw + gx];
          const dd = (x - s.x) ** 2 + (y - s.y) ** 2;
          if (dd < d1) { d2 = d1; i2 = i1; d1 = dd; i1 = gy * gw + gx; } else if (dd < d2) { d2 = dd; i2 = gy * gw + gx; }
        }
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      vor[i] = 1;
      if (edge < 1.05) {
        type[i] = hash2(Math.min(i1, i2), Math.max(i1, i2), spec.seed) < 0.55 ? T.TREES : T.GRASS;
      } else {
        type[i] = T.FIELD;
        fieldId[i] = i1;
      }
    }
  }

  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? T.SEA : type[(y | 0) * W + (x | 0)]);

  // Міста.
  const cities = [];
  function okCity(x, y, r) {
    if (x < 22 || y < 22 || x > W - 22 || y > H - 22) return false;
    for (let yy = y - r - 3; yy <= y + r + 3; yy += 2) {
      for (let xx = x - r - 3; xx <= x + r + 3; xx += 2) {
        if ((xx - x) ** 2 + (yy - y) ** 2 > (r + 3) ** 2) continue;
        const t = at(xx, yy);
        if (t === T.SEA || t === T.RIVER || t === T.MOUNT) return false;
      }
    }
    const i = y * W + x;
    return coast[i] > r + 7 && riverD[i] > r + 5;
  }
  const zones = { player: [0.64, 0.95], enemy: [0.05, 0.36], neutral: [0.41, 0.59] };
  const capZ = { player: [0.84, 0.94], enemy: [0.06, 0.16] };
  const sideIdx = { player: 0, enemy: 1, neutral: 2 };
  for (const side of ['player', 'enemy', 'neutral']) {
    const levels = spec[side] || [];
    const pool = NAMES[side].slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const fixed = (spec.fixedNames && spec.fixedNames[side]) || [];
    fixed.forEach((n) => { const k = pool.indexOf(n); if (k >= 0) pool.splice(k, 1); });
    levels.forEach((lvl, k) => {
      const r = CITY_R[lvl];
      let minD = 70, placed = null, fallback = null;
      for (let tries = 0; tries < 2400 && !placed; tries++) {
        if (tries % 400 === 399) minD -= 7;
        const z = k === 0 && capZ[side] ? capZ[side] : zones[side];
        const x = Math.floor(W * (0.08 + R() * 0.84));
        const y = Math.floor(H * (z[0] + R() * (z[1] - z[0])));
        if (!okCity(x, y, r)) continue;
        if (!fallback) fallback = [x, y];
        if (cities.some((c) => dist(c.x, c.y, x, y) < minD)) continue;
        placed = [x, y];
      }
      if (!placed) placed = fallback || [Math.floor(W / 2), Math.floor(H * (zones[side][0] + zones[side][1]) / 2)];
      const name = fixed[k] || pool.shift() || `${side}${k}`;
      cities.push({ id: cities.length, name, x: placed[0], y: placed[1], lvl, side: sideIdx[side], cap: k === 0 && side !== 'neutral', r, houses: [], lights: [], adj: [] });
    });
  }

  // Міська земля.
  for (const c of cities) {
    const rr = c.r + 2;
    for (let y = c.y - rr; y <= c.y + rr; y++) {
      for (let x = c.x - rr; x <= c.x + rr; x++) {
        const d = Math.hypot(x - c.x, y - c.y) + (nC.n2(x / 3, y / 3) - 0.5) * 3;
        if (d > c.r + 1) continue;
        const t = at(x, y);
        if (t === T.SEA || t === T.RIVER || t === T.MOUNT) continue;
        type[y * W + x] = T.URBAN;
      }
    }
  }

  // Дороги: остовне дерево + додаткові ребра, прокладені A* по рельєфу.
  const GW = W >> 1, GH = H >> 1;
  const cost = new Float32Array(GW * GH);
  const roadCell = new Uint8Array(GW * GH);
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      const t = type[(gy * 2 + 1) * W + gx * 2 + 1];
      cost[gy * GW + gx] = t === T.SEA ? Infinity : t === T.RIVER ? 24 : t === T.MOUNT ? 22 : t === T.HILL ? 3 : t === T.FOREST ? 2.4 : t === T.TREES ? 1.6 : t === T.SAND ? 1.6 : t === T.URBAN ? 0.8 : 1;
    }
  }
  function astar(sx, sy, tx, ty) {
    const n = GW * GH;
    const g = new Float32Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const heap = new Heap();
    const s = sy * GW + sx, goal = ty * GW + tx;
    g[s] = 0;
    heap.push(0, s);
    while (heap.size) {
      const cur = heap.pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === goal) break;
      const cx = cur % GW, cy = (cur / GW) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
          const nb = ny * GW + nx;
          if (closed[nb]) continue;
          let c = cost[nb];
          if (!isFinite(c)) continue;
          if (roadCell[nb]) c = Math.min(c, 0.45);
          const ng = g[cur] + c * (dx && dy ? 1.414 : 1);
          if (ng < g[nb]) {
            g[nb] = ng; came[nb] = cur;
            heap.push(ng + Math.hypot(tx - nx, ty - ny) * 0.45, nb);
          }
        }
      }
    }
    if (came[goal] < 0) return null;
    const path = [];
    for (let c = goal; c >= 0; c = came[c]) { path.push([(c % GW) * 2 + 1, ((c / GW) | 0) * 2 + 1]); if (c === s) break; }
    return path.reverse();
  }
  const pairs = [];
  for (let i = 0; i < cities.length; i++) for (let j = i + 1; j < cities.length; j++) pairs.push([dist(cities[i].x, cities[i].y, cities[j].x, cities[j].y), i, j]);
  pairs.sort((a, b) => a[0] - b[0]);
  const uf = cities.map((_, i) => i);
  const find = (a) => (uf[a] === a ? a : (uf[a] = find(uf[a])));
  const edges = [];
  const deg = cities.map(() => 0);
  const crosses = (i, j) => edges.some(([a, b]) => a !== i && a !== j && b !== i && b !== j && segInter(cities[i].x, cities[i].y, cities[j].x, cities[j].y, cities[a].x, cities[a].y, cities[b].x, cities[b].y));
  for (const [, i, j] of pairs) {
    if (find(i) !== find(j)) { uf[find(i)] = find(j); edges.push([i, j]); deg[i]++; deg[j]++; }
  }
  for (const [d, i, j] of pairs) {
    if (d > 150) break;
    if (edges.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) continue;
    if (deg[i] >= 3 || deg[j] >= 3) continue;
    if (crosses(i, j)) continue;
    edges.push([i, j]); deg[i]++; deg[j]++;
  }
  // Спершу найкоротші — щоб довші дороги перевикористовували їх.
  edges.sort((a, b) => dist(cities[a[0]].x, cities[a[0]].y, cities[a[1]].x, cities[a[1]].y) - dist(cities[b[0]].x, cities[b[0]].y, cities[b[1]].x, cities[b[1]].y));
  const roads = [];
  for (const [i, j] of edges) {
    const a = cities[i], b = cities[j];
    const path = astar(a.x >> 1, a.y >> 1, b.x >> 1, b.y >> 1);
    if (!path) continue;
    let pts = path.map((p) => [p[0], p[1]]);
    for (let it = 0; it < 3; it++) {
      const np = [pts[0]];
      for (let k = 0; k < pts.length - 1; k++) {
        const p = pts[k], q = pts[k + 1];
        np.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
      }
      np.push(pts[pts.length - 1]);
      pts = np;
    }
    pts[0] = [a.x + 0.5, a.y + 0.5];
    pts[pts.length - 1] = [b.x + 0.5, b.y + 0.5];
    const main = (a.lvl >= 2 && b.lvl >= 2) || a.cap || b.cap;
    let len = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
      const L = Math.hypot(x1 - x0, y1 - y0);
      len += L;
      const steps = Math.max(1, Math.ceil(L * 2));
      for (let s = 0; s <= steps; s++) {
        const x = Math.floor(x0 + (x1 - x0) * (s / steps)), y = Math.floor(y0 + (y1 - y0) * (s / steps));
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const ii = y * W + x;
        const t = type[ii];
        if (t === T.SEA || t === T.URBAN) continue;
        type[ii] = t === T.RIVER || t === T.BRIDGE ? T.BRIDGE : T.ROAD;
        if (main) {
          asphalt[ii] = 1;
          if (x + 1 < W && type[ii + 1] !== T.SEA && type[ii + 1] !== T.URBAN) { const t2 = type[ii + 1]; type[ii + 1] = t2 === T.RIVER || t2 === T.BRIDGE ? T.BRIDGE : T.ROAD; asphalt[ii + 1] = 1; }
        }
        roadCell[(y >> 1) * GW + (x >> 1)] = 1;
      }
    }
    const road = { a: i, b: j, pts, len, main };
    roads.push(road);
    a.adj.push({ c: j, road });
    b.adj.push({ c: i, road });
  }

  // Міста: сітка вулиць, квартали з багатоповерхівками в центрі, садиби на околицях, парки й промзона.
  const urb = new Uint8Array(N);
  const houseAt = new Uint8Array(N);
  const PITCH = 6;
  const md = (v) => ((v % PITCH) + PITCH) % PITCH;
  for (const c of cities) {
    const rr = c.r + 1;
    for (let y = c.y - rr; y <= c.y + rr; y++) {
      for (let x = c.x - rr; x <= c.x + rr; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = y * W + x;
        if (type[i] !== T.URBAN) continue;
        const sx = md(x - c.x + 3) === 0, sy = md(y - c.y + 3) === 0;
        if (!sx && !sy) continue;
        const ave = (sx && Math.abs(x - c.x) === 3) || (sy && Math.abs(y - c.y) === 3);
        urb[i] = ave ? U.AVE : U.STREET;
      }
    }
  }
  function canHouse(x0, y0, w, h, allowed, tight, c) {
    const g = tight ? 0 : 1;
    for (let y = y0 - g; y < y0 + h + g; y++) {
      for (let x = x0 - g; x < x0 + w + g; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) return false;
        const i = y * W + x;
        if (houseAt[i]) return false;
        const inside = x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
        if (!inside) continue;
        if (!allowed.includes(type[i]) || urb[i] === U.STREET || urb[i] === U.AVE) return false;
        if (c && Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) > c.r + 0.6) return false;
      }
    }
    return true;
  }
  function addHouse(list, x0, y0, w, h, roof, kind) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { houseAt[y * W + x] = 1; type[y * W + x] = T.HOUSE; }
    const hs = { x: x0, y: y0, w, h, roof, big: kind !== 'house' && kind !== 'barn', kind, seed: Math.floor(R() * 1e6) };
    list.push(hs);
    return hs;
  }
  const pickRoof = () => P.roofs[Math.floor(R() * P.roofs.length)];
  const pickBig = () => P.roofsBig[Math.floor(R() * P.roofsBig.length)];
  const markBlock = (x0, y0, f) => { for (let y = y0; y < y0 + 5; y++) for (let x = x0; x < x0 + 5; x++) { const i = y * W + x; if (x >= 0 && y >= 0 && x < W && y < H && type[i] === T.URBAN && !urb[i]) urb[i] = f; } };
  for (const c of cities) {
    const tryH = (x, y, w, h, kind, roof) => (canHouse(x, y, w, h, [T.URBAN], true, c) ? addHouse(c.houses, x, y, w, h, roof || (kind === 'house' ? pickRoof() : kind === 'ind' ? P.metal : kind === 'tank' ? P.tank : pickBig()), kind) : null);
    if (c.cap) {
      markBlock(c.x - 2, c.y - 2, U.PAVE);
      c.landmark = { x: c.x - 1, y: c.y - 1 };
      for (let y = c.y - 1; y <= c.y + 1; y++) for (let x = c.x - 1; x <= c.x + 1; x++) { houseAt[y * W + x] = 1; type[y * W + x] = T.HOUSE; }
    }
    const nB = Math.ceil(c.r / PITCH) + 1;
    let ind = 0;
    for (let by = -nB; by <= nB; by++) {
      for (let bx = -nB; bx <= nB; bx++) {
        const x0 = c.x - 2 + bx * PITCH, y0 = c.y - 2 + by * PITCH;
        if (bx === 0 && by === 0 && c.cap) continue;
        const dd = Math.hypot(x0 + 2 - c.x, y0 + 2 - c.y) / c.r;
        if (dd > 1.08) continue;
        if (bx === 0 && by === 0) { markBlock(x0, y0, U.PARK); continue; }
        if (R() < 0.07 && dd > 0.3) { markBlock(x0, y0, U.PARK); continue; }
        if (c.lvl >= 2 && dd < 0.58) {
          const p = R();
          markBlock(x0, y0, U.PAVE);
          if (p < 0.34) { tryH(x0, y0, 5, 2, 'apt'); tryH(x0, y0 + 3, 5, 2, 'apt'); }
          else if (p < 0.56) tryH(x0 + 1, y0 + 1, 3, 3, 'tower');
          else if (p < 0.78) { tryH(x0, y0, 2, 5, 'apt'); tryH(x0 + 3, y0, 2, 5, 'apt'); }
          else { tryH(x0, y0, 5, 2, 'apt'); tryH(x0, y0 + 3, 2, 2, 'shop'); tryH(x0 + 3, y0 + 3, 2, 2, 'shop'); }
          continue;
        }
        if (c.lvl >= 2 && ind < c.lvl - 1 && dd > 0.6 && dd < 0.95 && R() < 0.22) {
          if (tryH(x0, y0, 5, 3, 'ind')) { ind++; markBlock(x0, y0, U.PAVE); tryH(x0, y0 + 3, 2, 2, 'tank'); tryH(x0 + 3, y0 + 3, 2, 2, 'tank'); continue; }
        }
        const keep = dd < 0.8 ? 0.86 : 0.5;
        if (c.lvl >= 2 && dd < 0.8 && R() < 0.18) { tryH(x0, y0, 5, 2, 'apt'); if (R() < keep) tryH(x0, y0 + 3, 2, 2, 'house'); if (R() < keep) tryH(x0 + 3, y0 + 3, 2, 2, 'house'); continue; }
        for (const [ox, oy] of [[0, 0], [3, 0], [0, 3], [3, 3]]) if (R() < keep) tryH(x0 + ox, y0 + oy, 2, 2, R() < 0.08 ? 'shop' : 'house');
      }
    }
    for (const hs of c.houses) {
      const n = hs.kind === 'house' ? 1 : hs.kind === 'tower' ? 4 : hs.kind === 'apt' ? 3 : 1;
      for (let k = 0; k < n; k++) c.lights.push([hs.x + Math.floor(R() * hs.w), hs.y + Math.floor(R() * hs.h)]);
    }
  }

  // Села вздовж доріг — садиби, клуні, городи.
  const villages = [];
  for (let v = 0; v < 44 && roads.length && villages.length < 30; v++) {
    const rd = roads[Math.floor(R() * roads.length)];
    const p = rd.pts[Math.floor(R() * rd.pts.length)];
    const ox = p[0] + (R() - 0.5) * 18, oy = p[1] + (R() - 0.5) * 18;
    if (cities.some((c) => dist(c.x, c.y, ox, oy) < c.r + 14)) continue;
    if (villages.some((q) => dist(q.x, q.y, ox, oy) < 24)) continue;
    const vil = { x: ox, y: oy, houses: [] };
    const n = 4 + Math.floor(R() * 6);
    for (let k = 0; k < n * 4 && vil.houses.length < n; k++) {
      const x0 = Math.round(ox + (R() - 0.5) * 14), y0 = Math.round(oy + (R() - 0.5) * 14);
      const barn = vil.houses.length > 0 && R() < 0.2;
      const w = barn ? 3 : 2, h = 2;
      if (!canHouse(x0, y0, w, h, [T.GRASS, T.FIELD, T.HILL])) continue;
      addHouse(vil.houses, x0, y0, w, h, barn ? P.barn : pickRoof(), barn ? 'barn' : 'house');
    }
    if (vil.houses.length >= 2) villages.push(vil);
  }

  // Фарбування.
  const snowE = Math.max(0.9, 0.74 + (eMax - 0.74) * 0.72);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const isWood = (t) => t === T.FOREST || t === T.TREES;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const t = type[i];
      const b = bayer(x, y);
      let col;
      let shade = true;
      switch (t) {
        case T.SEA: {
          const dd = -coast[i] + (b - 0.5) * 3.2;
          col = P.sea[dd < 2 ? 4 : dd < 6 ? 3 : dd < 13 ? 2 : dd < 24 ? 1 : 0];
          if (-coast[i] < 1 && hash2(x, y, 3) < 0.6) col = P.foam;
          else if (((x + y * 3) % 13 === 0) && hash2(x >> 2, y, 7) < 0.25) col = mul(col, 1.12);
          shade = false;
          break;
        }
        case T.RIVER:
          col = riverD[i] < -1.3 ? P.river : P.river2;
          if ((x * 2 + y) % 9 === 0 && hash2(x, y >> 1, 9) < 0.3) col = mul(col, 1.14);
          shade = false;
          break;
        case T.SAND: col = hash2(x, y, 4) < 0.3 ? P.sand2 : P.sand; break;
        case T.GRASS: {
          const v = nA.n2(x / 6, y / 6);
          col = riverD[i] < 6 ? P.meadow : v + (b - 0.5) * 0.25 > 0.5 ? P.grass2 : P.grass;
          if (riverD[i] < 2.5 && hash2(x, y, 5) < 0.25) col = P.reed;
          break;
        }
        case T.FIELD: {
          const s = seeds[fieldId[i]];
          const pal = P.crops[s.crop];
          let stripe = s.dir === 0 ? y % 3 === 0 : s.dir === 1 ? x % 3 === 0 : (x + y) % 4 === 0;
          if (s.crop === 1) stripe = x % 3 === ((y / 3 | 0) & 1) && y % 3 === 0;
          col = stripe ? pal[1] : pal[0];
          break;
        }
        case T.FOREST: case T.TREES: {
          const v = nA.n2(x / 1.7 + 30, y / 1.7) + (b - 0.5) * 0.15;
          let k = v < 0.32 ? 0 : v < 0.55 ? 1 : v < 0.78 ? 2 : 3;
          if (!isWood(at(x - 1, y - 1))) k = Math.min(3, k + 1);
          if (!isWood(at(x + 1, y + 1))) k = Math.max(0, k - 1);
          col = P.forest[k];
          break;
        }
        case T.HILL: col = hash2(x, y, 6) < 0.05 ? P.rock[2] : nA.n2(x / 5, y / 5) > 0.55 ? P.grass2 : P.grass; break;
        case T.MOUNT: {
          const e = elev[i];
          const g = (elev[Math.max(0, i - 2 * W - 2)] - elev[Math.min(N - 1, i + 2 * W + 2)]) * 26 + (nC.n2(x / 2.5, y / 2.5) - 0.5) * 0.9 + (b - 0.5) * 0.7;
          if (e > snowE + (nB.n2(x / 4, y / 4) - 0.5) * 0.05) col = g > -0.15 ? P.snow : P.snowS;
          else col = P.rock[clamp(Math.round(1.6 + g * 1.4), 0, 3)];
          shade = false;
          break;
        }
        case T.ROAD: col = asphalt[i] ? ((x + y) % 5 === 0 ? P.asphaltL : P.asphalt) : P.road; break;
        case T.BRIDGE: {
          const side = at(x - 1, y) === T.RIVER || at(x + 1, y) === T.RIVER || at(x, y - 1) === T.RIVER || at(x, y + 1) === T.RIVER;
          col = side && hash2(x, y, 2) < 0.5 ? P.rail : P.bridge;
          shade = false;
          break;
        }
        case T.URBAN: {
          const u = urb[i];
          if (u === U.STREET) { col = P.street; shade = false; break; }
          if (u === U.AVE) { col = P.avenue; shade = false; break; }
          if (u === U.PAVE) { col = (x + y) % 2 ? P.pave : mul(P.pave, 0.94); break; }
          if (u === U.PARK) { col = hash2(x, y, 23) < 0.55 ? P.forest[2] : P.park; break; }
          const v = nA.n2(x / 2.5, y / 2.5); col = v > 0.66 ? P.yard : v > 0.42 ? P.urban2 : P.urban; if (hash2(x, y, 21) < 0.06) col = P.forest[2];
          break;
        }
        case T.PAVE: col = (x + y) % 2 ? P.pave : mul(P.pave, 0.94); break;
        default: col = P.urban;
      }
      if (shade && t !== T.HOUSE) {
        const e0 = elev[Math.max(0, i - W - 1)], e1 = elev[Math.min(N - 1, i + W + 1)];
        const k = t === T.MOUNT ? 30 : 20;
        const s = clamp(Math.round((e0 - e1) * k * 2 + (b - 0.5)) / 2, -1.5, 1.5);
        if (s) col = mul(col, 1 + s * 0.09);
      }
      d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; d[i * 4 + 3] = 255;
    }
  }
  // Тіні дерев (на південний схід).
  for (let y = H - 1; y > 0; y--) {
    for (let x = W - 1; x > 0; x--) {
      const i = y * W + x;
      const t = type[i];
      if (isWood(t) || t === T.SEA || t === T.RIVER || t === T.HOUSE || t === T.MOUNT) continue;
      if (isWood(type[i - W - 1])) darken(d, i, 0.7);
    }
  }
  const paintHouse = (hs) => {
    for (let y = hs.y; y < hs.y + hs.h; y++) {
      for (let x = hs.x; x < hs.x + hs.w; x++) {
        let c = hs.roof;
        if (y === hs.y || x === hs.x) c = mul(c, 1.14);
        if (hs.w >= 3 && hs.h >= 3 && !hs.big && y === hs.y + 1) c = mul(c, 0.82);
        if (hs.big && (x + y) % 3 === 0) c = mul(c, 0.9);
        put(d, y * W + x, c);
      }
    }
    for (let y = hs.y + 1; y <= hs.y + hs.h; y++) if (hs.x + hs.w < W && type[y * W + hs.x + hs.w] !== T.HOUSE) darken(d, y * W + hs.x + hs.w, 0.6);
    for (let x = hs.x + 1; x <= hs.x + hs.w; x++) if (hs.y + hs.h < H && type[(hs.y + hs.h) * W + x] !== T.HOUSE) darken(d, (hs.y + hs.h) * W + x, 0.6);
  };
  for (const c of cities) c.houses.forEach(paintHouse);
  for (const v of villages) v.houses.forEach(paintHouse);
  for (const c of cities) if (c.cap) paintLandmark(d, W, c);
  ctx.putImageData(img, 0, 0);

  // Іскри на воді й піна для анімації.
  const sparkles = [], foam = [];
  for (let k = 0; k < 4000 && sparkles.length < 420; k++) {
    const x = Math.floor(R() * W), y = Math.floor(R() * H);
    const t = type[y * W + x];
    if ((t === T.SEA && coast[y * W + x] < -2) || t === T.RIVER) sparkles.push([x, y, R() * 10]);
  }
  for (let y = 1; y < H - 1; y += 1) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (type[i] !== T.SEA) continue;
      if (coast[i] > -1.5 && hash2(x, y, 11) < 0.5) foam.push([x, y, hash2(x, y, 12) * 6.28]);
    }
  }

  const buildable = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const t = type[i];
    buildable[i] = t === T.GRASS || t === T.FIELD || t === T.FOREST || t === T.TREES || t === T.HILL || t === T.SAND ? 1 : 0;
  }

  const houses = [];
  for (const c of cities) houses.push(...c.houses);
  for (const v of villages) houses.push(...v.houses);
  return { W, H, spec, type, elev, coast, riverD, buildable, canvas, ctx, img, cities, roads, villages, sparkles, foam, urb, asphalt, fieldId, fields: seeds, vor, FC, fgw: gw, fgh: gh, houses, snowE, craters: [], ruins: [], ver: 0 };
}

function mul(c, k) { return [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)]; }
function put(d, i, c) { d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; }
function darken(d, i, k) { d[i * 4] *= k; d[i * 4 + 1] *= k; d[i * 4 + 2] *= k; }

function paintLandmark(d, W, c) {
  // Ратуша з куполом.
  const x0 = c.x - 1, y0 = c.y - 1;
  const dome = [[0xd9, 0xb0, 0x45], [0xf0, 0xd0, 0x6a], [0xa8, 0x82, 0x2c]];
  const pat = [[1, 1, 0], [1, 0, 2], [0, 2, 2]];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) put(d, (y0 + y) * W + x0 + x, dome[pat[y][x]]);
  darken(d, (y0 + 3) * W + x0 + 1, 0.6); darken(d, (y0 + 3) * W + x0 + 2, 0.6); darken(d, (y0 + 3) * W + x0 + 3, 0.6);
  darken(d, (y0 + 1) * W + x0 + 3, 0.6); darken(d, (y0 + 2) * W + x0 + 3, 0.6);
}

// Території: кожен піксель належить найближчому місту (столиці «важчі»).
export function territory(map, cities) {
  const { W, H, type } = map;
  const own = new Int8Array(W * H);
  const cid = new Int16Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let best = 1e9, bi = 0;
      for (let k = 0; k < cities.length; k++) {
        const c = cities[k];
        const dd = Math.hypot(x - c.x, y - c.y) - c.lvl * 5;
        if (dd < best) { best = dd; bi = k; }
      }
      cid[y * W + x] = bi;
      own[y * W + x] = cities[bi].owner;
    }
  }
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const cx = cv.getContext('2d');
  const im = cx.createImageData(W, H);
  const d = im.data;
  const tint = [hex(SIDES[0].a), hex(SIDES[1].a), hex(SIDES[2].a)];
  const tintA = [24, 30, 0];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (type[i] === T.SEA) continue;
      const o = own[i];
      let border = false, front = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const o2 = own[yy * W + xx];
        if (o2 !== o) { border = true; if (o2 !== 2 && o !== 2) front = true; }
      }
      const c = tint[o];
      if (border) {
        const on = front ? ((x + y) >> 1) % 3 !== 0 : (x + y) % 3 === 0;
        if (on) { d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = front ? 230 : 150; continue; }
      }
      if (tintA[o]) { d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = tintA[o]; }
    }
  }
  cx.putImageData(im, 0, 0);
  return { own, cid, canvas: cv };
}

// Вирва від вибуху — назавжди лишається на мапі.
export function stampCrater(map, x, y, r, seed) {
  const { W, H, img, type } = map;
  const d = img.data;
  x = Math.round(x); y = Math.round(y);
  const t0 = type[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)];
  if (t0 === T.SEA || t0 === T.RIVER) return false;
  const rr = Math.ceil(r + 1);
  for (let yy = y - rr; yy <= y + rr; yy++) {
    for (let xx = x - rr; xx <= x + rr; xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const i = yy * W + xx;
      const t = type[i];
      if (t === T.SEA || t === T.RIVER) continue;
      const dd = Math.hypot(xx - x, yy - y) + (hash2(xx, yy, seed) - 0.5) * 1.6;
      if (dd > r) continue;
      const k = dd < r * 0.45 ? 0.38 : dd < r * 0.75 ? 0.6 : 0.8;
      d[i * 4] *= k; d[i * 4 + 1] *= k * 0.97; d[i * 4 + 2] *= k * 0.92;
      if (dd < r * 0.4 && hash2(xx, yy, seed + 1) < 0.3) { d[i * 4] = 28; d[i * 4 + 1] = 24; d[i * 4 + 2] = 20; }
    }
  }
  map.ctx.putImageData(img, 0, 0, x - rr, y - rr, rr * 2 + 1, rr * 2 + 1);
  map.craters.push({ x, y, r, seed });
  if (map.onDirty) map.onDirty(x - rr - 1, y - rr - 1, x + rr + 1, y + rr + 1);
  return true;
}

// Обгорілий дах у місті.
export function burnHouse(map, hs) {
  const { W, img } = map;
  const d = img.data;
  for (let y = hs.y; y < hs.y + hs.h; y++) {
    for (let x = hs.x; x < hs.x + hs.w; x++) {
      const i = y * W + x;
      const k = hash2(x, y, 77) < 0.5 ? 0.3 : 0.45;
      d[i * 4] = d[i * 4] * k + 10; d[i * 4 + 1] = d[i * 4 + 1] * k + 8; d[i * 4 + 2] = d[i * 4 + 2] * k + 6;
    }
  }
  map.ctx.putImageData(img, 0, 0, hs.x, hs.y, hs.w, hs.h);
  hs.burnt = true;
  if (map.onDirty) map.onDirty(hs.x - 2, hs.y - 2, hs.x + hs.w + 3, hs.y + hs.h + 3);
}

// Руїни на місці знищеної будівлі.
export function stampRuin(map, x, y, seed) {
  const { W, H, img } = map;
  const d = img.data;
  x = Math.round(x); y = Math.round(y);
  for (let yy = y - 4; yy <= y + 4; yy++) {
    for (let xx = x - 4; xx <= x + 4; xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const dd = Math.hypot(xx - x, yy - y);
      if (dd > 4.3) continue;
      const i = yy * W + xx;
      const h = hash2(xx, yy, seed);
      if (h < 0.45) { const g = 40 + h * 80; d[i * 4] = g; d[i * 4 + 1] = g * 0.95; d[i * 4 + 2] = g * 0.9; } else { d[i * 4] *= 0.55; d[i * 4 + 1] *= 0.55; d[i * 4 + 2] *= 0.52; }
    }
  }
  map.ctx.putImageData(img, 0, 0, x - 4, y - 4, 9, 9);
  map.ruins.push({ x, y, seed });
  if (map.onDirty) map.onDirty(x - 6, y - 6, x + 6, y + 6);
}
