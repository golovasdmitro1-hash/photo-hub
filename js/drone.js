// Дрон гравця: аркадна фізика коптера, батарея, сигнал, скиди та детонація.
import * as THREE from 'three';
import { makeDroneModel, makeBombMesh } from './models.js';
import { BOMBS } from './data.js';
import { clamp, damp, smoothstep, range, rng } from './util.js';
import { WATER } from './terrain.js';
import { EW_RADIUS } from './enemies.js';

const R = rng(31337);
const _q = new THREE.Quaternion(), _down = new THREE.Vector3(0, -1, 0), _v = new THREE.Vector3();

export class PlayerDrone {
  constructor(game, stats) {
    this.game = game;
    this.s = stats;
    const m = (this.model = makeDroneModel(stats.id));
    this.group = m.group;
    game.root.add(this.group);
    const b = game.world.L.base;
    const gy = game.world.heightAt(b.x, b.z);
    this.pos = new THREE.Vector3(b.x, gy + 0.45, b.z);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitchV = 0;
    this.rollV = 0;
    this.look = 0;
    this.camIdx = 0;
    this.hp = stats.hp;
    this.battery = stats.battery;
    this.payload = stats.payload;
    this.alive = true;
    this.state = 'takeoff';
    this.t = 0;
    this.signal = 1;
    this.lowT = 0;
    this.jx = 0;
    this.jy = 0;
    this.dropCd = 0;
    this.groundY = gy;
    this.load = 0.5;
    this.spin = new THREE.Vector3();
    this.refuelT = 0;
    this.dmgFlash = 0;
    this.place();
  }

  get maxHp() { return this.s.hp; }

  place() {
    this.group.position.copy(this.pos);
    this.group.rotation.set(this.pitchV, this.yaw, this.rollV, 'YXZ');
  }

  fwd(out = _v) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }

  update(dt, I) {
    const s = this.s, g = this.game, W = g.world;
    this.t += dt;
    this.dropCd -= dt;
    this.dmgFlash = Math.max(0, this.dmgFlash - dt * 2);
    for (const p of this.model.props) p.rotation.y += dt * (this.state === 'falling' ? 8 : 70);
    const gh = W.heightAt(this.pos.x, this.pos.z);
    this.groundY = Math.max(gh, WATER);

    if (this.state === 'falling') {
      this.vel.y -= 9.8 * dt;
      this.vel.x *= Math.exp(-0.4 * dt);
      this.vel.z *= Math.exp(-0.4 * dt);
      this.pos.addScaledVector(this.vel, dt);
      this.pitchV += this.spin.x * dt;
      this.rollV += this.spin.z * dt;
      this.yaw += this.spin.y * dt;
      this.place();
      if (R() < dt * 30) g.fx.smoke.emit(this.pos.x, this.pos.y, this.pos.z, 0, 1, 0, 2, 0.4, 2.5, [0.05, 0.05, 0.05], [0.2, 0.2, 0.2], 0.6, 0.5);
      if (this.pos.y < this.groundY + 0.3 || W.collide(this.pos.x, this.pos.y, this.pos.z, 0.3)) this.crash(this.cause || 'shot');
      return;
    }

    // Сигнал: відстань до бази та станції РЕБ.
    const b = W.L.base;
    const db = Math.hypot(this.pos.x - b.x, this.pos.y - this.groundY, this.pos.z - b.z);
    let sig = 1 - smoothstep(s.range * 0.72, s.range * 1.02, db);
    this.jam = 0;
    for (const e of g.enemies) {
      if (e.type !== 'ew' || !e.alive) continue;
      const d = Math.hypot(this.pos.x - e.pos.x, this.pos.y - (e.gy + 14), this.pos.z - e.pos.z);
      if (d < EW_RADIUS) {
        const jam = Math.pow(1 - d / EW_RADIUS, 0.6) * (1 - s.ewResist);
        this.jam = Math.max(this.jam, jam);
        sig *= 1 - jam * 0.97;
      }
    }
    this.signal = damp(this.signal, sig, 5, dt);
    if (this.signal < 0.07) this.lowT += dt;
    else this.lowT = Math.max(0, this.lowT - dt * 2);
    if (this.lowT > 1.4) { this.lose('signal'); return; }

    // Погіршення керування при слабкому сигналі.
    let ip = I.pitch, ir = I.roll, iy = I.yaw, it = I.thr;
    if (this.signal < 0.4) {
      const k = (0.4 - this.signal) * 2.2;
      this.jx = damp(this.jx, (R() - 0.5) * 2, 2.5, dt);
      this.jy = damp(this.jy, (R() - 0.5) * 2, 2.5, dt);
      ip += this.jx * k;
      ir += this.jy * k;
    }

    if (this.state === 'takeoff') {
      ip = ir = 0;
      it = 1;
      if (this.pos.y - this.groundY > 9 || this.t > 3) this.state = 'flying';
    }

    this.yaw += iy * s.yawRate * dt - I.mdx * 0.0024;
    this.look = clamp(this.look - I.mdy * 0.0018, -0.7, 0.7);

    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let l = Math.hypot(ip, ir);
    if (l > 1) { ip /= l; ir /= l; l = 1; }
    const dive = s.fpv ? clamp(-this.vel.y / s.climb, 0, 1) : 0;
    const maxS = s.speed * (1 + 0.3 * dive);
    const wind = g.wind;
    const tvx = (fx * ip + rx * ir) * maxS + wind.x * 0.25;
    const tvz = (fz * ip + rz * ir) * maxS + wind.z * 0.25;
    this.vel.x = damp(this.vel.x, tvx, s.accel, dt);
    this.vel.z = damp(this.vel.z, tvz, s.accel, dt);
    let tvy = it * s.climb * (it < 0 && s.fpv ? 1.35 : 1);
    if (this.state === 'takeoff') tvy = s.climb * 0.8;
    const agl = this.pos.y - this.groundY;
    if (agl > 250 && tvy > 0) tvy = 0;
    this.vel.y = damp(this.vel.y, tvy, 3, dt);
    this.pos.addScaledVector(this.vel, dt);

    const fv = this.vel.x * fx + this.vel.z * fz, sv = this.vel.x * rx + this.vel.z * rz;
    const tp = -(fv / s.speed) * 0.42 - dive * 0.55 + (s.fpv ? clamp(this.vel.y / s.climb, 0, 1) * 0.15 : 0);
    const tr = -(sv / s.speed) * 0.45 - iy * 0.12;
    this.pitchV = damp(this.pitchV, tp, 6, dt);
    this.rollV = damp(this.rollV, tr, 6, dt);
    this.place();

    // Батарея.
    this.load = 0.55 + 0.3 * l + 0.25 * Math.max(it, 0) + (s.fpv ? 0.15 * dive : 0);
    this.battery -= dt * this.load;
    if (this.battery <= 0) { this.battery = 0; this.fall('battery'); return; }

    // Зіткнення.
    if (this.pos.y < this.groundY + 0.35) {
      const sp = this.vel.length();
      if (this.state === 'takeoff') this.pos.y = this.groundY + 0.35;
      else if (s.fpv && sp > 4) { this.detonate(null); return; }
      else if (sp > 7 || this.vel.y < -4) { this.crash('ground'); return; }
      else {
        this.pos.y = this.groundY + 0.35;
        this.vel.y = Math.max(0, this.vel.y);
        this.vel.x *= 0.85;
        this.vel.z *= 0.85;
      }
    }
    const hit = W.collide(this.pos.x, this.pos.y, this.pos.z, s.radius * 0.6);
    if (hit) {
      if (s.fpv) this.detonate(null);
      else this.crash(hit);
      return;
    }
    for (const e of g.enemies) {
      if (!e.group.visible) continue;
      const dx = this.pos.x - e.pos.x, dz = this.pos.z - e.pos.z;
      const rr = e.radius * 0.8 + s.radius * 0.5;
      if (dx * dx + dz * dz < rr * rr && this.pos.y < e.gy + e.top + 0.2) {
        if (s.fpv) this.detonate(e.alive ? e : null);
        else this.crash('vehicle');
        return;
      }
    }

    // Дозарядка на базі.
    const nearBase = Math.hypot(this.pos.x - b.x, this.pos.z - b.z) < 9 && agl < 1.2 && this.vel.length() < 2.5;
    if (nearBase && this.state === 'flying' && (this.battery < s.battery * 0.98 || this.payload < s.payload)) {
      this.refuelT += dt;
      if (this.refuelT > 2) {
        this.refuelT = 0;
        this.battery = s.battery;
        this.payload = s.payload;
        this.hp = s.hp;
        g.onRefuel();
      }
    } else this.refuelT = 0;
  }

  drop() {
    const s = this.s;
    if (s.fpv) { this.detonate(null); return; }
    if (this.payload <= 0 || this.dropCd > 0 || this.state !== 'flying') return false;
    this.payload--;
    this.dropCd = 0.35;
    const bm = this.model.bombs[this.payload];
    if (bm) bm.visible = false;
    const p = this.pos.clone();
    p.y -= s.id === 'heavy' ? 0.5 : 0.3;
    this.game.addBomb(p, this.vel.clone(), s.bomb, s.dmgMul);
    return true;
  }

  detonate(direct) {
    if (!this.alive) return;
    const w = this.s.warhead;
    this.alive = false;
    this.group.visible = false;
    this.game.explode(this.pos.clone(), w.radius, w.dmg * this.s.dmgMul, { fx: 2, direct, source: 'player' });
    this.game.onDroneLost('hit');
  }

  crash(cause) {
    if (!this.alive) return;
    this.alive = false;
    this.group.visible = false;
    const carried = this.s.fpv ? 2 : this.payload > 0 ? 1.2 : 0.6;
    this.game.explode(this.pos.clone(), carried > 1 ? 6 : 3, carried > 1 ? 70 : 15, { fx: carried, source: 'player' });
    this.game.onDroneLost(cause);
  }

  fall(cause) {
    if (this.state === 'falling') return;
    this.state = 'falling';
    this.cause = cause;
    this.spin.set(range(R, -3, 3), range(R, -4, 4), range(R, -3, 3));
    this.game.onDroneFalling(cause);
  }

  lose(cause) {
    this.alive = false;
    this.group.visible = false;
    this.game.onDroneLost(cause);
  }

  damage(v) {
    if (!this.alive || this.state === 'falling') return;
    this.hp -= v;
    this.dmgFlash = Math.min(1, this.dmgFlash + 0.5 + v / 60);
    if (this.hp <= 0) { this.hp = 0; this.fall('shot'); }
  }

  // Прогноз точки падіння скиду.
  predict(out) {
    const s = this.s;
    if (s.fpv) return null;
    const p = _v.copy(this.pos), v = new THREE.Vector3().copy(this.vel);
    const W = this.game.world, wind = this.game.wind;
    for (let i = 0; i < 260; i++) {
      const dt = 0.035;
      v.y -= 9.8 * dt;
      v.x += (wind.x - v.x) * 0.06 * dt;
      v.z += (wind.z - v.z) * 0.06 * dt;
      p.addScaledVector(v, dt);
      const gy = W.groundAt(p.x, p.z);
      if (p.y <= gy) { p.y = gy; return out.copy(p); }
    }
    return null;
  }
}

export class Bomb {
  constructor(game, p, v, kind, dmgMul) {
    this.game = game;
    this.kind = kind;
    this.info = BOMBS[kind];
    this.dmgMul = dmgMul;
    this.p = p;
    this.v = v;
    this.alive = true;
    this.mesh = makeBombMesh(kind);
    this.mesh.position.copy(p);
    game.root.add(this.mesh);
  }
  update(dt) {
    if (!this.alive) return;
    const g = this.game, W = g.world, wind = g.wind;
    this.v.y -= 9.8 * dt;
    this.v.x += (wind.x - this.v.x) * 0.06 * dt;
    this.v.z += (wind.z - this.v.z) * 0.06 * dt;
    this.p.addScaledVector(this.v, dt);
    this.mesh.position.copy(this.p);
    _q.setFromUnitVectors(_down, _v.copy(this.v).normalize());
    this.mesh.quaternion.copy(_q);
    const gy = W.groundAt(this.p.x, this.p.z);
    if (this.p.y <= gy) {
      this.p.y = gy + 0.1;
      if (gy <= WATER + 0.01 && W.heightAt(this.p.x, this.p.z) < WATER) { this.done(); g.fx.splash(this.p); g.fx.explosion(this.p, this.info.fx * 0.7, { debris: 0 }); g.splash(this.p, this.info.radius * 0.6, this.info.dmg * 0.5, null, 'player'); return; }
      this.explode(null);
      return;
    }
    if (W.collide(this.p.x, this.p.y, this.p.z, 0.1) === 'building') { this.explode(null); return; }
    for (const e of g.enemies) {
      if (!e.group.visible) continue;
      const dx = this.p.x - e.pos.x, dz = this.p.z - e.pos.z, rr = e.radius * 0.65;
      if (dx * dx + dz * dz < rr * rr && this.p.y < e.gy + e.top) { this.explode(e.alive ? e : null); return; }
    }
  }
  done() {
    this.alive = false;
    this.game.root.remove(this.mesh);
  }
  explode(direct) {
    this.done();
    this.game.explode(this.p.clone(), this.info.radius, this.info.dmg * this.dmgMul, { fx: this.info.fx, direct, source: 'player' });
  }
}
