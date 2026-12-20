// Детальний шар карти: коли гравець наближає камеру, земля малюється вчетверо дрібнішими
// пікселями — окремі дерева з тінями, рядки на полях, плавні береги, дороги з розміткою,
// мости, вулиці з тротуарами, будинки з дахами, вікнами й дверима, багатоповерхівки, заводи.
// Карта ріжеться на шматки 32×32 одиниці, які малюються ліниво і зберігаються в кеші.
import { makeNoise, hash2, bayer, clamp, hex } from './util.js';
import { T, U, PAL } from './map.js';

export const D = 4; // детальних пікселів на одиницю світу
export const CS = 32; // розмір шматка в одиницях світу
const CP = CS * D;

const h = (s) => hex(s);
const G = {
  grass: ['#5c883c', '#679244', '#729c4b', '#7ea654'].map(h),
  meadow: ['#73a14c', '#7fab55', '#8bb45e', '#97bd68'].map(h),
  lawn: ['#679b45', '#73a54d', '#80af57'].map(h),
  tuft: h('#4b7532'), flowerY: h('#ecd767'), flowerW: h('#f0f0e4'), flowerR: h('#d9654d'),
  floor: ['#38582a', '#3f6030', '#466836'].map(h),
  forest: [['#183016', '#26491f', '#36602b', '#4c7a39'], ['#1c3518', '#2c5022', '#3e6a2e', '#55853e']].map((p) => p.map(h)),
  garden: [['#2b5523', '#3b6e2e', '#4f8a3b', '#6aa34d'], ['#3a5a22', '#4f7a2c', '#67953a', '#84ad4c'], ['#2f5a33', '#3f7443', '#558f55', '#73a96c']].map((p) => p.map(h)),
  mud: [h('#857f56'), h('#77724c')],
  sand: [h('#dcc893'), h('#d0bb84'), h('#c4ad76')],
  river: [h('#2f6c9c'), h('#3a7aab'), h('#4b8bb8'), h('#64a0c6')],
  sea: ['#173858', '#1d4369', '#24507a', '#2c5f8a', '#3a77a3'].map(h),
  foam: h('#d8eef2'),
  asph: [h('#5a5956'), h('#62615d'), h('#6d6c67')],
  walk: [h('#aba79b'), h('#9d998d')],
  hedge: h('#3f6c2e'),
  plaza: [h('#c4bca8'), h('#b6ae99')],
  veg: [h('#7b5b3d'), h('#6b4e33'), h('#6e9a44')],
  dirt: [h('#b39c71'), h('#a38d64'), h('#917c56')],
  edge: h('#cfc9b8'), dash: h('#e6cf5c'), deck: [h('#938c80'), h('#7f796e')], rail: h('#3b3732'),
  rubble: [h('#6e6a64'), h('#57534e'), h('#86817a'), h('#7a4b3a')],
  pit: [h('#2d2721'), h('#1d1915')],
};
const WALL = ['#e4ddcc', '#d8c9a8', '#ced3d6', '#e9dab2', '#cbb99d', '#dcd0bd'].map(h);
const APTW = ['#d8d2c6', '#c4ccd2', '#bab2a4', '#a96a52', '#d8c8a2', '#b9c4bd'].map(h);
const WIN = [h('#5b7d9c'), h('#7ea4c4'), h('#3f5670'), h('#9cc1dc')];
const DOOR = h('#6b4a33');

const mulc = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];

function bil(a, W, H, fx, fy) {
  let x = fx - 0.5, y = fy - 0.5;
  if (x < 0) x = 0; else if (x > W - 1.001) x = W - 1.001;
  if (y < 0) y = 0; else if (y > H - 1.001) y = H - 1.001;
  const x0 = x | 0, y0 = y | 0, tx = x - x0, ty = y - y0;
  const i = y0 * W + x0;
  const a0 = a[i] + (a[i + 1] - a[i]) * tx, a1 = a[i + W] + (a[i + W + 1] - a[i + W]) * tx;
  return a0 + (a1 - a0) * ty;
}

export class Detail {
  constructor(map) {
    this.map = map;
    this.cw = Math.ceil(map.W / CS);
    this.ch = Math.ceil(map.H / CS);
    this.cache = new Map();
    this.want = [];
    this.max = 140;
    const seed = (map.spec.seed || 1) * 13 + 7;
    this.nA = makeNoise(seed + 101);
    this.nB = makeNoise(seed + 102);
    // Відрізки доріг і будинки — по шматках.
    this.segs = Array.from({ length: this.cw * this.ch }, () => []);
    for (const r of map.roads) {
      let cum = 0;
      for (let k = 0; k < r.pts.length - 1; k++) {
        const [ax, ay] = r.pts[k], [bx, by] = r.pts[k + 1];
        const L = Math.hypot(bx - ax, by - ay);
        const sg = { ax, ay, bx, by, c0: cum, L, main: r.main };
        cum += L;
        this.bucket(this.segs, Math.min(ax, bx) - 2, Math.min(ay, by) - 2, Math.max(ax, bx) + 2, Math.max(ay, by) + 2, sg);
      }
    }
    this.hs = Array.from({ length: this.cw * this.ch }, () => []);
    for (const hs of map.houses) this.bucket(this.hs, hs.x - 3, hs.y - 3, hs.x + hs.w + 9, hs.y + hs.h + 9, hs);
    for (const c of map.cities) if (c.landmark) this.bucket(this.hs, c.x - 5, c.y - 5, c.x + 9, c.y + 9, { x: c.x - 1, y: c.y - 1, w: 3, h: 3, kind: 'hall', seed: c.id, city: c });
  }

  bucket(arr, x0, y0, x1, y1, v) {
    const a = clamp(Math.floor(x0 / CS), 0, this.cw - 1), b = clamp(Math.floor(x1 / CS), 0, this.cw - 1);
    const c = clamp(Math.floor(y0 / CS), 0, this.ch - 1), d = clamp(Math.floor(y1 / CS), 0, this.ch - 1);
    for (let cy = c; cy <= d; cy++) for (let cx = a; cx <= b; cx++) arr[cy * this.cw + cx].push(v);
  }

  // Поля — це комірки Вороного; тут вони рахуються в дрібних пікселях, тож межі рівні, а не сходинками.
  // Повертає 0 — поле (id у this.fid), 1 — лісосмуга, 2 — травʼяна межа.
  classify(fx, fy) {
    const m = this.map, FC = m.FC, gw = m.fgw, gh = m.fgh, seeds = m.fields;
    const x = fx - 0.5, y = fy - 0.5;
    const gx0 = Math.floor(x / FC), gy0 = Math.floor(y / FC);
    let d1 = 1e9, d2 = 1e9, i1 = 0, i2 = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const gy = gy0 + dy;
      if (gy < 0 || gy >= gh) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const gx = gx0 + dx;
        if (gx < 0 || gx >= gw) continue;
        const k = gy * gw + gx, sd = seeds[k];
        const dd = (x - sd.x) ** 2 + (y - sd.y) ** 2;
        if (dd < d1) { d2 = d1; i2 = i1; d1 = dd; i1 = k; } else if (dd < d2) { d2 = dd; i2 = k; }
      }
    }
    this.fid = i1;
    if (Math.sqrt(d2) - Math.sqrt(d1) < 1.05) return hash2(Math.min(i1, i2), Math.max(i1, i2), m.spec.seed) < 0.55 ? 1 : 2;
    return 0;
  }

  // Шматок для показу (або null, поки його не намальовано).
  get(cx, cy) {
    const k = cy * 1000 + cx;
    const e = this.cache.get(k);
    if (e) {
      this.cache.delete(k);
      this.cache.set(k, e);
      if (e.stale) this.want.push(k);
      return e;
    }
    this.want.push(k);
    return null;
  }

  // Домалювати потрібні шматки в межах бюджету часу.
  work(ms) {
    const t0 = performance.now();
    let n = 0;
    for (const k of this.want) {
      if (n > 0 && performance.now() - t0 > ms) break;
      const e = this.cache.get(k);
      if (e && !e.stale) continue;
      const cv = this.paint(k % 1000, Math.floor(k / 1000));
      this.cache.set(k, { cv, stale: false });
      n++;
    }
    while (this.cache.size > this.max) this.cache.delete(this.cache.keys().next().value);
    this.want.length = 0;
    return n;
  }

  dirty(x0, y0, x1, y1) {
    const a = clamp(Math.floor(x0 / CS), 0, this.cw - 1), b = clamp(Math.floor(x1 / CS), 0, this.cw - 1);
    const c = clamp(Math.floor(y0 / CS), 0, this.ch - 1), d = clamp(Math.floor(y1 / CS), 0, this.ch - 1);
    for (let cy = c; cy <= d; cy++) for (let cx = a; cx <= b; cx++) { const e = this.cache.get(cy * 1000 + cx); if (e) e.stale = true; }
  }

  paint(cx, cy) {
    const m = this.map, W = m.W, H = m.H, type = m.type, urb = m.urb;
    const { nA, nB } = this;
    const wx0 = cx * CS, wy0 = cy * CS;
    const gx0 = wx0 * D, gy0 = wy0 * D;
    const cv = document.createElement('canvas');
    cv.width = CP; cv.height = CP;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(CP, CP);
    const d = img.data;
    // Що лежить у пікселі: 0 земля, 1 вода, 2 дорога, 3 будинок, 4 вулиця, 5 дерево.
    const kind = new Uint8Array(CP * CP);
    const tAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? T.SEA : type[y * W + x]);
    const isSt = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const u = urb[y * W + x]; return u === U.STREET || u === U.AVE; };
    const set = (o, c) => { d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; };
    const mul = (o, k) => { d[o] *= k; d[o + 1] *= k; d[o + 2] *= k; };
    const P = PAL;

    // 1. Земля, вода, вулиці.
    for (let py = 0; py < CP; py++) {
      const gy = gy0 + py, fy = wy0 + (py + 0.5) / D, y = Math.floor(fy), sy = py % D;
      for (let px = 0; px < CP; px++) {
        const gx = gx0 + px, fx = wx0 + (px + 0.5) / D, x = Math.floor(fx), sx = px % D;
        const p = py * CP + px, o = p * 4;
        d[o + 3] = 255;
        if (x >= W || y >= H) { set(o, G.sea[0]); kind[p] = 1; continue; }
        const i = y * W + x;
        let t = type[i];
        const b = bayer(gx, gy);
        // Море з плавним берегом.
        const c0 = m.coast[i];
        if (c0 < 5) {
          const cst = bil(m.coast, W, H, fx, fy) + (nB.n2(gx / 7, gy / 7) - 0.5) * 0.7;
          if (cst < 0) {
            const dd = -cst + (b - 0.5) * 2.4;
            let col = G.sea[dd < 1.6 ? 4 : dd < 5 ? 3 : dd < 12 ? 2 : dd < 22 ? 1 : 0];
            if (-cst < 0.35) col = G.foam;
            else if (-cst < 0.8 && hash2(gx, gy, 3) < 0.4) col = G.foam;
            else if ((gy + Math.floor(nA.n2(gx / 37, gy / 13) * 14)) % 9 === 0 && hash2(gx >> 3, gy, 7) < 0.5) col = mulc(col, 1.12);
            set(o, col); kind[p] = 1; continue;
          }
          if (t === T.SEA) t = T.SAND;
        } else if (t === T.SEA) { set(o, G.sea[0]); kind[p] = 1; continue; }
        // Річка з плавними берегами.
        const r0 = m.riverD[i];
        if (r0 < 3) {
          const rv = bil(m.riverD, W, H, fx, fy) + (nB.n2(gx / 5, gy / 5) - 0.5) * 0.4;
          if (rv < 0 && t !== T.URBAN && t !== T.HOUSE) {
            let col = rv < -1.4 ? G.river[0] : rv < -0.8 ? G.river[1] : rv < -0.3 ? G.river[2] : G.river[3];
            if (rv < -0.5 && hash2(gx >> 2, gy, 9) < 0.05) col = mulc(col, 1.15);
            set(o, col); kind[p] = 1; continue;
          }
          if (t === T.RIVER || t === T.BRIDGE) t = T.GRASS;
          if (rv < 0.5 && (t === T.GRASS || t === T.FIELD || t === T.HILL || t === T.ROAD)) { set(o, G.mud[(b > 0.5) | 0]); if (hash2(gx, gy, 31) < 0.12) set(o, G.tuft); continue; }
        }
        if (t === T.RIVER || t === T.BRIDGE) t = T.GRASS;
        let fid = -1;
        if (m.vor[i] && (t === T.FIELD || t === T.TREES || t === T.GRASS)) {
          const c = this.classify(fx, fy);
          t = c === 0 ? T.FIELD : c === 1 ? T.TREES : T.GRASS;
          fid = this.fid;
        }
        let col;
        let shade = true;
        switch (t) {
          case T.SAND: {
            const v = (gx + gy * 2 + Math.floor(nA.n2(gx / 20, gy / 20) * 10)) % 7;
            col = v === 0 ? G.sand[2] : hash2(gx, gy, 4) < 0.25 ? G.sand[1] : G.sand[0];
            break;
          }
          case T.FIELD: {
            const s = m.fields[fid >= 0 ? fid : m.fieldId[i]];
            const pal = P.crops[s.crop];
            if (s.crop === 1) {
              const a = gx & 3, c = gy & 3;
              col = a === 1 && c === 1 ? pal[1] : (a === 1 && c !== 3) || (c === 1 && a !== 3) ? pal[0] : h2g(gx, gy);
            } else {
              const row = s.dir === 0 ? gy % 4 : s.dir === 1 ? gx % 4 : (gx + gy) % 5;
              col = row === 0 ? pal[1] : row === 1 ? mulc(pal[0], 0.95) : pal[0];
              if (hash2(gx, gy, 17) < 0.07) col = mulc(col, 1.07);
            }
            col = mulc(col, 0.95 + nA.n2(gx / 40, gy / 40) * 0.1);
            break;
          }
          case T.FOREST: case T.TREES: col = G.floor[(nA.n2(gx / 3, gy / 3) * 2.99) | 0]; break;
          case T.MOUNT: {
            const e = bil(m.elev, W, H, fx, fy);
            const g = (bil(m.elev, W, H, fx - 0.7, fy - 0.7) - bil(m.elev, W, H, fx + 0.7, fy + 0.7)) * 30 + (nA.n2(gx / 9, gy / 9) - 0.5) * 0.8 + (b - 0.5) * 0.5;
            if (e > m.snowE + (nB.n2(gx / 16, gy / 16) - 0.5) * 0.05) col = g > -0.15 ? P.snow : P.snowS;
            else col = P.rock[clamp(Math.round(1.6 + g * 1.4), 0, 3)];
            shade = false;
            break;
          }
          case T.URBAN: case T.HOUSE: {
            const u = urb[i];
            shade = false;
            if (u === U.STREET || u === U.AVE) {
              const side = (sx === 0 && !isSt(x - 1, y)) || (sx === D - 1 && !isSt(x + 1, y)) || (sy === 0 && !isSt(x, y - 1)) || (sy === D - 1 && !isSt(x, y + 1));
              if (side) col = G.walk[(gx + gy) % 5 === 0 ? 1 : 0];
              else { col = G.asph[u === U.AVE ? 0 : 1]; if (hash2(gx, gy, 19) < 0.05) col = G.asph[2]; }
              kind[p] = 4;
            } else if (u === U.PAVE) {
              col = G.plaza[((gx >> 1) + (gy >> 1)) & 1];
            } else if (u === U.PARK) {
              col = G.lawn[(nA.n2(gx / 4, gy / 4) * 2.99) | 0];
              if (((gx + gy) % 23 === 0 || (gx - gy + 1000) % 23 === 0) && hash2(gx >> 3, gy >> 3, 5) < 0.5) col = G.plaza[1];
            } else {
              // Подвір'я: газон, городи, живопліт біля вулиці.
              const hy = hash2(x >> 1, y >> 1, 29);
              if (hy < 0.22 && t === T.URBAN) col = G.veg[gy % 3 === 0 ? 2 : (gx + gy) % 2];
              else col = G.lawn[(nA.n2(gx / 5, gy / 5) * 2.99) | 0];
              if ((sx === 0 && isSt(x - 1, y)) || (sx === D - 1 && isSt(x + 1, y)) || (sy === 0 && isSt(x, y - 1)) || (sy === D - 1 && isSt(x, y + 1))) col = G.hedge;
            }
            break;
          }
          default: {
            // Трава (а також узбіччя доріг і пагорби).
            const near = r0 < 7;
            const v = nA.n2(gx / 14, gy / 14) * 0.6 + nB.n2(gx / 5, gy / 5) * 0.4 + (b - 0.5) * 0.18;
            const pal = near ? G.meadow : G.grass;
            col = pal[v < 0.38 ? 0 : v < 0.52 ? 1 : v < 0.66 ? 2 : 3];
            const hh = hash2(gx, gy, 13);
            if (hh < 0.02) col = G.tuft;
            else if (hh > 0.9975) col = hh > 0.9992 ? G.flowerR : hh > 0.9985 ? G.flowerW : G.flowerY;
            if (t === T.HILL && hash2(gx >> 1, gy >> 1, 6) < 0.04) col = P.rock[2];
          }
        }
        if (shade) {
          const k = (bil(m.elev, W, H, fx - 0.5, fy - 0.5) - bil(m.elev, W, H, fx + 0.5, fy + 0.5)) * 38;
          if (k > 0.01 || k < -0.01) col = mulc(col, 1 + clamp(k, -0.15, 0.15));
        }
        set(o, col);
      }
    }

    // 2. Дороги поверх землі (у містах їх замінюють вулиці).
    const segs = this.segs[cy * this.cw + cx];
    if (segs.length) {
      const best = new Float32Array(CP * CP).fill(9);
      const along = new Float32Array(CP * CP);
      const main = new Uint8Array(CP * CP);
      for (const sg of segs) {
        const bw = (sg.main ? 1.05 : 0.62) + 0.5;
        const x0 = Math.max(0, Math.floor((Math.min(sg.ax, sg.bx) - bw - wx0) * D)), x1 = Math.min(CP - 1, Math.ceil((Math.max(sg.ax, sg.bx) + bw - wx0) * D));
        const y0 = Math.max(0, Math.floor((Math.min(sg.ay, sg.by) - bw - wy0) * D)), y1 = Math.min(CP - 1, Math.ceil((Math.max(sg.ay, sg.by) + bw - wy0) * D));
        if (x0 > x1 || y0 > y1) continue;
        const dx = sg.bx - sg.ax, dy = sg.by - sg.ay, L2 = dx * dx + dy * dy || 1e-6;
        for (let py = y0; py <= y1; py++) {
          const fy = wy0 + (py + 0.5) / D;
          for (let px = x0; px <= x1; px++) {
            const fx = wx0 + (px + 0.5) / D;
            let t = ((fx - sg.ax) * dx + (fy - sg.ay) * dy) / L2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = sg.ax + dx * t - fx, ey = sg.ay + dy * t - fy;
            const dist = Math.sqrt(ex * ex + ey * ey);
            const p = py * CP + px;
            if (dist < bw && dist < best[p]) { best[p] = dist; along[p] = sg.c0 + t * sg.L; main[p] = sg.main ? 1 : 0; }
          }
        }
      }
      for (let p = 0; p < CP * CP; p++) {
        const bd = best[p];
        if (bd >= 9) continue;
        const px = p % CP, py = (p / CP) | 0;
        const x = Math.floor(wx0 + (px + 0.5) / D), y = Math.floor(wy0 + (py + 0.5) / D);
        const t = tAt(x, y);
        if (t === T.URBAN || t === T.HOUSE) continue;
        const o = p * 4, gx = gx0 + px, gy = gy0 + py;
        const mn = main[p], hw = mn ? 1.05 : 0.62;
        if (kind[p] === 1) {
          if (bd < hw + 0.45) {
            if (bd > hw + 0.2) set(o, G.rail);
            else set(o, G.deck[Math.floor(along[p] * D) % 6 === 0 ? 1 : 0]);
            kind[p] = 2;
          }
          continue;
        }
        if (bd < hw) {
          if (mn) {
            if (bd > hw - 0.22) set(o, G.edge);
            else if (bd < 0.12 && Math.floor(along[p] * 2.2) % 2 === 0) set(o, G.dash);
            else set(o, hash2(gx, gy, 37) < 0.06 ? G.asph[2] : G.asph[0]);
          } else {
            if (bd > hw - 0.18) set(o, G.dirt[1]);
            else if (Math.abs(bd - 0.3) < 0.09) set(o, G.dirt[2]);
            else set(o, hash2(gx, gy, 37) < 0.08 ? G.dirt[1] : G.dirt[0]);
          }
          kind[p] = 2;
        } else if (bd < hw + 0.25) mul(o, 0.86);
      }
    }

    // 3. Дерева: тіні, потім крони згори вниз.
    const TS = 4;
    const trees = [];
    const ca = Math.floor((gx0 - 8) / TS), cb = Math.floor((gx0 + CP + 8) / TS);
    const cc = Math.floor((gy0 - 8) / TS), cd = Math.floor((gy0 + CP + 8) / TS);
    for (let ty = cc; ty <= cd; ty++) {
      for (let tx = ca; tx <= cb; tx++) {
        const h1 = hash2(tx, ty, 41), h2 = hash2(tx, ty, 42), h3 = hash2(tx, ty, 43);
        const gx = tx * TS + 0.5 + h1 * 3, gy = ty * TS + 0.5 + h2 * 3;
        const x = Math.floor(gx / D), y = Math.floor(gy / D);
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        const i = y * W + x, u = urb[i];
        let t = type[i];
        if (m.vor[i] && (t === T.FIELD || t === T.TREES || t === T.GRASS)) { const c = this.classify(gx / D, gy / D); t = c === 0 ? T.FIELD : c === 1 ? T.TREES : T.GRASS; }
        let prob, r, pal;
        if (t === T.FOREST) { prob = 0.97; r = 2.2 + h3 * 1.4; pal = G.forest[(h3 * 7) & 1]; }
        else if (t === T.TREES) { prob = 0.92; r = 2.0 + h3 * 1.3; pal = G.forest[(h3 * 5) & 1]; }
        else if (t === T.URBAN && u === U.PARK) { prob = 0.55; r = 1.8 + h3 * 1.4; pal = G.garden[(h3 * 11) % 3 | 0]; }
        else if (t === T.URBAN && !u) { prob = 0.18; r = 1.4 + h3 * 1.1; pal = G.garden[(h3 * 11) % 3 | 0]; }
        else if (t === T.URBAN && u === U.PAVE) { prob = 0.05; r = 1.3 + h3 * 0.5; pal = G.garden[0]; }
        else if (t === T.GRASS) { prob = m.riverD[i] < 8 ? 0.06 : 0.022; r = 1.7 + h3 * 1.2; pal = G.garden[(h3 * 11) % 3 | 0]; }
        else if (t === T.HILL) { prob = 0.04; r = 1.6 + h3; pal = G.forest[1]; }
        else continue;
        if (hash2(tx, ty, 44) > prob) continue;
        if (m.coast[i] < 1 || m.riverD[i] < 1) continue;
        if (t !== T.URBAN) {
          const n1 = type[i - 1], n2 = type[i + 1], n3 = type[i - W], n4 = type[i + W];
          if (n1 === T.ROAD || n2 === T.ROAD || n3 === T.ROAD || n4 === T.ROAD || t === T.ROAD) continue;
        }
        trees.push([gx - gx0, gy - gy0, r, pal, h3]);
      }
    }
    if (trees.length) {
      const sh = new Uint8Array(CP * CP);
      for (const [tx, ty, r] of trees) {
        const ex = tx + r * 0.6, ey = ty + r * 0.75, rx = r * 1.05, ry = r * 0.85;
        for (let yy = Math.max(0, Math.floor(ey - ry)); yy <= Math.min(CP - 1, Math.ceil(ey + ry)); yy++) {
          for (let xx = Math.max(0, Math.floor(ex - rx)); xx <= Math.min(CP - 1, Math.ceil(ex + rx)); xx++) {
            const a = (xx + 0.5 - ex) / rx, c = (yy + 0.5 - ey) / ry;
            if (a * a + c * c <= 1) sh[yy * CP + xx] = 1;
          }
        }
      }
      for (let p = 0; p < CP * CP; p++) if (sh[p]) mul(p * 4, kind[p] === 1 ? 0.82 : 0.62);
      for (const [tx, ty, r, pal, h3] of trees) {
        const v = 0.92 + h3 * 0.16;
        for (let yy = Math.max(0, Math.floor(ty - r)); yy <= Math.min(CP - 1, Math.ceil(ty + r)); yy++) {
          for (let xx = Math.max(0, Math.floor(tx - r)); xx <= Math.min(CP - 1, Math.ceil(tx + r)); xx++) {
            const dx = xx + 0.5 - tx, dy = yy + 0.5 - ty;
            const dd = dx * dx + dy * dy;
            if (dd > r * r) continue;
            const p = yy * CP + xx;
            let l = (-dx * 0.75 - dy * 0.95) / r + (hash2(gx0 + xx, gy0 + yy, 47) - 0.5) * 0.55;
            if (Math.sqrt(dd) > r - 0.85 && dx + dy > -0.3) l = -2;
            const col = pal[l > 0.6 ? 3 : l > 0 ? 2 : l > -0.6 ? 1 : 0];
            d[p * 4] = col[0] * v; d[p * 4 + 1] = col[1] * v; d[p * 4 + 2] = col[2] * v;
            kind[p] = 5;
          }
        }
      }
    }

    // 4. Будинки: тіні, потім стіни й дахи.
    const list = this.hs[cy * this.cw + cx];
    if (list.length) {
      const sh = new Uint8Array(CP * CP);
      const SH = { house: 2, barn: 2, shop: 2, apt: 4, tower: 8, ind: 3, tank: 2, hall: 5 };
      for (const hs of list) {
        const X = (hs.x - wx0) * D, Y = (hs.y - wy0) * D, w = hs.w * D, hh = hs.h * D, s = SH[hs.kind] || 2;
        // Тінь — слід прямокутника, зсунутого на s пікселів по діагоналі.
        for (let yy = Math.max(0, Y + 1); yy <= Math.min(CP - 1, Y + hh + s - 1); yy++) {
          for (let xx = Math.max(0, X + 1); xx <= Math.min(CP - 1, X + w + s - 1); xx++) {
            const u = xx - X, v = yy - Y;
            if (u < w && v < hh) continue;
            if (Math.max(0, u - w + 1, v - hh + 1) <= Math.min(s, u, v)) sh[yy * CP + xx] = 1;
          }
        }
      }
      for (let p = 0; p < CP * CP; p++) if (sh[p] && kind[p] !== 3) mul(p * 4, 0.6);
      for (const hs of list) this.building(d, kind, hs, (hs.x - wx0) * D, (hs.y - wy0) * D, gx0, gy0);
    }

    // 5. Вирви й руїни.
    for (const cr of m.craters) {
      if (cr.x + cr.r + 1 < wx0 || cr.x - cr.r - 1 > wx0 + CS || cr.y + cr.r + 1 < wy0 || cr.y - cr.r - 1 > wy0 + CS) continue;
      const cxp = (cr.x + 0.5 - wx0) * D, cyp = (cr.y + 0.5 - wy0) * D, R = cr.r * D;
      for (let yy = Math.max(0, Math.floor(cyp - R - 3)); yy <= Math.min(CP - 1, Math.ceil(cyp + R + 3)); yy++) {
        for (let xx = Math.max(0, Math.floor(cxp - R - 3)); xx <= Math.min(CP - 1, Math.ceil(cxp + R + 3)); xx++) {
          const p = yy * CP + xx;
          if (kind[p] === 1) continue;
          const dx = xx + 0.5 - cxp, dy = yy + 0.5 - cyp;
          const hh = hash2(gx0 + xx, gy0 + yy, cr.seed);
          const dd = Math.sqrt(dx * dx + dy * dy) / R + (hh - 0.5) * 0.22;
          const o = p * 4;
          if (dd < 0.36) set(o, G.pit[hh < 0.3 ? 1 : 0]);
          else if (dd < 0.72) mul(o, 0.42);
          else if (dd < 0.98) { mul(o, dx + dy < 0 ? 0.95 : 0.7); if (hh < 0.12) set(o, G.rubble[1]); }
          else if (dd < 1.35 && hh < 0.08) set(o, G.rubble[(hh * 40) & 1]);
        }
      }
    }
    for (const ru of m.ruins) {
      if (ru.x + 6 < wx0 || ru.x - 6 > wx0 + CS || ru.y + 6 < wy0 || ru.y - 6 > wy0 + CS) continue;
      const cxp = (ru.x + 0.5 - wx0) * D, cyp = (ru.y + 0.5 - wy0) * D, R = 4.3 * D;
      for (let yy = Math.max(0, Math.floor(cyp - R)); yy <= Math.min(CP - 1, Math.ceil(cyp + R)); yy++) {
        for (let xx = Math.max(0, Math.floor(cxp - R)); xx <= Math.min(CP - 1, Math.ceil(cxp + R)); xx++) {
          const dx = xx + 0.5 - cxp, dy = yy + 0.5 - cyp;
          const hh = hash2(gx0 + xx, gy0 + yy, ru.seed);
          if (Math.sqrt(dx * dx + dy * dy) > R * (0.85 + hh * 0.2)) continue;
          const o = (yy * CP + xx) * 4;
          const hb = hash2((gx0 + xx) >> 1, (gy0 + yy) >> 1, ru.seed + 3);
          if (hb < 0.45) set(o, G.rubble[(hb * 9) & 3]);
          else mul(o, 0.45);
        }
      }
    }

    ctx.putImageData(img, 0, 0);
    return cv;

    function h2g(gx, gy) { return hash2(gx, gy, 51) < 0.5 ? [86, 128, 56] : [74, 114, 48]; }
  }

  // Окремий будинок у пікселях шматка (X, Y — лівий верхній кут).
  building(d, kind, hs, X, Y, gx0, gy0) {
    const w = hs.w * D, H = hs.h * D;
    const sd = hs.seed || 0;
    const put = (xx, yy, c) => {
      const px = X + xx, py = Y + yy;
      if (px < 0 || py < 0 || px >= CP || py >= CP) return;
      const o = (py * CP + px) * 4;
      let col = c;
      if (hs.burnt) {
        const hh = hash2(gx0 + px, gy0 + py, 77);
        col = hh < 0.22 ? [22, 18, 16] : hh > 0.985 ? [214, 98, 34] : [c[0] * 0.3 + 12, c[1] * 0.3 + 10, c[2] * 0.3 + 9];
      }
      d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2];
      kind[py * CP + px] = 3;
    };
    const k = hs.kind;
    if (k === 'tank') {
      const r = Math.min(w, H) / 2 - 0.4, cx = w / 2, cy = H / 2;
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < w; xx++) {
        const dx = xx + 0.5 - cx, dy = yy + 0.5 - cy, dd = Math.sqrt(dx * dx + dy * dy);
        if (dd > r) continue;
        const l = (-dx - dy) / r;
        let c = dd > r - 0.9 ? [118, 122, 118] : l > 0.5 ? [222, 225, 220] : l > -0.3 ? [198, 201, 196] : [168, 172, 167];
        if (dd < 1) c = [90, 94, 92];
        put(xx, yy, c);
      }
      return;
    }
    if (k === 'hall') {
      const cx = w / 2, cy = H / 2 - 1.5;
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < w; xx++) {
        let c;
        if (yy >= H - 4) c = (xx % 2 === 0 || yy === H - 4) ? [236, 229, 212] : [170, 160, 138];
        else c = (xx === 0 || yy === 0 || xx === w - 1) ? [220, 212, 192] : [201, 191, 166];
        const dx = xx + 0.5 - cx, dy = yy + 0.5 - cy, dd = Math.sqrt(dx * dx + dy * dy);
        if (dd < 3.6 && yy < H - 4) { const l = (-dx - dy) / 3.6; c = dd > 2.9 ? [150, 112, 40] : l > 0.35 ? [246, 216, 122] : l > -0.3 ? [217, 176, 69] : [168, 130, 44]; }
        put(xx, yy, c);
      }
      put(Math.floor(cx), 0, [60, 52, 44]); put(Math.floor(cx), 1, [60, 52, 44]);
      return;
    }
    const roof = hs.roof || [140, 140, 140];
    if (k === 'house' || k === 'barn') {
      const wallH = 2, rh = H - wallH;
      const horiz = k === 'barn' || (sd & 1) === 0;
      const wall = k === 'barn' ? [128, 88, 62] : WALL[sd % WALL.length];
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < w; xx++) {
        let c;
        if (yy >= rh) {
          c = wall;
          if (k === 'house' && yy === rh && (xx === 1 || xx === w - 2)) c = WIN[(sd >> 2) & 1];
          if (yy === rh + 1 && xx >= (w >> 1) - 1 && xx <= (w >> 1) - (k === 'barn' ? -1 : 0)) c = DOOR;
          if (xx === 0 || xx === w - 1) c = mulc(c, 0.8);
        } else if (horiz) {
          const mid = rh / 2;
          c = yy < mid ? mulc(roof, 1.12) : mulc(roof, 0.8);
          if (yy === Math.floor(mid) - 1) c = mulc(roof, 1.3);
          if (xx === 0 || xx === w - 1) c = mulc(c, 0.78);
          else if ((xx + (yy & 1)) % 3 === 0) c = mulc(c, 0.93);
        } else {
          const mid = w / 2;
          c = xx < mid ? mulc(roof, 1.12) : mulc(roof, 0.8);
          if (xx === Math.floor(mid) - 1) c = mulc(roof, 1.3);
          if (yy === 0) c = mulc(c, 0.82);
          else if ((yy + (xx & 1)) % 3 === 0) c = mulc(c, 0.93);
        }
        put(xx, yy, c);
      }
      if (k === 'house' && sd % 3 === 0) { put(w - 3, 1, [74, 62, 56]); put(w - 3, 0, [92, 78, 70]); }
      return;
    }
    if (k === 'shop') {
      const wallH = 3, rh = H - wallH;
      const aw = [[196, 64, 52], [60, 120, 176], [70, 140, 80]][sd % 3];
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < w; xx++) {
        let c;
        if (yy < rh) c = xx === 0 || yy === 0 || xx === w - 1 ? mulc(roof, 1.15) : roof;
        else if (yy === rh) c = xx % 2 ? aw : [236, 232, 222];
        else c = xx > 0 && xx < w - 1 ? (yy === rh + 1 ? [143, 182, 212] : WIN[0]) : [200, 194, 182];
        put(xx, yy, c);
      }
      return;
    }
    if (k === 'ind') {
      const wallH = 3, rh = H - wallH;
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < w; xx++) {
        let c;
        if (yy < rh) { const ph = xx % 4; c = ph === 0 ? [143, 172, 196] : ph === 1 ? [184, 189, 193] : ph === 2 ? [154, 160, 166] : [122, 128, 134]; if (yy === 0) c = mulc(c, 0.85); }
        else { c = [154, 145, 132]; if (yy > rh && xx >= 3 && xx < 8) c = [92, 88, 82]; if (yy === rh) c = [128, 120, 110]; }
        put(xx, yy, c);
      }
      for (let yy = -6; yy < 2; yy++) { const c = (yy + 6) % 4 < 2 ? [196, 70, 58] : [232, 228, 220]; put(w - 3, yy, c); put(w - 2, yy, mulc(c, 0.8)); }
      return;
    }
    // Багатоповерхівки й висотки: плаский дах з обладнанням і фасад із вікнами.
    const tower = k === 'tower';
    const wallH = tower ? 5 : 3, rh = H - wallH;
    const wall = tower ? [86, 122, 160] : APTW[sd % APTW.length];
    for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < w; xx++) {
      let c;
      if (yy < rh) {
        c = xx === 0 || yy === 0 || xx === w - 1 || yy === rh - 1 ? mulc(roof, 1.18) : mulc(roof, 0.97 + hash2(gx0 + X + xx, gy0 + Y + yy, 61) * 0.06);
      } else {
        c = wall;
        const fy = yy - rh;
        if (tower) { if (xx % 2 === 1 && xx < w - 1) c = mulc(wall, 0.7); if (fy % 2 === 1) c = mulc(c, 1.15); }
        else if (fy !== 1 && xx > 0 && xx < w - 1 && xx % 2 === 1) c = WIN[(hash2(gx0 + X + xx, gy0 + Y + yy, 63) * 3.4) | 0];
        if (xx === 0) c = mulc(c, 0.82);
      }
      put(xx, yy, c);
    }
    // Обладнання на даху.
    const boxes = tower ? 1 : Math.max(1, Math.floor(w / 7));
    for (let n = 0; n < boxes; n++) {
      const bx = 2 + Math.floor(hash2(sd, n, 65) * Math.max(1, w - 5)), by = 1 + Math.floor(hash2(sd, n, 66) * Math.max(1, rh - 3));
      put(bx, by, [112, 118, 124]); put(bx + 1, by, [138, 144, 150]); put(bx, by + 1, [90, 96, 100]); put(bx + 1, by + 1, [104, 110, 116]);
    }
    if (tower && rh >= 6) {
      const cx = Math.floor(w / 2), cy = Math.floor(rh / 2);
      for (let a = 0; a < 16; a++) { const an = (a / 16) * Math.PI * 2; put(cx + Math.round(Math.cos(an) * 2.5) - 1, cy + Math.round(Math.sin(an) * 2.5) - 1, [214, 205, 90]); }
    }
  }
}
