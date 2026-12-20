// Ворожа техніка: рух колонами, зенітний вогонь, артилерія, РЕБ, знищення та дрони-перехоплювачі.
import * as THREE from 'three';
import { ENEMY_INFO } from './data.js';
import { makeTank, makeAPC, makeTruck, makeArtillery, makeAA, makeEW, makeDepot, makeInterceptor, burn } from './models.js';
import { clamp, wrapAngle, dampAngle, damp, range, rng } from './util.js';
import { audio } from './audio.js';

const builders = { tank: makeTank, apc: makeAPC, truck: makeTruck, artillery: makeArtillery, aa: makeAA, ew: makeEW, depot: makeDepot };
const BOOM = { tank: 2.3, apc: 2.0, truck: 1.6, artillery: 1.6, aa: 1.7, ew: 1.7, depot: 3.0 };
const FIRE = { tank: 1.5, apc: 1.3, truck: 1.2, artillery: 0.8, aa: 1.1, ew: 1.1, depot: 2.4 };
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const R = rng(9001);

export const EW_RADIUS = 320;

export class Enemy {
  constructor(def, game, id) {
    this.game = game;
    this.id = id;
    this.type = def.type;
    this.info = ENEMY_INFO[def.type];
    this.hp = this.maxHp = this.info.hp;
    this.alive = true;
    this.tags = [def.type, ...(def.tags || [])];
    if (def.type === 'tank' || def.type === 'apc') this.tags.push('armor');
    this.o = builders[def.type](id + 7);
    this.group = this.o.group;
    this.group.rotation.order = 'YXZ';
    this.pos = new THREE.Vector3(def.x, 0, def.z);
    this.heading = def.rot ?? 0;
    this.path = def.path ? def.path.map((p) => ({ ...p })) : null;
    this.pi = 1;
    this.speed = def.speed || 0;
    this.delay = def.delay || 0;
    this.moving = !!this.path;
    this.reached = false;
    this.radius = this.info.radius;
    this.top = this.info.top;
    this.timer = range(R, 1, 6);
    this.burst = 0;
    this.shotT = 0;
    this.mi = 0;
    this.t = R() * 10;
    this.dustT = 0;
    if (this.path) {
      const a = this.path[0], b = this.path[1];
      this.pos.set(a.x, 0, a.z);
      this.heading = Math.atan2(-(b.x - a.x), -(b.z - a.z));
      if (this.delay > 0) this.group.visible = false;
    }
    game.root.add(this.group);
    this.place();
  }

  get visible() { return this.group.visible; }

  place() {
    const W = this.game.world, h = this.heading;
    const fx = -Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    const L = this.type === 'depot' ? 0 : 2.6, Wd = 1.4;
    const y = W.heightAt(this.pos.x, this.pos.z);
    this.gy = y;
    this.pos.y = y;
    this.group.position.set(this.pos.x, y - 0.05, this.pos.z);
    if (L) {
      const hf = W.heightAt(this.pos.x + fx * L, this.pos.z + fz * L), hb = W.heightAt(this.pos.x - fx * L, this.pos.z - fz * L);
      const hr = W.heightAt(this.pos.x + rx * Wd, this.pos.z + rz * Wd), hl = W.heightAt(this.pos.x - rx * Wd, this.pos.z - rz * Wd);
      this.group.rotation.set(Math.atan2(hf - hb, L * 2), h, Math.atan2(hr - hl, Wd * 2));
    } else this.group.rotation.set(0, h, 0);
  }

  center(out = _v) { return out.set(this.pos.x, this.gy + this.top * 0.5, this.pos.z); }

  update(dt) {
    this.t += dt;
    if (!this.alive) { this.updateWreck(dt); return; }
    if (this.moving) this.drive(dt);
    if (!this.group.visible) return;
    if (this.type === 'aa') this.updateAA(dt);
    else if (this.type === 'artillery') this.updateArt(dt);
    else if (this.type === 'ew') this.o.light.visible = this.t % 1.1 < 0.12;
    else if (this.o.turret && !this.alerted) this.o.turret.rotation.y = Math.sin(this.t * 0.25 + this.id) * 0.5;
    if (this.o.recoil) this.o.recoil.position.z = damp(this.o.recoil.position.z, 0, 3, dt);
  }

  drive(dt) {
    if (this.delay > 0) {
      this.delay -= dt;
      if (this.delay > 0) return;
      this.group.visible = true;
    }
    if (this.reached) return;
    const wp = this.path[this.pi];
    const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z;
    if (Math.hypot(dx, dz) < 7) {
      this.pi++;
      if (this.pi >= this.path.length) {
        this.reached = true;
        this.moving = false;
        this.game.onReached(this);
        return;
      }
    }
    let want = Math.atan2(-dx, -dz);
    const h = this.heading, fx = -Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    let sp = this.speed * (this.alerted ? 1.35 : 1);
    for (const e of this.game.enemies) {
      if (e === this || !e.group.visible) continue;
      const ex = e.pos.x - this.pos.x, ez = e.pos.z - this.pos.z;
      const ahead = ex * fx + ez * fz, side = ex * rx + ez * rz;
      if (ahead <= 0 || ahead > 20 || Math.abs(side) > 5) continue;
      if (e.alive && e.moving) sp *= ahead < 14 ? 0.15 : 0.6;
      else want += side > 0 ? 0.9 : -0.9;
    }
    const diff = wrapAngle(want - h);
    this.heading = dampAngle(h, want, 1.4, dt);
    sp *= clamp(1 - Math.abs(diff) * 0.5, 0.35, 1);
    this.pos.x += fx * sp * dt;
    this.pos.z += fz * sp * dt;
    this.place();
    this.dustT -= dt;
    if (sp > 2 && this.dustT <= 0) {
      this.dustT = 0.12;
      this.game.fx.puff({ x: this.pos.x - fx * 3.5 + range(R, -1, 1), y: this.gy, z: this.pos.z - fz * 3.5 }, 1.6);
    }
  }

  muzzleWorld(obj, out) { obj.updateWorldMatrix(true, false); return out.setFromMatrixPosition(obj.matrixWorld); }

  updateAA(dt) {
    const d = this.game.drone, o = this.o;
    if (!d || !d.alive || d.state === 'falling') { o.turret.rotation.y += dt * 0.2; return; }
    const mp = this.muzzleWorld(o.barrel, _v2);
    const dist = d.pos.distanceTo(mp);
    if (dist > 430 || d.pos.y - d.groundY < 1.5) { o.turret.rotation.y += dt * 0.3; this.burst = 0; return; }
    this.alerted = true;
    const lead = dist / 240;
    const ax = d.pos.x + d.vel.x * lead * 0.85, ay = d.pos.y + d.vel.y * lead * 0.85, az = d.pos.z + d.vel.z * lead * 0.85;
    const yaw = Math.atan2(-(ax - mp.x), -(az - mp.z)) - this.heading;
    o.turret.rotation.y = dampAngle(o.turret.rotation.y, yaw, 3.2, dt);
    const pitch = Math.atan2(ay - mp.y, Math.hypot(ax - mp.x, az - mp.z));
    o.barrel.rotation.x = damp(o.barrel.rotation.x, clamp(pitch, -0.1, 1.45), 4, dt);
    const aimed = Math.abs(wrapAngle(o.turret.rotation.y - yaw)) < 0.25;
    this.timer -= dt;
    if (this.burst > 0) {
      this.burst -= dt;
      this.shotT -= dt;
      while (this.shotT <= 0) {
        this.shotT += 0.085;
        this.fireAA(dist, ax, ay, az, d);
      }
      if (this.burst <= 0) this.timer = range(R, 1.3, 2.6);
    } else if (this.timer <= 0 && aimed) {
      this.burst = range(R, 0.9, 1.7);
      this.shotT = 0;
    }
  }

  fireAA(dist, ax, ay, az, d) {
    const o = this.o;
    const m = o.muzzles[this.mi++ % 2];
    const mp = this.muzzleWorld(m, _v2).clone();
    const spread = 0.8 + dist * 0.024 + d.vel.length() * 0.1;
    const tx = ax + (R() - 0.5) * 2 * spread, ty = ay + (R() - 0.5) * 2 * spread, tz = az + (R() - 0.5) * 2 * spread;
    const dir = new THREE.Vector3(tx - mp.x, ty - mp.y, tz - mp.z).normalize();
    this.game.fx.tracer(mp, dir.clone().multiplyScalar(240), 2.2);
    if (this.mi % 3 === 0) this.game.fx.muzzle(mp, dir, 0.6);
    audio.shot(this.game.camDist(mp));
  }

  updateArt(dt) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = range(R, 7, 12);
    const o = this.o;
    o.recoil.position.z = 1.0;
    const mp = this.muzzleWorld(o.muzzle, _v2).clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(o.barrel.getWorldQuaternion(new THREE.Quaternion()));
    this.game.fx.muzzle(mp, dir, 2.6);
    this.game.fx.flash(mp, 9000, 120, '#ffc06a', 0.15);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.28;
      this.game.fx.smoke.emit(this.pos.x, this.gy + 0.5, this.pos.z, Math.cos(a) * 9, 0.8, Math.sin(a) * 9, 1.8, 2, 7, [0.32, 0.28, 0.22], [0.45, 0.42, 0.38], 0.5, 1.6);
    }
    audio.shot(this.game.camDist(mp), true);
    const L = this.game.world.L;
    this.game.later(range(R, 5, 8), () => {
      const x = this.pos.x + range(R, -180, 180), z = L.friendZ + range(R, -25, 45);
      this.game.shell(x, z);
    });
  }

  damage(amount) {
    if (!this.alive) return;
    this.hp -= amount;
    this.alerted = true;
    if (this.hp <= 0) this.destroy();
    else if (this.hp < this.maxHp * 0.55 && !this.smoking) {
      this.smoking = this.game.fx.addFire(this.pos.x, this.gy + this.top * 0.7, this.pos.z, 0.6, { fire: false, smokeK: 0.8 });
    }
  }

  destroy(silent = false) {
    if (!this.alive) return;
    this.alive = false;
    this.moving = false;
    const fx = this.game.fx;
    const c = this.center().clone();
    if (this.smoking) this.smoking.alive = false;
    if (!silent) {
      fx.explosion(c, BOOM[this.type], { debris: 7, burning: 3 });
      audio.boom(this.game.camDist(c), BOOM[this.type]);
    }
    burn(this.group, this.id);
    if (this.o.turret && this.type === 'tank') {
      const t = this.o.turret;
      this.game.root.attach(t);
      if (silent) {
        t.position.add(new THREE.Vector3(range(R, -4, 4), -1.2, range(R, -4, 4)));
        t.rotation.set(0.3, R() * 6, 0.4);
      } else {
        this.flying = { obj: t, v: new THREE.Vector3(range(R, -5, 5), range(R, 14, 22), range(R, -5, 5)), w: new THREE.Vector3(range(R, -3, 3), range(R, -5, 5), range(R, -3, 3)) };
      }
    }
    this.fire = fx.addFire(this.pos.x, this.gy + this.top * 0.45, this.pos.z, FIRE[this.type], { life: silent ? 9999 : range(R, 60, 120) });
    if (!silent) {
      const n = this.type === 'depot' ? 7 : this.type === 'truck' || this.type === 'apc' ? 2 : this.type === 'tank' ? 1 : 0;
      for (let i = 0; i < n; i++) {
        this.game.later(range(R, 0.6, this.type === 'depot' ? 7 : 3.5), () => {
          const p = new THREE.Vector3(this.pos.x + range(R, -5, 5), this.gy + range(R, 0.5, 2.5), this.pos.z + range(R, -5, 5));
          const s = this.type === 'depot' ? range(R, 1, 2) : range(R, 0.6, 1.1);
          fx.explosion(p, s, { debris: 3, burning: 2, air: true });
          audio.boom(this.game.camDist(p), s);
          this.game.splash(p, 6 * s, 25, this);
        });
      }
    }
    if (!silent) this.game.onDestroyed(this);
  }

  updateWreck(dt) {
    const f = this.flying;
    if (!f) return;
    f.v.y -= 9.8 * dt;
    f.obj.position.addScaledVector(f.v, dt);
    f.obj.rotation.x += f.w.x * dt;
    f.obj.rotation.y += f.w.y * dt;
    f.obj.rotation.z += f.w.z * dt;
    const gy = this.game.world.heightAt(f.obj.position.x, f.obj.position.z);
    if (f.obj.position.y < gy + 0.4 && f.v.y < 0) {
      f.obj.position.y = gy + 0.4;
      this.game.fx.puff(f.obj.position, 3);
      this.flying = null;
    }
  }
}

export class Interceptor {
  constructor(game, x, z) {
    this.game = game;
    const o = makeInterceptor();
    this.o = o;
    this.group = o.group;
    const gy = game.world.heightAt(x, z);
    this.pos = new THREE.Vector3(x, gy + 1, z);
    this.vel = new THREE.Vector3(0, 9, 0);
    this.life = 38;
    this.alive = true;
    this.t = 0;
    this.err = new THREE.Vector3();
    game.root.add(this.group);
  }
  update(dt) {
    if (!this.alive) return;
    this.t += dt;
    this.life -= dt;
    const d = this.game.drone;
    const W = this.game.world;
    let target;
    if (d && d.alive && d.state !== 'falling' && this.t > 1.2) {
      const dist = this.pos.distanceTo(d.pos);
      const lead = clamp(dist / 30, 0, 1.1);
      this.err.x = damp(this.err.x, (R() - 0.5) * 14, 1.5, dt);
      this.err.y = damp(this.err.y, (R() - 0.5) * 8, 1.5, dt);
      this.err.z = damp(this.err.z, (R() - 0.5) * 14, 1.5, dt);
      const ek = clamp(dist / 80, 0, 1);
      target = _v.set(d.pos.x + d.vel.x * lead + this.err.x * ek, d.pos.y + d.vel.y * lead + this.err.y * ek, d.pos.z + d.vel.z * lead + this.err.z * ek);
      if (dist < 2.6) { this.explode(true); return; }
    } else {
      target = _v.set(this.pos.x, W.heightAt(this.pos.x, this.pos.z) + 40, this.pos.z);
    }
    const want = _v2.subVectors(target, this.pos).normalize().multiplyScalar(27);
    const acc = want.sub(this.vel);
    const al = acc.length(), amax = 15;
    if (al > amax) acc.multiplyScalar(amax / al);
    this.vel.addScaledVector(acc, dt);
    const gy = W.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < gy + 3) this.vel.y += 18 * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.group.position.copy(this.pos);
    const sp = Math.hypot(this.vel.x, this.vel.z);
    this.group.rotation.set(-clamp(sp / 27, 0, 1) * 0.6, Math.atan2(-this.vel.x, -this.vel.z), 0, 'YXZ');
    for (const p of this.o.props) p.rotation.z += dt * 50;
    this.o.led.visible = this.t % 0.4 < 0.2;
    if (this.life <= 0 || this.pos.y < gy) this.explode(false);
  }
  explode(hit) {
    if (!this.alive) return;
    this.alive = false;
    this.game.root.remove(this.group);
    this.game.fx.explosion(this.pos, 1.1, { debris: 3, air: !hit && this.pos.y - this.game.world.heightAt(this.pos.x, this.pos.z) > 3 });
    audio.boom(this.game.camDist(this.pos), 1);
    this.game.splash(this.pos, 7, 55, null, 'interceptor');
  }
}
