// Дані гри: об'єкти, зброя, технології, здібності, погода, сторони, кампанія.

export const SIDES = [
  { name: 'Наші', a: '#3d8fe6', b: '#f2c53a', dark: '#1c4a86', light: '#9fd0ff', css: '#58a6ff' },
  { name: 'Ворог', a: '#d4434c', b: '#3b1418', dark: '#6e1820', light: '#ff9a9a', css: '#ff5c63' },
  { name: 'Нейтральні', a: '#b4b0a4', b: '#6c6a64', dark: '#55534e', light: '#e4e0d4', css: '#cfcabb' },
];

// Будівлі. det — власний радіус виявлення; range — радіус дії; pw — споживання енергії.
export const BLD = {
  aa: {
    name: 'Зенітка', cost: 110, hp: 40, build: 4, range: 30, det: 30, cd: 0.9, pw: 0,
    desc: 'Скорострільна установка. Дешева і надійна проти дронів, але б’є недалеко. Уночі світить прожектором.',
  },
  sam: {
    name: 'ЗРК «Щит»', cost: 320, hp: 50, build: 8, range: 74, det: 40, ammo: 4, reload: 7, shot: 15, pw: 3,
    desc: 'Ракети великої дальності. Збиває крилаті та балістичні ракети. Кожен пуск коштує 15. Без радара бачить лише на 40.',
  },
  ew: {
    name: 'РЕБ «Туман»', cost: 170, hp: 35, build: 5, range: 40, det: 20, pw: 2,
    desc: 'Глушить дрони в радіусі — вони втрачають зв’язок і падають. На ракети не діє.',
  },
  radar: {
    name: 'Радар', cost: 140, hp: 30, build: 5, det: 104, pw: 2,
    desc: 'Бачить далеко, навіть уночі й у тумані. Дає ЗРК цілі на всю дальність і помічає низьколітні ракети.',
  },
  power: {
    name: 'Електро\u00ADстанція', cost: 200, hp: 75, build: 7, det: 14, pw: -8,
    desc: 'Дає +8 енергії. Без енергії ЗРК, радари, РЕБ і заводи слабшають, а міста гаснуть.',
  },
  base: {
    name: 'Дронова база', cost: 160, hp: 60, build: 6, det: 24, pw: 1,
    desc: 'Запускає розвідників, «Оси», приманки і FPV-дрони.',
  },
  silo: {
    name: 'Ракетна установка', cost: 300, hp: 70, build: 8, det: 20, pw: 2,
    desc: 'Запускає крилаті «Стріли» і балістичні «Громи».',
  },
  factory: {
    name: 'Завод', cost: 220, hp: 80, build: 7, det: 16, income: 3, pw: 2,
    desc: 'Дає +3 ресурсу щосекунди, якщо вистачає енергії. Ворог полюватиме на нього.',
  },
  intc: {
    name: 'Перехоплювачі «Стриж»', cost: 190, hp: 35, build: 5, range: 58, det: 26, ammo: 3, reload: 6, pw: 1, tech: 'intercept',
    desc: 'Сам запускає дрони-перехоплювачі по ворожих дронах у радіусі 58. Ракети не ловить.',
  },
  mfg: {
    name: 'Мобільна група', cost: 130, hp: 30, build: 3, range: 26, det: 28, cd: 0.45, pw: 0, mobile: true, speed: 12, tech: 'mobile',
    desc: 'Пікап із кулеметом і прожектором. Можна перевозити: виберіть і натисніть «Перемістити».',
  },
  fake: {
    name: 'Макет ЗРК', cost: 60, hp: 18, build: 2, det: 8, pw: 0, tech: 'decoys',
    desc: 'Надувний ЗРК. Ворог бачить у ньому справжній і витрачає на нього ракети, а маршрути оминають його.',
  },
  depot: {
    name: 'Склад БК', cost: 0, hp: 90, build: 0, det: 12, pw: 0, noBuild: true,
    desc: 'Ворожий склад боєприпасів. Ціль операції.',
  },
};
export const BUILD_LIST = ['aa', 'sam', 'ew', 'radar', 'power', 'base', 'silo', 'factory', 'mfg', 'intc', 'fake'];
export const UPG = { cost: 0.6, range: 1.2, cd: 0.75, hp: 1.4, ammo: 2, reload: 0.75, income: 2, det: 1.2, power: 4 };
export const RANKS = [
  { k: 0, name: '' },
  { k: 3, name: 'Досвідчена' },
  { k: 8, name: 'Ветеран' },
  { k: 15, name: 'Еліта' },
];

// Повітряні засоби.
export const AIR = {
  scout: {
    name: 'Розвідник «Сокіл»', short: 'Сокіл', cost: 40, speed: 18, from: 'base', dmg: 0, city: 0, r: 0, loiter: 24, det: 36, drone: true,
    desc: 'Летить до точки й кружляє над нею, відкриваючи ворожі об’єкти.',
  },
  kam: {
    name: 'Дрон «Оса»', short: 'Оса', cost: 60, speed: 13, from: 'base', dmg: 32, city: 7, r: 4, drone: true, bounty: 6,
    desc: 'Повільний дрон-камікадзе. Дешевий — запускайте роєм, щоб перевантажити ППО.',
  },
  decoy: {
    name: 'Приманка «Тінь»', short: 'Тінь', cost: 20, speed: 14, from: 'base', dmg: 0, city: 0, r: 0, drone: true, tech: 'decoys', bounty: 1,
    desc: 'Пінопластовий дрон без вибухівки. Для ворожого ППО виглядає як «Оса» — змушує марнувати ракети.',
  },
  fpv: {
    name: 'FPV «Джміль»', short: 'Джміль', cost: 25, speed: 28, from: 'base', dmg: 40, city: 1, r: 2, range: 110, drone: true,
    desc: 'Швидкий і точний. Полює на колони, мобільні групи й техніку поруч із базою (до 96).',
  },
  cruise: {
    name: 'Ракета «Стріла»', short: 'Стріла', cost: 180, speed: 44, from: 'silo', dmg: 65, city: 14, r: 5, low: true, bounty: 14,
    desc: 'Крилата ракета. Летить низько — без радара її помічають запізно.',
  },
  ball: {
    name: 'Ракета «Грім»', short: 'Грім', cost: 320, speed: 100, from: 'silo', dmg: 95, city: 22, r: 7, bounty: 25,
    desc: 'Балістична ракета. Збити її може лише ЗРК, і то не завжди.',
  },
  intr: { name: 'Перехоплювач', short: 'Стриж', cost: 0, speed: 42, from: 'intc', dmg: 0, city: 0, r: 0, drone: true, internal: true },
};
export const STRIKE_LIST = ['scout', 'kam', 'decoy', 'fpv', 'cruise', 'ball'];

// Шанси влучання.
export const HIT_AA = { scout: 0.3, kam: 0.22, decoy: 0.24, fpv: 0.16, cruise: 0.08, ball: 0, intr: 0.12 };
export const HIT_MFG = { scout: 0.26, kam: 0.24, decoy: 0.26, fpv: 0.2, cruise: 0.03, ball: 0, intr: 0.1 };
export const HIT_SAM = { scout: 0.85, kam: 0.82, decoy: 0.84, fpv: 0.5, cruise: 0.72, ball: 0.42, intr: 0.5 };
export const HIT_INT = { scout: 0.8, kam: 0.78, decoy: 0.8, fpv: 0.45 };
export const JAM = { scout: 0.45, kam: 0.5, decoy: 0.5, fpv: 0.75, intr: 0.3 };

export const CONVOY = { name: 'Штурмова колона', cost: 150, speed: 6.5, trucks: 3 };
export const CITY_INCOME = [0, 2, 3.5, 6];
export const CITY_R = [0, 12, 15, 19];
export const CITY_POWER = [0, 1, 3, 6];

// Технології. req — що треба дослідити спершу.
export const TECH = {
  thermal: { name: 'Тепловізори', cost: 160, time: 25, icon: 'eye', desc: 'Зенітки й мобільні групи вночі бачать як удень.' },
  mobile: { name: 'Мобільні групи', cost: 140, time: 20, icon: 'mfg', desc: 'Відкриває «Мобільну групу» — пересувну зенітку з прожектором.' },
  decoys: { name: 'Приманки', cost: 140, time: 20, icon: 'decoy', desc: 'Відкриває дрони-приманки «Тінь» і макети ЗРК.' },
  shelters: { name: 'Укриття', cost: 180, time: 25, icon: 'house', desc: 'Міста отримують на 30% менше шкоди й відновлюються вдвічі швидше.' },
  engineers: { name: 'Інженери', cost: 170, time: 25, icon: 'wrench', desc: 'Будівництво на 40% швидше, ремонт удвічі дешевший, об’єкти потроху лагодяться самі.' },
  radar2: { name: 'Аналіз сигнатур', cost: 220, time: 30, icon: 'radar', req: 'thermal', desc: 'Радари +30% огляду і розпізнають приманки — ЗРК не марнує на них ракети.' },
  intercept: { name: 'Перехоплювачі', cost: 230, time: 30, icon: 'intr', req: 'mobile', desc: 'Відкриває станцію дронів-перехоплювачів «Стриж».' },
  grid: { name: 'Енергомережа', cost: 200, time: 30, icon: 'bolt', req: 'engineers', desc: 'Кожне місто дає +2 енергії, станції — +4.' },
  ammo: { name: 'Подвійні пускові', cost: 260, time: 35, icon: 'sam', req: 'radar2', desc: 'ЗРК: +2 ракети і швидша перезарядка.' },
  swarm: { name: 'Конвеєр дронів', cost: 220, time: 30, icon: 'kam', req: 'decoys', desc: '«Оси» і приманки на 25% дешевші, бази запускають удвічі швидше.' },
  stealth: { name: 'Малопомітність', cost: 240, time: 35, icon: 'stealth', req: 'swarm', desc: 'Наші дрони й ракети помічають на 35% ближче.' },
  warhead: { name: 'Посилені БЧ', cost: 260, time: 35, icon: 'boom', req: 'engineers', desc: 'Дрони й ракети завдають на 30% більше шкоди.' },
};
export const TECH_LIST = ['thermal', 'mobile', 'decoys', 'shelters', 'engineers', 'radar2', 'intercept', 'grid', 'ammo', 'swarm', 'stealth', 'warhead'];

// Здібності з перезарядкою.
export const ABIL = {
  shelter: { name: 'Укриття', icon: 'shield', cd: 95, dur: 22, desc: 'Тривога! 22 с міста отримують на 65% менше шкоди.' },
  repair: { name: 'Ремонт', icon: 'wrench', cd: 110, desc: 'Бригади лагодять усі об’єкти на 50% і міста на 15%.' },
  sat: { name: 'Супутник', icon: 'sat', cd: 75, dur: 20, r: 70, target: true, desc: 'Знімок району: 20 с видно все в радіусі 70.' },
  spoof: { name: 'Спуфінг', icon: 'spoof', cd: 120, dur: 16, desc: '16 с ворожі «Оси» й крилаті ракети над нашою землею збиваються з курсу.' },
};
export const ABIL_LIST = ['shelter', 'repair', 'sat', 'spoof'];

// Погода: det — видимість (окрім радарів), aa — влучність зеніток, drone — швидкість дронів, crash — шанс падіння дрона за секунду.
export const WX = {
  clear: { name: 'Ясно', icon: 'wx_clear', det: 1, aa: 1, drone: 1, crash: 0, clouds: 0.25 },
  cloudy: { name: 'Хмарно', icon: 'wx_cloud', det: 0.9, aa: 1, drone: 1, crash: 0, clouds: 0.75 },
  rain: { name: 'Дощ', icon: 'wx_rain', det: 0.8, aa: 0.85, drone: 0.9, crash: 0, clouds: 1, rain: 0.55 },
  fog: { name: 'Туман', icon: 'wx_fog', det: 0.55, aa: 0.8, drone: 1, crash: 0, clouds: 0.1, fog: 1 },
  storm: { name: 'Гроза', icon: 'wx_storm', det: 0.7, aa: 0.7, drone: 0.75, crash: 0.012, clouds: 1, rain: 1, storm: 1 },
};
export const WX_NEXT = {
  clear: [['clear', 2], ['cloudy', 3], ['fog', 1]],
  cloudy: [['clear', 2], ['rain', 2.5], ['cloudy', 1], ['fog', 0.6]],
  rain: [['cloudy', 2], ['storm', 1.6], ['rain', 1]],
  storm: [['rain', 3], ['cloudy', 1]],
  fog: [['clear', 2], ['cloudy', 1.5]],
};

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
    tips: ['Ставте «Зенітки» біля міст на шляху дронів.', 'ЗРК з радаром збиває ракети здалеку.', 'Кнопки праворуч — здібності: «Укриття» рятує міста під час нальоту.'],
    map: { seed: 1207, sea: 'left', river: 'v', mount: 'tr', player: [3, 2, 1, 1], enemy: [3, 2, 1], neutral: [] },
    money: [700, 0], day: 0.46, noStrike: true, weather: ['clear'],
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
    tips: ['Розвідник «Сокіл» відкриває ворожі об’єкти.', 'Маршрут удару сам оминає відомі ворожі ППО.', '«Супутник» на мить відкриває цілий район.'],
    map: { seed: 4471, sea: 'right', river: 'v', mount: 'tl', player: [3, 2, 1], enemy: [3, 2, 2, 1, 1], neutral: [] },
    money: [900, 400], day: 0.1, weather: ['cloudy'],
    win: { type: 'destroy', target: 'depot', stars: [300, 480] },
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
    tips: ['Колона їде дорогою до сусіднього міста.', 'Нейтральне місто здається одразу. Ворожому спершу знизьте цілісність до 55% ударами.', 'FPV «Джміль» нищить ворожі колони.'],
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
    id: 'm4', name: 'Темні вікна', tag: 'Енергетика',
    brief: 'Ворог полює на енергетику: без світла гаснуть міста, а ППО сліпне. Збережіть електростанції, поки сходить гроза.',
    goals: ['Протримайтеся 6 хвилин', 'Не втратьте всі електростанції', 'Цілісність міст — не нижче 25%'],
    tips: ['Стежте за ⚡ угорі: дефіцит енергії слабить ЗРК і радари.', 'Будуйте другу станцію подалі від першої.', 'Гроза збиває дрони, але сліпить зенітки.'],
    map: { seed: 5150, sea: 'right', river: 'v', mount: 'tl', player: [3, 2, 2, 1], enemy: [3, 2, 1], neutral: [] },
    money: [800, 0], day: 0.42, noStrike: true, weather: ['cloudy', 'rain', 'storm', 'rain', 'cloudy'],
    tech: ['engineers'],
    win: { type: 'survive', time: 360, keep: 'power' },
    start: [
      { side: 0, t: 'power', c: 0 }, { side: 0, t: 'power', c: 1 }, { side: 0, t: 'aa', c: 0 }, { side: 0, t: 'sam', c: 0 }, { side: 0, t: 'radar', c: 1 },
      { side: 1, t: 'base', c: 0 }, { side: 1, t: 'base', c: 1 }, { side: 1, t: 'silo', c: 0 }, { side: 1, t: 'silo', c: 2 },
    ],
    ai: null,
    waves: [
      { t: 20, kam: 3, aim: 'power' }, { t: 55, kam: 4, decoy: 3 }, { t: 95, kam: 3, cruise: 2, aim: 'power' }, { t: 135, kam: 6, decoy: 4 },
      { t: 175, kam: 4, cruise: 2, aim: 'power' }, { t: 215, kam: 7, decoy: 4, ball: 1 }, { t: 255, kam: 6, cruise: 3, aim: 'power' },
      { t: 290, kam: 8, decoy: 5, cruise: 1 }, { t: 325, kam: 7, cruise: 2, ball: 1, aim: 'power' },
    ],
  },
  {
    id: 'm5', name: 'Мисливці', tag: 'Мобільні групи',
    brief: 'Сотні ворожих дронів щоночі. Зенітки не встигають усюди — збирайте мобільні групи й перехоплювачі та полюйте.',
    goals: ['Протримайтеся 5 хвилин', 'Цілісність міст — не нижче 25%'],
    tips: ['Мобільну групу можна перевезти в будь-яке місце своєї землі.', 'Перехоплювачі самі ловлять дрони в радіусі 58.', 'Половина цілей — приманки. Ставте ЗРК у режим «лише ракети».'],
    map: { seed: 7311, sea: 'none', river: 'v', mount: 'tr', player: [3, 2, 2, 1, 1], enemy: [3, 2, 2], neutral: [] },
    money: [650, 0], day: 0.48, noStrike: true, weather: ['clear', 'fog', 'clear'],
    tech: ['mobile', 'intercept', 'thermal'],
    win: { type: 'survive', time: 300 },
    start: [
      { side: 0, t: 'mfg', c: 0 }, { side: 0, t: 'mfg', c: 1 }, { side: 0, t: 'intc', c: 0 },
      { side: 1, t: 'base', c: 0 }, { side: 1, t: 'base', c: 1 }, { side: 1, t: 'base', c: 2 }, { side: 1, t: 'silo', c: 0 },
    ],
    ai: null,
    waves: [
      { t: 12, kam: 4, decoy: 2 }, { t: 40, kam: 5, decoy: 4 }, { t: 70, kam: 7, decoy: 4 }, { t: 100, kam: 6, decoy: 6, cruise: 1 },
      { t: 130, kam: 9, decoy: 5 }, { t: 160, kam: 8, decoy: 8, focus: 'cap' }, { t: 190, kam: 10, decoy: 6, cruise: 2 },
      { t: 220, kam: 11, decoy: 8 }, { t: 250, kam: 12, decoy: 8, cruise: 2, focus: 'cap' }, { t: 278, kam: 14, decoy: 10 },
    ],
  },
  {
    id: 'm6', name: 'Туман над Сиверою', tag: 'Глибокий удар',
    brief: 'Під покровом туману ворог розгорнув дві ракетні установки, які обстрілюють наші міста. Знайдіть і знищіть їх.',
    goals: ['Знищіть обидві ворожі ракетні установки', 'Збережіть столицю'],
    tips: ['У тумані без радара не видно майже нічого.', 'Приманки відволікають ворожі ЗРК від справжніх ударів.', 'Дослідіть «Посилені БЧ» — установки міцні.'],
    map: { seed: 2654, sea: 'left', river: 'h', mount: 'br', player: [3, 2, 1, 1], enemy: [3, 2, 2, 1, 1], neutral: [1] },
    money: [1000, 700], day: 0.05, weather: ['fog', 'fog', 'cloudy', 'fog'],
    tech: ['decoys'],
    win: { type: 'destroy', target: 'silo', stars: [360, 560] },
    start: [
      { side: 0, t: 'base', c: 0 }, { side: 0, t: 'radar', c: 0 }, { side: 0, t: 'aa', c: 1 },
      { side: 1, t: 'silo', c: 2 }, { side: 1, t: 'silo', c: 3 }, { side: 1, t: 'sam', c: 2 }, { side: 1, t: 'aa', c: 3 }, { side: 1, t: 'aa', c: 2 },
      { side: 1, t: 'radar', c: 1 }, { side: 1, t: 'base', c: 0 }, { side: 1, t: 'ew', c: 3 },
    ],
    ai: { diff: 0.9, build: true, raids: true, convoys: false, missiles: true, noSilo: true },
  },
  {
    id: 'm7', name: 'Велика буря', tag: 'Генеральна битва',
    brief: 'Вирішальна битва за регіон. У ворога повний арсенал: рої дронів, приманки, ракети, колони й масовані удари.',
    goals: ['Захопіть ворожу столицю', 'Не віддайте свою'],
    tips: ['Економіка вирішує: заводи окупаються за 75 секунд — але їм потрібна енергія.', 'Розвідка попереджає про масовані удари — вмикайте «Укриття».', 'Розвідайте ворожі ЗРК, перш ніж слати дорогі ракети.'],
    map: { seed: 31337, sea: 'left', river: 'v', mount: 'br', player: [3, 2, 2, 1, 1], enemy: [3, 2, 2, 1, 1], neutral: [1, 1, 1] },
    money: [800, 800], day: 0.3,
    win: { type: 'conquest' },
    start: [{ side: 0, t: 'base', c: 0 }, { side: 1, t: 'base', c: 0 }],
    ai: { diff: 1, build: true, raids: true, convoys: true, missiles: true, research: true, mass: true },
  },
  {
    id: 'm8', name: 'Остання межа', tag: 'Фінал',
    brief: 'Ворог кинув усе. Його армія сильніша і має перевагу в технологіях. Вистояти й перейти в контрнаступ.',
    goals: ['Захопіть ворожу столицю', 'Не віддайте свою'],
    tips: ['Ворог починає з дослідженими технологіями.', '«Спуфінг» зриває масовані удари крилатими ракетами.', 'Нейтральні міста — найшвидший спосіб збільшити дохід.'],
    map: { seed: 88021, sea: 'none', river: 'h', mount: 'tl', player: [3, 2, 1, 1], enemy: [3, 3, 2, 2, 1], neutral: [1, 1, 1, 1] },
    money: [900, 1100], day: 0.6,
    tech1: ['thermal', 'radar2', 'decoys', 'swarm', 'engineers'],
    win: { type: 'conquest' },
    start: [{ side: 0, t: 'base', c: 0 }, { side: 0, t: 'aa', c: 0 }, { side: 1, t: 'base', c: 0 }, { side: 1, t: 'sam', c: 0 }, { side: 1, t: 'power', c: 0 }],
    ai: { diff: 1.25, build: true, raids: true, convoys: true, missiles: true, research: true, mass: true },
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
    tips: ['Нейтральні міста здаються колоні одразу — беріть їх першими.', 'Вкладка «Наука» відкриває нову техніку.'],
    map: { seed: seed % 100000, sea: seas[r(3)], river: r(2) ? 'v' : 'h', mount: mounts[r(5)], player: [3, 2, 1, 1], enemy: [3, 2, 1, 1], neutral: [1, 1, 1] },
    money: [800, 800], day: 0.25,
    win: { type: 'conquest' },
    start: [{ side: 0, t: 'base', c: 0 }, { side: 1, t: 'base', c: 0 }],
    ai: { diff: d.diff, build: true, raids: true, convoys: true, missiles: true, research: true, mass: d.diff >= 1 },
  };
}

export function endlessMission(seed, diffId) {
  const d = DIFFS[diffId] || DIFFS[1];
  return {
    id: 'endless', name: 'Нескінченна оборона', tag: d.name,
    brief: 'Хвилі дронів і ракет без кінця, і кожна сильніша за попередню. Скільки протримаєтеся?',
    goals: ['Тримайтеся якомога довше', 'Цілісність міст — не нижче 25%'],
    tips: ['За кожну збиту ціль — премія.', 'Досліджуйте технології між хвилями.', 'Кожна п’ята хвиля — масована.'],
    map: { seed: seed % 100000, sea: ['left', 'right', 'none'][seed % 3], river: seed % 2 ? 'v' : 'h', mount: ['tl', 'tr', null][seed % 3], player: [3, 2, 2, 1, 1], enemy: [3, 2, 1], neutral: [] },
    money: [900, 0], day: 0.4, noStrike: true, endless: d.diff,
    win: { type: 'endless' },
    start: [
      { side: 0, t: 'aa', c: 0 }, { side: 0, t: 'power', c: 0 },
      { side: 1, t: 'base', c: 0 }, { side: 1, t: 'base', c: 1 }, { side: 1, t: 'base', c: 2 }, { side: 1, t: 'silo', c: 0 }, { side: 1, t: 'silo', c: 1 },
    ],
    ai: null,
  };
}

export const DEMO = {
  id: 'demo', name: 'demo',
  map: { seed: 0, sea: 'left', river: 'v', mount: 'tr', player: [3, 2, 1, 1], enemy: [3, 2, 1, 1], neutral: [1, 1] },
  money: [900, 900], day: 0.55,
  win: { type: 'demo' },
  start: [{ side: 0, t: 'base', c: 0 }, { side: 1, t: 'base', c: 0 }, { side: 0, t: 'aa', c: 1 }, { side: 1, t: 'aa', c: 1 }, { side: 0, t: 'sam', c: 0 }, { side: 1, t: 'sam', c: 0 }, { side: 0, t: 'power', c: 1 }, { side: 1, t: 'power', c: 1 }],
  ai: { diff: 1.2, build: true, raids: true, convoys: true, missiles: true, research: true },
  ai0: { diff: 1.2, build: true, raids: true, convoys: true, missiles: true, research: true },
};
