// Дрони, покращення, місії та збереження прогресу.
import { range } from './util.js';

export const DRONES = {
  bomber: {
    id: 'bomber', name: '«Оса»', kind: 'Бомбер',
    desc: 'Гексакоптер для точних скидів. Стабільний і витривалий, бачить ціль згори.',
    speed: 17, accel: 1.8, climb: 7, yawRate: 1.7, battery: 200, hp: 100, payload: 4,
    bomb: 'vog', fpv: false, range: 1500, unlock: 1, radius: 0.9,
    tilts: [-58, -86, -24],
  },
  fpv: {
    id: 'fpv', name: '«Шершень»', kind: 'FPV-камікадзе',
    desc: 'Швидкий ударний дрон. Летить у ціль сам: одне точне влучання знищує танк.',
    speed: 33, accel: 2.8, climb: 12, yawRate: 2.5, battery: 115, hp: 60, payload: 1,
    warhead: { radius: 9, dmg: 270 }, fpv: true, range: 1350, unlock: 3, radius: 0.55,
    tilts: [24, 10, 38],
  },
  heavy: {
    id: 'heavy', name: '«Буревій»', kind: 'Важкий бомбер',
    desc: 'Великий бомбер із двома важкими скидами, що пробивають броню й накривають площу.',
    speed: 13, accel: 1.3, climb: 5, yawRate: 1.25, battery: 250, hp: 170, payload: 2,
    bomb: 'heavy', fpv: false, range: 1700, unlock: 4, radius: 1.3,
    tilts: [-60, -87, -26],
  },
};

export const BOMBS = {
  vog: { radius: 6.5, dmg: 80, fx: 1 },
  heavy: { radius: 12, dmg: 200, fx: 2.2 },
};

export const UPGRADES = [
  { id: 'battery', name: 'Батарея', desc: '+15% часу польоту за рівень', costs: [400, 900, 1800, 3200] },
  { id: 'motors', name: 'Двигуни', desc: '+8% швидкості за рівень', costs: [500, 1100, 2200, 3800] },
  { id: 'frame', name: 'Рама', desc: '+20% міцності за рівень', costs: [350, 800, 1600, 3000] },
  { id: 'antenna', name: 'Антена', desc: '+20% дальності, стійкість до РЕБ', costs: [600, 1300, 2500, 4200] },
  { id: 'payload', name: 'Боєкомплект', desc: '+1 скид для «Оси», +15% сили заряду', costs: [700, 1500, 3000, 5000] },
];

export function droneStats(id, up = {}) {
  const d = DRONES[id];
  const L = (k) => up[k] || 0;
  return {
    ...d,
    speed: d.speed * (1 + 0.08 * L('motors')),
    battery: d.battery * (1 + 0.15 * L('battery')),
    hp: d.hp * (1 + 0.2 * L('frame')),
    range: d.range * (1 + 0.2 * L('antenna')),
    ewResist: 0.14 * L('antenna'),
    payload: d.payload + (id === 'bomber' ? L('payload') : id === 'heavy' ? Math.floor(L('payload') / 2) : 0),
    dmgMul: 1 + 0.15 * L('payload'),
  };
}

// Вороги: тип, нагорода, міцність.
export const ENEMY_INFO = {
  tank: { name: 'Танк', hp: 160, reward: 450, radius: 3.6, top: 2.6, armor: 0.75 },
  apc: { name: 'БТР', hp: 105, reward: 280, radius: 3.4, top: 2.4, armor: 0.9 },
  truck: { name: 'Вантажівка', hp: 55, reward: 140, radius: 3.2, top: 3.0, armor: 1.2 },
  artillery: { name: 'Гармата', hp: 90, reward: 380, radius: 3.4, top: 2.2, armor: 1 },
  aa: { name: 'Зенітка', hp: 75, reward: 320, radius: 3.2, top: 3.2, armor: 1 },
  ew: { name: 'РЕБ', hp: 65, reward: 340, radius: 3.0, top: 3.5, armor: 1 },
  depot: { name: 'Склад БК', hp: 85, reward: 520, radius: 7, top: 2.4, armor: 1.3 },
};

const convoyTypes = ['tank', 'apc', 'truck', 'tank', 'apc', 'truck'];

export const MISSIONS = [
  {
    id: 'm1', name: 'Перший виліт', time: 'dawn', seed: 1201, wind: 1.5, drones: 3, reward: 900,
    types: ['bomber'],
    brief: 'Розвідка помітила ворожу логістику в лісосмузі за пів кілометра від наших позицій. Знищ вантажівки та бронетранспортер, поки вони не розвантажились.',
    objectives: [
      { tag: 'truck', count: 3, label: 'Знищ вантажівки' },
      { tag: 'apc', count: 1, label: 'Знищ БТР' },
    ],
    tutorial: true,
    spawn(L) {
      const pts = L.treeSpots(L.base.x + 40, 150, 4, 16);
      return [
        { type: 'truck', ...pts[0] }, { type: 'truck', ...pts[1] },
        { type: 'apc', ...pts[2] }, { type: 'truck', ...pts[3] },
      ];
    },
  },
  {
    id: 'm2', name: 'Артилерійська дуель', time: 'morning', seed: 2207, wind: 2.5, drones: 4, reward: 1300,
    types: ['bomber'],
    brief: 'Ворожа батарея обстрілює наші окопи. Знайди гармати за лінією фронту, знищ їх і склад боєприпасів. Обережно: позицію прикриває зенітка.',
    objectives: [
      { tag: 'artillery', count: 2, label: 'Знищ гармати' },
      { tag: 'depot', count: 1, label: 'Знищ склад БК' },
    ],
    spawn(L) {
      const a = L.treeSpots(L.base.x - 230, -80, 2, 45);
      const d = L.treeSpot(L.base.x - 150, -170);
      return [
        { type: 'artillery', ...a[0], rot: Math.PI }, { type: 'artillery', ...a[1], rot: Math.PI },
        { type: 'depot', ...d },
        { type: 'aa', ...L.fieldSpot(L.base.x - 170, -40) },
        { type: 'truck', ...L.treeSpot(L.base.x - 120, -150) },
      ];
    },
  },
  {
    id: 'm3', name: 'Колона', time: 'overcast', seed: 3301, wind: 3, drones: 5, reward: 1700,
    types: ['bomber', 'fpv'],
    brief: 'Колона техніки рухається трасою до фронту. Зупини її: знищ щонайменше чотири машини, поки вони не дійшли до наших окопів.',
    objectives: [{ tag: 'convoy', count: 4, label: 'Зупини колону' }],
    fail: { tag: 'convoy', max: 2, label: 'Дійшли до фронту' },
    spawn(L) {
      const path = L.roadPath(-790, L.enemyZ + 25);
      const out = convoyTypes.map((type, i) => ({
        type, path, speed: 6.5, delay: 6 + i * 4.5, tags: ['convoy'], x: path[0].x, z: path[0].z,
      }));
      out.push({ type: 'aa', ...L.villageSpot(3) });
      out.push({ type: 'truck', ...L.villageSpot(5) });
      return out;
    },
  },
  {
    id: 'm4', name: 'Сліпа зона', time: 'dusk', seed: 4409, wind: 2, drones: 4, reward: 2100,
    types: ['bomber', 'fpv', 'heavy'],
    brief: 'У селі ворог розгорнув станцію РЕБ: біля неї зв\'язок із дроном зникає. Знищ РЕБ, а потім танки, сховані між будинками.',
    objectives: [
      { tag: 'ew', count: 1, label: 'Знищ станцію РЕБ' },
      { tag: 'tank', count: 2, label: 'Знищ танки' },
    ],
    spawn(L) {
      return [
        { type: 'ew', ...L.villageSpot(0) },
        { type: 'tank', ...L.villageSpot(2) }, { type: 'tank', ...L.villageSpot(6) },
        { type: 'aa', ...L.fieldSpot(L.village.x + 90, L.village.z + 120) },
        { type: 'truck', ...L.villageSpot(4) }, { type: 'truck', ...L.villageSpot(8) },
      ];
    },
  },
  {
    id: 'm5', name: 'Склади', time: 'fog', seed: 5521, wind: 1, drones: 5, reward: 2600,
    types: ['bomber', 'fpv', 'heavy'],
    brief: 'У тумані ворог підвозить боєприпаси до трьох польових складів у тилу. Їх охороняють зенітки, РЕБ і дрони-перехоплювачі.',
    objectives: [{ tag: 'depot', count: 3, label: 'Знищ склади БК' }],
    interceptors: { every: 24, trigger: 650 },
    spawn(L) {
      const bx = L.base.x;
      return [
        { type: 'depot', ...L.treeSpot(bx - 260, -360) },
        { type: 'depot', ...L.treeSpot(bx + 40, -520) },
        { type: 'depot', ...L.treeSpot(bx + 300, -330) },
        { type: 'aa', ...L.fieldSpot(bx - 200, -300) },
        { type: 'aa', ...L.fieldSpot(bx + 220, -280) },
        { type: 'ew', ...L.fieldSpot(bx + 20, -200) },
        { type: 'truck', ...L.treeSpot(bx + 70, -500) },
        { type: 'launch', x: bx + 10, z: -430 },
      ];
    },
  },
  {
    id: 'm6', name: 'Прорив', time: 'sunset', seed: 6637, wind: 3.5, drones: 7, reward: 3500,
    types: ['bomber', 'fpv', 'heavy'],
    brief: 'Ворог іде в наступ через поля. Танки й БТРи прикриває артилерія. Зупини броню, поки вона не прорвала лінію оборони.',
    objectives: [{ tag: 'armor', count: 6, label: 'Знищ броньовану техніку' }],
    fail: { tag: 'armor', max: 2, label: 'Прорвались до окопів' },
    interceptors: { every: 30, trigger: 700 },
    spawn(L, r) {
      const out = [];
      for (let i = 0; i < 8; i++) {
        const x = L.base.x - 330 + i * 95 + range(r, -20, 20);
        const z0 = -230 + range(r, -60, 40);
        const path = [
          { x, z: z0 },
          { x: x + range(r, -40, 40), z: (z0 + L.enemyZ) / 2 },
          { x: x + range(r, -30, 30), z: L.friendZ - 15 },
        ];
        out.push({ type: i % 2 ? 'apc' : 'tank', path, x, z: z0, speed: 4.2, delay: 8 + i * 2.5, tags: ['armor'] });
      }
      out.push({ type: 'artillery', ...L.treeSpot(L.base.x - 150, -420), rot: Math.PI });
      out.push({ type: 'artillery', ...L.treeSpot(L.base.x + 160, -400), rot: Math.PI });
      out.push({ type: 'aa', ...L.fieldSpot(L.base.x - 100, -120) });
      out.push({ type: 'aa', ...L.fieldSpot(L.base.x + 160, -150) });
      out.push({ type: 'ew', ...L.fieldSpot(L.base.x + 20, -300) });
      out.push({ type: 'launch', x: L.base.x, z: -470 });
      return out;
    },
  },
];

export const HUNT = {
  id: 'hunt', name: 'Вільне полювання', time: 'random', seed: 0, wind: 2.5, drones: 5, reward: 0,
  types: ['bomber', 'fpv', 'heavy'], hunt: true,
  brief: 'Нескінченні хвилі цілей по всьому фронту. Кожна хвиля сильніша за попередню. Скільки протримаєшся з п\'ятьма дронами?',
  objectives: [],
};

const KEY = 'shershen-save-v1';
const defaults = () => ({
  money: 0, upgrades: {}, stars: {}, unlocked: 1, huntBest: 0,
  settings: { quality: null, sens: 1, invert: false, volume: 0.8, fpvfx: 1, markers: true },
});

export const Save = {
  data: defaults(),
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.merge(JSON.parse(raw));
    } catch (e) { /* сховище недоступне */ }
  },
  merge(d) {
    if (!d || typeof d !== 'object') return;
    const base = defaults();
    this.data = { ...base, ...d, settings: { ...base.settings, ...(d.settings || {}) } };
  },
  store() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* ігноруємо */ }
  },
};
