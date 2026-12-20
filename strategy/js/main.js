// «Рій і Щит» — запуск, меню, керування боєм, інтерфейс.
import { BLD, AIR, BUILD_LIST, STRIKE_LIST, CONVOY, MISSIONS, DIFFS, DEMO, quickMission, endlessMission, CITY_INCOME, SIDES, TECH, TECH_LIST, ABIL, ABIL_LIST, WX, RANKS } from './data.js';
import { genMap } from './map.js';
import { Sim } from './sim.js';
import { AI } from './ai.js';
import { FX } from './fx.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { icon, iconComposite } from './sprites.js';
import { fmtTime, dist, clamp } from './util.js';

const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// ——— Збереження ———
const Save = {
  key: 'riy-i-shchyt-v1',
  data: { stars: {}, sound: true, diff: 1, seed: 1 + Math.floor(Math.random() * 9999), best: {} },
  load(hot) {
    let d = hot && hot.save;
    if (!d) { try { d = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch (e) { d = null; } }
    if (d) Object.assign(this.data, d);
    if (!this.data.best) this.data.best = {};
    // Стара кампанія мала 4 місії: «Велика буря» тепер сьома.
    if (!this.data.v2) { if (this.data.stars.m4) { this.data.stars.m7 = this.data.stars.m4; delete this.data.stars.m4; } this.data.v2 = 1; }
  },
  store() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { /* без збереження */ } },
};

// ——— Стан ———
const app = {
  state: 'loading', mission: null, sim: null, ai: [], fx: new FX(), r: null, input: null,
  speed: 1, paused: false, t: 0, acc: 0,
  mode: null, buildType: null, strikeKind: null, ghost: null, target: null, qty: 3, sel: null, tab: null, techPick: null,
  moveB: null, moveHint: null, satGhost: null, massMark: null,
  hudT: 0, toastN: 0, endShown: false, demoT: 0, qmode: 'quick',
};
window.__app = app;

// ——— Іконки ———
function setIcons() {
  const root = document.documentElement.style;
  root.setProperty('--ic-coin', `url(${icon('coin', 0, 3)})`);
  root.setProperty('--ic-sun', `url(${icon('sun', 0, 3)})`);
  root.setProperty('--ic-moon', `url(${icon('moon', 0, 3)})`);
  root.setProperty('--ic-build', `url(${icon('aa', 0, 3)})`);
  root.setProperty('--ic-strike', `url(${icon('kam', 0, 5, -Math.PI / 2)})`);
  root.setProperty('--ic-alert', `url(${icon('alert', 0, 3)})`);
  root.setProperty('--ic-bolt', `url(${icon('bolt', 0, 3)})`);
  root.setProperty('--ic-flask', `url(${icon('flask', 0, 3)})`);
  app.icons = {};
  for (const t of BUILD_LIST) app.icons[t] = t === 'sam' || t === 'radar' || t === 'fake' ? iconComposite(t, 0, 4) : t === 'mfg' ? icon('mfg', 0, 5, -Math.PI / 2) : icon(t, 0, 4);
  for (const k of STRIKE_LIST) app.icons[k] = icon(k, 0, 6, -Math.PI / 2);
  app.icons.intr = icon('intr', 0, 5);
  app.icons.truck = icon('truck', 0, 6, -Math.PI / 2);
  app.icons.star = icon('star', 0, 4);
  app.icons.star0 = icon('star0', 0, 4);
  for (const n of ['eye', 'house', 'wrench', 'bolt', 'boom', 'stealth', 'shield', 'sat', 'spoof', 'wx_clear', 'wx_cloud', 'wx_rain', 'wx_fog', 'wx_storm']) app.icons[n] = icon(n, 0, 4);
  app.icons.radarT = iconComposite('radar', 0, 4);
  app.icons.samT = iconComposite('sam', 0, 4);
  app.icons.kamT = icon('kam', 0, 6, -Math.PI / 2);
  app.icons.decoyT = icon('decoy', 0, 6, -Math.PI / 2);
  app.icons.mfgT = icon('mfg', 0, 5, -Math.PI / 2);
}
function techIcon(id) {
  const n = TECH[id].icon;
  return { radar: app.icons.radarT, sam: app.icons.samT, kam: app.icons.kamT, decoy: app.icons.decoyT, mfg: app.icons.mfgT, intr: app.icons.intr }[n] || app.icons[n];
}

// ——— Екрани ———
const SCREENS = ['sMenu', 'sCamp', 'sQuick', 'sBrief', 'sPause', 'sEnd', 'sHelp'];
let back = [];
function show(id, push = true) {
  const cur = SCREENS.find((s) => !$(s).hidden);
  if (push && cur && cur !== id) back.push(cur);
  for (const s of SCREENS) $(s).hidden = s !== id;
}
function hideScreens() { for (const s of SCREENS) $(s).hidden = true; back = []; }
function goBack() {
  const prev = back.pop();
  if (prev) show(prev, false);
  else if (app.state === 'play' || app.state === 'pause') { hideScreens(); if (app.state === 'pause') show('sPause', false); }
  else show('sMenu', false);
}

function setLoading(on, text) {
  $('loading').hidden = !on;
  if (text) $('loadText').textContent = text;
}

// ——— Світ ———
function makeWorld(mission, demo) {
  const map = genMap(mission.map);
  const sim = new Sim(map, mission, { reveal: !!demo });
  app.fx.clear();
  app.sim = sim;
  app.ai = [];
  if (mission.ai) app.ai.push(new AI(sim, 1, mission.ai));
  if (mission.ai0) app.ai.push(new AI(sim, 0, mission.ai0));
  app.r.setWorld(map, sim, app.fx);
  return sim;
}

function startDemo() {
  const m = { ...DEMO, map: { ...DEMO.map, seed: 500 + Math.floor(Math.random() * 9000) } };
  const sim = makeWorld(m, true);
  for (let i = 0; i < 60 * 40; i++) { sim.update(1 / 30); for (const a of app.ai) a.update(1 / 30); }
  sim.fx.length = 0; sim.events.length = 0;
  app.r.setWorld(sim.map, sim, app.fx);
  app.r.inset = { top: 0, bottom: 0 };
  app.r.cam.z = Math.max(app.r.minZoom() * 1.6, 2);
  app.r.cam.x = sim.map.W / 2; app.r.cam.y = sim.map.H / 2;
  app.demoT = 0;
}

function startMission(m) {
  setLoading(true, 'Генеруємо карту…');
  setTimeout(() => {
    try {
      app.mission = m;
      const sim = makeWorld(m, false);
      app.state = 'play';
      app.paused = false;
      app.speed = 1;
      app.endShown = false;
      app.massMark = null;
      resetModes();
      $('toasts').innerHTML = '';
      hideScreens();
      $('hud').hidden = false;
      $('tabs').querySelector('[data-tab="strike"]').classList.toggle('hide', !!m.noStrike);
      renderAbil(true);
      layoutInsets();
      const cap = sim.capital(0) || sim.cities[0];
      app.r.cam.x = cap.x; app.r.cam.y = cap.y - 30;
      app.r.cam.z = clamp(isTouch ? 2.6 : 3, app.r.minZoom(), app.r.maxZoom());
      app.r.clampCam();
      openTab('build');
      updateHud(true);
      setLoading(false);
      toast(m.name + ': ' + m.goals[0], 'warn', 6);
      if (m.tips && m.tips[0]) setTimeout(() => toast(m.tips[0], '', 7), 2500);
    } catch (err) {
      console.error(err);
      setLoading(true, 'Помилка: ' + (err && err.message));
    }
  }, 30);
}

function quitToMenu() {
  app.state = 'menu';
  $('hud').hidden = true;
  resetModes();
  Sound.setRain(0);
  startDemo();
  show('sMenu', false);
  back = [];
}

// ——— Режими ———
function clearModes() {
  app.mode = null; app.buildType = null; app.strikeKind = null; app.ghost = null; app.target = null;
  app.techPick = null; app.moveB = null; app.moveHint = null; app.satGhost = null;
}
function resetModes() {
  clearModes();
  app.sel = null;
  $('bar').hidden = true; $('panel').hidden = true; $('hint').hidden = true;
  renderCards();
}

function openTab(tab) {
  if (app.tab === tab) tab = null;
  app.tab = tab;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  clearModes();
  app.sel = null;
  $('panel').hidden = true; $('bar').hidden = true; $('hint').hidden = true;
  renderCards();
  renderAbil(true);
}

function techState(id) {
  const S = app.sim.sides[0];
  if (S.tech.has(id)) return 'done';
  if (S.research && S.research.id === id) return 'res';
  const D = TECH[id];
  if (D.req && !S.tech.has(D.req)) return 'lock';
  return 'open';
}

function renderCards() {
  const el = $('cards');
  if (!app.tab || app.state !== 'play' || app.sel || app.ghost || app.target || app.techPick || app.mode === 'move') { el.hidden = true; return; }
  el.hidden = false;
  const sim = app.sim;
  const S = sim.sides[0];
  let html = '';
  if (app.tab === 'build') {
    for (const t of BUILD_LIST) {
      const D = BLD[t];
      const lock = D.tech && !S.tech.has(D.tech);
      html += `<button class="card ${app.buildType === t ? 'on' : ''} ${S.money < D.cost ? 'poor' : ''} ${lock ? 'lock' : ''}" data-b="${t}"><img src="${app.icons[t]}" alt=""><span class="nm">${D.name}</span>${lock ? '<span class="lk">🔒 наука</span>' : `<span class="cs"><i class="ic ic-coin"></i>${D.cost}</span>`}</button>`;
    }
  } else if (app.tab === 'strike') {
    for (const k of STRIKE_LIST) {
      const A = AIR[k];
      const lock = A.tech && !S.tech.has(A.tech);
      const has = sim.launchers(0, k).length > 0;
      const cost = sim.costOf(0, k);
      html += `<button class="card ${app.strikeKind === k ? 'on' : ''} ${S.money < cost ? 'poor' : ''} ${has && !lock ? '' : 'lock'}" data-s="${k}"><img src="${app.icons[k]}" alt=""><span class="nm">${A.short}</span>${lock ? '<span class="lk">🔒 наука</span>' : `<span class="cs"><i class="ic ic-coin"></i>${cost}</span>`}</button>`;
    }
    html += `<button class="card ${app.mode === 'convoy' ? 'on' : ''} ${S.money < CONVOY.cost ? 'poor' : ''}" data-c="1"><img src="${app.icons.truck}" alt=""><span class="nm">Колона</span><span class="cs"><i class="ic ic-coin"></i>${CONVOY.cost}</span></button>`;
  } else if (app.tab === 'tech') {
    for (const id of TECH_LIST) {
      const D = TECH[id];
      const st = techState(id);
      let foot;
      if (st === 'done') foot = '<span class="cs">✓ Готово</span>';
      else if (st === 'res') foot = `<span class="pb"><i style="width:${Math.round((S.research.t / S.research.time) * 100)}%"></i></span>`;
      else if (st === 'lock') foot = '<span class="lk">🔒</span>';
      else foot = `<span class="cs"><i class="ic ic-coin"></i>${D.cost}</span>`;
      html += `<button class="card ${st} ${st === 'open' && S.money < D.cost ? 'poor' : ''}" data-t="${id}"><img src="${techIcon(id)}" alt=""><span class="nm">${D.name}</span>${foot}</button>`;
    }
  }
  if (el.dataset.sig !== html) { el.innerHTML = html; el.dataset.sig = html; }
}

function hint(text, err) {
  const h = $('hint');
  if (!text) { h.hidden = true; return; }
  h.hidden = false;
  h.textContent = text;
  h.classList.toggle('err', !!err);
}

function pickBuild(t) {
  Sound.play('click', 0.6);
  const D = BLD[t];
  if (D.tech && !app.sim.has(0, D.tech)) {
    hint(`${D.name}: потрібна технологія «${TECH[D.tech].name}» (вкладка «Наука»).`, true);
    Sound.play('error', 0.5);
    return;
  }
  if (app.buildType === t) { app.mode = null; app.buildType = null; hint(null); renderCards(); return; }
  clearModes();
  app.mode = 'build'; app.buildType = t; app.sel = null;
  $('panel').hidden = true;
  hint(`${D.name}: торкніться місця на своїй території`);
  renderCards();
}

function pickStrike(k) {
  Sound.play('click', 0.6);
  if (app.strikeKind === k) { app.mode = null; app.strikeKind = null; hint(null); renderCards(); return; }
  const A = AIR[k];
  if (A.tech && !app.sim.has(0, A.tech)) {
    hint(`${A.name}: потрібна технологія «${TECH[A.tech].name}» (вкладка «Наука»).`, true);
    Sound.play('error', 0.5);
    return;
  }
  if (!app.sim.launchers(0, k).length) {
    hint(`${A.name}: потрібна ${A.from === 'base' ? '«Дронова база»' : '«Ракетна установка»'}. Збудуйте її у вкладці «Будувати».`, true);
    Sound.play('error', 0.5);
    return;
  }
  clearModes();
  app.mode = 'strike'; app.strikeKind = k; app.sel = null;
  app.qty = k === 'kam' ? 3 : k === 'decoy' ? 4 : 1;
  $('panel').hidden = true;
  hint(`${A.short}: торкніться цілі на карті`);
  renderCards();
}

function pickConvoy() {
  Sound.play('click', 0.6);
  if (app.mode === 'convoy') { app.mode = null; hint(null); renderCards(); return; }
  clearModes();
  app.mode = 'convoy'; app.sel = null;
  hint('Колона: торкніться міста, до якого веде наша дорога');
  renderCards();
}

function pickTech(id) {
  Sound.play('click', 0.6);
  clearModes();
  app.sel = null;
  app.techPick = id;
  showTechBar();
}

function showTechBar() {
  const id = app.techPick;
  if (!id) return;
  const D = TECH[id];
  const S = app.sim.sides[0];
  const st = techState(id);
  const bar = $('bar');
  bar.hidden = false;
  $('panel').hidden = true;
  let body = '';
  if (st === 'done') body = '<div class="sub">Уже досліджено.</div>';
  else if (st === 'res') body = `<div class="hp"><i style="width:${Math.round((S.research.t / S.research.time) * 100)}%"></i></div><div class="sub">Дослідження йде: ще ${Math.ceil(S.research.time - S.research.t)} с.</div>`;
  else {
    const c = app.sim.canResearch(0, id);
    body = `<div class="row"><button class="btn primary" data-ok ${c.ok ? '' : 'disabled'}>Дослідити · ${D.cost} · ${D.time} с</button></div>${c.ok ? '' : `<div class="why">${c.why}</div>`}`;
  }
  const html = `<h4>${D.name}<button class="btn sq x" data-x>✕</button></h4><div class="sub">${D.desc}</div>${body}`;
  if (bar.dataset.sig !== html) {
    bar.innerHTML = html;
    bar.dataset.sig = html;
    const ok = bar.querySelector('[data-ok]');
    if (ok) ok.onclick = () => {
      const r = app.sim.research(0, id);
      if (!r.ok) { hint(r.why, true); Sound.play('error', 0.5); return; }
      Sound.play('click', 0.7);
      toast(`Почали дослідження: «${D.name}»`, 'news', 3.5);
      app.techPick = null; bar.hidden = true; bar.dataset.sig = '';
      renderCards();
    };
    bar.querySelector('[data-x]').onclick = cancelAction;
  }
  renderCards();
}

// ——— Здібності ———
function renderAbil(force) {
  const el = $('abil');
  if (!app.sim || app.state === 'menu') return;
  const S = app.sim.sides[0];
  if (force || !el.children.length) {
    el.innerHTML = ABIL_LIST.map((id, i) => `<button class="ab" data-ab="${id}" aria-label="${ABIL[id].name}"><img src="${app.icons[ABIL[id].icon]}" alt=""><small>${ABIL[id].name}</small></button>`).join('');
    el.querySelectorAll('.ab').forEach((b) => { b.onclick = () => useAbil(b.dataset.ab); });
  }
  el.querySelectorAll('.ab').forEach((b) => {
    const id = b.dataset.ab, A = ABIL[id];
    const cd = S.abil[id];
    b.style.setProperty('--p', cd > 0 ? ((cd / A.cd) * 100).toFixed(1) : 0);
    b.classList.toggle('cd', cd > 0);
    const active = (id === 'shelter' && S.shelterT > app.sim.time) || (id === 'spoof' && S.spoofT > app.sim.time) || (id === 'sat' && S.sats.length > 0);
    b.classList.toggle('on', active);
    b.classList.toggle('pick', app.mode === 'sat' && id === 'sat');
    const lbl = b.querySelector('small');
    const txt = cd > 0 ? Math.ceil(cd) + ' с' : A.name;
    if (lbl.textContent !== txt) lbl.textContent = txt;
  });
}

function useAbil(id) {
  Sound.init(); Sound.resume();
  if (app.state !== 'play') return;
  const S = app.sim.sides[0], A = ABIL[id];
  if (S.abil[id] > 0) { hint(`${A.name}: перезарядка ${Math.ceil(S.abil[id])} с`, true); Sound.play('error', 0.5); return; }
  if (A.target) {
    if (app.mode === 'sat') { cancelAction(); return; }
    clearModes();
    app.sel = null; $('panel').hidden = true; $('bar').hidden = true;
    app.mode = 'sat';
    hint(`${A.name}: торкніться району на карті`);
    Sound.play('click', 0.6);
    renderCards(); renderAbil();
    return;
  }
  const r = app.sim.useAbil(0, id);
  if (!r.ok) { hint(r.why, true); Sound.play('error', 0.5); return; }
  Sound.play('abil', 0.8);
  toast(`${A.name}: ${A.desc}`, 'news', 4);
  renderAbil();
}

// ——— Торкання карти ———
function onTap(cx, cy, type) {
  if (app.state !== 'play') return;
  Sound.init(); Sound.resume();
  const [wx, wy] = app.r.toWorld(cx, cy);
  const sim = app.sim;
  if (app.mode === 'build') {
    const x = Math.round(wx), y = Math.round(wy);
    const c = sim.canPlace(0, app.buildType, x, y);
    app.ghost = { type: app.buildType, x, y, ok: c.ok, why: c.why };
    if (c.ok && type === 'mouse') { confirmBuild(); return; }
    showBuildBar();
    return;
  }
  if (app.mode === 'strike') { setTarget(wx, wy); return; }
  if (app.mode === 'convoy') {
    const c = cityAt(wx, wy, 6);
    if (!c) { hint('Торкніться міста.', true); return; }
    trySendConvoy(c);
    return;
  }
  if (app.mode === 'sat') {
    const r = sim.useAbil(0, 'sat', wx, wy);
    if (!r.ok) { hint(r.why, true); Sound.play('error', 0.5); return; }
    Sound.play('abil', 0.8);
    app.mode = null; app.satGhost = null;
    hint(null);
    toast('Супутник: знімок району на 20 с', 'news', 3);
    renderAbil(); renderCards();
    return;
  }
  if (app.mode === 'move') {
    const b = app.moveB;
    if (!b || b.dead) { app.mode = null; hint(null); return; }
    const r = sim.move(b, wx, wy);
    if (!r.ok) { hint(r.why, true); Sound.play('error', 0.5); return; }
    Sound.play('click', 0.7);
    app.mode = null; app.moveB = null; app.moveHint = null;
    hint('Мобільна група вирушила.');
    setTimeout(() => { if (!app.mode && $('hint').textContent === 'Мобільна група вирушила.') hint(null); }, 2000);
    renderCards();
    return;
  }
  select(wx, wy);
}

function cityAt(wx, wy, extra = 3) {
  let best = null, bd = 1e9;
  for (const c of app.sim.cities) {
    const d = dist(c.x, c.y, wx, wy);
    if (d < c.r + extra && d < bd) { bd = d; best = c; }
  }
  return best;
}

function select(wx, wy) {
  const sim = app.sim;
  const tol = Math.max(5, 16 / app.r.cam.z);
  let best = null, bd = tol;
  for (const b of sim.blds) {
    if (b.side !== 0 && !b.seen[0] && !sim.sides[0].known.has(b.id)) continue;
    const d = dist(b.x, b.y, wx, wy);
    if (d < bd) { bd = d; best = { kind: 'bld', obj: b }; }
  }
  for (const v of sim.conv) {
    if (v.side !== 0 && !v.seen[0]) continue;
    for (const p of v.pos) {
      const d = dist(p[0], p[1], wx, wy);
      if (d < bd) { bd = d; best = { kind: 'conv', obj: v }; }
    }
  }
  if (!best) {
    const c = cityAt(wx, wy, 4);
    if (c) best = { kind: 'city', obj: c };
  }
  app.sel = best;
  app.techPick = null;
  if (best) Sound.play('click', 0.5);
  renderPanel();
  renderCards();
}

function showBuildBar() {
  const g = app.ghost;
  const D = BLD[g.type];
  const bar = $('bar');
  bar.hidden = false;
  $('panel').hidden = true;
  const poor = app.sim.sides[0].money < D.cost;
  const pw = D.pw ? (D.pw > 0 ? ` · ⚡−${D.pw}` : ` · ⚡+${-D.pw}`) : '';
  const html = `<h4>${D.name}<button class="btn sq x" data-x>✕</button></h4>
    <div class="row"><button class="btn primary" data-ok ${g.ok && !poor ? '' : 'disabled'}>Поставити · ${D.cost}${pw}</button></div>
    ${!g.ok ? `<div class="why">${g.why}</div>` : poor ? '<div class="why">Бракує ресурсів</div>' : `<div class="sub">${D.desc}</div>`}`;
  bar.innerHTML = html;
  bar.dataset.sig = '';
  bar.querySelector('[data-ok]').onclick = confirmBuild;
  bar.querySelector('[data-x]').onclick = cancelAction;
  renderCards();
}

function confirmBuild() {
  const g = app.ghost;
  if (!g) return;
  const r = app.sim.build(0, g.type, g.x, g.y);
  if (!r.ok) { hint(r.why, true); Sound.play('error', 0.5); return; }
  Sound.play('click', 0.7);
  app.ghost = null;
  app.mode = null;
  app.buildType = null;
  $('bar').hidden = true;
  hint(`${BLD[g.type].name}: будується…`);
  setTimeout(() => { if (!app.mode && $('hint').textContent.endsWith('будується…')) hint(null); }, 2500);
  const S = app.sim.sides[0];
  if ((BLD[g.type].pw || 0) > 0 && S.power.prod < S.power.use + BLD[g.type].pw) setTimeout(() => toast('Енергії забракне — збудуйте Електростанцію', 'warn', 4.5), 600);
  renderCards();
}

function setTarget(wx, wy, ref) {
  const sim = app.sim;
  const k = app.strikeKind;
  let x = wx, y = wy;
  if (!ref && k === 'fpv') {
    for (const v of sim.conv) {
      if (v.side === 0 || !v.seen[0]) continue;
      for (const p of v.pos) if (dist(p[0], p[1], wx, wy) < 8) { ref = v; x = p[0]; y = p[1]; }
    }
    for (const b of sim.blds) if (b.side !== 0 && b.type === 'mfg' && b.seen[0] && dist(b.x, b.y, wx, wy) < 8) { ref = { bld: b }; x = b.x; y = b.y; }
  }
  app.target = { x, y, ref, routes: [] };
  previewRoutes();
  showStrikeBar();
}

function previewRoutes() {
  const sim = app.sim, tg = app.target, k = app.strikeKind;
  if (!tg) return;
  let L = sim.launchers(0, k);
  if (k === 'fpv') L = L.filter((b) => dist(b.x, b.y, tg.x, tg.y) <= AIR.fpv.range * (b.lvl > 1 ? 1.2 : 1));
  L.sort((a, b) => dist(a.x, a.y, tg.x, tg.y) - dist(b.x, b.y, tg.x, tg.y));
  tg.routes = L.slice(0, Math.min(app.qty, 3)).map((b) => ({ from: [b.x, b.y], pts: k === 'ball' || k === 'fpv' ? [[tg.x, tg.y]] : sim.route(0, b.x, b.y, tg.x, tg.y, k) }));
  tg.ok = L.length > 0;
}

function showStrikeBar() {
  const k = app.strikeKind;
  const A = AIR[k];
  const bar = $('bar');
  bar.hidden = false;
  $('panel').hidden = true;
  const money = app.sim.sides[0].money;
  const unit = app.sim.costOf(0, k);
  const cost = unit * app.qty;
  const tg = app.target;
  let why = '';
  if (!tg.ok) why = k === 'fpv' ? `Ціль далі ${A.range} від дронової бази` : 'Немає пускової';
  else if (money < unit) why = 'Бракує ресурсів';
  const maxQ = k === 'kam' || k === 'decoy' ? 12 : k === 'fpv' ? 6 : 4;
  bar.innerHTML = `<h4>${A.name}<button class="btn sq x" data-x>✕</button></h4>
    <div class="row">
      <div class="qty"><button class="btn sq" data-m>−</button><b>${app.qty}</b><button class="btn sq" data-p>+</button></div>
      <button class="btn gold" data-ok ${why ? 'disabled' : ''}>Пуск ×${app.qty} · ${cost}</button>
    </div>
    ${why ? `<div class="why">${why}</div>` : `<div class="sub">${money < cost ? 'Вистачить на ' + Math.floor(money / unit) + ' шт. ' : ''}${A.desc} Жовта лінія — маршрут.</div>`}`;
  bar.dataset.sig = '';
  bar.querySelector('[data-m]').onclick = () => { app.qty = Math.max(1, app.qty - 1); previewRoutes(); showStrikeBar(); };
  bar.querySelector('[data-p]').onclick = () => { app.qty = Math.min(maxQ, app.qty + 1); previewRoutes(); showStrikeBar(); };
  bar.querySelector('[data-ok]').onclick = confirmStrike;
  bar.querySelector('[data-x]').onclick = cancelAction;
  renderCards();
}

function confirmStrike() {
  const tg = app.target;
  if (!tg) return;
  const r = app.sim.launch(0, app.strikeKind, tg.x, tg.y, app.qty, tg.ref || null);
  if (!r.n) { hint(r.why, true); Sound.play('error', 0.5); return; }
  Sound.play('click', 0.7);
  hint(`Запущено: ${AIR[app.strikeKind].short} ×${r.n}${r.n < app.qty ? ' (бракує ресурсів на решту)' : ''}`);
  app.target = null;
  $('bar').hidden = true;
  renderCards();
}

function cancelAction() {
  const m = app.mode;
  clearModes();
  $('bar').hidden = true;
  $('bar').dataset.sig = '';
  if (m === 'build' || m === 'strike' || m === 'sat' || m === 'move' || m === 'convoy') hint(null);
  renderCards();
  renderAbil();
}

function trySendConvoy(c) {
  const r = app.sim.sendConvoy(0, c);
  if (!r.ok) { hint(r.why, true); Sound.play('error', 0.5); return false; }
  Sound.play('click', 0.7);
  const need = c.owner === 2 ? 'нейтральне місто здасться одразу' : `штурм вдасться, якщо цілісність ≤ 55%`;
  hint(`Колона вирушила до «${c.name}» — ${need}.`);
  app.mode = null;
  renderCards();
  renderPanel();
  return true;
}

// ——— Панель вибраного ———
function renderPanel() {
  const p = $('panel');
  const sel = app.sel;
  const sim = app.sim;
  if (!sel || sel.obj.dead) { p.hidden = true; app.sel = null; return; }
  p.hidden = false;
  $('bar').hidden = true;
  const o = sel.obj;
  let h = '';
  const close = '<button class="btn sq x" data-x>✕</button>';
  if (sel.kind === 'bld') {
    const mine = o.side === 0;
    const ty = !mine && o.type === 'fake' ? 'sam' : o.type;
    const D = BLD[ty];
    const rk = o.rank || 0;
    h += `<h4>${D.name}${o.lvl > 1 ? ' ★' : ''}${close}</h4>`;
    h += `<div class="sub">${mine ? (o.done ? 'Наш об’єкт' : `Будується: ${Math.floor(o.prog * 100)}%`) : 'Ворожий об’єкт' + (o.seen[0] ? '' : ' (остання розвідка)')}${rk ? ` · <b style="color:#ffd24a">${RANKS[rk].name}</b>` : ''}</div>`;
    if (mine || o.seen[0]) h += `<div class="hp"><i style="width:${Math.round((o.hp / o.maxHp) * 100)}%;background:${o.hp / o.maxHp > 0.6 ? '#5fd36a' : o.hp / o.maxHp > 0.3 ? '#f2c53a' : '#ff5050'}"></i></div>`;
    const kv = [];
    if (mine) kv.push(`Міцність <b>${Math.ceil(o.hp)}/${o.maxHp}</b>`);
    if (D.range && (mine || o.type !== 'fake')) kv.push(`Радіус <b>${Math.round(sim.range(o))}</b>`);
    if (o.type === 'radar') kv.push(`Огляд <b>${Math.round(sim.det(o))}</b>`);
    if ((o.type === 'sam' || o.type === 'intc') && mine) kv.push(`${o.type === 'sam' ? 'Ракети' : 'Дрони'} <b>${o.ammo}/${sim.maxAmmo(o)}</b>`);
    if ((o.type === 'aa' || o.type === 'sam' || o.type === 'ew' || o.type === 'mfg' || o.type === 'intc') && mine) kv.push(`Збито <b>${o.kills}</b>`);
    if (o.type === 'factory') kv.push(`Дохід <b>+${((BLD.factory.income + (o.lvl > 1 ? 2 : 0)) * sim.pf(o.side)).toFixed(1)}/с</b>`);
    if (o.type === 'power' && mine) kv.push(`Енергія <b>+${sim.powerOut(o).toFixed(1)}</b>`);
    else if (mine && D.pw > 0) kv.push(`Енергія <b>−${D.pw}</b>`);
    if ((o.type === 'base' || o.type === 'silo') && mine) kv.push(`У черзі <b>${o.queue.length}</b>`);
    h += `<div class="kv">${kv.map((s) => `<span>${s}</span>`).join('')}</div>`;
    if (mine && D.pw > 0 && sim.pf(0) < 1) h += `<div class="sub" style="color:#ffb0b0;margin-top:4px">Бракує енергії — працює на ${Math.round(sim.pf(0) * 100)}%.</div>`;
    h += `<div class="sub" style="margin-top:6px">${mine && o.type === 'fake' ? 'Макет. Ворог бачить у ньому справжній ЗРК.' : D.desc}</div>`;
    h += '<div class="acts">';
    if (mine) {
      if (o.type === 'mfg' && o.done) h += `<button class="btn sm primary" data-a="move">${o.dest ? 'Змінити ціль' : 'Перемістити'}</button>`;
      if (o.done && o.lvl === 1 && o.type !== 'fake') h += `<button class="btn sm primary" data-a="up">Покращити · ${sim.upgCost(o)}</button>`;
      if (o.done && o.hp < o.maxHp) h += `<button class="btn sm" data-a="rep">Ремонт · ${sim.repairCost(o)}</button>`;
      if (o.type === 'sam') h += `<button class="btn sm" data-a="mode">Ціль: ${o.mode === 'all' ? 'усе' : 'лише ракети'}</button>`;
      h += `<button class="btn sm danger" data-a="sell">Демонтаж +${sim.sellValue(o)}</button>`;
    } else if (!app.mission.noStrike) {
      if (o.type === 'mfg') h += '<button class="btn sm gold" data-a="fpv">FPV «Джміль»</button>';
      h += `<button class="btn sm gold" data-a="kam">Удар «Осами»</button><button class="btn sm gold" data-a="cruise">Удар «Стрілою»</button>`;
    }
    h += '</div>';
  } else if (sel.kind === 'city') {
    const own = o.owner;
    h += `<h4>${o.cap ? '★ ' : ''}${o.name}${close}</h4>`;
    h += `<div class="sub" style="color:${SIDES[own].css}">${own === 0 ? 'Наше місто' : own === 1 ? 'Вороже місто' : 'Нейтральне місто'}${o.cap ? ' · столиця' : ''}</div>`;
    h += `<div class="hp"><i style="width:${Math.round(o.integ)}%;background:${o.integ > 60 ? '#5fd36a' : o.integ > 35 ? '#f2c53a' : '#ff5050'}"></i></div>`;
    const inc = CITY_INCOME[o.lvl] * (0.35 + 0.65 * (o.integ / 100));
    h += `<div class="kv"><span>Цілісність <b>${Math.round(o.integ)}%</b></span><span>Дохід <b>+${inc.toFixed(1)}/с</b></span></div>`;
    h += '<div class="acts">';
    if (own === 0) {
      const sh = sim.sides[0].shelterT > sim.time;
      h += `<div class="sub">${sh ? '<b style="color:#7cc8ff">Укриття активне.</b> ' : ''}${o.integ < 100 ? 'Місто відновлюється, якщо його не бомблять 10 секунд. ' : ''}Ставте ППО на підступах до міста.</div>`;
    } else {
      const src = sim.convoyFrom(0, o);
      const going = sim.conv.some((v) => v.side === 0 && v.to === o.id);
      if (own === 1) h += `<div class="sub" style="width:100%">Штурм колоною вдасться при цілісності ≤ 55%. Спершу бийте по місту.</div>`;
      else h += `<div class="sub" style="width:100%">Нейтральне місто здасться першій колоні.</div>`;
      if (!app.mission.noStrike) {
        if (src) h += `<button class="btn sm primary" data-a="conv" ${going ? 'disabled' : ''}>${going ? 'Колона в дорозі' : `Штурм колоною · ${CONVOY.cost}`}</button>`;
        else h += '<div class="sub">Немає дороги від нашого міста.</div>';
        if (own === 1) h += `<button class="btn sm gold" data-a="kam">Удар «Осами»</button>`;
      }
    }
    h += '</div>';
  } else if (sel.kind === 'conv') {
    const to = sim.cities[o.to];
    const n = o.trucks.filter(Boolean).length;
    h += `<h4>${o.side === 0 ? 'Наша колона' : 'Ворожа колона'}${close}</h4>`;
    h += `<div class="kv"><span>Ціль <b>${to.name}</b></span><span>Машин <b>${n}/3</b></span><span>До цілі <b>${Math.ceil((o.total - o.d) / CONVOY.speed)} с</b></span></div>`;
    if (o.side !== 0 && !app.mission.noStrike) h += `<div class="acts"><button class="btn sm gold" data-a="fpv">FPV «Джміль» по колоні</button></div>`;
  }
  if (p.dataset.sig !== h) {
    p.innerHTML = h;
    p.dataset.sig = h;
    p.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => panelAction(b.dataset.a); });
    const x = p.querySelector('[data-x]');
    if (x) x.onclick = () => { app.sel = null; p.hidden = true; renderCards(); };
  }
}

function panelAction(a) {
  const sel = app.sel;
  if (!sel) return;
  const o = sel.obj, sim = app.sim;
  let r = { ok: true };
  if (a === 'up') r = sim.upgrade(o);
  else if (a === 'rep') r = sim.repair(o);
  else if (a === 'mode') o.mode = o.mode === 'all' ? 'missiles' : 'all';
  else if (a === 'sell') { sim.sell(o); app.sel = null; }
  else if (a === 'conv') { trySendConvoy(o); return; }
  else if (a === 'move') {
    Sound.play('click', 0.6);
    clearModes();
    app.mode = 'move'; app.moveB = o; app.sel = null;
    $('panel').hidden = true;
    hint('Торкніться місця на своїй землі, куди їхати');
    renderCards();
    return;
  } else if (a === 'kam' || a === 'cruise' || a === 'fpv') {
    if (!sim.launchers(0, a).length) { hint(`Потрібна ${AIR[a].from === 'base' ? '«Дронова база»' : '«Ракетна установка»'}`, true); Sound.play('error', 0.5); return; }
    app.sel = null;
    clearModes();
    app.mode = 'strike'; app.strikeKind = a; app.qty = a === 'kam' ? 3 : 1;
    if (app.tab !== 'strike') { app.tab = 'strike'; document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'strike')); }
    $('panel').hidden = true;
    let ref = null, p;
    if (sel.kind === 'conv') { ref = o; p = o.pos.find((q, k) => o.trucks[k]); }
    else if (sel.kind === 'bld' && o.type === 'mfg') { ref = { bld: o }; p = [o.x, o.y]; }
    else p = [o.x, o.y];
    setTarget(p[0], p[1], a === 'fpv' ? ref : null);
    hint(`${AIR[a].name}: оберіть кількість і натисніть «Пуск».`);
    return;
  }
  if (!r.ok) { hint(r.why, true); Sound.play('error', 0.5); }
  else Sound.play('click', 0.6);
  renderPanel();
  renderCards();
}

// ——— Тости й події ———
function toast(text, cls = '', sec = 4.5) {
  const el = document.createElement('div');
  el.className = 'toast ' + cls;
  el.textContent = text;
  const box = $('toasts');
  box.prepend(el);
  while (box.children.length > 4) box.lastChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, sec * 1000);
}

const WX_MSG = {
  clear: 'Розпогодилося: видимість відмінна',
  cloudy: 'Хмарно: огляд трохи гірший',
  rain: 'Дощ: зенітки влучають гірше, дрони повільніші',
  fog: 'Туман: без радара майже нічого не видно',
  storm: 'Гроза: дрони падають, зенітки сліпнуть',
};

function handleEvents() {
  const sim = app.sim;
  const play = app.state === 'play';
  for (const e of sim.events) {
    if (!play) continue;
    switch (e.t) {
      case 'raid': {
        toast(`Повітряна тривога! Цілей: ${e.n}`, 'alarm', 5);
        Sound.play('siren', 0.9);
        break;
      }
      case 'cityHit':
        if (e.c.owner === 0) toast(`«${e.c.name}» під ударом — ${Math.round(e.integ)}%`, 'warn');
        break;
      case 'bldDead':
        if (e.b.side === 0) toast(`Втрачено: ${BLD[e.b.type].name}`, 'bad');
        else if (e.by === 0) toast(`Знищено ворожий об’єкт: ${BLD[e.b.type].name}`, 'good');
        if (app.sel && app.sel.obj === e.b) { app.sel = null; renderPanel(); renderCards(); }
        if (app.moveB === e.b) cancelAction();
        break;
      case 'captured':
        if (e.side === 0) { toast(`Місто «${e.c.name}» наше!`, 'good', 5); Sound.play('capture', 0.8); }
        else if (e.old === 0) { toast(`Ворог захопив «${e.c.name}»`, 'bad', 5); Sound.play('lost', 0.8); }
        else toast(`Ворог зайняв «${e.c.name}»`, 'warn');
        if (app.sel && app.sel.obj === e.c) renderPanel();
        break;
      case 'assaultFail':
        if (e.side === 0) toast(`Штурм «${e.c.name}» відбито. Знизьте цілісність до ${e.need}%`, 'warn', 6);
        else toast(`Ворожий штурм «${e.c.name}» відбито`, 'good');
        break;
      case 'convoyDead':
        if (e.v.side === 0) toast('Нашу колону знищено', 'bad');
        else if (e.by === 0) toast('Ворожу колону знищено', 'good');
        break;
      case 'convoySent':
        if (e.side === 1) toast(`Ворожа колона рушила на «${e.to.name}»`, 'warn', 5);
        break;
      case 'built':
        if (e.b.side === 0) Sound.play('built', 0.5);
        if (app.sel && app.sel.obj === e.b) renderPanel();
        break;
      case 'wx':
        toast(WX_MSG[e.type], e.type === 'storm' || e.type === 'fog' ? 'warn' : 'news', 5);
        break;
      case 'wxSoon':
        if (e.type !== 'clear') toast(`Прогноз: ${WX[e.type].name.toLowerCase()} за 20 с`, 'news', 4);
        break;
      case 'powerLow':
        toast('Дефіцит енергії! ППО слабшає, міста гаснуть. Збудуйте Електростанцію.', 'bad', 6);
        Sound.play('powerdown', 0.7);
        break;
      case 'powerOk':
        toast('Енергопостачання відновлено', 'good', 3.5);
        break;
      case 'techDone':
        if (e.side === 0) {
          toast(`Досліджено: «${TECH[e.id].name}». ${TECH[e.id].desc}`, 'good', 6);
          Sound.play('tech', 0.8);
          if (app.techPick === e.id) showTechBar();
          renderCards();
        }
        break;
      case 'rankUp':
        if (e.b.side === 0) { toast(`${BLD[e.b.type].name}: звання «${RANKS[e.r].name}»`, 'good', 3.5); Sound.play('rank', 0.6); }
        break;
      case 'news':
        toast(e.text, e.good ? 'news' : 'bad', 5.5);
        break;
      case 'massWarn':
        if (e.side === 1) {
          toast(e.n ? `Хвиля ${e.n} — МАСОВАНИЙ удар за ${e.sec} с! Вмикайте «Укриття»` : `Розвідка: ворог готує масований удар! ~${e.sec} с`, 'alarm', 7);
          Sound.play('warn', 0.8);
          if (e.x !== undefined) app.massMark = { x: e.x, y: e.y, until: sim.time + e.sec + 6 };
        }
        break;
      case 'massGo':
        if (e.side === 1) toast(`Масований удар: ${e.n} цілей у повітрі!`, 'alarm', 5);
        break;
      case 'waveSoon':
        toast(`Хвиля ${e.n} за ${e.sec} с`, 'warn', 4);
        break;
      case 'wave':
        if (!e.big) toast(`Хвиля ${e.n}`, 'warn', 3);
        break;
      case 'abil':
        if (e.side === 1 && e.id === 'spoof') toast('Ворог увімкнув спуфінг — наші дрони й ракети збиваються з курсу', 'warn', 4.5);
        if (e.side === 1 && e.id === 'shelter') toast('Ворог оголосив тривогу: його міста в укриттях', 'warn', 3.5);
        break;
      case 'over':
        setTimeout(() => showEnd(), 1400);
        break;
      default: break;
    }
  }
  sim.events.length = 0;
}

function handleFx() {
  const sim = app.sim, r = app.r;
  const listen = app.state === 'play';
  const vr = Math.max(60, (r.cw / r.cam.z) * 0.9);
  const map = { boom: 'boom', bigboom: 'bigboom', chain: 'bigboom', smallboom: 'smallboom', airburst: 'airburst', tracer: 'tracer', samlaunch: 'samlaunch', mlaunch: 'mlaunch', dlaunch: 'dlaunch', ilaunch: 'ilaunch', jam: 'jam', puff: 'smallboom', bounty: 'coin', rank: 'rank' };
  for (const e of sim.fx) {
    app.fx.handle(e);
    if (!listen) continue;
    if (e.k === 'lightning') { if (!e.small) setTimeout(() => Sound.play('thunder', 0.8), 300 + Math.random() * 900); continue; }
    if (e.x === undefined) continue;
    const d = dist(e.x, e.y, r.cam.x, r.cam.y);
    const v = Math.pow(clamp(1 - d / (vr * 1.4), 0, 1), 1.4);
    const pan = clamp((e.x - r.cam.x) / vr, -1, 1) * 0.7;
    const k = map[e.k];
    if (k) Sound.play(k, v * (k === 'tracer' ? 0.5 : k === 'dlaunch' ? 0.5 : k === 'coin' ? 0.6 : 1), pan);
  }
  sim.fx.length = 0;
}

// ——— HUD ———
function goalText() {
  const sim = app.sim, w = app.mission.win;
  const narrow = window.innerWidth < 560;
  if (w.type === 'survive') return (narrow ? '⏱ ' : 'Протриматися: ') + fmtTime(Math.max(0, w.time - sim.time)) + (w.keep === 'power' ? ` · станцій: ${sim.goalLeft ?? 2}` : '');
  if (w.type === 'endless') return `Хвиля ${sim.endN} · наступна ${fmtTime(Math.max(0, sim.endT - sim.time))}`;
  if (w.type === 'destroy') return w.target === 'silo' ? `Установки: ${sim.goalLeft ?? 2}` : `${narrow ? 'Склади' : 'Склади БК'}: ${sim.goalLeft ?? 3}`;
  if (w.type === 'capture') return `Міста: ${w.cities.length - (sim.goalLeft ?? w.cities.length)}/${w.cities.length}`;
  return narrow ? 'Ціль: ворожа столиця' : 'Мета: ворожа столиця';
}

function updateHud(force) {
  const sim = app.sim;
  const S = sim.sides[0];
  $('hMoney').textContent = Math.floor(S.money);
  $('hInc').textContent = `+${S.income.toFixed(1)}/с`;
  $('hTime').textContent = fmtTime(sim.time);
  const P = S.power;
  $('hPow').textContent = `${Math.round(P.prod)}/${Math.round(P.use)}`;
  $('hPowP').classList.toggle('bad', P.r < 0.999);
  const night = sim.daylight() < 0.5;
  $('hDay').className = 'ic ' + (night ? 'ic-moon' : 'ic-sun');
  const wx = WX[sim.wx.type];
  const wi = $('hWx');
  const wk = sim.wx.type === 'clear' && night ? 'star' : wx.icon;
  if (wi.dataset.k !== wk) { wi.style.backgroundImage = `url(${app.icons[wk]})`; wi.dataset.k = wk; wi.title = wx.name; }
  const wn = $('hWxN');
  const soon = sim.wx.nextType !== sim.wx.type && sim.wx.next - sim.time <= 20;
  wn.hidden = !soon;
  if (soon && wn.dataset.k !== sim.wx.nextType) { wn.style.backgroundImage = `url(${app.icons[WX[sim.wx.nextType].icon]})`; wn.dataset.k = sim.wx.nextType; }
  $('hGoal').textContent = goalText();
  const res = S.research;
  $('hRes').hidden = !res;
  if (res) { $('hResT').textContent = TECH[res.id].name; $('hResB').style.width = Math.round((res.t / res.time) * 100) + '%'; }
  $('bSpeed').textContent = app.speed + '×';
  $('bPause').textContent = app.paused ? '▶' : 'II';
  renderCards();
  renderAbil();
  if (app.sel) renderPanel();
  if (app.techPick) showTechBar();
  if (app.target) {
    const btn = $('bar').querySelector('[data-ok]');
    if (btn) {
      const can = sim.sides[0].money >= sim.costOf(0, app.strikeKind) && app.target.ok;
      if (btn.disabled === can) showStrikeBar();
    }
  }
  if (app.ghost && !$('bar').hidden) {
    const btn = $('bar').querySelector('[data-ok]');
    const can = app.ghost.ok && sim.sides[0].money >= BLD[app.ghost.type].cost;
    if (btn && btn.disabled === can) showBuildBar();
  }
  Sound.setRain(app.state === 'play' ? app.r.rainA : 0);
}

function layoutInsets() {
  const top = $('top').getBoundingClientRect().bottom;
  const tabs = $('tabs').getBoundingClientRect();
  app.r.inset = { top: Math.max(0, top), bottom: Math.max(0, window.innerHeight - tabs.top) };
  const mc = $('mini');
  const rect = mc.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  mc.width = Math.round(rect.width * dpr) || 66;
  mc.height = Math.round(rect.height * dpr) || 110;
  $('abil').style.top = Math.round(rect.bottom + 8) + 'px';
  $('sub').style.right = Math.round(window.innerWidth - rect.left + 6) + 'px';
  app.r.miniBase = null;
}

// ——— Кінець бою ———
function showEnd() {
  if (app.endShown || !app.sim.over) return;
  app.endShown = true;
  const o = app.sim.over;
  const m = app.mission;
  const S = app.sim.sides[0].stats;
  const endless = m.id === 'endless';
  $('eTitle').textContent = endless ? (o.win ? 'Гідний результат!' : 'Оборону прорвано') : o.win ? 'Перемога!' : 'Поразка';
  $('eTitle').style.color = o.win ? '#8ff09a' : '#ff8a8a';
  let reason = o.reason;
  if (endless) {
    const key = 'd' + Save.data.diff;
    const prev = Save.data.best[key] || 0;
    if (o.time > prev) { Save.data.best[key] = Math.floor(o.time); Save.store(); reason += ' · новий рекорд!'; }
    else reason += ` · рекорд: ${fmtTime(prev)}`;
  }
  $('eReason').textContent = reason;
  const st = $('eStars');
  st.innerHTML = '';
  if (o.win) {
    for (let i = 0; i < 3; i++) {
      const im = document.createElement('img');
      im.src = i < o.stars ? app.icons.star : app.icons.star0;
      im.className = 'pop';
      im.style.animationDelay = i * 0.25 + 's';
      st.appendChild(im);
    }
    if (m.id !== 'quick' && !endless) {
      Save.data.stars[m.id] = Math.max(Save.data.stars[m.id] || 0, o.stars);
      Save.store();
    }
    Sound.play('capture', 0.8);
  } else Sound.play('lost', 0.8);
  const rows = [
    ['Час бою', fmtTime(o.time)],
    ['Збито ворожих цілей', S.shot],
    ['Премії за збиття', S.bounty],
    ['Запущено засобів', S.launched],
    ['Знищено ворожих об’єктів', S.kills],
    ['Втрачено наших об’єктів', S.bLost],
    ['Захоплено міст', S.captured],
    ['Досліджено технологій', S.techs],
  ];
  if (app.sim.avgInteg !== undefined) rows.splice(1, 0, ['Середня цілісність міст', Math.round(app.sim.avgInteg) + '%']);
  if (endless) rows.splice(1, 0, ['Відбито хвиль', Math.max(0, app.sim.endN - 1)]);
  $('eStats').innerHTML = rows.map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('');
  const idx = MISSIONS.findIndex((x) => x.id === m.id);
  const next = o.win && idx >= 0 && idx < MISSIONS.length - 1 ? MISSIONS[idx + 1] : null;
  $('eNext').hidden = !next;
  $('eNext').onclick = () => openBrief(next);
  app.state = 'end';
  Sound.setRain(0);
  show('sEnd', false);
  back = [];
}

// ——— Меню ———
function renderCampaign() {
  const list = $('campList');
  list.innerHTML = '';
  MISSIONS.forEach((m, i) => {
    const unlocked = i === 0 || (Save.data.stars[MISSIONS[i - 1].id] || 0) > 0 || (Save.data.stars[m.id] || 0) > 0;
    const stars = Save.data.stars[m.id] || 0;
    const b = document.createElement('button');
    b.className = 'mis' + (unlocked ? '' : ' lock');
    b.innerHTML = `<span class="n">${i + 1}</span><span class="t"><b>${m.name}</b><small>${m.tag}${unlocked ? '' : ' · пройдіть попередню'}</small></span><span class="st">${[0, 1, 2].map((k) => `<img src="${k < stars ? app.icons.star : app.icons.star0}" alt="">`).join('')}</span>`;
    b.onclick = () => { Sound.play('click', 0.6); if (unlocked) openBrief(m); else Sound.play('error', 0.5); };
    list.appendChild(b);
  });
}

function openBrief(m) {
  app.pendingMission = m;
  $('bTag').textContent = m.tag;
  $('bName').textContent = m.name;
  $('bText').textContent = m.brief;
  $('bGoals').innerHTML = m.goals.map((g) => `<li>${g}</li>`).join('');
  $('bTips').innerHTML = (m.tips || []).map((g) => `<li>${g}</li>`).join('');
  show('sBrief');
}

function renderQuick() {
  const endless = app.qmode === 'endless';
  $('qTitle').textContent = endless ? 'Нескінченна оборона' : 'Швидкий бій';
  $('qText').textContent = endless ? 'Хвилі дронів і ракет без кінця. Тримайтеся якомога довше.' : 'Випадкова карта. Мета — взяти ворожу столицю.';
  const seg = $('qDiff');
  seg.innerHTML = DIFFS.map((d) => `<button class="btn ${Save.data.diff === d.id ? 'on' : ''}" data-d="${d.id}">${d.name}</button>`).join('');
  seg.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { Save.data.diff = +b.dataset.d; Save.store(); renderQuick(); Sound.play('click', 0.6); }; });
  $('qSeedV').textContent = Save.data.seed;
  const best = Save.data.best['d' + Save.data.diff];
  $('qBest').hidden = !endless || !best;
  if (endless && best) $('qBest').textContent = `Рекорд: ${fmtTime(best)}`;
}

function setSoundLabel() {
  const t = 'Звук: ' + (Save.data.sound ? 'так' : 'ні');
  $('mSound').textContent = t;
  $('pSound').textContent = t;
}

function togglePause(on) {
  if (app.state !== 'play' && app.state !== 'pause') return;
  app.paused = on ?? !app.paused;
  if (app.paused) { app.state = 'pause'; show('sPause', false); back = []; Sound.setRain(0); }
  else { app.state = 'play'; hideScreens(); }
  updateHud();
}

function bindUI() {
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) { Sound.play('click', 0.6); goBack(); }
  });
  document.addEventListener('pointerdown', () => { Sound.init(); Sound.resume(); }, { capture: true });
  $('mCamp').onclick = () => { Sound.play('click', 0.6); renderCampaign(); show('sCamp'); };
  $('mQuick').onclick = () => { Sound.play('click', 0.6); app.qmode = 'quick'; renderQuick(); show('sQuick'); };
  $('mEndless').onclick = () => { Sound.play('click', 0.6); app.qmode = 'endless'; renderQuick(); show('sQuick'); };
  $('mHelp').onclick = () => { Sound.play('click', 0.6); show('sHelp'); };
  $('pHelp').onclick = () => { Sound.play('click', 0.6); show('sHelp'); };
  const snd = () => { Save.data.sound = !Save.data.sound; Sound.setOn(Save.data.sound); Save.store(); setSoundLabel(); Sound.play('click', 0.6); };
  $('mSound').onclick = snd;
  $('pSound').onclick = snd;
  $('qSeed').onclick = () => { Save.data.seed = 1 + Math.floor(Math.random() * 9999); Save.store(); renderQuick(); Sound.play('click', 0.6); };
  $('qGo').onclick = () => openBrief(app.qmode === 'endless' ? endlessMission(Save.data.seed, Save.data.diff) : quickMission(Save.data.seed, Save.data.diff));
  $('bGo').onclick = () => { Sound.play('click', 0.6); startMission(app.pendingMission); };
  $('pResume').onclick = () => togglePause(false);
  $('pRestart').onclick = () => startMission(app.mission);
  $('pQuit').onclick = quitToMenu;
  $('eRetry').onclick = () => startMission(app.mission);
  $('eMenu').onclick = quitToMenu;
  $('bPause').onclick = () => { Sound.play('click', 0.5); togglePause(true); };
  $('bSpeed').onclick = () => { app.speed = app.speed >= 3 ? 1 : app.speed + 1; Sound.play('click', 0.5); updateHud(); };
  document.querySelectorAll('.tab').forEach((b) => { b.onclick = () => { Sound.play('click', 0.5); openTab(b.dataset.tab); }; });
  $('cards').addEventListener('click', (e) => {
    const c = e.target.closest('.card');
    if (!c) return;
    if (c.dataset.b) pickBuild(c.dataset.b);
    else if (c.dataset.s) pickStrike(c.dataset.s);
    else if (c.dataset.c) pickConvoy();
    else if (c.dataset.t) pickTech(c.dataset.t);
  });
  const mini = $('mini');
  const miniMove = (e) => {
    const r = mini.getBoundingClientRect();
    app.r.cam.x = ((e.clientX - r.left) / r.width) * app.sim.map.W;
    app.r.cam.y = ((e.clientY - r.top) / r.height) * app.sim.map.H;
    app.r.clampCam();
  };
  mini.addEventListener('pointerdown', (e) => { mini.setPointerCapture?.(e.pointerId); mini._d = true; miniMove(e); e.stopPropagation(); });
  mini.addEventListener('pointermove', (e) => { if (mini._d) miniMove(e); });
  mini.addEventListener('pointerup', () => { mini._d = false; });
  mini.addEventListener('pointercancel', () => { mini._d = false; });
  window.addEventListener('resize', () => { app.r.resize(); if (app.state === 'play' || app.state === 'pause') layoutInsets(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && app.state === 'play') togglePause(true); });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('gesturechange', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
}

function onKey(e) {
  if (e.code === 'Escape') {
    if (app.state === 'play') { if (app.ghost || app.target || app.mode || app.sel || app.techPick) { cancelAction(); app.sel = null; $('panel').hidden = true; hint(null); renderCards(); } else togglePause(true); }
    else if (app.state === 'pause') togglePause(false);
  } else if (e.code === 'Space' && (app.state === 'play' || app.state === 'pause')) { e.preventDefault(); togglePause(); }
  else if (e.code === 'Equal' || e.code === 'NumpadAdd') app.r.setZoom(app.r.cam.z * 1.25);
  else if (e.code === 'Minus' || e.code === 'NumpadSubtract') app.r.setZoom(app.r.cam.z / 1.25);
  else if (/^Digit[1-4]$/.test(e.code) && app.state === 'play') useAbil(ABIL_LIST[+e.code.slice(5) - 1]);
}

function onHover(cx, cy) {
  if (app.state !== 'play') return;
  const [wx, wy] = app.r.toWorld(cx, cy);
  if (app.mode === 'build') {
    const x = Math.round(wx), y = Math.round(wy);
    const c = app.sim.canPlace(0, app.buildType, x, y);
    app.ghost = { type: app.buildType, x, y, ok: c.ok, why: c.why };
    $('bar').hidden = true;
  } else if (app.mode === 'sat') app.satGhost = { x: wx, y: wy };
  else if (app.mode === 'move') app.moveHint = { x: wx, y: wy, ok: app.sim.canMove(0, wx, wy) };
}

// ——— Цикл ———
const DT = 1 / 60;
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const rdt = Math.min(0.1, (now - last) / 1000);
  last = now;
  app.t += rdt;
  const sim = app.sim;
  if (!sim) return;
  let simDt = 0;
  if (app.state === 'play' && !app.paused) {
    app.acc += rdt * app.speed;
    let n = 0;
    while (app.acc >= DT && n < 14) {
      sim.update(DT);
      for (const a of app.ai) a.update(DT);
      app.acc -= DT;
      n++;
      simDt += DT;
    }
    if (n >= 14) app.acc = 0;
  } else if (app.state === 'menu') {
    app.acc += rdt;
    while (app.acc >= DT) { sim.update(DT); for (const a of app.ai) a.update(DT); app.acc -= DT; simDt += DT; }
    // Повільний проліт камери над полем бою.
    app.demoT += rdt;
    const W = sim.map.W, H = sim.map.H;
    app.r.cam.x = W * 0.5 + Math.sin(app.demoT * 0.05) * W * 0.25;
    app.r.cam.y = H * 0.5 + Math.sin(app.demoT * 0.031 + 1) * H * 0.3;
    app.r.clampCam();
    if (sim.over || app.demoT > 240) startDemo();
  }
  handleFx();
  handleEvents();
  app.fx.update(app.state === 'play' && app.paused ? 0 : Math.max(simDt, app.state === 'menu' ? rdt : 0) || 0);
  app.input.update(rdt);
  const view = { sel: app.sel, ghost: app.ghost, target: app.target, mode: app.mode, strikeKind: app.strikeKind, satGhost: app.mode === 'sat' ? app.satGhost : null, moveHint: app.mode === 'move' ? app.moveHint : null, massMark: app.massMark };
  app.r.draw(view, app.t);
  if (app.state === 'play' || app.state === 'pause' || app.state === 'end') {
    app.hudT -= rdt;
    if (app.hudT <= 0) { app.hudT = 0.2; updateHud(); }
    if (Math.floor(app.t * 30) % 2 === 0) app.r.drawMini($('mini'));
  }
}

// ——— Старт ———
function boot(hotData) {
  try {
    Save.load(hotData);
    Sound.setOn(Save.data.sound);
    setIcons();
    app.r = new Renderer($('cv'));
    app.input = new Input($('cv'), app.r, { tap: onTap, hover: onHover, key: onKey });
    bindUI();
    setSoundLabel();
    app.startMission = startMission;
    app.quitToMenu = quitToMenu;
    app.onTap = onTap;
    app.useAbil = useAbil;
    app.openTab = openTab;
    app.pickTech = pickTech;
    startDemo();
    app.state = 'menu';
    setLoading(false);
    show('sMenu', false);
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    setLoading(true, 'Не вдалося запустити гру: ' + (err && err.message ? err.message : err));
  }
}

const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ save: Save.data }));
if (hot?.ready) hot.ready(boot);
else boot(hot?.data ?? {});
