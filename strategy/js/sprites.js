// Піксельні спрайти: будівлі, техніка, світло, кільця, хмари, прожектори, іконки. Усе малюється з ASCII-масок.
import { SIDES } from './data.js';
import { hex, bayer, makeNoise, hash2 } from './util.js';

const BASE = {
  k: '#17191c', q: '#262b32', d: '#3b4148', m: '#5f676f', l: '#98a0a6', t: '#c3cad0', w: '#eef1f2',
  o: '#3a4429', O: '#56653a', g: '#7d8a55', G: '#a3ad78',
  s: '#6e5f44', S: '#a8946a', c: '#8f8a7d', C: '#c2bcaa', h: '#ddd7c6',
  r: '#e0402c', y: '#f2c53a', Y: '#ffe680', n: '#b07a18', b: '#5a4530', e: '#2b2f20', f: '#a2513a',
  u: '#3f78ad', U: '#9cc8ec',
};

const ART = {
  aa: [
    '...sSsSs...',
    '..Ss...sS..',
    '.S.......S.',
    's..kkkkk..s',
    'S.kdmmmdk.S',
    's.kmAAAmk.s',
    'S.kdmmmdk.S',
    's..kkkkk..s',
    '.S.......S.',
    '..Ss...sS..',
    '...sSsSs...',
  ],
  sam: [
    '.............',
    '...kkkkkkk...',
    '..kOgggggOk..',
    '..kOo...oOk..',
    '..kOo...oOk..',
    '..kOo...oOk..',
    '..kOo...oOk..',
    '..kOgggggOk..',
    '..kOOOOOOOk..',
    '..kOuuUuuOk..',
    '..kOAAAAAOk..',
    '...k.k.k.k...',
    '.............',
  ],
  fake: [
    '.............',
    '...kkkkkkk...',
    '..kOGGGGGOk..',
    '..kOg...gOk..',
    '..kOg...gOk..',
    '..kOg...gOk..',
    '..kOg...gOk..',
    '..kOGGGGGOk..',
    '..kOOOOOOOk..',
    '..kOuuUuuOk..',
    '..kOAAAAAOk..',
    '...k.k.k.k...',
    '.............',
  ],
  ew: [
    '.....r.....',
    '.l...l...l.',
    '..l..l..l..',
    '...l.l.l...',
    '....kmk....',
    '.lllmwmlll.',
    '....kmk....',
    '..kOOOOOk..',
    '..kOuUuOk..',
    '..kOAAAOk..',
    '..kk...kk..',
  ],
  radar: [
    '...........',
    '..kkkkkkk..',
    '.kcCCCCCck.',
    '.kCc...cCk.',
    '.kC..k..Ck.',
    '.kC.kmk.Ck.',
    '.kC..k..Ck.',
    '.kCc...cCk.',
    '.kcCCCCCck.',
    '..kAAAAAk..',
    '...........',
  ],
  power: [
    '.............',
    '..kkkk.......',
    '.kChhCk..kk..',
    'kCqqqqCk.km..',
    'kCqqqqCk.km..',
    'kcqqqqck.km..',
    '.kCccCk.kmmk.',
    '..kkkk..kmmk.',
    '.kkkkkkkkkkk.',
    '.klyllylllyk.',
    '.kmmmmmmmmmk.',
    '.kAAAAAAmyyk.',
    '.kkkkkkkkkkk.',
  ],
  base: [
    '.............',
    '.kkkkkkkkkkk.',
    '.kCCCCCCCCCk.',
    '.kCwCCCCCwCk.',
    '.kCwCCCCCwCk.',
    '.kCwwwwwwwCk.',
    '.kCwCCCCCwCk.',
    '.kCwCCCCCwCk.',
    '.kCCCCCCCCCk.',
    '.kmlmlmlmlmk.',
    '.kmlmlmlmlmk.',
    '.kAAAAAAAAAk.',
    '.kkkkkkkkkkk.',
  ],
  silo: [
    '...........',
    '..kkkkkkk..',
    '..kOdrdOk..',
    '..kOdwdOk..',
    '..kOdwdOk..',
    '..kOdwdOk..',
    '..kOdwdOk..',
    '..kOOOOOk..',
    '..kOAAAOk..',
    '..kkOOOkk..',
    '...k...k...',
  ],
  factory: [
    '.........kk..',
    '.........km..',
    '.kkkkkkkkkmk.',
    '.kllmllmllmk.',
    '.kmmdmmdmmdk.',
    '.kllmllmllmk.',
    '.kmmdmmdmmdk.',
    '.kllmllmllmk.',
    '.kmmdmmdmmdk.',
    '.kccccccccck.',
    '.kcAAAcuuuck.',
    '.kkkkkkkkkkk.',
    '.............',
  ],
  intc: [
    '...........',
    '.kkkkkkkkk.',
    '.kCCCCCCCk.',
    '.kCqCqCqCk.',
    '.kCCCCCCCk.',
    '.kC..l..Ck.',
    '.kC.lwl.Ck.',
    '.kC..l..Ck.',
    '.kCCCCCCCk.',
    '.kAAAAAAAk.',
    '.kkkkkkkkk.',
  ],
  depot: [
    '...........',
    '.kkk.kkk.k.',
    '.SbS.SbS.S.',
    '.SSS.SSS.k.',
    '.kkk.kkk...',
    '.SSS.SSS.S.',
    '.SbS.SbS.S.',
    '.SSS.SSS.k.',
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
  // Обертові частини (дивляться праворуч).
  sam_l: null, // генерується для кожної кількості ракет
  dish: [
    '..wl...',
    '.wllk..',
    'wlllkkk',
    '.wllk..',
    '..wl...',
  ],
  mfg: [
    '.kkkkkk.',
    'kOOOkuuk',
    'kOdOOOUw',
    'kOOOkuuk',
    '.kkkkkk.',
  ],
  // Повітряні.
  kam: [
    '.k.....',
    '.kk....',
    '.kdkk..',
    'kAAAAdw',
    '.kdkk..',
    '.kk....',
    '.k.....',
  ],
  decoy: [
    '.l.....',
    '.ll....',
    '.ltll..',
    'lAAAAtw',
    '.ltll..',
    '.ll....',
    '.l.....',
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
  intr: [
    'l...l',
    '.dAd.',
    '.AwA.',
    '.dAd.',
    'l...l',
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
  truck: [
    'kOOd',
    'OOOA',
    'kOOd',
  ],
  // Іконки.
  coin: ['..nnn..', '.nyyyn.', 'nyYyyyn', 'nyYyyyn', 'nyyyyyn', '.nyyyn.', '..nnn..'],
  sun: ['y..y..y', '.y.y.y.', '..yYy..', 'yyYYYyy', '..yYy..', '.y.y.y.', 'y..y..y'],
  moon: ['..lww..', '.lw....', 'lw.....', 'lw.....', 'lw.....', '.lw...w', '..lwww.'],
  star: ['...y...', '...y...', 'yyyYyyy', '.yYYYy.', '..yYy..', '.yy.yy.', 'yy...yy'],
  star0: ['...d...', '...d...', 'ddddddd', '.ddddd.', '..ddd..', '.dd.dd.', 'dd...dd'],
  alert: ['...r...', '..rrr..', '..rwr..', '.rrwrr.', '.rrrrr.', 'rrrwrrr', 'rrrrrrr'],
  bolt: ['....kkk', '...kyyk', '..kyyk.', '.kyyyyk', '.kkyyk.', '..kyk..', '.kyk...', 'kyk....', 'kk.....'],
  flask: ['..kkk..', '...l...', '...l...', '..klk..', '.kgggk.', 'kgYgggk', 'kkkkkkk'],
  eye: ['..kkkkk..', '.kwwwwwk.', 'kwwuuuwwk', 'kwwukuwwk', 'kwwuuuwwk', '.kwwwwwk.', '..kkkkk..'],
  house: ['....k....', '...kfk...', '..kfffk..', '.kfffffk.', 'kfffffffk', '.kCCCCCk.', '.kCukuCk.', '.kCkkkCk.', '.kkkkkkk.'],
  wrench: ['.kkkkk...', 'kllllllk.', 'kmmmmmlk.', '.kkkklk..', '....kbk..', '....kbk..', '....kbk..', '....kbk..', '....kkk..'],
  boom: ['....k....', '.k.kyk.k.', '..kyYyk..', '.kyYwYyk.', 'kyYwwwYyk', '.kyYwYyk.', '..kyYyk..', '.k.kyk.k.', '....k....'],
  stealth: ['.m.....', '.mm....', '.m.mm..', 'm.m.m.m', '.m.mm..', '.mm....', '.m.....'],
  shield: ['kkkkkkkkk', 'kAAAwAAAk', 'kAAAwAAAk', 'kwwwwwwwk', '.kAAwAAk.', '.kAAwAAk.', '..kAwAk..', '...kwk...', '....k....'],
  sat: ['.........', 'uuk...kuu', 'uUk...kUu', 'uukklkkuu', 'uUklwlkUu', 'uukklkkuu', 'uUk...kUu', 'uuk...kuu', '.........'],
  spoof: ['...kkk...', '.kk.k.kk.', '.k..k..k.', 'k.r...r.k', 'kkk.r.kkk', 'k.r...r.k', '.k..k..k.', '.kk.k.kk.', '...kkk...'],
  wx_clear: ['y..y..y', '.y.y.y.', '..yYy..', 'yyYYYyy', '..yYy..', '.y.y.y.', 'y..y..y'],
  wx_cloud: ['.........', '....lww..', '..lwwwwl.', '.lwwwwwww', 'lwwwwwwwl', '.lllllll.', '.........'],
  wx_rain: ['....mll..', '..mlllll.', '.mllllllm', 'mmmmmmmm.', '.U..U..U.', 'U..U..U..', '.........'],
  wx_storm: ['....ddm..', '..dmmmmm.', '.dmmmmmmd', 'ddddyddd.', '....yy...', '...yy....', '....y....'],
  wx_fog: ['.........', 'lllll.lll', '.........', '.llllllll', '.........', 'lll.lllll', '.........'],
  chev: ['y...y', '.y.y.', '..y..'],
};

// Пускова ЗРК з потрібною кількістю ракет (6 гнізд).
function samLauncher(n) {
  const slot = [[1, 1], [3, 1], [5, 1], [1, 3], [3, 3], [5, 3]];
  const g = ['kkkkkkk', 'kqkqkqk', 'kdkdkdk', 'kqkqkqk', 'kkkkkkk'].map((r) => r.split(''));
  for (let i = 0; i < Math.min(6, n); i++) { const [x, y] = slot[i]; g[y][x] = 'w'; }
  return g.map((r) => r.join(''));
}

const OUTLINED = new Set(['kam', 'decoy', 'scout', 'fpv', 'intr', 'cruise', 'ball', 'truck', 'mfg']);

function render(art, side) {
  const pal = { ...BASE, A: SIDES[side].a, B: SIDES[side].b, D: SIDES[side].dark, L: SIDES[side].light };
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

// Темний контур довкола непрозорих пікселів (+1 піксель з кожного боку).
function outlined(src, color) {
  const w = src.width + 2, h = src.height + 2;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  const sil = silhouette(src, color);
  for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) x.drawImage(sil, dx, dy);
  x.drawImage(src, 1, 1);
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

// Силует (для тіні чи спалаху).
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
function artOf(name) {
  if (name.startsWith('sam_l')) return samLauncher(+name.slice(5) || 0);
  return ART[name];
}

// Збільшення піксель-арту Scale2x: краї стають плавнішими, а спрайт — детальнішим при наближенні.
function scale2x(src) {
  const w = src.width, h = src.height;
  const tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = h;
  const tx = tmp.getContext('2d', { willReadFrequently: true });
  tx.drawImage(src, 0, 0);
  const s = tx.getImageData(0, 0, w, h);
  const a = new Uint32Array(s.data.buffer);
  const c = document.createElement('canvas');
  c.width = w * 2; c.height = h * 2;
  const x = c.getContext('2d');
  const o = x.createImageData(w * 2, h * 2);
  const b = new Uint32Array(o.data.buffer);
  const at = (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? 0 : a[j * w + i]);
  const W2 = w * 2;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const P = a[j * w + i], A = at(i, j - 1), B = at(i + 1, j), C = at(i - 1, j), D = at(i, j + 1);
      const q = j * 2 * W2 + i * 2;
      b[q] = C === A && C !== D && A !== B ? A : P;
      b[q + 1] = A === B && A !== C && B !== D ? B : P;
      b[q + W2] = D === C && D !== B && C !== A ? C : P;
      b[q + W2 + 1] = B === D && B !== A && D !== C ? D : P;
    }
  }
  x.putImageData(o, 0, 0);
  return c;
}
// Рівень деталізації спрайтів (1, 2 або 4); рендер ставить його залежно від наближення.
let HI = 1;
export function setHi(k) { HI = k; }
function base(name, side) {
  const k = name + side;
  if (!cache[k]) {
    let c = render(artOf(name), side);
    if (OUTLINED.has(name)) c = outlined(c, 'rgba(10,12,16,0.72)');
    cache[k] = c;
  }
  return cache[k];
}
export function spr(name, side = 0) {
  if (HI === 1) return base(name, side);
  const k = name + side + 'x' + HI;
  if (!cache[k]) {
    let c = base(name, side);
    for (let n = 1; n < HI; n *= 2) c = scale2x(c);
    c.k = HI;
    cache[k] = c;
  }
  return cache[k];
}
const tagK = (c) => { c.k = HI; return c; };
export function sprRot(name, side, ang) {
  const k = name + side + 'r' + HI;
  if (!cache[k]) {
    const b = spr(name, side);
    cache[k] = Array.from({ length: DIRS }, (_, i) => tagK(rotated(b, (i / DIRS) * Math.PI * 2)));
    cache[k + 's'] = cache[k].map((c) => tagK(silhouette(c, 'rgba(10,16,8,0.42)')));
  }
  const i = ((Math.round((ang / (Math.PI * 2)) * DIRS) % DIRS) + DIRS) % DIRS;
  return cache[k][i];
}
export function shadowRot(name, side, ang) {
  sprRot(name, side, ang);
  const i = ((Math.round((ang / (Math.PI * 2)) * DIRS) % DIRS) + DIRS) % DIRS;
  return cache[name + side + 'r' + HI + 's'][i];
}
export function whiteOf(name, side) {
  const k = name + side + 'w' + HI;
  if (!cache[k]) cache[k] = tagK(silhouette(spr(name, side), '#ffffff'));
  return cache[k];
}
export function shadowOf(name, side) {
  const k = name + side + 'sh' + HI;
  if (!cache[k]) cache[k] = tagK(silhouette(spr(name, side), 'rgba(8,14,6,0.38)'));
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
  if (discs.size > 200) discs.clear();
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

// Промінь прожектора: дизерований конус. Центр канви — точка прожектора.
const BEAM_DIRS = 32;
const beams = new Map();
export function beam(len, ang, color) {
  const i = ((Math.round((ang / (Math.PI * 2)) * BEAM_DIRS) % BEAM_DIRS) + BEAM_DIRS) % BEAM_DIRS;
  const key = len + color + i;
  let c = beams.get(key);
  if (c) return c;
  const a = (i / BEAM_DIRS) * Math.PI * 2;
  const [cr, cg, cb] = hex(color);
  const s = len * 2 + 1;
  c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  const im = x.createImageData(s, s);
  const ca = Math.cos(a), sa = Math.sin(a);
  for (let j = 0; j < s; j++) {
    for (let k = 0; k < s; k++) {
      const dx = k - len, dy = j - len;
      const along = dx * ca + dy * sa;
      if (along < 1 || along > len) continue;
      const across = Math.abs(-dx * sa + dy * ca);
      const wid = 1 + along * 0.2;
      if (across > wid) continue;
      let I = (1 - along / len) * 0.8 + 0.2;
      I *= 1 - (across / wid) * 0.55;
      if (along > len - 5) I *= 1.25;
      const q = Math.floor(I * 3 + bayer(k, j)) / 3;
      if (q <= 0) continue;
      const o = (j * s + k) * 4;
      im.data[o] = cr * q; im.data[o + 1] = cg * q; im.data[o + 2] = cb * q; im.data[o + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  beams.set(key, c);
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

// Хмара: дизерована біла пляма з тінню знизу; і окремо її тінь на землі.
export function cloud(seed, w, h, dark) {
  const n = makeNoise(seed);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const sh = document.createElement('canvas');
  sh.width = w; sh.height = h;
  const x = c.getContext('2d'), sx = sh.getContext('2d');
  const im = x.createImageData(w, h), sm = sx.createImageData(w, h);
  const top = dark ? hex('#9aa3ad') : hex('#ffffff');
  const mid = dark ? hex('#7d8792') : hex('#e6ecf2');
  const low = dark ? hex('#5f6873') : hex('#c4cfdb');
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const dx = (i - w / 2) / (w / 2), dy = (j - h / 2) / (h / 2);
      const fall = 1 - Math.min(1, Math.hypot(dx, dy));
      const v = n.fbm(i / 14 + seed, j / 14, 4) * 0.7 + fall * 0.75 - 0.42;
      if (v <= 0.06) continue;
      const b = bayer(i, j);
      const o = (j * w + i) * 4;
      // Тінь: просто щільність.
      if (v > 0.06 + b * 0.18) sm.data[o + 3] = 255;
      const up = n.fbm((i + 1) / 14 + seed, (j - 2) / 14, 4) * 0.7;
      const shade = up - n.fbm(i / 14 + seed, j / 14, 4) * 0.7 + (dy > 0.2 ? -0.05 : 0);
      const col = shade > 0.02 ? top : shade > -0.03 ? mid : low;
      const a = v > 0.26 ? 1 : v > 0.16 ? (b < 0.66 ? 1 : 0) : (b < 0.33 ? 1 : 0);
      if (!a) continue;
      im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  sx.putImageData(sm, 0, 0);
  sx.globalCompositeOperation = 'source-in';
  sx.fillStyle = 'rgb(6,12,20)';
  sx.fillRect(0, 0, w, h);
  return { img: c, shadow: sh };
}

// Плитка туману: дизеровані клапті.
export function fogTile(seed, s = 96) {
  const n = makeNoise(seed);
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  const im = x.createImageData(s, s);
  for (let j = 0; j < s; j++) {
    for (let i = 0; i < s; i++) {
      // Безшовно: усереднюємо з дзеркальними копіями.
      const u = i / s, v = j / s;
      const f = (a, b) => n.fbm(a * 4, b * 4, 4);
      const val = f(u, v) * (1 - u) * (1 - v) + f(u - 1, v) * u * (1 - v) + f(u, v - 1) * (1 - u) * v + f(u - 1, v - 1) * u * v;
      const q = val * 1.6 - 0.25 + bayer(i, j) * 0.5;
      if (q < 0.5) continue;
      const o = (j * s + i) * 4;
      const g = q > 0.85 ? 244 : 226;
      im.data[o] = g; im.data[o + 1] = g + 2; im.data[o + 2] = g + 6; im.data[o + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  return c;
}

// Іконка для інтерфейсу (data URL, збільшена без згладжування).
export function icon(name, side = 0, scale = 4, rot = 0) {
  let src = spr(name, side);
  let sx = 0, sy = 0, sw = src.width, sh = src.height;
  if (rot) {
    src = rotated(src, rot);
    // Обрізаємо порожні поля після повороту, щоб іконка не була дрібною.
    const tc = document.createElement('canvas');
    tc.width = src.width; tc.height = src.height;
    const tcx = tc.getContext('2d', { willReadFrequently: true });
    tcx.drawImage(src, 0, 0);
    const d = tcx.getImageData(0, 0, src.width, src.height).data;
    let x0 = src.width, y0 = src.height, x1 = -1, y1 = -1;
    for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) if (d[(y * src.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= 0) { sx = Math.max(0, x0 - 1); sy = Math.max(0, y0 - 1); sw = Math.min(src.width, x1 + 2) - sx; sh = Math.min(src.height, y1 + 2) - sy; } else { sw = src.width; sh = src.height; }
  }
  const c = document.createElement('canvas');
  c.width = sw * scale; c.height = sh * scale;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL();
}

// Іконка будівлі з обертовою частиною (для карток).
export function iconComposite(name, side = 0, scale = 4) {
  const base = spr(name, side);
  const c = document.createElement('canvas');
  c.width = base.width * scale; c.height = base.height * scale;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.drawImage(base, 0, 0, c.width, c.height);
  const top = name === 'sam' || name === 'fake' ? spr('sam_l4', side) : name === 'radar' ? spr('dish', side) : null;
  if (top) {
    const r = rotated(top, -Math.PI / 2);
    const cx = base.width / 2 - r.width / 2, cy = (name === 'radar' ? 5.5 : 5) - r.height / 2;
    x.drawImage(r, Math.round(cx * scale), Math.round(cy * scale), r.width * scale, r.height * scale);
  }
  return c.toDataURL();
}

export { hash2 };
