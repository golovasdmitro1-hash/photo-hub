// Перебіг місії: дрони, вороги, цілі, камера, ефекти сигналу, хвилі полювання та фонове меню.
import * as THREE from 'three';
import { World } from './world.js';
import { Enemy, Interceptor } from './enemies.js';
import { PlayerDrone, Bomb } from './drone.js';
import { droneStats, Save, MISSIONS, BOMBS } from './data.js';
import { TIMES } from './sky.js';
import { audio } from './audio.js';
import { clamp, damp, range, rng, pick } from './util.js';
import { initMaterials, M } from './models.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

const LOST = {
  signal: ['ЗВ’ЯЗОК ВТРАЧЕНО', 'Завелика відстань або РЕБ'],
  hit: ['УРАЖЕННЯ', 'Дрон-камікадзе вибухнув'],
  shot: ['ДРОН ЗБИТО', 'Дрон отримав критичні пошкодження'],
  battery: ['БАТАРЕЯ РОЗРЯДЖЕНА', 'Дрон впав без живлення'],
  ground: ['ЗІТКНЕННЯ', 'Дрон врізався в землю'],
  tree: ['ЗІТКНЕННЯ', 'Дрон зачепив дерево'],
  building: ['ЗІТКНЕННЯ', 'Дрон врізався в будинок'],
  vehicle: ['ЗІТКНЕННЯ', 'Дрон врізався в техніку'],
  interceptor: ['ДРОН ЗБИТО', 'Атака ворожого перехоплювача'],
};

export const MENU_DEF = {
  id: 'menu', seed: 9090, time: 'sunset', wind: 2, drones: 0, objectives: [],
  spawn(L, r) {
    const path = L.roadPath(-790, L.enemyZ + 25);
    const out = ['tank', 'apc', 'truck', 'truck', 'apc', 'tank'].map((type, i) => ({ type, path, speed: 6, delay: i * 5, x: path[0].x, z: path[0].z }));
    const cx = L.village.x, cz = (L.village.z + L.enemyZ) / 2;
    for (let i = 0; i < 4; i++) out.push({ type: pick(r, ['tank', 'apc', 'truck']), ...L.fieldSpot(cx + range(r, -220, 220), cz + range(r, -150, 150)), dead: true });
    out.push({ type: 'artillery', ...L.treeSpot(L.village.x - 200, L.village.z - 150), rot: Math.PI });
    out.push({ type: 'depot', ...L.treeSpot(L.village.x + 160, L.village.z + 40), dead: true });
    return out;
  },
};

function impactRing() {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 1, 48),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.55, 0.12), transparent: true, opacity: 0.75, depthTest: false, depthWrite: false, side: THREE.DoubleSide })
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 6;
  m.visible = false;
  return m;
}

export class Game {
  constructor(app) {
    this.app = app;
    this.scene = app.scene;
    this.camera = app.camera;
    this.fx = app.fx;
    this.hud = app.hud;
    this.renderer = app.renderer;
    this.enemies = [];
    this.bombs = [];
    this.interceptors = [];
    this.timers = [];
    this.wind = new THREE.Vector3();
    this.shake = 0;
    this.view = 'fpv';
    this.time = 0;
    this.gen = 0;
    this.eid = 0;
    this.ring = impactRing();
    this.impact = new THREE.Vector3();
    this.impactPoint = null;
    this.orbit = 0;
    this.fx.onShake = (p, s) => {
      const d = this.camDist(p);
      this.shake = Math.min(1.4, this.shake + (s * 1.3) / (1 + d / 22));
    };
    this.fx.onTracer = (x0, y0, z0, x1, y1, z1) => this.tracerHit(x0, y0, z0, x1, y1, z1);
  }

  camDist(p) { return this.camera.position.distanceTo(p); }

  // Вертикальний екран: розширюємо кут огляду, щоб по боках було видно не менше.
  fitFov(f) {
    const a = this.camera.aspect;
    return a >= 1 ? f : Math.min(110, f * (1 + (1 - a) * 0.55));
  }

  // Один кадр під екраном завантаження: шейдери (і для згорілої техніки) компілюються
  // заздалегідь, а не посеред бою.
  prewarm() {
    const geo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    const grp = new THREE.Group();
    for (const m of [M.burnt, M.burnt2]) {
      const x = new THREE.Mesh(geo, m);
      x.castShadow = x.receiveShadow = true;
      grp.add(x);
    }
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    grp.position.copy(this.camera.position).addScaledVector(dir, 3);
    this.scene.add(grp);
    this.app.post.render(0);
    this.scene.remove(grp);
    geo.dispose();
  }

  later(t, fn) {
    const g = this.gen;
    this.timers.push({ t, fn: () => { if (g === this.gen) fn(); } });
  }

  async setup(def, droneId, menu = false, progress = () => {}) {
    this.dispose();
    initMaterials();
    this.def = def;
    this.menu = menu;
    const seed = def.hunt ? Math.floor(Math.random() * 1e6) : def.seed;
    const r = (this.r = rng(seed + 17));
    const timeName = def.time === 'random' ? pick(r, Object.keys(TIMES)) : def.time;
    this.renderer.shadowMap.enabled = this.app.q.shadows > 0;
    progress('Генерація місцевості', 0.25);
    await frame();
    this.world = new World(this.scene, this.renderer, seed, timeName, this.app.q);
    progress('Розстановка техніки', 0.75);
    await frame();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.root.add(this.ring);
    const W = this.world, fx = this.fx;
    fx.clear();
    fx.ground = (x, z) => W.groundAt(x, z);
    fx.setFog(W.atmo.fogColor, W.atmo.density);
    const wa = range(r, 0, Math.PI * 2);
    this.wind.set(Math.cos(wa) * def.wind, 0, Math.sin(wa) * def.wind);
    fx.wind.copy(this.wind);

    this.objectives = (def.objectives || []).map((o) => ({ ...o, done: 0 }));
    this.reached = 0;
    this.earned = 0;
    this.kills = 0;
    this.time = 0;
    this.dronesLeft = def.drones;
    this.dronesLost = 0;
    this.ended = false;
    this.successT = -1;
    this.lostT = 0;
    this.drone = null;
    this.view = 'fpv';
    this.fireT = 0;
    this.ambT = 3;
    this.icpt = def.interceptors || null;
    this.icptT = this.icpt ? this.icpt.every * 0.6 : 0;
    this.launch = null;
    this.batWarned = false;
    this.wave = 0;
    this.tut = 0;

    for (const d of def.spawn ? def.spawn(W.L, r) : []) this.spawn(d);
    for (const w of W.wreckFires) fx.addFire(w.x, w.y, w.z, 0.8, { life: 1e9, smokeK: 0.7, fire: r() < 0.5 });
    for (let i = 0; i < 3; i++) {
      const a = range(r, 0, 6.28), x = Math.cos(a) * range(r, 600, 760), z = Math.sin(a) * range(r, 600, 760);
      fx.addFire(x, W.heightAt(x, z), z, range(r, 2.2, 3.2), { life: 1e9, fire: false, smokeK: 0.5 });
    }
    if (def.hunt) this.nextWave();
    if (menu) {
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
      this.fx.setView(this.renderer, this.camera);
      this.updateMenu(0.016);
    } else {
      this.stats = droneStats(droneId, Save.data.upgrades);
      this.hud.setup(this);
      this.startDrone();
    }
    progress('Готово', 1);
  }

  spawn(d) {
    if (d.type === 'launch') { this.launch = { x: d.x, z: d.z }; return null; }
    const e = new Enemy(d, this, this.eid++);
    this.enemies.push(e);
    if (d.dead) e.destroy(true);
    return e;
  }

  dispose() {
    this.gen++;
    if (this.world) { this.world.dispose(); this.world = null; }
    if (this.root) {
      this.root.remove(this.ring);
      this.scene.remove(this.root);
      this.root.traverse((c) => c.geometry?.dispose());
      this.root = null;
    }
    this.enemies = [];
    this.bombs = [];
    this.interceptors = [];
    this.timers = [];
    this.drone = null;
    this.fx.clear();
  }

  // ---------- Дрони ----------
  startDrone() {
    if (this.dronesLeft <= 0) { this.end(false, 'drones'); return; }
    this.dronesLeft--;
    if (this.drone) this.root.remove(this.drone.group);
    this.drone = new PlayerDrone(this, this.stats);
    this.lostT = 0;
    this.chase = null;
    this.hud.lost(null);
    audio.motor(true, 0.6, this.stats.id);
    const n = this.def.drones - this.dronesLeft;
    this.hud.message(`Дрон ${n} з ${this.def.drones}: зліт`);
    this.app.input.clear();
  }

  onRefuel() {
    this.hud.message('Дрон перезаряджено на базі', 'good');
    audio.kill();
  }

  onDroneFalling(cause) {
    audio.motor(false, 0, this.stats.id);
    this.hud.message(cause === 'battery' ? 'Батарея розряджена — дрон падає' : 'Дрон пошкоджено — падає', 'bad');
  }

  onDroneLost(cause) {
    if (this.lostT > 0) return;
    this.dronesLost++;
    const [t, s] = LOST[cause] || LOST.ground;
    this.lostT = 2.3;
    this.hud.lost(t, `${s} · Дронів у запасі: ${this.dronesLeft}`);
    audio.motor(false, 0, this.stats.id);
    this.impactPoint = null;
    this.ring.visible = false;
  }

  addBomb(p, v, kind, mul) {
    this.bombs.push(new Bomb(this, p, v, kind, mul));
    audio.drop();
  }

  // ---------- Шкода ----------
  explode(p, radius, dmg, o = {}) {
    this.fx.explosion(p, o.fx ?? 1, { debris: o.debris ?? 4 });
    audio.boom(this.camDist(p), o.fx ?? 1);
    this.splash(p, radius, dmg, null, o.source, o.direct);
  }

  splash(p, radius, dmg, exclude, source, direct) {
    for (const e of this.enemies) {
      if (!e.alive || e === exclude || !e.group.visible) continue;
      const dx = Math.hypot(p.x - e.pos.x, p.z - e.pos.z);
      const cy = e.gy + e.top * 0.5;
      const dy = Math.max(0, Math.abs(p.y - cy) - e.top * 0.5);
      const dist = Math.hypot(Math.max(0, dx - e.radius * 0.6), dy);
      if (dist >= radius && e !== direct) continue;
      const f = 1 - Math.min(1, dist / radius);
      let dm = dmg * (0.25 + 0.75 * f);
      const top = dx < e.radius * 0.75 && p.y > e.gy + e.top * 0.55;
      if (e === direct) dm = dmg * 1.7;
      else if (top) dm *= 1.25;
      else dm *= e.info.armor;
      e.damage(dm);
    }
    const d = this.drone;
    if (d && d.alive) {
      const dist = p.distanceTo(d.pos);
      const rr = radius * 1.3;
      if (dist < rr) d.damage(dmg * (1 - dist / rr) * (source === 'player' ? 0.5 : 0.9));
      if (source === 'interceptor' && dist < 7 && d.hp <= 0) d.cause = 'interceptor';
    }
    for (const ic of this.interceptors) if (ic.alive && ic.pos.distanceTo(p) < radius * 0.8 && source !== 'interceptor') ic.explode(false);
  }

  shell(x, z) {
    const y = this.world.groundAt(x, z);
    this.explode(new THREE.Vector3(x, y + 0.2, z), 9, 50, { fx: 1.8, source: 'enemy' });
  }

  tracerHit(x0, y0, z0, x1, y1, z1) {
    const d = this.drone;
    if (!d || !d.alive || d.state === 'falling') return false;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const l2 = dx * dx + dy * dy + dz * dz || 1;
    let t = ((d.pos.x - x0) * dx + (d.pos.y - y0) * dy + (d.pos.z - z0) * dz) / l2;
    t = clamp(t, 0, 1);
    const px = x0 + dx * t - d.pos.x, py = y0 + dy * t - d.pos.y, pz = z0 + dz * t - d.pos.z;
    const dist = Math.hypot(px, py, pz);
    if (dist < 14) this.fireT = 1.5;
    if (dist < d.s.radius + 0.35) {
      d.damage(7);
      audio.blip(220, 0.08, 0.1, 'square');
      return true;
    }
    return false;
  }

  // ---------- Події ----------
  onDestroyed(e) {
    if (this.menu || this.ended) return;
    this.kills++;
    this.earned += e.info.reward;
    for (const o of this.objectives) if (e.tags.includes(o.tag)) o.done++;
    this.hud.message(`${e.info.name}: знищено  +${e.info.reward} ₴`, 'good');
    audio.kill();
    this.hud.objectives(this);
    if (this.def.hunt) {
      if (this.waveLeft() === 0) {
        const bonus = 250 * this.wave;
        this.earned += bonus;
        this.hud.message(`Хвилю ${this.wave} зачищено  +${bonus} ₴`, 'big');
        if (this.wave % 3 === 0) { this.dronesLeft++; this.hud.message('Підкріплення: +1 дрон', 'good'); }
        this.later(5, () => this.nextWave());
      }
      return;
    }
    if (this.objectives.length && this.objectives.every((o) => o.done >= o.count) && this.successT < 0) {
      this.successT = 3.5;
      this.hud.message('ЗАВДАННЯ ВИКОНАНО', 'big');
    }
  }

  onReached(e) {
    if (this.menu) {
      e.pi = 1;
      e.reached = false;
      e.moving = true;
      e.pos.set(e.path[0].x, 0, e.path[0].z);
      e.delay = 20;
      e.group.visible = false;
      return;
    }
    if (this.def.hunt) {
      this.earned = Math.max(0, this.earned - 200);
      this.hud.message(`${e.info.name} прорвався до окопів  −200 ₴`, 'bad');
      e.destroy(true);
      return;
    }
    const f = this.def.fail;
    if (!f || !e.tags.includes(f.tag)) return;
    this.reached++;
    this.hud.message(`${e.info.name} прорвався до наших позицій!`, 'bad');
    this.hud.objectives(this);
    if (this.reached > f.max && this.successT < 0) this.end(false, 'breach');
  }

  // ---------- Вільне полювання ----------
  waveLeft() { return this.enemies.filter((e) => e.alive && e.waveNo === this.wave).length; }

  nextWave() {
    if (this.ended) return;
    this.wave++;
    const L = this.world.L, r = this.r, w = this.wave;
    const n = 2 + w;
    const pool = w < 2 ? ['truck', 'truck', 'apc'] : w < 4 ? ['truck', 'apc', 'tank', 'artillery'] : ['apc', 'tank', 'tank', 'artillery', 'truck', 'depot'];
    const cx = L.base.x + range(r, -380, 380), cz = range(r, -480, 180);
    const add = (d) => { const e = this.spawn({ ...d, tags: ['wave'] }); if (e) e.waveNo = w; };
    for (let i = 0; i < n; i++) {
      const type = pick(r, pool);
      const x = cx + range(r, -170, 170), z = cz + range(r, -170, 170);
      const spot = r() < 0.6 ? L.treeSpot(x, z) : L.fieldSpot(x, z);
      if ((type === 'tank' || type === 'apc' || type === 'truck') && r() < 0.35 && spot.z < L.enemyZ - 120) {
        add({ type, ...spot, path: [{ x: spot.x, z: spot.z }, { x: spot.x + range(r, -60, 60), z: L.friendZ - 15 }], speed: 3.8, delay: 6 });
      } else add({ type, ...spot, rot: type === 'artillery' ? Math.PI : spot.rot });
    }
    if (w >= 2) for (let i = 0; i < 1 + Math.floor(w / 3); i++) add({ type: 'aa', ...L.fieldSpot(cx + range(r, -120, 120), cz + range(r, -120, 120)) });
    if (w >= 3 && r() < 0.65) add({ type: 'ew', ...L.fieldSpot(cx + range(r, -80, 80), cz + range(r, -80, 80)) });
    if (w >= 4) {
      this.icpt = { every: Math.max(14, 30 - w * 2), trigger: 700 };
      this.launch = { x: cx, z: cz - 120 };
    }
    if (this.hud && !this.menu) {
      this.hud.message(`Хвиля ${w}: ${n} цілей`, 'big');
      this.hud.objectives(this);
    }
  }

  // ---------- Кадр ----------
  update(dt, I) {
    if (this.ended) { this.updateMenu(dt); return; }
    this.time += dt;
    const d = this.drone, input = this.app.input;
    if (input.take('fire') && d && d.alive && this.lostT <= 0) {
      if (d.s.fpv) d.detonate(null);
      else if (!d.drop() && d.payload === 0) this.hud.message('Скиди закінчились — поверніться на базу', 'bad');
    }
    if (input.take('cam') && d) d.camIdx = (d.camIdx + 1) % 3;
    if (input.take('view')) this.view = this.view === 'fpv' ? 'chase' : 'fpv';

    if (d && (d.alive || d.state === 'falling') && this.lostT <= 0) d.update(dt, I);
    for (const b of this.bombs) b.update(dt);
    this.bombs = this.bombs.filter((b) => b.alive);
    for (const e of this.enemies) e.update(dt);

    // Перехоплювачі.
    if (this.icpt && d && d.alive) {
      const src = this.launch || { x: this.world.L.base.x, z: -450 };
      if (Math.hypot(d.pos.x - src.x, d.pos.z - src.z) < this.icpt.trigger) {
        this.icptT -= dt;
        if (this.icptT <= 0 && this.interceptors.filter((i) => i.alive).length < 2) {
          this.icptT = this.icpt.every;
          this.interceptors.push(new Interceptor(this, src.x + range(this.r, -20, 20), src.z + range(this.r, -20, 20)));
          this.hud.message('Ворог запустив дрон-перехоплювач!', 'bad');
        }
      }
    }
    for (const ic of this.interceptors) ic.update(dt);
    this.interceptors = this.interceptors.filter((i) => i.alive);

    for (const t of this.timers) { t.t -= dt; if (t.t <= 0) t.fn(); }
    this.timers = this.timers.filter((t) => t.t > 0);

    if (this.lostT > 0) {
      this.lostT -= dt;
      if (this.lostT <= 0) {
        if (this.successT >= 0) this.hud.lost(null);
        else if (this.dronesLeft > 0) this.startDrone();
        else { this.end(false, 'drones'); return; }
      }
    }
    if (this.successT >= 0) {
      this.successT -= dt;
      if (this.successT < 0) { this.end(true); return; }
    }

    this.ambient(dt);
    this.updateImpact();
    this.updateCamera(dt);
    this.updateSignalFx(dt);
    this.updateWarnings(dt);
    this.tutorial();
    const focus = d ? d.pos : this.camera.position;
    this.world.update(dt, this.camera, this.shadowFocus(focus));
    this.fx.update(dt, this.camera.position);
    this.hud.update(this, dt);
  }

  shadowFocus(p) {
    const c = this.camera;
    const dir = new THREE.Vector3();
    c.getWorldDirection(dir);
    const gy = this.world.heightAt(p.x, p.z);
    const h = Math.max(5, p.y - gy);
    const ahead = clamp(h * 1.2, 10, 70);
    return new THREE.Vector3(p.x + dir.x * ahead, gy, p.z + dir.z * ahead);
  }

  ambient(dt) {
    this.ambT -= dt;
    if (this.ambT > 0) return;
    this.ambT = range(this.r, 3, 8);
    const L = this.world.L, c = this.camera.position;
    for (let i = 0; i < 8; i++) {
      const x = range(this.r, -700, 700), z = range(this.r, L.enemyZ - 600, L.friendZ + 40);
      if (Math.hypot(x - c.x, z - c.z) < 260) continue;
      const p = new THREE.Vector3(x, this.world.groundAt(x, z) + 0.2, z);
      const s = range(this.r, 1.2, 2.2);
      this.fx.explosion(p, s, { debris: 2 });
      audio.boom(this.camDist(p), s);
      break;
    }
  }

  updateImpact() {
    const d = this.drone;
    this.impactTarget = null;
    if (!d || !d.alive || d.s.fpv || d.state !== 'flying' || d.payload <= 0) {
      this.impactPoint = null;
      this.ring.visible = false;
      return;
    }
    const p = d.predict(this.impact);
    if (!p) { this.impactPoint = null; this.ring.visible = false; return; }
    this.impactPoint = p;
    const rad = BOMBS[d.s.bomb].radius;
    for (const e of this.enemies) {
      if (!e.alive || !e.group.visible) continue;
      if (Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < e.radius * 0.5 + rad * 0.45) { this.impactTarget = e; break; }
    }
    this.ring.visible = true;
    this.ring.position.set(p.x, p.y + 0.3, p.z);
    this.ring.scale.setScalar(rad * 0.6);
    this.ring.material.color.setRGB(this.impactTarget ? 0.35 : 1.5, this.impactTarget ? 1.6 : 0.55, this.impactTarget ? 0.3 : 0.12);
  }

  updateCamera(dt) {
    const d = this.drone, cam = this.camera;
    if (!d) return;
    if (this.lostT > 0 && !d.alive) { this.applyShake(dt); return; }
    const s = d.s;
    let fov;
    if (this.view === 'fpv') {
      d.group.visible = false;
      const tilt = (s.tilts[d.camIdx] * Math.PI) / 180;
      let pitch, roll;
      if (s.fpv) { pitch = d.pitchV + tilt + d.look; roll = d.rollV; }
      else { pitch = tilt + d.look + d.pitchV * 0.2; roll = d.rollV * 0.25; }
      const f = d.fwd();
      cam.position.set(d.pos.x + f.x * 0.2, d.pos.y + 0.04, d.pos.z + f.z * 0.2);
      cam.rotation.set(pitch, d.yaw, roll, 'YXZ');
      fov = s.fpv ? 84 : 74;
    } else {
      d.group.visible = d.alive || d.state === 'falling';
      const f = d.fwd();
      const dist = s.fpv ? 3.0 : s.id === 'heavy' ? 7.5 : 5;
      const h = s.fpv ? 1.0 : 2.2;
      const tx = d.pos.x - f.x * dist, tz = d.pos.z - f.z * dist;
      const ty = Math.max(d.pos.y + h, this.world.groundAt(tx, tz) + 0.6);
      if (!this.chase) this.chase = new THREE.Vector3(tx, ty, tz);
      this.chase.x = damp(this.chase.x, tx, 8, dt);
      this.chase.y = damp(this.chase.y, ty, 8, dt);
      this.chase.z = damp(this.chase.z, tz, 8, dt);
      cam.position.copy(this.chase);
      const down = s.fpv ? 0.8 : 2.5 + (s.tilts[d.camIdx] < -70 ? 5 : 0);
      cam.lookAt(d.pos.x + f.x * 8, d.pos.y - down, d.pos.z + f.z * 8);
      fov = 66;
    }
    fov = this.fitFov(fov);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
      this.fx.setView(this.renderer, cam);
    }
    this.applyShake(dt);
  }

  applyShake(dt) {
    const cam = this.camera;
    if (this.shake > 0.002) {
      const k = this.shake;
      cam.position.x += (Math.random() - 0.5) * k * 0.4;
      cam.position.y += (Math.random() - 0.5) * k * 0.4;
      cam.rotation.z += (Math.random() - 0.5) * k * 0.03;
      cam.rotation.x += (Math.random() - 0.5) * k * 0.02;
    }
    this.shake = damp(this.shake, 0, 3.5, dt);
  }

  updateSignalFx(dt) {
    const u = this.app.post.u, d = this.drone;
    const k = Save.data.settings.fpvfx;
    let noise = 0.045, stat = 0, tear = 0, desat = 0.08, aberr = 0.0045, dist = 0.13, scan = 0.05, vig = 0.55;
    if (this.view !== 'fpv') { noise = 0.02; aberr = 0.0012; dist = 0; scan = 0; vig = 0.35; desat = 0; }
    if (d && d.alive) {
      const sg = d.signal;
      noise += (1 - sg) * 0.3;
      stat = sg < 0.3 ? (0.3 - sg) * 1.7 : 0;
      tear = (1 - sg) * 0.025 + (sg < 0.25 ? 0.03 : 0);
      desat += (1 - sg) * 0.45;
      if (d.state === 'falling') { tear += 0.04; noise += 0.1; }
    }
    u.uNoise.value = noise * k;
    u.uAberr.value = aberr * (0.5 + 0.5 * k);
    u.uDistort.value = dist * k;
    u.uScan.value = scan * k;
    u.uVignette.value = vig;
    u.uDesat.value = desat;
    u.uTear.value = tear * k;
    u.uStatic.value = this.lostT > 0 ? 1 : Math.min(0.8, stat);
    u.uDamage.value = d ? d.dmgFlash : 0;
    u.uBlack.value = 0;
    audio.staticLevel(this.lostT > 0 ? 1 : stat + (d && d.alive ? (1 - d.signal) * 0.12 : 0));
    if (d && d.alive) {
      audio.motor(d.state !== 'falling', clamp(d.load - 0.4, 0, 1), d.s.id);
      audio.windLevel(clamp(d.vel.length() / 30, 0, 1));
    }
  }

  updateWarnings(dt) {
    const d = this.drone;
    this.fireT -= dt;
    let w = '', buzz = 0;
    if (d && d.alive && this.lostT <= 0) {
      const bat = d.battery / d.s.battery;
      if (bat < 0.2) {
        w = 'НИЗЬКИЙ ЗАРЯД — ПОВЕРНИСЬ НА БАЗУ';
        if (!this.batWarned) { this.batWarned = true; audio.warn(); }
      } else this.batWarned = false;
      if (d.signal < 0.32) w = d.jam > 0.3 ? 'РЕБ — СИГНАЛ ПАДАЄ' : 'СЛАБКИЙ СИГНАЛ';
      if (this.fireT > 0) w = 'ПІД ОБСТРІЛОМ ЗЕНІТКИ';
      let best = 1e9;
      for (const ic of this.interceptors) if (ic.alive) best = Math.min(best, ic.pos.distanceTo(d.pos));
      if (best < 260) { w = `ВОРОЖИЙ FPV  ${Math.round(best)} м`; buzz = 1 - best / 260; }
    }
    audio.buzz(buzz);
    this.hud.warn(w);
  }

  tutorial() {
    if (!this.def.tutorial) return;
    const d = this.drone;
    if (!d) return;
    const touch = this.app.isTouch || this.app.input.usedTouch;
    let h = '';
    if (this.kills === 0) {
      if (this.time < 9) h = touch
        ? 'Лівий стік: висота й поворот. Правий стік: рух уперед, назад і вбік.'
        : 'W/S — уперед і назад, A/D — убік, Q/E або миша — поворот, Пробіл/Shift — висота.';
      else {
        let near = 1e9;
        for (const e of this.enemies) if (e.alive) near = Math.min(near, Math.hypot(e.pos.x - d.pos.x, e.pos.z - d.pos.z));
        h = near > 220
          ? 'Лети на північ до лісосмуги — мітки показують цілі. Тримай висоту 40–80 м.'
          : touch ? 'Коло показує, куди впаде скид. Наведи його на ціль і тисни кнопку скиду.' : 'Коло показує, куди впаде скид. Наведи на ціль і тисни F або клік.';
      }
    } else if (this.time - (this.tutKill ??= this.time) < 9) {
      h = touch ? 'Кнопки «Кам» і «Вид» змінюють камеру. Сядь на базу, щоб перезарядитися.' : 'C — нахил камери, V — вид ззовні. Сядь на базу, щоб перезарядити скиди й батарею.';
    }
    this.hud.hint(h);
  }

  // ---------- Фон для меню ----------
  updateMenu(dt) {
    if (!this.world) return;
    this.orbit += dt * 0.035;
    const L = this.world.L;
    const cx = L.village.x * 0.6 + L.base.x * 0.4, cz = (L.village.z + L.enemyZ) / 2;
    const cy = this.world.heightAt(cx, cz);
    const cam = this.camera;
    cam.position.set(cx + Math.cos(this.orbit) * 420, cy + 120 + Math.sin(this.orbit * 0.7) * 20, cz + Math.sin(this.orbit) * 420);
    cam.lookAt(cx, cy + 10, cz);
    const mf = this.fitFov(60);
    if (Math.abs(cam.fov - mf) > 0.01) { cam.fov = mf; cam.updateProjectionMatrix(); this.fx.setView(this.renderer, cam); }
    for (const e of this.enemies) e.update(dt);
    for (const b of this.bombs) b.update(dt);
    this.bombs = this.bombs.filter((b) => b.alive);
    for (const t of this.timers) { t.t -= dt; if (t.t <= 0) t.fn(); }
    this.timers = this.timers.filter((t) => t.t > 0);
    this.ambient(dt);
    const u = this.app.post.u;
    u.uNoise.value = 0.02; u.uStatic.value = 0; u.uTear.value = 0; u.uDistort.value = 0; u.uScan.value = 0; u.uAberr.value = 0.001; u.uDesat.value = 0; u.uDamage.value = 0; u.uVignette.value = 0.45;
    this.ring.visible = false;
    if (this.drone) this.drone.group.visible = false;
    this.world.update(dt, cam, new THREE.Vector3(cx, cy, cz));
    this.fx.update(dt, cam.position);
  }

  end(success, reason = '') {
    if (this.ended) return;
    this.ended = true;
    const def = this.def;
    const unused = this.dronesLeft + (this.drone && this.drone.alive ? 1 : 0);
    let kills = Math.round(this.earned);
    let bonus = 0;
    if (success) bonus = def.reward + unused * 150;
    else if (!def.hunt) kills = Math.round(kills * 0.5);
    const total = kills + bonus;
    const stars = success ? (unused >= 2 ? 3 : unused >= 1 ? 2 : 1) : 0;
    const S = Save.data;
    S.money += total;
    const idx = MISSIONS.findIndex((m) => m.id === def.id);
    if (success && idx >= 0) {
      S.unlocked = Math.max(S.unlocked, idx + 2);
      S.stars[def.id] = Math.max(S.stars[def.id] || 0, stars);
    }
    if (def.hunt) S.huntBest = Math.max(S.huntBest || 0, Math.round(this.earned));
    Save.store();
    audio.stopLoops();
    this.hud.lost(null);
    this.hud.warn('');
    this.hud.hint('');
    this.ring.visible = false;
    this.app.onEnd({ success, reason, kills: this.kills, earned: kills, bonus, total, stars, time: this.time, used: def.drones - unused, hunt: !!def.hunt, wave: this.wave, def, idx });
  }
}
