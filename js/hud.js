// OSD у стилі FPV-окулярів: телеметрія, мітки цілей, мінікарта, повідомлення.
import * as THREE from 'three';
import { HALF } from './terrain.js';
import { EW_RADIUS } from './enemies.js';

const $ = (id) => document.getElementById(id);
const CARD = ['ПН', 'ПН-СХ', 'СХ', 'ПД-СХ', 'ПД', 'ПД-ЗХ', 'ЗХ', 'ПН-ЗХ'];
const _p = new THREE.Vector3(), _q = new THREE.Vector3();

export class HUD {
  constructor() {
    this.el = $('hud');
    this.e = {};
    for (const id of ['oBat', 'oBatBar', 'oHp', 'oSig', 'oTime', 'oDrones', 'oAlt', 'oVs', 'oSpd', 'oWind', 'oHead', 'oBase', 'oBaseA', 'oAmmo', 'oMode', 'oObj', 'oMsgs', 'oWarn', 'cross', 'impact', 'marks', 'hint', 'lost', 'lostT', 'lostS'])
      this.e[id] = $(id);
    this.mini = $('mini');
    this.mctx = this.mini.getContext('2d');
    this.pool = [];
    this.acc = 1;
    this.markers = true;
    this.hintT = 0;
  }

  show(v) { this.el.hidden = !v; }

  setup(game) {
    this.e.oMsgs.textContent = '';
    this.warn('');
    this.lost(null);
    this.hint('');
    this.objectives(game);
    for (const m of this.pool) m.el.style.display = 'none';
  }

  objectives(game) {
    const ul = this.e.oObj;
    ul.textContent = '';
    const add = (label, val, cls) => {
      const li = document.createElement('li');
      if (cls) li.className = cls;
      const a = document.createElement('span');
      a.textContent = label;
      const b = document.createElement('b');
      b.textContent = val;
      li.append(a, b);
      ul.append(li);
    };
    if (game.def.hunt) {
      add(`Хвиля ${game.wave}`, `${game.waveLeft()} цілей`);
      add('Рахунок', `${Math.round(game.earned)} ₴`);
      return;
    }
    for (const o of game.objectives) add(o.label, `${Math.min(o.done, o.count)}/${o.count}`, o.done >= o.count ? 'ok' : '');
    if (game.def.fail) add(game.def.fail.label, `${game.reached}/${game.def.fail.max + 1}`, game.reached > 0 ? 'bad' : '');
  }

  message(text, kind = '') {
    const d = document.createElement('div');
    d.className = 'msg ' + kind;
    d.textContent = text;
    this.e.oMsgs.prepend(d);
    while (this.e.oMsgs.children.length > 4) this.e.oMsgs.lastChild.remove();
    setTimeout(() => d.remove(), 3400);
  }

  warn(text) {
    if (this.e.oWarn.textContent !== text) this.e.oWarn.textContent = text;
    this.e.oWarn.hidden = !text;
  }

  hint(text) {
    this.e.hint.textContent = text;
    this.e.hint.hidden = !text;
  }

  lost(text, sub = '') {
    this.e.lost.hidden = !text;
    if (text) { this.e.lostT.textContent = text; this.e.lostS.textContent = sub; }
  }

  update(game, dt) {
    const d = game.drone, cam = game.camera;
    this.acc += dt;
    const slow = this.acc > 0.1;
    if (slow) this.acc = 0;
    const E = this.e;
    if (d && slow) {
      const s = d.s;
      const bat = d.battery / s.battery;
      E.oBat.textContent = `БАТ ${Math.round(bat * 100)}%  ${(13.2 + bat * 3.6).toFixed(1)}В`;
      E.oBatBar.style.width = `${bat * 100}%`;
      E.oBat.parentElement.classList.toggle('low', bat < 0.2);
      E.oHp.textContent = `КОРПУС ${Math.round((d.hp / s.hp) * 100)}%`;
      E.oHp.classList.toggle('low', d.hp / s.hp < 0.35);
      const sig = Math.round(d.signal * 100);
      E.oSig.textContent = `СИГНАЛ ${sig}%${d.jam > 0.05 ? '  РЕБ' : ''}`;
      E.oSig.classList.toggle('low', d.signal < 0.3);
      const t = Math.floor(game.time);
      E.oTime.textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      E.oDrones.textContent = `ДРОНИ ${'■'.repeat(game.dronesLeft + (d.alive ? 1 : 0))}${'□'.repeat(Math.max(0, game.def.drones - game.dronesLeft - (d.alive ? 1 : 0)))}`;
      const agl = Math.max(0, d.pos.y - d.groundY);
      E.oAlt.textContent = `ВИС ${agl.toFixed(agl < 10 ? 1 : 0)} м`;
      E.oVs.textContent = `${d.vel.y >= 0 ? '▲' : '▼'} ${Math.abs(d.vel.y).toFixed(1)} м/с`;
      const hs = Math.hypot(d.vel.x, d.vel.z);
      E.oSpd.textContent = `${Math.round(hs * 3.6)} км/г`;
      const w = game.wind;
      E.oWind.textContent = `ВІТЕР ${w.length().toFixed(1)} м/с`;
      let hd = ((-d.yaw * 180) / Math.PI) % 360;
      if (hd < 0) hd += 360;
      E.oHead.textContent = `${CARD[Math.round(hd / 45) % 8]} ${String(Math.round(hd) % 360).padStart(3, '0')}°`;
      const b = game.world.L.base;
      const db = Math.hypot(b.x - d.pos.x, b.z - d.pos.z);
      E.oBase.textContent = `БАЗА ${db < 1000 ? Math.round(db) + ' м' : (db / 1000).toFixed(2) + ' км'}`;
      const ang = Math.atan2(-(b.x - d.pos.x), -(b.z - d.pos.z)) - d.yaw;
      E.oBaseA.style.transform = `rotate(${(-ang * 180) / Math.PI}deg)`;
      if (s.fpv) E.oAmmo.textContent = d.alive ? 'БОЙОВА ЧАСТИНА: ГОТОВА' : '';
      else E.oAmmo.textContent = `СКИДИ ${'●'.repeat(d.payload)}${'○'.repeat(Math.max(0, s.payload - d.payload))}`;
      const tilt = s.tilts[d.camIdx];
      E.oMode.textContent = game.view === 'fpv' ? `КАМЕРА ${tilt > 0 ? '+' : ''}${tilt}°` : 'ВИД ЗЗОВНІ';
      this.drawMini(game);
      if (game.def.hunt) this.objectives(game);
    }
    E.cross.hidden = !(d && d.alive && game.view === 'fpv');
    E.cross.classList.toggle('fpv', !!(d && d.s.fpv));

    // Приціл скиду.
    const imp = game.impactPoint;
    if (imp && d && d.alive && d.state === 'flying') {
      _p.copy(imp).project(cam);
      if (_p.z < 1 && Math.abs(_p.x) < 1.2 && Math.abs(_p.y) < 1.2) {
        const w = this.el.clientWidth, h = this.el.clientHeight;
        E.impact.hidden = false;
        E.impact.style.transform = `translate(${(_p.x * 0.5 + 0.5) * w}px, ${(-_p.y * 0.5 + 0.5) * h}px) translate(-50%,-50%)`;
        E.impact.classList.toggle('on', !!game.impactTarget);
      } else E.impact.hidden = true;
    } else E.impact.hidden = true;

    this.updateMarkers(game);
  }

  updateMarkers(game) {
    const cam = game.camera, d = game.drone;
    const w = this.el.clientWidth, h = this.el.clientHeight;
    const list = [];
    const add = (pos, name, dist, cls) => {
      _p.copy(pos).project(cam);
      if (_p.z > 1 || Math.abs(_p.x) > 1.05 || Math.abs(_p.y) > 1.05) return;
      list.push({ x: (_p.x * 0.5 + 0.5) * w, y: (-_p.y * 0.5 + 0.5) * h, name, dist, cls });
    };
    if (this.markers && d && game.view) {
      const objTags = new Set(game.objectives.map((o) => o.tag));
      for (const e of game.enemies) {
        if (!e.alive || !e.group.visible) continue;
        const dist = Math.hypot(e.pos.x - cam.position.x, e.pos.z - cam.position.z);
        const isObj = game.def.hunt || e.tags.some((t) => objTags.has(t));
        const threat = e.type === 'aa' || e.type === 'ew';
        if (!isObj && !threat && dist > 350) continue;
        if (dist > 1300) continue;
        add(_q.set(e.pos.x, e.gy + e.top + 1.5, e.pos.z), e.info.name, dist, threat ? 'threat' : isObj ? 'obj' : 'other');
      }
      for (const ic of game.interceptors) {
        if (!ic.alive) continue;
        const dist = ic.pos.distanceTo(cam.position);
        if (dist < 500) add(ic.pos, 'FPV', dist, 'icpt');
      }
      const b = game.world.L.base;
      const db = Math.hypot(b.x - cam.position.x, b.z - cam.position.z);
      if (db > 30) add(_q.set(b.x, game.world.heightAt(b.x, b.z) + 3, b.z), 'БАЗА', db, 'base');
    }
    // Ближчі мітки мають пріоритет: підпис дальньої ховається, якщо налазить на інший.
    list.sort((a, b) => a.dist - b.dist);
    const placed = [];
    list.forEach((it, n) => {
      let m = this.pool[n];
      if (!m) {
        const el = document.createElement('div');
        el.className = 'mk';
        const i = document.createElement('i');
        const sp = document.createElement('span');
        el.append(i, sp);
        this.e.marks.append(el);
        m = this.pool[n] = { el, sp, cls: '', label: '' };
      }
      const free = !placed.some((p) => Math.abs(p.x - it.x) < 100 && Math.abs(p.y - it.y) < 18);
      if (free) placed.push(it);
      const dist = it.dist < 1000 ? Math.round(it.dist) + 'м' : (it.dist / 1000).toFixed(1) + 'км';
      const label = free ? `${it.name} ${dist}` : '';
      m.el.style.display = '';
      m.el.style.transform = `translate(${it.x}px, ${it.y}px)`;
      if (m.cls !== it.cls) { m.el.className = 'mk ' + it.cls; m.cls = it.cls; }
      if (m.label !== label) { m.sp.textContent = label; m.label = label; }
    });
    for (let i = list.length; i < this.pool.length; i++) this.pool[i].el.style.display = 'none';
  }

  drawMini(game) {
    const c = this.mini, g = this.mctx, d = game.drone;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const S = Math.round(c.clientWidth * dpr) || 180;
    if (c.width !== S) { c.width = c.height = S; }
    const Rm = 620, k = S / 2 / Rm;
    const cx = d ? d.pos.x : game.camera.position.x, cz = d ? d.pos.z : game.camera.position.z;
    const yaw = d ? d.yaw : 0;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 1, 0, 6.283);
    g.clip();
    g.fillStyle = '#20261a';
    g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    g.rotate(yaw);
    g.scale(k, k);
    g.translate(-cx, -cz);
    g.globalAlpha = 0.9;
    g.drawImage(game.world.terrain.mini, -HALF, -HALF, HALF * 2, HALF * 2);
    g.globalAlpha = 1;
    const L = game.world.L;
    if (game.def.fail) {
      g.strokeStyle = 'rgba(255,80,60,0.8)';
      g.lineWidth = 3 / k;
      g.setLineDash([12 / k, 8 / k]);
      g.beginPath(); g.moveTo(-HALF, L.friendZ - 15); g.lineTo(HALF, L.friendZ - 15); g.stroke();
      g.setLineDash([]);
    }
    const dot = (x, z, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, z, r / k, 0, 6.283); g.fill(); };
    for (const e of game.enemies) {
      if (!e.group.visible) continue;
      if (!e.alive) { g.strokeStyle = 'rgba(30,30,30,0.8)'; g.lineWidth = 2 / k; const r = 4 / k; g.beginPath(); g.moveTo(e.pos.x - r, e.pos.z - r); g.lineTo(e.pos.x + r, e.pos.z + r); g.moveTo(e.pos.x + r, e.pos.z - r); g.lineTo(e.pos.x - r, e.pos.z + r); g.stroke(); continue; }
      if (e.type === 'ew') {
        g.fillStyle = 'rgba(180,90,255,0.16)';
        g.beginPath(); g.arc(e.pos.x, e.pos.z, EW_RADIUS, 0, 6.283); g.fill();
        dot(e.pos.x, e.pos.z, 5, '#c58cff');
      } else if (e.type === 'aa') {
        g.strokeStyle = 'rgba(255,170,60,0.5)'; g.lineWidth = 1.5 / k;
        g.beginPath(); g.arc(e.pos.x, e.pos.z, 430, 0, 6.283); g.stroke();
        dot(e.pos.x, e.pos.z, 5, '#ffad3b');
      } else dot(e.pos.x, e.pos.z, 4.5, '#ff4b3a');
    }
    for (const ic of game.interceptors) if (ic.alive) dot(ic.pos.x, ic.pos.z, 3.5, '#ff2a6a');
    g.fillStyle = '#5ec8ff';
    g.fillRect(L.base.x - 6 / k, L.base.z - 6 / k, 12 / k, 12 / k);
    g.restore();
    g.save();
    g.translate(S / 2, S / 2);
    g.fillStyle = '#fff';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -8 * dpr); g.lineTo(5.5 * dpr, 6 * dpr); g.lineTo(0, 3 * dpr); g.lineTo(-5.5 * dpr, 6 * dpr); g.closePath();
    g.fill(); g.stroke();
    g.rotate(yaw);
    g.fillStyle = '#fff';
    g.font = `700 ${11 * dpr}px "JetBrains Mono", monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ПН', 0, -S / 2 + 11 * dpr);
    g.restore();
  }
}
