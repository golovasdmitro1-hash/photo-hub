// Запуск гри: рендерер, головний цикл, меню, ангар, налаштування та результати.
import * as THREE from 'three';
import { Save, MISSIONS, HUNT, DRONES, UPGRADES, droneStats } from './data.js';
import { TIMES } from './sky.js';
import { FX } from './fx.js';
import { Post } from './post.js';
import { HUD } from './hud.js';
import { Input } from './input.js';
import { Game, MENU_DEF } from './game.js';
import { audio } from './audio.js';
import { fmtMoney } from './util.js';

window.__booted = true;
const $ = (id) => document.getElementById(id);

const QUALITY = {
  low: { label: 'Низька', pr: 1, shadows: 0, shadowRange: 0, bloom: false, msaa: 0, terrainSeg: 160, terrainTex: 1024, trees: 0.45, particles: 0.5, aniso: 2 },
  medium: { label: 'Середня', pr: 1.5, shadows: 1024, shadowRange: 85, bloom: true, msaa: 0, terrainSeg: 192, terrainTex: 2048, trees: 0.7, particles: 0.75, aniso: 4 },
  high: { label: 'Висока', pr: 1.5, shadows: 2048, shadowRange: 120, bloom: true, msaa: 4, terrainSeg: 256, terrainTex: 2048, trees: 1, particles: 1, aniso: 8 },
  ultra: { label: 'Ультра', pr: 2, shadows: 4096, shadowRange: 150, bloom: true, msaa: 4, terrainSeg: 320, terrainTex: 4096, trees: 1.25, particles: 1.2, aniso: 16 },
};

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');

const app = { isTouch, q: null, dpr: 1 };
const maxDpr = () => Math.min(window.devicePixelRatio || 1, app.q.pr);
window.__app = app;
let state = 'boot';
let current = null;
let briefDef = null;
let briefDrone = null;
let settingsBack = 'sMenu';
let last = performance.now();

function setLoading(on, text, p) {
  $('loading').hidden = !on;
  if (text) $('ldText').textContent = text + '…';
  if (p != null) $('ldBar').style.width = `${Math.round(p * 100)}%`;
}

const SCREENS = ['sMenu', 'sMissions', 'sBrief', 'sHangar', 'sSettings', 'sHelp', 'sPause', 'sResult'];
function show(id) {
  for (const s of SCREENS) $(s).hidden = s !== id;
  if (id) {
    const f = $(id).querySelector('button.primary, button');
    f?.focus({ preventScroll: true });
  }
}

// ---------- Рендерер ----------
function initRenderer() {
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = app.q.shadows > 0;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  app.dpr = maxDpr();
  renderer.setPixelRatio(app.dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state = 'boot';
    setLoading(true, 'Графіку скинуто системою. Онови сторінку, щоб продовжити.', 0);
  });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.12, 9000);
  camera.rotation.order = 'YXZ';
  Object.assign(app, { renderer, scene, camera });
  app.fx = new FX(scene, app.q);
  app.post = new Post(renderer, scene, camera, app.q);
  app.hud = new HUD();
  app.input = new Input(canvas);
  app.fx.setView(renderer, camera);
}

function resize() {
  const { renderer, camera, post, fx } = app;
  if (!renderer) return;
  app.dpr = Math.min(app.dpr, maxDpr());
  renderer.setPixelRatio(app.dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  post.resize();
  fx.setView(renderer, camera);
}
window.addEventListener('resize', resize);

function applySettings() {
  const s = Save.data.settings;
  app.input.sens = s.sens;
  app.input.invert = s.invert;
  app.hud.markers = s.markers;
  audio.setVolume(s.volume);
}

function setQuality(name) {
  Save.data.settings.quality = name;
  Save.store();
  app.q = QUALITY[name];
  app.dpr = maxDpr();
  app.renderer.setPixelRatio(app.dpr);
  app.post.build(app.q);
  resize();
}

// ---------- Цикл ----------
// Адаптивна роздільність: якщо телефон не тягне, знижуємо її крок за кроком.
// Якщо зниження не дало приросту (наприклад, режим енергозбереження обмежує кадри), повертаємо назад.
const perf = { t: 0, n: 0, sum: 0, skip: 3, check: false, prevAvg: 0, prevDpr: 0, locked: false };
function resetPerf() {
  Object.assign(perf, { t: 0, n: 0, sum: 0, skip: 3, check: false, locked: false });
  if (app.dpr !== maxDpr()) { app.dpr = maxDpr(); resize(); }
}
function adaptResolution(raw) {
  if (perf.locked) return;
  if (perf.skip > 0) { perf.skip -= raw; return; }
  perf.sum += Math.min(raw, 0.1);
  perf.n++;
  perf.t += raw;
  if (perf.t < 2) return;
  const avg = perf.sum / perf.n;
  perf.t = perf.sum = perf.n = 0;
  if (perf.check) {
    perf.check = false;
    if (avg > perf.prevAvg * 0.9) { app.dpr = perf.prevDpr; perf.locked = true; resize(); return; }
  }
  const min = Math.min(maxDpr(), 0.75);
  if (avg > 1 / 40 && app.dpr > min) {
    perf.prevAvg = avg;
    perf.prevDpr = app.dpr;
    app.dpr = Math.max(min, app.dpr - 0.25);
    perf.check = true;
    perf.skip = 0.5;
    resize();
  }
}

function loop(now) {
  requestAnimationFrame(loop);
  const raw = Math.max(0, (now - last) / 1000);
  const dt = Math.min(0.05, raw);
  last = now;
  if (state === 'playing') adaptResolution(raw);
  if (state === 'boot' || state === 'loading') return;
  const { game, input } = app;
  if (state === 'playing') {
    const I = input.poll();
    if (input.take('pause')) pause();
    else {
      if (input.take('mute')) app.hud.message(audio.toggleMute() ? 'Звук вимкнено' : 'Звук увімкнено');
      game.update(dt, I);
    }
  } else if (state !== 'paused') game.updateMenu(dt);
  if (game.world) app.post.render(state === 'paused' ? 0 : dt);
}

// ---------- Гра ----------
async function startMission(def, droneId) {
  audio.init();
  applySettings();
  if (isTouch) {
    try { const p = document.documentElement.requestFullscreen?.(); p?.catch?.(() => {}); } catch (e) { /* без повного екрана */ }
  }
  show(null);
  state = 'loading';
  setLoading(true, 'Підготовка місії', 0.08);
  $('loading').classList.add('fade');
  await app.game.setup(def, droneId, false, (t, p) => setLoading(true, t, p));
  setLoading(true, 'Підготовка шейдерів', 0.92);
  await new Promise((r) => requestAnimationFrame(r));
  app.game.updateCamera(0);
  app.game.prewarm();
  current = { def, droneId };
  resetPerf();
  setLoading(false);
  app.hud.show(true);
  $('touch').hidden = !isTouch;
  app.input.enabled = true;
  app.input.clear();
  state = 'playing';
  last = performance.now();
}

app.startMission = startMission;

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  app.input.enabled = false;
  app.input.unlock();
  audio.suspend();
  $('touch').hidden = true;
  show('sPause');
}
function resume() {
  show(null);
  state = 'playing';
  app.input.enabled = true;
  app.input.clear();
  $('touch').hidden = !isTouch;
  audio.resume();
  last = performance.now();
}
async function toMenu(reload) {
  app.input.enabled = false;
  app.input.unlock();
  app.hud.show(false);
  $('touch').hidden = true;
  audio.resume();
  audio.stopLoops();
  if (reload) {
    show(null);
    state = 'loading';
    setLoading(true, 'Повернення на базу', 0.1);
    await app.game.setup(MENU_DEF, null, true, (t, p) => setLoading(true, t, p));
    setLoading(false);
  }
  state = 'menu';
  refreshMoney();
  show('sMenu');
}

app.onEnd = (r) => {
  state = 'result';
  app.input.enabled = false;
  app.input.unlock();
  app.hud.show(false);
  $('touch').hidden = true;
  $('rTitle').textContent = r.hunt ? 'Полювання завершено' : r.success ? 'Завдання виконано' : 'Місію провалено';
  $('rStars').textContent = r.hunt ? '' : r.success ? '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : '';
  const reasons = { breach: 'Ворожа техніка прорвалась до наших позицій.', drones: 'Усі дрони втрачено.' };
  $('rText').textContent = r.hunt
    ? `Ти протримався ${r.wave} ${r.wave === 1 ? 'хвилю' : r.wave < 5 ? 'хвилі' : 'хвиль'}. Рекорд: ${fmtMoney(Save.data.huntBest)}.`
    : r.success ? 'Ціль знищено. Підрозділ отримує фінансування на нові дрони.' : reasons[r.reason] || 'Спробуй інший підхід або покращ дрони в ангарі.';
  const t = Math.floor(r.time);
  const rows = [
    ['Знищено цілей', r.kills],
    ['Втрачено дронів', `${r.used} з ${r.def.drones}`],
    ['Час', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`],
    [r.success || r.hunt ? 'За знищені цілі' : 'За знищені цілі (50%)', fmtMoney(r.earned)],
  ];
  if (r.bonus) rows.push(['Бонус за завдання й збережені дрони', fmtMoney(r.bonus)]);
  rows.push(['Разом', fmtMoney(r.total)]);
  const dl = $('rStats');
  dl.textContent = '';
  rows.forEach(([a, b], i) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = a;
    dd.textContent = b;
    if (i === rows.length - 1) dt.className = 'tot';
    dl.append(dt, dd);
  });
  const next = r.success && r.idx >= 0 && r.idx + 1 < MISSIONS.length;
  $('rNext').hidden = !next;
  $('rNext').onclick = () => openBrief(MISSIONS[r.idx + 1]);
  $('rRetry').textContent = r.success ? 'Ще раз' : 'Спробувати знову';
  show('sResult');
};

// ---------- Меню ----------
function refreshMoney() {
  $('mMoney').textContent = fmtMoney(Save.data.money);
  $('hMoney').textContent = fmtMoney(Save.data.money);
}

function droneSvg(id) {
  const c = '#ebe4cb', a = '#ff6a1f';
  if (id === 'fpv') {
    const rotors = [[20, 20], [60, 20], [20, 60], [60, 60]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13"/>`).join('');
    return `<svg viewBox="0 0 80 80" aria-hidden="true"><g stroke="${c}" stroke-width="4" stroke-linecap="round"><line x1="20" y1="20" x2="60" y2="60"/><line x1="60" y1="20" x2="20" y2="60"/></g><g fill="none" stroke="${c}" stroke-width="2" opacity=".6">${rotors}</g><rect x="33" y="31" width="14" height="20" rx="3" fill="${c}"/><rect x="36" y="10" width="8" height="26" rx="4" fill="${a}"/></svg>`;
  }
  const heavy = id === 'heavy';
  const R = heavy ? 27 : 25, r = heavy ? 11 : 9.5;
  let arms = '', rot = '';
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const x = 40 + Math.cos(t) * R, y = 40 + Math.sin(t) * R;
    arms += `<line x1="40" y1="40" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`;
    rot += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`;
  }
  const bombs = heavy ? `<circle cx="34" cy="40" r="5" fill="${a}"/><circle cx="46" cy="40" r="5" fill="${a}"/>` : [0, 1, 2, 3].map((i) => `<circle cx="${34 + (i % 2) * 12}" cy="${34 + Math.floor(i / 2) * 12}" r="3.5" fill="${a}"/>`).join('');
  return `<svg viewBox="0 0 80 80" aria-hidden="true"><g stroke="${c}" stroke-width="${heavy ? 4.5 : 3.5}" stroke-linecap="round">${arms}</g><g fill="none" stroke="${c}" stroke-width="2" opacity=".6">${rot}</g><rect x="28" y="28" width="24" height="24" rx="5" fill="${c}"/>${bombs}</svg>`;
}

function droneCard(id, opts = {}) {
  const st = droneStats(id, Save.data.upgrades);
  const b = document.createElement(opts.static ? 'div' : 'button');
  b.className = 'drone' + (opts.sel ? ' sel' : '') + (opts.locked ? ' locked' : '');
  if (!opts.static) b.type = 'button';
  const flight = Math.round(st.battery / 0.75);
  const pay = st.fpv ? `БЧ <b>${Math.round(st.warhead.dmg * st.dmgMul)}</b>` : `скиди <b>${st.payload}</b>`;
  b.innerHTML = `${droneSvg(id)}<span class="t"></span><span class="k"></span><span class="d"></span>
    <span class="st"><span>швидкість <b>${Math.round(st.speed * 3.6)} км/г</b></span><span>політ <b>${Math.floor(flight / 60)}:${String(flight % 60).padStart(2, '0')}</b></span>
    <span>міцність <b>${Math.round(st.hp)}</b></span><span>дальність <b>${(st.range / 1000).toFixed(1)} км</b></span><span>${pay}</span></span>`;
  b.querySelector('.t').textContent = st.name;
  b.querySelector('.k').textContent = st.kind;
  b.querySelector('.d').textContent = opts.locked ? `Відкриється після місії ${DRONES[id].unlock - 1}` : st.desc;
  if (opts.locked && !opts.static) b.disabled = true;
  return b;
}

function renderMissions() {
  const list = $('missionList');
  list.textContent = '';
  const S = Save.data;
  MISSIONS.forEach((m, i) => {
    const locked = i + 1 > S.unlocked;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'card' + (locked ? ' locked' : '');
    b.disabled = locked;
    const stars = S.stars[m.id] || 0;
    b.innerHTML = '<span class="t"></span><span class="d"></span><span class="s"><span class="tm"></span><b></b></span>';
    b.querySelector('.t').textContent = `${i + 1}. ${m.name}`;
    b.querySelector('.d').textContent = locked ? 'Пройди попередню місію, щоб відкрити.' : m.brief.split('. ')[0] + '.';
    b.querySelector('.tm').textContent = `${TIMES[m.time].label} · дронів ${m.drones}`;
    b.querySelector('b').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    b.onclick = () => openBrief(m);
    list.append(b);
  });
  const h = document.createElement('button');
  h.type = 'button';
  h.className = 'card hunt';
  h.innerHTML = '<span class="t">Вільне полювання</span><span class="d"></span><span class="s"><span>Рекорд</span><b class="rec"></b></span>';
  h.querySelector('.d').textContent = HUNT.brief;
  h.querySelector('.rec').textContent = fmtMoney(S.huntBest || 0);
  h.onclick = () => openBrief(HUNT);
  list.append(h);
}

function openBrief(def) {
  briefDef = def;
  const S = Save.data;
  $('brName').textContent = def.name;
  const t = def.time === 'random' ? 'Випадковий час доби' : TIMES[def.time].label;
  $('brMeta').textContent = `${t} · вітер ${def.wind} м/с · дронів ${def.drones}${def.reward ? ' · нагорода ' + fmtMoney(def.reward) : ''}`;
  $('brText').textContent = def.brief;
  const ul = $('brObj');
  ul.textContent = '';
  const items = def.hunt ? ['Знищуй техніку хвиля за хвилею', 'Кожна третя хвиля дає ще один дрон'] : def.objectives.map((o) => `${o.label}: ${o.count}`);
  if (def.fail) items.push(`Не дай прорватися більше ніж ${def.fail.max} машинам`);
  if (def.interceptors) items.push('Остерігайся ворожих дронів-перехоплювачів');
  for (const s of items) { const li = document.createElement('li'); li.textContent = s; ul.append(li); }
  const avail = def.types.filter((id) => DRONES[id].unlock <= S.unlocked);
  if (!briefDrone || !avail.includes(briefDrone)) briefDrone = avail[0];
  const box = $('brDrones');
  box.textContent = '';
  for (const id of def.types) {
    const locked = DRONES[id].unlock > S.unlocked;
    const c = droneCard(id, { sel: id === briefDrone, locked });
    c.onclick = () => { briefDrone = id; audio.init(); audio.ui(); openBrief(def); };
    box.append(c);
  }
  show('sBrief');
}

function renderHangar() {
  refreshMoney();
  const S = Save.data;
  const list = $('upList');
  list.textContent = '';
  for (const u of UPGRADES) {
    const lv = S.upgrades[u.id] || 0;
    const div = document.createElement('div');
    div.className = 'up';
    div.innerHTML = '<span class="t"><span class="n"></span><span class="l"></span></span><span class="d"></span><span class="pips"></span><button type="button"></button>';
    div.querySelector('.n').textContent = u.name;
    div.querySelector('.l').textContent = `рівень ${lv}/${u.costs.length}`;
    div.querySelector('.d').textContent = u.desc;
    div.querySelector('.pips').innerHTML = u.costs.map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
    const b = div.querySelector('button');
    if (lv >= u.costs.length) { b.textContent = 'Максимум'; b.disabled = true; }
    else {
      const cost = u.costs[lv];
      b.textContent = `Покращити за ${fmtMoney(cost)}`;
      b.disabled = S.money < cost;
      if (!b.disabled) b.className = 'primary';
      b.onclick = () => {
        if (S.money < cost) return;
        S.money -= cost;
        S.upgrades[u.id] = lv + 1;
        Save.store();
        audio.init();
        audio.kill();
        renderHangar();
      };
    }
    list.append(div);
  }
  const box = $('hDrones');
  box.textContent = '';
  for (const id of Object.keys(DRONES)) box.append(droneCard(id, { static: true, locked: DRONES[id].unlock > S.unlocked }));
}

function renderSettings() {
  const s = Save.data.settings;
  const seg = $('qBtns');
  seg.textContent = '';
  for (const [k, v] of Object.entries(QUALITY)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = v.label;
    b.className = s.quality === k ? 'on' : '';
    b.onclick = () => { setQuality(k); renderSettings(); };
    seg.append(b);
  }
  $('sSens').value = s.sens;
  $('sVol').value = s.volume;
  $('sFx').value = s.fpvfx;
  $('sInv').checked = s.invert;
  $('sMarks').checked = s.markers;
}

function bindUI() {
  const S = () => Save.data.settings;
  const click = (id, fn) => $(id).addEventListener('click', () => { audio.init(); audio.ui(); fn(); });
  click('bPlay', () => { renderMissions(); show('sMissions'); });
  click('bHunt', () => openBrief(HUNT));
  click('bHangar', () => { renderHangar(); show('sHangar'); });
  click('bSettings', () => { settingsBack = 'sMenu'; renderSettings(); show('sSettings'); });
  click('bHelp', () => show('sHelp'));
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => { audio.ui(); refreshMoney(); show(b.dataset.back); }));
  click('brBack', () => { if (briefDef?.hunt) show('sMenu'); else { renderMissions(); show('sMissions'); } });
  click('brStart', () => { if (briefDrone) startMission(briefDef, briefDrone); });
  click('setBack', () => show(settingsBack));
  click('pResume', resume);
  click('pRestart', () => startMission(current.def, current.droneId));
  click('pSettings', () => { settingsBack = 'sPause'; renderSettings(); show('sSettings'); });
  click('pExit', () => toMenu(true));
  click('rRetry', () => openBrief(current.def));
  click('rHangar', () => { renderHangar(); show('sHangar'); });
  click('rMenu', () => toMenu(false));
  const save = () => { Save.store(); applySettings(); };
  $('sSens').addEventListener('input', (e) => { S().sens = +e.target.value; save(); });
  $('sVol').addEventListener('input', (e) => { S().volume = +e.target.value; audio.init(); save(); });
  $('sFx').addEventListener('input', (e) => { S().fpvfx = +e.target.value; save(); });
  $('sInv').addEventListener('change', (e) => { S().invert = e.target.checked; save(); });
  $('sMarks').addEventListener('change', (e) => { S().markers = e.target.checked; save(); });
  $('sReset').addEventListener('click', () => {
    const b = $('sReset');
    if (b.dataset.confirm) {
      const keep = { ...S() };
      Save.merge({ settings: keep });
      Save.store();
      refreshMoney();
      b.textContent = 'Прогрес скинуто';
      delete b.dataset.confirm;
    } else {
      b.dataset.confirm = '1';
      b.textContent = 'Натисни ще раз, щоб підтвердити';
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || state === 'playing') return;
    if (state === 'paused' && !$('sPause').hidden) { resume(); return; }
    const vis = SCREENS.find((s) => !$(s).hidden);
    const back = vis && $(vis).querySelector('.back');
    back?.click();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  // iOS: без масштабування жестами й подвійним дотиком; звук відновлюється дотиком після фону.
  for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('pointerdown', () => { if (state === 'playing') audio.resume(); }, { passive: true });
}

// ---------- Старт ----------
async function boot(data) {
  try {
    Save.load();
    if (data && data.save) Save.merge(data.save);
    const s = Save.data.settings;
    if (!s.quality || !QUALITY[s.quality]) s.quality = isTouch ? 'medium' : 'high';
    app.q = QUALITY[s.quality];
    setLoading(true, 'Запуск рендерера', 0.12);
    initRenderer();
    app.game = new Game(app);
    applySettings();
    bindUI();
    state = 'loading';
    requestAnimationFrame(loop);
    await app.game.setup(MENU_DEF, null, true, (t, p) => setLoading(true, t, p));
    setLoading(false);
    state = 'menu';
    refreshMoney();
    show('sMenu');
  } catch (err) {
    console.error(err);
    setLoading(true, 'Не вдалося запустити гру: ' + (err && err.message ? err.message : err), 1);
  }
}

const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ save: Save.data }));
if (hot?.ready) hot.ready(boot);
else boot(hot?.data ?? {});
