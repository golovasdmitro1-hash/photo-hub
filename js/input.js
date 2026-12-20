// Клавіатура, миша, сенсорні стіки та геймпад. Схема стіків як у реального пульта (Mode 2).
import { clamp } from './util.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.actions = new Set();
    this.mdx = 0;
    this.mdy = 0;
    this.sens = 1;
    this.invert = false;
    this.enabled = false;
    this.locked = false;
    this.sticks = { l: { x: 0, y: 0, id: null }, r: { x: 0, y: 0, id: null } };
    this.padPrev = [];
    this.usedTouch = false;

    const game = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
    window.addEventListener('keydown', (e) => {
      if (this.enabled && game.includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      const map = { KeyF: 'fire', Enter: 'fire', KeyC: 'cam', KeyV: 'view', Escape: 'pause', KeyP: 'pause', KeyM: 'mute' };
      if (map[e.code]) this.actions.add(map[e.code]);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
    document.addEventListener('mousemove', (e) => {
      if (this.locked) { this.mdx += e.movementX; this.mdy += e.movementY; }
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || document.body.classList.contains('touch')) return;
      if (e.button === 0) {
        if (!this.locked && !this.usedTouch) { this.lock(); return; }
        this.actions.add('fire');
      } else if (e.button === 2) this.actions.add('cam');
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.setupTouch();
  }

  lock() {
    try {
      const p = this.canvas.requestPointerLock?.();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* браузер не дозволив */ }
  }
  unlock() {
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  setupTouch() {
    const bind = (zoneId, knobId, baseId, s) => {
      const zone = document.getElementById(zoneId), knob = document.getElementById(knobId), base = document.getElementById(baseId);
      if (!zone) return;
      let ox = 0, oy = 0;
      const R = 58;
      zone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.usedTouch = true;
        if (s.id !== null) return;
        s.id = e.pointerId;
        zone.setPointerCapture?.(e.pointerId);
        const rc = zone.getBoundingClientRect();
        ox = e.clientX; oy = e.clientY;
        base.style.left = ox - rc.left + 'px';
        base.style.top = oy - rc.top + 'px';
        base.classList.add('on');
        knob.style.transform = 'translate(-50%,-50%)';
      });
      zone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== s.id) return;
        let dx = e.clientX - ox, dy = e.clientY - oy;
        const l = Math.hypot(dx, dy);
        if (l > R) { dx *= R / l; dy *= R / l; }
        s.x = dx / R;
        s.y = -dy / R;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      });
      const end = (e) => {
        if (e.pointerId !== s.id) return;
        s.id = null; s.x = 0; s.y = 0;
        base.classList.remove('on');
      };
      zone.addEventListener('pointerup', end);
      zone.addEventListener('pointercancel', end);
    };
    bind('zl', 'kl', 'bl', this.sticks.l);
    bind('zr', 'kr', 'br', this.sticks.r);
    for (const [id, act] of [['tFire', 'fire'], ['tCam', 'cam'], ['tView', 'view'], ['tPause', 'pause']]) {
      const b = document.getElementById(id);
      b?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.usedTouch = true; this.actions.add(act); });
    }
  }

  take(a) {
    if (this.actions.has(a)) { this.actions.delete(a); return true; }
    return false;
  }

  poll() {
    const k = this.keys;
    const any = (...c) => c.some((x) => k.has(x));
    let thr = (any('Space', 'ArrowUp') ? 1 : 0) - (any('ShiftLeft', 'ShiftRight', 'ArrowDown', 'ControlLeft') ? 1 : 0);
    let yaw = (any('KeyQ', 'ArrowLeft') ? 1 : 0) - (any('KeyE', 'ArrowRight') ? 1 : 0);
    let pitch = (any('KeyW') ? 1 : 0) - (any('KeyS') ? 1 : 0);
    let roll = (any('KeyD') ? 1 : 0) - (any('KeyA') ? 1 : 0);
    const L = this.sticks.l, Rr = this.sticks.r;
    thr += L.y;
    yaw -= L.x * Math.min(1.4, this.sens);
    pitch += Rr.y;
    roll += Rr.x;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const dz = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
      yaw -= dz(p.axes[0] || 0);
      thr -= dz(p.axes[1] || 0);
      roll += dz(p.axes[2] || 0);
      pitch -= dz(p.axes[3] || 0);
      const btn = (i) => !!(p.buttons[i] && p.buttons[i].pressed);
      const edge = (i, act) => { const b = btn(i); if (b && !this.padPrev[i]) this.actions.add(act); this.padPrev[i] = b; };
      edge(0, 'fire'); edge(7, 'fire'); edge(3, 'cam'); edge(2, 'view'); edge(9, 'pause');
      break;
    }
    const mdx = this.mdx, mdy = this.mdy;
    this.mdx = 0;
    this.mdy = 0;
    return {
      thr: clamp(thr, -1, 1), yaw: clamp(yaw, -1, 1),
      pitch: clamp(pitch, -1, 1) * (this.invert ? -1 : 1), roll: clamp(roll, -1, 1),
      mdx: mdx * this.sens, mdy: mdy * this.sens,
    };
  }
  clear() {
    this.actions.clear();
    this.mdx = this.mdy = 0;
  }
}
