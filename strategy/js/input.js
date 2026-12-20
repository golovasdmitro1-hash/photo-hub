// Дотики й миша: перетягування, щипок для масштабу, інерція, торкання.
export class Input {
  constructor(el, r, h) {
    this.el = el; this.r = r; this.h = h;
    this.pts = new Map();
    this.drag = false;
    this.pinch = null;
    this.vel = [0, 0];
    this.last = null;
    this.keys = new Set();
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e, true));
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const k = Math.exp(-e.deltaY * (e.deltaMode ? 0.1 : 0.0018));
      this.r.setZoom(this.r.cam.z * k, e.clientX, e.clientY);
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      this.h.key?.(e);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  down(e) {
    this.el.setPointerCapture?.(e.pointerId);
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), type: e.pointerType, btn: e.button });
    this.vel = [0, 0];
    if (this.pts.size === 2) {
      const [a, b] = [...this.pts.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: this.r.cam.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      this.drag = true;
    }
    this.last = { x: e.clientX, y: e.clientY, t: performance.now() };
  }

  move(e) {
    const p = this.pts.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse') this.h.hover?.(e.clientX, e.clientY);
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    const cam = this.r.cam;
    if (this.pts.size >= 2 && this.pinch) {
      const [a, b] = [...this.pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      this.r.setZoom(this.pinch.z * (d / this.pinch.d), mx, my);
      cam.x -= (mx - this.pinch.mx) / cam.z;
      cam.y -= (my - this.pinch.my) / cam.z;
      this.pinch.mx = mx; this.pinch.my = my;
      this.r.clampCam();
      return;
    }
    if (!this.drag && Math.hypot(p.x - p.sx, p.y - p.sy) > (p.type === 'mouse' ? 4 : 9)) this.drag = true;
    if (this.drag) {
      cam.x -= dx / cam.z;
      cam.y -= dy / cam.z;
      this.r.clampCam();
      const now = performance.now();
      const dt = Math.max(1, now - this.last.t) / 1000;
      this.vel = [(-(e.clientX - this.last.x) / cam.z) / dt, (-(e.clientY - this.last.y) / cam.z) / dt];
      this.last = { x: e.clientX, y: e.clientY, t: now };
    }
    if (p.type === 'mouse') this.h.hover?.(e.clientX, e.clientY);
  }

  up(e, cancel) {
    const p = this.pts.get(e.pointerId);
    if (!p) return;
    this.pts.delete(e.pointerId);
    if (this.pts.size < 2) this.pinch = null;
    const tap = !this.drag && !cancel && performance.now() - p.t < 600 && (p.type !== 'mouse' || p.btn === 0);
    if (performance.now() - this.last.t > 80) this.vel = [0, 0];
    if (this.pts.size === 0) {
      if (tap) this.h.tap?.(e.clientX, e.clientY, p.type);
      this.drag = false;
    } else if (this.pts.size === 1) {
      const q = [...this.pts.values()][0];
      q.sx = q.x; q.sy = q.y;
    }
  }

  update(dt) {
    const cam = this.r.cam;
    if (!this.pts.size && (this.vel[0] || this.vel[1])) {
      cam.x += this.vel[0] * dt;
      cam.y += this.vel[1] * dt;
      const k = Math.exp(-dt * 5);
      this.vel[0] *= k; this.vel[1] *= k;
      if (Math.hypot(this.vel[0], this.vel[1]) < 2) this.vel = [0, 0];
      this.r.clampCam();
    }
    const sp = 260 / cam.z;
    let kx = 0, ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    if (kx || ky) { cam.x += kx * sp * dt; cam.y += ky * sp * dt; this.r.clampCam(); }
  }
}
