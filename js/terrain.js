// Процедурна місцевість: поля, лісосмуги, траса, село, окопи, вирви, річка.
import * as THREE from 'three';
import { rng, range, pick, Simplex, clamp, smoothstep, lerp, segDist, gauss } from './util.js';

export const HALF = 800;
export const WATER = 1.5;

const FIELD = {
  wheat: { base: ['#b9a05c', '#c2a865', '#ae9755'], stripe: '#9a8448', sw: 1.4, sp: 4.6, sa: 0.2, tram: true },
  plowed: { base: ['#6c563f', '#735b43', '#634e38'], stripe: '#4d3c2d', sw: 1.6, sp: 3.8, sa: 0.3 },
  sunflower: { base: ['#545036', '#5c553a'], stripe: '#3d3722', sw: 1.4, sp: 3.2, sa: 0.32 },
  green: { base: ['#66773a', '#5c6e35', '#72813f'], stripe: '#53632d', sw: 1.6, sp: 5, sa: 0.22, tram: true },
  fallow: { base: ['#77744a', '#6d6b43', '#807a4d'] },
  burnt: { base: ['#3c3732', '#46403a'] },
};

export class Terrain {
  constructor(seed, q) {
    this.seed = seed;
    this.q = q;
    this.r = rng(seed);
    this.noise = new Simplex(this.r);
    this.N = q.terrainSeg;
    this.cell = (HALF * 2) / this.N;
    this.makeLayout();
    this.buildHeights();
    this.buildMesh();
    this.paint();
  }

  // ---------- Макет ----------
  roadX(z) {
    const R = this.road;
    return R.x0 + R.a1 * Math.sin(z / 260 + R.p1) + R.a2 * Math.sin(z / 97 + R.p2);
  }
  riverZ(x) {
    const R = this.river;
    return R.z0 + R.a * Math.sin(x / 210 + R.p) + 18 * Math.sin(x / 73);
  }
  uv2w(u, v) { return { x: u * this.cos - v * this.sin, z: u * this.sin + v * this.cos }; }

  makeLayout() {
    const r = this.r;
    this.theta = range(r, -0.32, 0.32);
    this.cos = Math.cos(this.theta);
    this.sin = Math.sin(this.theta);
    this.road = { x0: range(r, -60, 220), a1: range(r, 40, 80), p1: range(r, 0, 6.28), a2: range(r, 10, 25), p2: range(r, 0, 6.28) };
    this.river = { z0: range(r, -500, -420), a: range(r, 30, 55), p: range(r, 0, 6.28) };
    this.friendZ = 470;
    this.enemyZ = 385;
    let bx = range(r, -200, 200);
    if (Math.abs(bx - this.roadX(660)) < 140) bx = this.roadX(660) + (bx < this.roadX(660) ? -170 : 170);
    bx = clamp(bx, -520, 520);
    this.base = { x: bx, z: 660 };
    const vz = range(r, -130, -40);
    this.village = { x: this.roadX(vz), z: vz };

    // Сітка полів у повернутій системі координат.
    const us = [], vs = [];
    for (let u = -1250; u < 1250; u += range(r, 170, 320)) us.push(u);
    for (let v = -1250; v < 1250; v += range(r, 140, 270)) vs.push(v);
    this.fields = [];
    for (let i = 0; i < us.length - 1; i++) {
      for (let j = 0; j < vs.length - 1; j++) {
        const c = this.uv2w((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2);
        if (Math.abs(c.x) > HALF + 250 || Math.abs(c.z) > HALF + 250) continue;
        const front = c.z > this.enemyZ - 90 && c.z < this.friendZ + 60;
        const w = front
          ? [['fallow', 5], ['burnt', 2], ['plowed', 1], ['wheat', 1]]
          : [['wheat', 4], ['plowed', 4], ['sunflower', 3], ['green', 2], ['fallow', 3], ['burnt', 1]];
        const tot = w.reduce((a, b) => a + b[1], 0);
        let p = r() * tot, type = w[0][0];
        for (const [t, n] of w) { if ((p -= n) < 0) { type = t; break; } }
        this.fields.push({ u0: us[i], u1: us[i + 1], v0: vs[j], v1: vs[j + 1], type, dir: r() < 0.5, cx: c.x, cz: c.z });
      }
    }

    // Межі полів: лісосмуги та ґрунтові дороги.
    this.treeLines = [];
    this.dirtRoads = [];
    const addSeg = (a, b) => {
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      if (Math.abs(mx) > HALF + 40 || Math.abs(mz) > HALF + 40) return;
      if (Math.hypot(mx - this.village.x, mz - this.village.z) < 250) return;
      if (segDist(this.base.x, this.base.z, a.x, a.z, b.x, b.z).d < 50) return;
      const p = r();
      const front = mz > this.enemyZ - 70 && mz < this.friendZ + 50;
      if (p < 0.7) {
        this.treeLines.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, dead: front ? 0.75 : 0.05, w: r() < 0.3 ? 2 : 1 });
        if (r() < 0.35) {
          const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
          const s = r() < 0.5 ? 10 : -10;
          const ox = (-dz / l) * s, oz = (dx / l) * s;
          this.dirtRoads.push([{ x: a.x + ox, z: a.z + oz }, { x: b.x + ox, z: b.z + oz }]);
        }
      } else if (p < 0.82) {
        this.dirtRoads.push([a, b]);
      }
    };
    for (let i = 1; i < us.length - 1; i++)
      for (let j = 0; j < vs.length - 1; j++) addSeg(this.uv2w(us[i], vs[j]), this.uv2w(us[i], vs[j + 1]));
    for (let j = 1; j < vs.length - 1; j++)
      for (let i = 0; i < us.length - 1; i++) addSeg(this.uv2w(us[i], vs[j]), this.uv2w(us[i + 1], vs[j]));

    // Село вздовж траси.
    this.houses = [];
    this.villageSpots = [];
    const addStreet = (off, z0, z1) => {
      for (let s = z0; s < z1; s += range(r, 26, 36)) {
        const z = this.village.z + s;
        const x = this.roadX(z);
        let tx = this.roadX(z + 1) - this.roadX(z - 1), tz = 2;
        const l = Math.hypot(tx, tz); tx /= l; tz /= l;
        const nx = tz, nz = -tx;
        for (const side of off) {
          const o = side + range(r, -2, 2);
          const hx = x + nx * o, hz = z + nz * o;
          if (r() < 0.16) {
            this.villageSpots.push({ x: x + nx * (side * 0.55), z: z + nz * (side * 0.55), rot: Math.atan2(-tx, -tz) });
            continue;
          }
          const big = r() < 0.08;
          this.houses.push({
            x: hx, z: hz, rot: Math.atan2(-tz, tx),
            w: big ? range(r, 14, 18) : range(r, 7.5, 10.5), d: big ? range(r, 9, 11) : range(r, 6, 8),
            big, damaged: r() < 0.55, wall: Math.floor(r() * 4), roof: Math.floor(r() * 4),
          });
          if (r() < 0.45) this.villageSpots.push({ x: hx + tx * 15, z: hz + tz * 15, rot: Math.atan2(-tx, -tz) });
        }
      }
    };
    addStreet([22, -22], -230, 230);
    addStreet([92], -150, 150);
    // Перемішуємо точки, щоб місії діставали різні.
    for (let i = this.villageSpots.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [this.villageSpots[i], this.villageSpots[j]] = [this.villageSpots[j], this.villageSpots[i]];
    }

    // Вирви від обстрілів.
    this.craters = [];
    for (let i = 0; i < 420; i++) {
      const z = (this.enemyZ + this.friendZ) / 2 + gauss(r) * 70;
      this.craters.push({ x: range(r, -HALF, HALF), z, rad: r() < 0.1 ? range(r, 4, 7) : range(r, 1.2, 3.5) });
    }
    for (let i = 0; i < 160; i++) this.craters.push({ x: range(r, -HALF, HALF), z: range(r, -HALF, HALF), rad: range(r, 1.2, 4.5) });
    for (let i = 0; i < 40; i++)
      this.craters.push({ x: this.village.x + gauss(r) * 90, z: this.village.z + gauss(r) * 120, rad: range(r, 1.5, 4) });

    // Старі згорілі машини на нейтральній смузі.
    this.wrecks = [];
    for (let i = 0; i < 7; i++) {
      this.wrecks.push({
        x: range(r, -600, 600), z: range(r, this.enemyZ - 40, this.friendZ - 10),
        rot: range(r, 0, 6.28), type: pick(r, ['tank', 'apc', 'truck', 'apc']), smoke: r() < 0.5,
      });
    }
  }

  // ---------- Висоти ----------
  rawHeight(x, z) {
    const n = this.noise;
    return 12 + 8 * n.fbm(x * 0.0012 + 3.1, z * 0.0012 - 1.7, 4) + 2.2 * n.fbm(x * 0.006, z * 0.006, 3);
  }
  heightFn(x, z) {
    let h = this.rawHeight(x, z);
    const dv = Math.abs(z - this.riverZ(x));
    let valley = 13 * Math.exp(-((dv / 62) ** 2));
    valley *= smoothstep(9, 48, Math.abs(x - this.roadX(z)));
    h -= valley;
    const dvl = Math.hypot(x - this.village.x, z - this.village.z);
    if (dvl < 270) h = lerp(h, this.villageH, smoothstep(270, 120, dvl) * 0.85);
    const db = Math.hypot(x - this.base.x, z - this.base.z);
    if (db < 90) h = lerp(h, this.baseH, smoothstep(90, 30, db));
    const e = Math.max(Math.abs(x), Math.abs(z));
    return lerp(h, 12, smoothstep(640, 800, e));
  }
  buildHeights() {
    this.villageH = this.rawHeight(this.village.x, this.village.z);
    this.baseH = this.rawHeight(this.base.x, this.base.z);
    const N = this.N, S = N + 1;
    this.H = new Float32Array(S * S);
    for (let iz = 0; iz < S; iz++)
      for (let ix = 0; ix < S; ix++)
        this.H[iz * S + ix] = this.heightFn(-HALF + ix * this.cell, -HALF + iz * this.cell);
  }
  heightAt(x, z) {
    const N = this.N, S = N + 1;
    let fx = (x + HALF) / this.cell, fz = (z + HALF) / this.cell;
    if (fx < 0 || fz < 0 || fx >= N || fz >= N) return 12;
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const tx = fx - ix, tz = fz - iz;
    const i = iz * S + ix, H = this.H;
    const h00 = H[i], h10 = H[i + 1], h01 = H[i + S], h11 = H[i + S + 1];
    if (tx + tz <= 1) return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
    return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
  }
  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 2;
    const hl = this.heightAt(x - e, z), hr = this.heightAt(x + e, z);
    const hd = this.heightAt(x, z - e), hu = this.heightAt(x, z + e);
    return out.set(hl - hr, 2 * e, hd - hu).normalize();
  }

  buildMesh() {
    const N = this.N, S = N + 1, H = this.H, c = this.cell;
    const pos = new Float32Array(S * S * 3), nor = new Float32Array(S * S * 3), uv = new Float32Array(S * S * 2);
    for (let iz = 0; iz < S; iz++) {
      for (let ix = 0; ix < S; ix++) {
        const i = iz * S + ix;
        pos[i * 3] = -HALF + ix * c;
        pos[i * 3 + 1] = H[i];
        pos[i * 3 + 2] = -HALF + iz * c;
        const hl = H[iz * S + Math.max(ix - 1, 0)], hr = H[iz * S + Math.min(ix + 1, N)];
        const hd = H[Math.max(iz - 1, 0) * S + ix], hu = H[Math.min(iz + 1, N) * S + ix];
        const nx = hl - hr, ny = 2 * c, nz = hd - hu, l = Math.hypot(nx, ny, nz);
        nor[i * 3] = nx / l; nor[i * 3 + 1] = ny / l; nor[i * 3 + 2] = nz / l;
        uv[i * 2] = ix / N;
        uv[i * 2 + 1] = 1 - iz / N;
      }
    }
    const idx = new Uint32Array(N * N * 6);
    let k = 0;
    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const a = iz * S + ix, b = a + 1, d = a + S, e = d + 1;
        idx[k++] = a; idx[k++] = d; idx[k++] = b;
        idx[k++] = b; idx[k++] = d; idx[k++] = e;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    this.geometry = geo;
  }

  // ---------- Текстура ----------
  paint() {
    const S = this.q.terrainTex, k = S / (HALF * 2), r = rng(this.seed + 7);
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    g.fillStyle = '#6f6c43';
    g.fillRect(0, 0, S, S);

    // Поля в повернутій системі.
    g.setTransform(k * this.cos, k * this.sin, -k * this.sin, k * this.cos, HALF * k, HALF * k);
    for (const f of this.fields) {
      const P = FIELD[f.type];
      const w = f.u1 - f.u0, h = f.v1 - f.v0;
      g.fillStyle = pick(r, P.base);
      g.fillRect(f.u0, f.v0, w, h);
      for (let i = 0; i < 9; i++) {
        const x = f.u0 + r() * w, y = f.v0 + r() * h, rad = range(r, 15, 70);
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        const c = r() < 0.5 ? '0,0,0' : '255,240,200';
        gr.addColorStop(0, `rgba(${c},${range(r, 0.05, 0.12)})`);
        gr.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = gr;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      if (P.stripe) {
        g.strokeStyle = P.stripe;
        g.lineWidth = P.sw;
        g.globalAlpha = P.sa;
        g.beginPath();
        if (f.dir) for (let u = f.u0 + 2; u < f.u1 - 2; u += P.sp) { g.moveTo(u, f.v0 + 4); g.lineTo(u, f.v1 - 4); }
        else for (let v = f.v0 + 2; v < f.v1 - 2; v += P.sp) { g.moveTo(f.u0 + 4, v); g.lineTo(f.u1 - 4, v); }
        g.stroke();
        // Технологічна колія: пари слідів трактора кожні ~24 м.
        if (P.tram) {
          g.strokeStyle = 'rgba(70,58,36,1)';
          g.globalAlpha = 0.28;
          g.lineWidth = 0.9;
          g.beginPath();
          const sp = range(r, 21, 27), o = r() * sp;
          if (f.dir) for (let u = f.u0 + o; u < f.u1 - 3; u += sp) for (const du of [-0.9, 0.9]) { g.moveTo(u + du, f.v0 + 6); g.lineTo(u + du, f.v1 - 6); }
          else for (let v = f.v0 + o; v < f.v1 - 3; v += sp) for (const dv of [-0.9, 0.9]) { g.moveTo(f.u0 + 6, v + dv); g.lineTo(f.u1 - 6, v + dv); }
          g.stroke();
        }
        g.globalAlpha = 1;
      }
      if (f.type === 'burnt') {
        for (let i = 0; i < 6; i++) {
          const x = f.u0 + r() * w, y = f.v0 + r() * h, rad = range(r, 20, 60);
          const gr = g.createRadialGradient(x, y, 0, x, y, rad);
          gr.addColorStop(0, 'rgba(20,18,16,0.55)');
          gr.addColorStop(1, 'rgba(20,18,16,0)');
          g.fillStyle = gr;
          g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
      }
      g.strokeStyle = 'rgba(70,64,40,0.35)';
      g.lineWidth = 5;
      g.strokeRect(f.u0 + 3, f.v0 + 3, w - 6, h - 6);
    }

    // Далі малюємо у світових метрах.
    g.setTransform(k, 0, 0, k, HALF * k, HALF * k);
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // Береги річки: попіксельна маска з плавною межею (без сходинок по сітці).
    {
      const B = 800, bc = document.createElement('canvas');
      bc.width = bc.height = B;
      const bg = bc.getContext('2d'), im = bg.createImageData(B, B), D = im.data, st = (HALF * 2) / B;
      for (let j = 0; j < B; j++) {
        const z = -HALF + (j + 0.5) * st;
        for (let i = 0; i < B; i++) {
          const h = this.heightAt(-HALF + (i + 0.5) * st, z);
          if (h > WATER + 2.2) continue;
          const mud = smoothstep(WATER + 0.75, WATER + 0.05, h), reed = smoothstep(WATER + 2.2, WATER + 0.9, h);
          const a = Math.max(mud * 0.9, reed * 0.7);
          if (a <= 0) continue;
          const t = (mud * 0.9) / a, o = (j * B + i) * 4;
          D[o] = 80 + (58 - 80) * t; D[o + 1] = 88 + (52 - 88) * t; D[o + 2] = 50 + (38 - 50) * t; D[o + 3] = a * 255;
        }
      }
      bg.putImageData(im, 0, 0);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(bc, -HALF, -HALF, HALF * 2, HALF * 2);
      bc.width = bc.height = 0;
    }

    // Ґрунт під лісосмугами.
    g.strokeStyle = 'rgba(50,58,32,0.92)';
    for (const t of this.treeLines) {
      g.lineWidth = t.w > 1 ? 15 : 10;
      g.beginPath(); g.moveTo(t.ax, t.az); g.lineTo(t.bx, t.bz); g.stroke();
    }
    g.strokeStyle = 'rgba(36,42,24,0.7)';
    for (const t of this.treeLines) {
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(t.ax, t.az); g.lineTo(t.bx, t.bz); g.stroke();
    }

    // Ґрунтові дороги.
    for (const [a, b] of this.dirtRoads) {
      g.strokeStyle = '#8b795b';
      g.lineWidth = 4.4;
      g.beginPath(); g.moveTo(a.x, a.z); g.lineTo(b.x, b.z); g.stroke();
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      const ox = (-dz / l) * 0.95, oz = (dx / l) * 0.95;
      g.strokeStyle = 'rgba(96,80,58,0.9)';
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(a.x + ox, a.z + oz); g.lineTo(b.x + ox, b.z + oz);
      g.moveTo(a.x - ox, a.z - oz); g.lineTo(b.x - ox, b.z - oz);
      g.stroke();
    }

    // Траса.
    const road = this.roadPathRaw(-HALF - 30, HALF + 30, 8);
    const strokeRoad = (style, w, dash) => {
      g.strokeStyle = style; g.lineWidth = w; g.setLineDash(dash || []);
      g.beginPath();
      road.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
      g.stroke();
      g.setLineDash([]);
    };
    strokeRoad('#7b6d55', 11.5);
    strokeRoad('#4c4b48', 7.4);
    strokeRoad('rgba(190,186,170,0.45)', 0.22, [3, 7]);
    for (let i = 0; i < 160; i++) {
      const p = road[Math.floor(r() * road.length)];
      g.fillStyle = r() < 0.5 ? 'rgba(40,38,35,0.8)' : 'rgba(95,90,82,0.6)';
      g.beginPath(); g.arc(p.x + range(r, -3, 3), p.z + range(r, -3, 3), range(r, 0.4, 1.4), 0, 6.283); g.fill();
    }

    // Окопи.
    this.trenches = [];
    for (const Z0 of [this.friendZ, this.enemyZ]) {
      const pts = [];
      for (let x = -HALF - 20, i = 0; x < HALF + 20; x += 13, i++)
        pts.push({ x, z: Z0 + (i % 2 ? 4.5 : -4.5) + 16 * this.noise.noise(x * 0.004, Z0) });
      this.trenches.push(pts);
      for (const [style, w] of [['rgba(124,102,74,0.9)', 6.5], ['#2a2219', 1.9]]) {
        g.strokeStyle = style; g.lineWidth = w;
        g.beginPath();
        pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
        g.stroke();
      }
      for (let i = 0; i < pts.length; i += 9) {
        const p = pts[i];
        const dz = Z0 === this.friendZ ? 18 : -18;
        g.strokeStyle = 'rgba(124,102,74,0.85)'; g.lineWidth = 4.5;
        g.beginPath(); g.moveTo(p.x, p.z); g.lineTo(p.x + range(r, -8, 8), p.z + dz); g.stroke();
        g.strokeStyle = '#2a2219'; g.lineWidth = 1.4; g.stroke();
      }
    }

    // Двори села.
    for (const h of this.houses) {
      g.save();
      g.translate(h.x, h.z);
      g.rotate(-h.rot);
      g.fillStyle = r() < 0.5 ? 'rgba(88,102,52,0.95)' : 'rgba(98,108,58,0.95)';
      g.fillRect(-h.w / 2 - 7, -h.d / 2 - 12, h.w + 14, h.d + 30);
      g.strokeStyle = 'rgba(70,80,40,0.8)';
      g.lineWidth = 0.8;
      for (let y = h.d / 2 + 4; y < h.d / 2 + 17; y += 1.6) { g.beginPath(); g.moveTo(-h.w / 2 - 5, y); g.lineTo(h.w / 2 + 5, y); g.stroke(); }
      g.fillStyle = '#3c3933';
      g.fillRect(-h.w / 2 - 0.6, -h.d / 2 - 0.6, h.w + 1.2, h.d + 1.2);
      g.restore();
    }

    // Наша база.
    g.fillStyle = 'rgba(120,106,80,0.9)';
    g.beginPath(); g.arc(this.base.x, this.base.z, 22, 0, 6.283); g.fill();
    g.strokeStyle = 'rgba(60,52,40,0.9)'; g.lineWidth = 2;
    g.beginPath(); g.arc(this.base.x, this.base.z, 7, 0, 6.283); g.stroke();

    // Згарища.
    for (let i = 0; i < 14; i++) {
      const x = range(r, -HALF, HALF), z = i < 8 ? range(r, this.enemyZ - 120, this.friendZ + 60) : range(r, -HALF, HALF);
      const rad = range(r, 15, 50);
      const gr = g.createRadialGradient(x, z, 0, x, z, rad);
      gr.addColorStop(0, 'rgba(26,23,20,0.6)'); gr.addColorStop(1, 'rgba(26,23,20,0)');
      g.fillStyle = gr; g.fillRect(x - rad, z - rad, rad * 2, rad * 2);
    }

    // Вирви.
    for (const c of this.craters) paintCrater(g, c.x, c.z, c.rad);

    // Шум для фактури.
    g.setTransform(1, 0, 0, 1, 0, 0);
    const nc = document.createElement('canvas');
    nc.width = nc.height = 256;
    const ng = nc.getContext('2d');
    const im = ng.createImageData(256, 256);
    for (let i = 0; i < 256 * 256; i++) {
      const v = 70 + r() * 120;
      im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v;
      im.data[i * 4 + 3] = 255;
    }
    ng.putImageData(im, 0, 0);
    g.globalCompositeOperation = 'overlay';
    g.imageSmoothingEnabled = true;
    g.globalAlpha = 0.35;
    g.drawImage(nc, 0, 0, S, S);
    g.globalAlpha = 0.2;
    const t = S / 4;
    for (let y = 0; y < S; y += t) for (let x = 0; x < S; x += t) g.drawImage(nc, x, y, t, t);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;

    this.canvas = cv;
    const mini = document.createElement('canvas');
    mini.width = mini.height = 384;
    mini.getContext('2d').drawImage(cv, 0, 0, 384, 384);
    this.mini = mini;
  }

  roadPathRaw(z0, z1, step = 15) {
    const out = [];
    const dir = z1 > z0 ? 1 : -1;
    for (let z = z0; dir > 0 ? z <= z1 : z >= z1; z += step * dir) out.push({ x: this.roadX(z), z });
    return out;
  }

  // ---------- API для розміщення ворогів ----------
  nearestTreeLine(x, z) {
    let best = null, bd = 1e9;
    for (const t of this.treeLines) {
      const s = segDist(x, z, t.ax, t.az, t.bx, t.bz);
      const pen = t.dead > 0.5 ? 40 : 0;
      if (s.d + pen < bd) { bd = s.d + pen; best = { t, s }; }
    }
    return best;
  }
  layoutApi() {
    const T = this;
    const ok = (x, z) => T.heightAt(x, z) > WATER + 0.8 && Math.abs(x) < HALF - 40 && Math.abs(z) < HALF - 40;
    const spotAlong = (t, tt, side, x, z) => {
      const dx = t.bx - t.ax, dz = t.bz - t.az, l = Math.hypot(dx, dz);
      const px = t.ax + dx * tt, pz = t.az + dz * tt;
      let nx = -dz / l, nz = dx / l;
      if ((x - px) * nx + (z - pz) * nz < 0) { nx = -nx; nz = -nz; }
      const off = side;
      return { x: px + nx * off, z: pz + nz * off, rot: Math.atan2(-dx / l, -dz / l) + (T.r() < 0.5 ? Math.PI : 0) };
    };
    return {
      base: T.base, friendZ: T.friendZ, enemyZ: T.enemyZ, village: T.village,
      roadPath: (z0, z1) => T.roadPathRaw(z0, z1, 15),
      treeSpot(x, z) {
        const n = T.nearestTreeLine(x, z);
        if (!n) return { x, z, rot: 0 };
        const p = spotAlong(n.t, clamp(n.s.t, 0.08, 0.92), 7.5, x, z);
        return ok(p.x, p.z) ? p : { x, z, rot: p.rot };
      },
      treeSpots(x, z, cnt, spacing) {
        const n = T.nearestTreeLine(x, z);
        if (!n) return Array.from({ length: cnt }, (_, i) => ({ x: x + i * spacing, z, rot: 0 }));
        const t = n.t, L = Math.hypot(t.bx - t.ax, t.bz - t.az);
        const dt = spacing / L;
        let t0 = clamp(n.s.t - (dt * (cnt - 1)) / 2, 0.05, 0.95);
        if (t0 + dt * (cnt - 1) > 0.95) t0 = Math.max(0.05, 0.95 - dt * (cnt - 1));
        return Array.from({ length: cnt }, (_, i) => spotAlong(t, clamp(t0 + dt * i, 0, 1), 7.5, x, z));
      },
      fieldSpot(x, z) {
        for (let i = 0; i < 40; i++) {
          const px = x + (i ? range(T.r, -40, 40) : 0), pz = z + (i ? range(T.r, -40, 40) : 0);
          if (!ok(px, pz)) continue;
          const n = T.nearestTreeLine(px, pz);
          if (n && n.s.d < 14) continue;
          if (T.houses.some((h) => Math.hypot(h.x - px, h.z - pz) < 16)) continue;
          return { x: px, z: pz, rot: range(T.r, 0, 6.28) };
        }
        return { x, z, rot: 0 };
      },
      villageSpot(i) {
        const s = T.villageSpots[i % Math.max(1, T.villageSpots.length)];
        return s ? { ...s } : { x: T.village.x + 20, z: T.village.z, rot: 0 };
      },
    };
  }
}

export function paintCrater(g, x, z, rad) {
  const gr = g.createRadialGradient(x, z, 0, x, z, rad * 2.3);
  gr.addColorStop(0, 'rgba(38,31,24,0.95)');
  gr.addColorStop(0.28, 'rgba(58,47,36,0.92)');
  gr.addColorStop(0.42, 'rgba(126,106,80,0.8)');
  gr.addColorStop(0.7, 'rgba(112,94,72,0.35)');
  gr.addColorStop(1, 'rgba(112,94,72,0)');
  g.fillStyle = gr;
  g.beginPath(); g.arc(x, z, rad * 2.3, 0, 6.283); g.fill();
}

// Тайлова текстура дрібних деталей (r, g, b — три різні шуми, період збігається з розміром).
function periodicNoise(r, S, octaves) {
  const out = new Float32Array(S * S);
  let total = 0;
  for (const [P, A] of octaves) {
    const grid = new Float32Array(P * P);
    for (let i = 0; i < P * P; i++) grid[i] = r();
    for (let y = 0; y < S; y++) {
      const fy = (y / S) * P, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
      const y0 = iy % P, y1 = (iy + 1) % P;
      for (let x = 0; x < S; x++) {
        const fx = (x / S) * P, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
        const x0 = ix % P, x1 = (ix + 1) % P;
        const a = grid[y0 * P + x0] + (grid[y0 * P + x1] - grid[y0 * P + x0]) * sx;
        const b = grid[y1 * P + x0] + (grid[y1 * P + x1] - grid[y1 * P + x0]) * sx;
        out[y * S + x] += A * (a + (b - a) * sy);
      }
    }
    total += A;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

export function makeDetailTexture(aniso = 4) {
  const S = 512, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const im = g.createImageData(S, S);
  const r = rng(99);
  const A = periodicNoise(r, S, [[8, 0.36], [16, 0.26], [32, 0.19], [64, 0.12], [128, 0.07]]);
  const B = periodicNoise(r, S, [[2, 0.5], [4, 0.3], [8, 0.2]]);
  const C = periodicNoise(r, S, [[16, 0.4], [32, 0.35], [64, 0.25]]);
  const stretch = (v) => Math.max(0, Math.min(255, 128 + (v - 0.5) * 2.4 * 255));
  for (let i = 0; i < S * S; i++) {
    im.data[i * 4] = stretch(A[i]);
    im.data[i * 4 + 1] = stretch(B[i]);
    im.data[i * 4 + 2] = stretch(C[i]);
    im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = aniso;
  return t;
}

export function terrainMaterial(map, detail) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.97, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detail };
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
    );
    sh.fragmentShader = 'varying vec3 vWPos;\nuniform sampler2D detailMap;\n' + sh.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      // Дві вибірки з різним масштабом і поворотом — без помітної плитки.
      vec2 wp = vWPos.xz;
      vec2 r1 = mat2(0.8, -0.6, 0.6, 0.8) * wp;
      vec2 r2 = mat2(0.28, 0.96, -0.96, 0.28) * wp;
      float near = 1.0 - smoothstep(30.0, 190.0, distance(vWPos, cameraPosition));
      float dA = texture2D(detailMap, wp * 0.047).r * 0.5 + texture2D(detailMap, r1 * 0.073 + 0.31).r * 0.5;
      float dB = texture2D(detailMap, wp * 0.0131).g * 0.5 + texture2D(detailMap, r2 * 0.0213 + 0.57).g * 0.5;
      float dC = texture2D(detailMap, r2 * 0.35).b;
      diffuseColor.rgb *= (1.0 + (dA - 0.5) * mix(0.45, 0.75, near)) * (1.0 + (dB - 0.5) * 0.45) * (1.0 + (dC - 0.5) * 0.4 * near);`
    );
  };
  return m;
}
