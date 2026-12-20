// Дані гри: об'єкти, зброя, сторони, кампанія.

export const SIDES = [
  { name: 'Наші', a: '#3d8fe6', b: '#f2c53a', dark: '#1c4a86', light: '#9fd0ff', css: '#58a6ff' },
  { name: 'Ворог', a: '#d4434c', b: '#3b1418', dark: '#6e1820', light: '#ff9a9a', css: '#ff5c63' },
  { name: 'Нейтральні', a: '#b4b0a4', b: '#6c6a64', dark: '#55534e', light: '#e4e0d4', css: '#cfcabb' },
];

// Будівлі. det — власний радіус виявлення; range — радіус дії.
export const BLD = {
  aa: {
    name: 'Зенітка', cost: 110, hp: 40, build: 4, range: 30, det: 30, cd: 0.9,
    desc: 'Скорострільна установка. Дешева і надійна проти дронів, але б’є недалеко.',
  },
  sam: {
    name: 'ЗРК «Щит»', cost: 320, hp: 50, build: 8, range: 74, det: 40, ammo: 4, reload: 7, shot: 15,
    desc: 'Ракети великої дальності. Збиває крилаті та балістичні ракети. Кожен пуск коштує 15. Без радара бачить лише на 40.',
  },
  ew: {
    name: 'РЕБ «Туман»', cost: 170, hp: 35, build: 5, range: 40, det: 20,
    desc: 'Глушить дрони в радіусі — вони втрачають зв’язок і падають. На ракети не діє.',
  },
  radar: {
    name: 'Радар', cost: 140, hp: 30, build: 5, det: 104,
    desc: 'Бачить далеко, навіть уночі. Дає ЗРК цілі на всю дальність і помічає низьколітні ракети.',
  },
  base: {
    name: 'Дронова база', cost: 160, hp: 60, build: 6, det: 24,
    desc: 'Запускає розвідників, «Оси» і FPV-дрони.',
  },
  silo: {
    name: 'Ракетна установка', cost: 300, hp: 70, build: 8, det: 20,
    desc: 'Запускає крилаті «Стріли» і балістичні «Громи».',
  },
  factory: {
    name: 'Завод', cost: 220, hp: 80, build: 7, det: 16, income: 3,
    desc: 'Дає +3 ресурсу щосекунди. Ворог полюватиме на нього.',
  },
  depot: {
    name: 'Склад БК', cost: 0, hp: 90, build: 0, det: 12, noBuild: true,
    desc: 'Ворожий склад боєприпасів. Ціль операції.',
  },
};
export const BUILD_LIST = ['aa', 'sam', 'ew', 'radar', 'base', 'silo', 'factory'];
export const UPG = { cost: 0.6, range: 1.2, cd: 0.75, hp: 1.4, ammo: 2, reload: 0.75, income: 2, det: 1.2 };

// Повітряні засоби.
export const AIR = {
  scout: {
    name: 'Розвідник «Сокіл»', short: 'Сокіл', cost: 40, speed: 15, from: 'base', dmg: 0, city: 0, r: 0, loiter: 24, det: 36,
    desc: 'Летить до точки й кружляє над нею, відкриваючи ворожі об’єкти.',
  },
  kam: {
    name: 'Дрон «Оса»', short: 'Оса', cost: 60, speed: 11, from: 'base', dmg: 32, city: 7, r: 4,
    desc: 'Повільний дрон-камікадзе. Дешевий — запускайте роєм, щоб перевантажити ППО.',
  },
  fpv: {
    name: 'FPV «Джміль»', short: 'Джміль', cost: 25, speed: 28, from: 'base', dmg: 40, city: 1, r: 2, range: 96,
    desc: 'Швидкий і точний. Полює на колони й техніку поруч із базою (до 96).',
  },
  cruise: {
    name: 'Ракета «Стріла»', short: 'Стріла', cost: 180, speed: 38, from: 'silo', dmg: 65, city: 14, r: 5, low: true,
    desc: 'Крилата ракета. Летить низько — без радара її помічають запізно.',
  },
  ball: {
    name: 'Ракета «Грім»', short: 'Грім', cost: 320, speed: 90, from: 'silo', dmg: 95, city: 22, r: 7,
    desc: 'Балістична ракета. Збити її може лише ЗРК, і то не завжди.',
  },
};
export const STRIKE_LIST = ['scout', 'kam', 'fpv', 'cruise', 'ball'];

// Шанси влучання.
export const HIT_AA = { scout: 0.3, kam: 0.22, fpv: 0.16, cruise: 0.08, ball: 0 };
export const HIT_SAM = { scout: 0.85, kam: 0.82, fpv: 0.5, cruise: 0.72, ball: 0.42 };
export const JAM = { scout: 0.45, kam: 0.5, fpv: 0.75 };

export const CONVOY = { name: 'Штурмова колона', cost: 150, speed: 5.5, trucks: 3 };
export const CITY_INCOME = [0, 2, 3.5, 6];
export const CITY_R = [0, 9, 11, 14];

export const NAMES = {
  player: ['Ясногород', 'Вербоград', 'Медуниця', 'Калинів', 'Зорянка', 'Дібровиця', 'Тихоріччя', 'Світлояр', 'Соняшне'],
  enemy: ['Залізногорськ', 'Чорноярськ', 'Сіроград', 'Бурелом', 'Кам’яний Брід', 'Попелищне', 'Смоляк', 'Гнилоріччя', 'Іржавець'],
  neutral: ['Межа', 'Перехрестя', 'Ковила', 'Затишшя', 'Полинне', 'Нічия'],
};

// Кампанія. map: сід, море, річка, гори, рівні міст (перше — столиця).
export const MISSIONS = [
  {
    id: 'm1', name: 'Тиха ніч', tag: 'Оборона',
    brief: 'Ворог готує нічні нальоти дронів і ракет на наші міста. Атакувати поки нічим — лише захищатися.',
    goals: ['Протримайтеся 5 хвилин', 'Не дайте середній цілісності міст упасти нижче 25%'],
    tips: ['Ставте «Зенітки» біля міст на шляху дронів.', 'ЗРК з радаром збиває ракети здалеку.', 'РЕБ дешево глушить рої дронів.'],
    map: { seed: 1207, sea: 'left', river: 'v', mount: 'tr', player: [3, 2, 1, 1], enemy: [3, 2, 1], neutral: [] },
    money: [700, 0], day: 0.46, noStrike: true,
    win: { type: 'survive', time: 300 },
    start: [
      { side: 0, t: 'aa', c: 0 },
      { side: 1, t: 'base', c: 0 }, { side: 1, t: 'base', c: 1 }, { side: 1, t: 'base', c: 2 }, { side: 1, t: 'silo', c: 0 },
    ],
    ai: null,
    waves: [
      { t: 14, kam: 2 }, { t: 50, kam: 4 }, { t: 88, kam: 3, cruise: 1 }, { t: 125, kam: 6, focus: 'cap' },
      { t: 165, kam: 4, cruise: 2 }, { t: 205, kam: 5, ball: 1 }, { t: 240, kam: 7, cruise: 2 }, { t: 268, kam: 6, cruise: 1, ball: 1, focus: 'cap' },
    ],
  },
  {
    id: 'm2', name: 'Очі в небі', tag: 'Розвідка й удар',
    brief: 'Ворог сховав три склади боєприпасів і прикрив їх ППО. Знайдіть їх розвідниками та знищіть.',
    goals: ['Знищіть усі 3 склади БК', 'Збережіть столицю'],
    tips: ['Розвідник «Сокіл» відкриває ворожі об’єкти.', 'Маршрут удару сам оминає відомі ворожі ППО.', 'Спершу вибийте зенітки, потім — склад.'],
    map: { seed: 4471, sea: 'right', river: 'v', mount: 'tl', player: [3, 2, 1], enemy: [3, 2, 2, 1, 1], neutral: [] },
    money: [900, 400], day: 0.1,
    win: { type: 'destroy', stars: [300, 480] },
    start: [
      { side: 0, t: 'base', c: 0 }, { side: 0, t: 'aa', c: 0 }, { side: 0, t: 'aa', c: 1 },
      { side: 1, t: 'depot', c: 1 }, { side: 1, t: 'depot', c: 3 }, { side: 1, t: 'depot', c: 4 },
      { side: 1, t: 'aa', c: 1 }, { side: 1, t: 'aa', c: 3 }, { side: 1, t: 'sam', c: 0 }, { side: 1, t: 'ew', c: 4 }, { side: 1, t: 'aa', c: 4 },
      { side: 1, t: 'base', c: 0 },
    ],
    ai: { diff: 0.7, build: true, raids: true, convoys: false, missiles: false },
  },
  {
    id: 'm3', name: 'Срібна межа', tag: 'Наступ',
    brief: 'За річкою Срібною — нейтральні містечка й ворожий плацдарм. Звільніть їх штурмовими колонами.',
    goals: ['Захопіть міста Межа, Ковила і Бурелом', 'Збережіть столицю'],
    tips: ['Колона їде дорогою до сусіднього міста.', 'Нейтральне місто здається одразу. Ворожому спершу знизьте цілісність до 50% ударами.', 'FPV «Джміль» нищить ворожі колони.'],
    map: { seed: 9083, sea: 'none', river: 'h', mount: 'br', player: [3, 2, 1, 1], enemy: [3, 2, 2, 1], neutral: [1, 1], fixedNames: { enemy: [null, null, null, 'Бурелом'], neutral: ['Межа', 'Ковила'] } },
    money: [800, 600], day: 0.2,
    win: { type: 'capture', cities: ['Межа', 'Ковила', 'Бурелом'] },
    start: [
      { side: 0, t: 'base', c: 0 }, { side: 0, t: 'aa', c: 1 },
      { side: 1, t: 'base', c: 0 }, { side: 1, t: 'aa', c: 3 }, { side: 1, t: 'aa', c: 1 },
    ],
    ai: { diff: 0.85, build: true, raids: true, convoys: true, missiles: false },
  },
  {
    id: 'm4', name: 'Велика буря', tag: 'Генеральна битва',
    brief: 'Вирішальна битва за регіон. У ворога повний арсенал: рої дронів, ракети і колони.',
    goals: ['Захопіть ворожу столицю', 'Не віддайте свою'],
    tips: ['Економіка вирішує: заводи окупаються за 75 секунд.', 'Ворог любить нічні нальоти — готуйте ППО до сутінок.', 'Розвідайте ворожі ЗРК, перш ніж слати дорогі ракети.'],
    map: { seed: 31337, sea: 'left', river: 'v', mount: 'br', player: [3, 2, 2, 1, 1], enemy: [3, 2, 2, 1, 1], neutral: [1, 1, 1] },
    money: [800, 800], day: 0.3,
    win: { type: 'conquest' },
    start: [{ side: 0, t: 'base', c: 0 }, { side: 1, t: 'base', c: 0 }],
    ai: { diff: 1, build: true, raids: true, convoys: true, missiles: true },
  },
];

export const DIFFS = [
  { id: 0, name: 'Легко', diff: 0.7 },
  { id: 1, name: 'Нормально', diff: 1 },
  { id: 2, name: 'Важко', diff: 1.35 },
];

export function quickMission(seed, diffId) {
  const r = (n) => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 8) % n; };
  const seas = ['left', 'right', 'none'];
  const mounts = ['tl', 'tr', 'bl', 'br', null];
  const d = DIFFS[diffId] || DIFFS[1];
  return {
    id: 'quick', name: 'Швидкий бій', tag: d.name,
    brief: 'Випадкова карта. Захопіть ворожу столицю, перш ніж ворог захопить вашу.',
    goals: ['Захопіть ворожу столицю', 'Не віддайте свою'],
    tips: ['Нейтральні міста здаються колоні одразу — беріть їх першими.'],
    map: { seed: seed % 100000, sea: seas[r(3)], river: r(2) ? 'v' : 'h', mount: mounts[r(5)], player: [3, 2, 1, 1], enemy: [3, 2, 1, 1], neutral: [1, 1, 1] },
    money: [800, 800], day: 0.25,
    win: { type: 'conquest' },
    start: [{ side: 0, t: 'base', c: 0 }, { side: 1, t: 'base', c: 0 }],
    ai: { diff: d.diff, build: true, raids: true, convoys: true, missiles: true },
  };
}

export const DEMO = {
  id: 'demo', name: 'demo',
  map: { seed: 0, sea: 'left', river: 'v', mount: 'tr', player: [3, 2, 1, 1], enemy: [3, 2, 1, 1], neutral: [1, 1] },
  money: [900, 900], day: 0.55,
  win: { type: 'demo' },
  start: [{ side: 0, t: 'base', c: 0 }, { side: 1, t: 'base', c: 0 }, { side: 0, t: 'aa', c: 1 }, { side: 1, t: 'aa', c: 1 }, { side: 0, t: 'sam', c: 0 }, { side: 1, t: 'sam', c: 0 }],
  ai: { diff: 1.2, build: true, raids: true, convoys: true, missiles: true },
  ai0: { diff: 1.2, build: true, raids: true, convoys: true, missiles: true },
};
