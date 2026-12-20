// Піксельні спрайти: будівлі, техніка, світло, кільця. Усе малюється з ASCII-масок.
import { SIDES } from './data.js';
import { hex, bayer } from './util.js';

const BASE = {
  k: '#17191c', d: '#3b4148', m: '#5f676f', l: '#98a0a6', w: '#eef1f2',
  o: '#3f4a2c', O: '#5f6e3f', g: '#86935d',
  s: '#6e5f44', S: '#a8946a', c: '#8f8a7d', C: '#c9c3b2',
  r: '#e0402c', y: '#f2c53a', Y: '#ffe680', n: '#b07a18', b: '#5a4530', e: '#2b2f20',
};

const ART = {
  aa: [
    '..sSSSs..',
    '.sS...Ss.',
    'sS.....Ss',
    'S..ddd..S',
    'S..dAd..S',
    'S..ddd..S',
    'sS.....Ss',
    '.sS...Ss.',
    '..sSSSs..',
  ],
  sam: [
    '...........',
    '..kkkkkkk..',
    '..kdddddk..',
    '..kdddddk..',
    '..kdddddk..',
    '..kdddddk..',
    '.oOOOOOOOo.',
    '.oOgAAAgOo.',
    '.oOOOOOOOo.',
    '..k.....k..',
    '...........',
  ],
  ew: [
    '....r....',
    '..d.d.d..',
    '...ddd...',
    '....d....',
    '..d.d.d..',
    '...ddd...',
    '.ooOdOoo.',
    '.oOAAAOo.',
    '.ooooooo.',
  ],
  radar: [
    '.........',
    '..ccccc..',
    '.cCCCCCc.',
    '.cC...Cc.',
    '.cC.k.Cc.',
    '.cC...Cc.',
    '.cCCCCCc.',
    '..cAAAc..',
    '.........',
  ],
  base: [
    '...........',
    '.ccccccccc.',
    '.cCCCCCCCc.',
    '.cCwCCCwCc.',
    '.cCwCCCwCc.',
    '.cCwwwwwCc.',
    '.cCwCCCwCc.',
    '.cCwCCCwCc.',
    '.cCCCCCCCc.',
    '.cAAAAAAAc.',
    '...........',
  ],
  silo: [
    '...........',
    '...kw.wk...',
    '...kd.dk...',
    '...kd.dk...',
    '..okdkdko..',
    '..oOdOdOo..',
    '..oOdOdOo..',
    '..oOOOOOo..',
    '..oOAAAOo..',
    '..okOOOko..',
    '...........',
  ],
  factory: [
    '........kk.',
    '........dk.',
    '.mmmmmmmdk.',
    '.lmlmlmlmd.',
    '.mmmmmmmmd.',
    '.lmlmlmlmd.',
    '.mmmmmmmmd.',
    '.lmlmlmlmd.',
    '.dddddddd..',
    '.AAAA......',
    '...........',
  ],
  depot: [
    '...........',
    '.SSS.SSS.S.',
    '.SbS.SbS.S.',
    '.SSS.SSS...',
    '...........',
    '.SSS.SSS.S.',
    '.SbS.SbS.S.',
    '.SSS.SSS...',
    '...........',
    '.DDDDDDDDD.',
    '...........',
  ],
  site: [
    '.........',
    '.b.b.b.b.',
    '.........',
    '.b.....b.',
    '.........',
    '.b.....b.',
    '.........',
    '.b.b.b.b.',
    '.........',
  ],
  kam: [
    '.k.....',
    '.kk....',
    '.kdkk..',
    'kAAAAdw',
    '.kdkk..',
    '.kk....',
    '.k.....',
  ],
  scout: [
    '...d...',
    '...d...',
    '.d.d...',
    'dAAAAlw',
    '.d.d...',
    '...d...',
    '...d...',
  ],
  fpv: [
    'm...m',
    '.d.d.',
    '..A..',
    '.d.d.',
    'm...m',
  ],
  cruise: [
    '..d....',
    'dlllllw',
    '..d....',
  ],
  ball: [
    '.ll..',
    'dlllw',
    '.ll..',
  ],
  sam_m: ['lw'],
  coin: ['..nnn..', '.nyyyn.', 'nyYyyyn', 'nyYyyyn', 'nyyyyyn', '.nyyyn.', '..nnn..'],
  sun: ['y..y..y', '.y.y.y.', '..yYy..', 'yyYYYyy', '..yYy..', '.y.y.y.', 'y..y..y'],
  moon: ['..lww..', '.lw....', 'lw.....', 'lw.....', 'lw.....', '.lw...w', '..lwww.'],
  star: ['...y...', '...y...', 'yyyYyyy', '.yYYYy.', '..yYy..', '.yy.yy.', 'yy...yy'],
  star0: ['...d...', '...d...', 'ddddddd', '.ddddd.', '..ddd..', '.dd.dd.', 'dd...dd'],
  alert: ['...r...', '..rrr..', '..rwr..', '.rrwrr.', '.rrrrr.', 'rrrwrrr', 'rrrrrrr'],
  truck: [
    'kOOd',
    'OOOA',
    'kOOd',
  ],
};

function render(art, side) {
  const pal = { ...BASE, A: SIDES[side].a, B: SIDES[side].b, D: SIDES[side].dark };
  const h = art.length, w = art[0].length;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const ch = art[j][i];
      if (ch === '.' || ch === ' ') continue;
      x.fillStyle = pal[ch] || '#f0f';
      x.fillRect(i, j, 1, 1);
    }
  }
  return c;
}

function rotated(src, ang) {
  const s = Math.ceil(Math.hypot(src.width, src.height)) + 1;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.translate(s / 2, s / 2);
  x.rotate(ang);
  x.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

// Силует для тіні.
function silhouette(src, color) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const x = c.getContext('2d');
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

export const DIRS = 16;
const cache = {};
export function spr(name, side = 0) {
  const k = name + side;
  if (!cache[k]) cache[k] = render(ART[name], side);
  return cache[k];
}
export function sprRot(name, side, ang) {
  const k = name + side + 'r';
  if (!cache[k]) {
    const base = spr(name, side);
    cache[k] = Array.from({ length: DIRS }, (_, i) => rotated(base, (i / DIRS) * Math.PI * 2));
    cache[k + 's'] = cache[k].map((c) => silhouette(c, 'rgba(10,16,8,0.42)'));
  }
  const i = ((Math.round((ang / (Math.PI * 2)) * DIRS) % DIRS) + DIRS) % DIRS;
  return cache[k][i];
}
export function shadowRot(name, side, ang) {
  sprRot(name, side, ang);
  const i = ((Math.round((ang / (Math.PI * 2)) * DIRS) % DIRS) + DIRS) % DIRS;
  return cache[name + side + 'rs'][i];
}
export function whiteOf(name, side) {
  const k = name + side + 'w';
  if (!cache[k]) cache[k] = silhouette(spr(name, side), '#ffffff');
  return cache[k];
}

// Піксельне кільце (суцільне або пунктирне).
const rings = new Map();
export function ring(r, color, dashed) {
  r = Math.max(1, Math.round(r));
  const key = r + color + (dashed ? 'd' : '');
  let c = rings.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = r * 2 + 1;
  const x = c.getContext('2d');
  x.fillStyle = color;
  const n = Math.ceil(Math.PI * 2 * r * 1.6);
  const seen = new Set();
  for (let t = 0; t < n; t++) {
    const a = (t / n) * Math.PI * 2;
    if (dashed && Math.floor((a * r) / 2.5) % 2) continue;
    const px = Math.round(r + Math.cos(a) * r), py = Math.round(r + Math.sin(a) * r);
    const k = px * 1000 + py;
    if (seen.has(k)) continue;
    seen.add(k);
    x.fillRect(px, py, 1, 1);
  }
  if (rings.size > 300) rings.clear();
  rings.set(key, c);
  return c;
}

// Залитий диск (для зон дії при розміщенні).
const discs = new Map();
export function disc(r, color) {
  r = Math.max(1, Math.round(r));
  const key = r + color;
  let c = discs.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = r * 2 + 1;
  const x = c.getContext('2d');
  x.fillStyle = color;
  for (let j = -r; j <= r; j++) {
    const w = Math.floor(Math.sqrt(r * r - j * j + r * 0.8));
    x.fillRect(r - w, r + j, w * 2 + 1, 1);
  }
  discs.set(key, c);
  return c;
}

// Дизероване кругле світло для нічного освітлення.
const lights = new Map();
export function light(r, color) {
  r = Math.max(2, Math.round(r));
  const key = r + color;
  let c = lights.get(key);
  if (c) return c;
  const [cr, cg, cb] = hex(color);
  c = document.createElement('canvas');
  c.width = c.height = r * 2 + 1;
  const x = c.getContext('2d');
  const im = x.createImageData(c.width, c.height);
  for (let j = 0; j < c.height; j++) {
    for (let i = 0; i < c.width; i++) {
      const d = Math.hypot(i - r, j - r) / r;
      if (d >= 1) continue;
      const I = Math.pow(1 - d, 1.4);
      const q = Math.floor(I * 4 + bayer(i, j)) / 4;
      if (q <= 0) continue;
      const o = (j * c.width + i) * 4;
      im.data[o] = cr * q; im.data[o + 1] = cg * q; im.data[o + 2] = cb * q; im.data[o + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  lights.set(key, c);
  return c;
}

// Вогняна куля вибуху: дизерований диск від білого центру до червоного краю.
const balls = new Map();
const BALL = ['#fffbe0', '#ffe27a', '#ffb43a', '#f07020', '#c03818', '#6a2414'].map(hex);
export function fireball(r, phase) {
  r = Math.max(1, Math.round(r));
  const ph = Math.min(3, Math.floor(phase * 4));
  const key = r * 10 + ph;
  let c = balls.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = r * 2 + 1;
  const x = c.getContext('2d');
  const im = x.createImageData(c.width, c.height);
  for (let j = 0; j < c.height; j++) {
    for (let i = 0; i < c.width; i++) {
      const d = Math.hypot(i - r, j - r) / (r + 0.5);
      if (d > 1) continue;
      let k = d * 4 + bayer(i, j) * 1.2 + ph * 0.9;
      if (ph >= 2 && d > 0.75 && bayer(i, j) < (ph - 1) * 0.4) continue;
      k = Math.min(BALL.length - 1, Math.floor(k));
      const o = (j * c.width + i) * 4;
      const col = BALL[k];
      im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  if (balls.size > 200) balls.clear();
  balls.set(key, c);
  return c;
}

// Іконка для інтерфейсу (data URL, збільшена без згладжування).
export function icon(name, side = 0, scale = 4, rot = 0) {
  let src = spr(name, side);
  if (rot) src = rotated(src, rot);
  const c = document.createElement('canvas');
  c.width = src.width * scale; c.height = src.height * scale;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL();
}

export const SAM_SLOTS = [[3, 2], [5, 2], [7, 2], [3, 4], [5, 4], [7, 4]];
