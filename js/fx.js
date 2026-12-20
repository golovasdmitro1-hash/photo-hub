// Частинки, вибухи, вогонь, трасери, уламки, вирви та спалахи світла.
import * as THREE from 'three';
import { rng, range } from './util.js';
import { WATER } from './terrain.js';

const R = rng(4242);
const rr = (a, b) => a + (b - a) * R();

function spriteTexture(kind) {
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  if (kind === 'smoke') {
    for (let i = 0; i < 16; i++) {
      const a = R() * 6.28, d = R() * 26;
      const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 22 + R() * 22;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const v = 200 + Math.floor(R() * 55);
      gr.addColorStop(0, `rgba(${v},${v},${v},0.32)`);
      gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, S, S);
    }
    const im = g.getImageData(0, 0, S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 64, y - 64) / 64;
      const i = (y * S + x) * 4;
      im.data[i + 3] = Math.min(255, im.data[i + 3] * 1.6) * Math.max(0, 1 - d * d);
    }
    g.putImageData(im, 0, 0);
  } else {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    if (kind === 'fire') {
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.25, 'rgba(255,255,255,0.8)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.25)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.15, 'rgba(255,255,255,0.9)');
      gr.addColorStop(0.4, 'rgba(255,255,255,0.15)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const pVert = /* glsl */ `
attribute vec3 aColor; attribute float aAlpha; attribute float aSize; attribute float aRot;
uniform float uScale; uniform float uMaxSize;
varying vec3 vColor; varying float vAlpha; varying float vRot; varying float vDepth;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = -mv.z;
  // Зсуваємо спрайт уздовж променя до камери: менше різких зрізів об землю.
  float bias = min(aSize * 0.45, max(d, 0.05) * 0.5);
  gl_Position = projectionMatrix * vec4(mv.xyz * ((max(d, 0.05) - bias) / max(d, 0.05)), 1.0);
  float s = aSize * uScale / max(d, 0.05);
  vAlpha = aAlpha * smoothstep(0.4, 2.5, d);
  if (s > uMaxSize) { vAlpha *= uMaxSize / s; s = uMaxSize; }
  gl_PointSize = s;
  vColor = aColor; vRot = aRot; vDepth = d;
}`;
const pFrag = /* glsl */ `
uniform sampler2D uTex; uniform vec3 uFogColor; uniform float uFogDensity;
varying vec3 vColor; varying float vAlpha; varying float vRot; varying float vDepth;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
  vec4 t = texture2D(uTex, p);
  float a = t.a * vAlpha;
  if (a < 0.004) discard;
  float f = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
#ifdef ADDITIVE
  gl_FragColor = vec4(vColor * t.rgb * (1.0 - f), a);
#else
  gl_FragColor = vec4(mix(vColor * t.rgb, uFogColor, f), a);
#endif
}`;

class Particles {
  constructor(max, tex, additive, shared) {
    this.max = max;
    const n = max;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.alpha = new Float32Array(n);
    this.size = new Float32Array(n);
    this.rot = new Float32Array(n);
    this.d = new Float32Array(n * 20);
    const geo = new THREE.BufferGeometry();
    const attr = (a, s) => { const b = new THREE.BufferAttribute(a, s); b.setUsage(THREE.DynamicDrawUsage); return b; };
    geo.setAttribute('position', attr(this.pos, 3));
    geo.setAttribute('aColor', attr(this.col, 3));
    geo.setAttribute('aAlpha', attr(this.alpha, 1));
    geo.setAttribute('aSize', attr(this.size, 1));
    geo.setAttribute('aRot', attr(this.rot, 1));
    geo.setDrawRange(0, 0);
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex }, ...shared },
      vertexShader: pVert, fragmentShader: pFrag,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      defines: additive ? { ADDITIVE: 1 } : {},
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    this.cursor = 0;
    this.hi = 0;
  }
  // o: x y z vx vy vz life s0 s1 c0 c1 a drag grav buoy wind rotS fadeIn fadePow
  emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, drag = 0, grav = 0, buoy = 0, wind = 0, fp = 1.3) {
    const i = this.cursor;
    this.cursor = (i + 1) % this.max;
    if (i + 1 > this.hi) this.hi = i + 1;
    const d = this.d, o = i * 20;
    d[o] = vx; d[o + 1] = vy; d[o + 2] = vz;
    d[o + 3] = life; d[o + 4] = life;
    d[o + 5] = s0; d[o + 6] = s1;
    d[o + 7] = c0[0]; d[o + 8] = c0[1]; d[o + 9] = c0[2];
    d[o + 10] = c1[0]; d[o + 11] = c1[1]; d[o + 12] = c1[2];
    d[o + 13] = a; d[o + 14] = drag; d[o + 15] = buoy - grav; d[o + 16] = wind;
    d[o + 17] = (R() - 0.5) * 1.6; d[o + 18] = fp;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.rot[i] = R() * 6.28;
  }
  update(dt, wx, wz) {
    const d = this.d, P = this.pos, C = this.col;
    for (let i = 0; i < this.hi; i++) {
      const o = i * 20;
      if (d[o + 3] <= 0) { this.alpha[i] = 0; this.size[i] = 0; continue; }
      d[o + 3] -= dt;
      const t = 1 - Math.max(d[o + 3], 0) / d[o + 4];
      const f = Math.exp(-d[o + 14] * dt);
      d[o] = (d[o] + wx * d[o + 16] * dt) * f;
      d[o + 1] = (d[o + 1] + d[o + 15] * dt) * f;
      d[o + 2] = (d[o + 2] + wz * d[o + 16] * dt) * f;
      P[i * 3] += d[o] * dt; P[i * 3 + 1] += d[o + 1] * dt; P[i * 3 + 2] += d[o + 2] * dt;
      const e = 1 - (1 - t) * (1 - t);
      this.size[i] = d[o + 5] + (d[o + 6] - d[o + 5]) * e;
      const tc = Math.sqrt(t);
      C[i * 3] = d[o + 7] + (d[o + 10] - d[o + 7]) * tc;
      C[i * 3 + 1] = d[o + 8] + (d[o + 11] - d[o + 8]) * tc;
      C[i * 3 + 2] = d[o + 9] + (d[o + 12] - d[o + 9]) * tc;
      this.alpha[i] = d[o + 13] * Math.min(1, t * 12) * Math.pow(1 - t, d[o + 18]);
      this.rot[i] += d[o + 17] * dt;
    }
    while (this.hi > 0 && d[(this.hi - 1) * 20 + 3] <= 0 && this.cursor !== this.hi) this.hi--;
    this.geo.setDrawRange(0, this.hi);
    const a = this.geo.attributes;
    a.position.needsUpdate = a.aColor.needsUpdate = a.aAlpha.needsUpdate = a.aSize.needsUpdate = a.aRot.needsUpdate = true;
  }
  clear() { this.d.fill(0); this.hi = 0; this.cursor = 0; this.geo.setDrawRange(0, 0); }
}

const lin = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
const FIRE0 = [4.4, 2.1, 0.62], FIRE1 = [1.7, 0.42, 0.05], FIREB = [3.5, 1.4, 0.3];
const SMOKE0 = lin('#1a1816'), SMOKE1 = lin('#5d5852');
const DIRT0 = lin('#4a3a28'), DIRT1 = lin('#7a6a55');
const DUST0 = lin('#8a7b63'), DUST1 = lin('#a99c86');
const WATER0 = lin('#dfe6e6'), WATER1 = lin('#9aa7a8');

export class FX {
  constructor(scene, q) {
    this.scene = scene;
    this.q = q;
    this.k = q.particles;
    this.shared = {
      uScale: { value: 500 }, uMaxSize: { value: 512 },
      uFogColor: { value: new THREE.Color('#aaaaaa') }, uFogDensity: { value: 0.001 },
    };
    this.smokeTex = spriteTexture('smoke');
    this.fireTex = spriteTexture('fire');
    this.smoke = new Particles(Math.floor(5200 * this.k), this.smokeTex, false, this.shared);
    this.fire = new Particles(Math.floor(4200 * this.k), this.fireTex, true, this.shared);
    scene.add(this.smoke.points, this.fire.points);
    this.ground = () => 0;
    this.emitters = [];
    this.wind = new THREE.Vector3();
    this.onShake = null;

    // Спалахи світла.
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight('#ffb070', 0, 80, 2);
      l.userData.t = 0;
      scene.add(l);
      this.lights.push(l);
    }
    this.li = 0;

    // Трасери.
    this.TMAX = 160;
    const tg = new THREE.BoxGeometry(0.1, 0.1, 1);
    this.tracerMesh = new THREE.InstancedMesh(tg, new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 3.6, 1.2) }), this.TMAX);
    this.tracerMesh.frustumCulled = false;
    this.tracers = Array.from({ length: this.TMAX }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0 }));
    this.ti = 0;
    this.onTracer = null;
    scene.add(this.tracerMesh);

    // Уламки.
    this.DMAX = 220;
    this.debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.9, metalness: 0.3 }), this.DMAX);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.castShadow = false;
    this.debris = Array.from({ length: this.DMAX }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 1, trail: 0, ta: 0 }));
    this.di = 0;
    scene.add(this.debrisMesh);

    // Вирви-декалі.
    this.decalMat = new THREE.MeshStandardMaterial({
      map: craterTexture(), transparent: true, depthWrite: false, roughness: 1,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    this.decals = [];
    for (let i = 0; i < 40; i++) {
      const g = new THREE.PlaneGeometry(1, 1, 6, 6);
      g.rotateX(-Math.PI / 2);
      g.userData.base = g.attributes.position.array.slice();
      const m = new THREE.Mesh(g, this.decalMat);
      m.visible = false;
      m.receiveShadow = true;
      m.frustumCulled = false;
      scene.add(m);
      this.decals.push(m);
    }
    this.dci = 0;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this._z = new THREE.Vector3(0, 0, 1);
    this._v = new THREE.Vector3();
  }

  setView(renderer, camera) {
    const v = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.shared.uScale.value = v.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const gl = renderer.getContext();
    const r = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
    this.shared.uMaxSize.value = Math.min(r ? r[1] : 256, 1024);
  }
  setFog(color, density) {
    this.shared.uFogColor.value.copy(color);
    this.shared.uFogDensity.value = density;
  }

  flash(p, intensity, dist = 60, color = '#ffb070', dur = 0.25) {
    const l = this.lights[this.li];
    this.li = (this.li + 1) % this.lights.length;
    l.position.copy(p);
    l.color.set(color);
    l.intensity = intensity;
    l.distance = dist;
    l.userData.t = dur;
    l.userData.i0 = intensity;
    l.userData.d0 = dur;
  }

  // Великий вибух. s — масштаб (1 = скид, 2 = FPV/техніка, 3 = склад).
  explosion(p, s = 1, opts = {}) {
    const k = this.k, F = this.fire, S = this.smoke;
    const gy = this.ground(p.x, p.z);
    const onGround = opts.air ? false : p.y - gy < 3;
    const water = onGround && gy < WATER + 0.1;
    this.flash(p, 1900 * s, 55 + 25 * s, '#ff9a4d', 0.2 + 0.05 * s);
    F.emit(p.x, p.y + 0.5, p.z, 0, 0, 0, 0.1, 3.5 * s, 8 * s, [6, 3.4, 1.3], [2.4, 0.8, 0.15], 1, 0, 0, 0, 0, 1);
    const nf = Math.ceil(16 * s * k);
    for (let i = 0; i < nf; i++) {
      const a = R() * 6.28, e = rr(-0.2, 1.2), sp = rr(4, 13) * Math.sqrt(s);
      F.emit(p.x + rr(-0.5, 0.5) * s, p.y + rr(0, 1) * s, p.z + rr(-0.5, 0.5) * s,
        Math.cos(a) * Math.cos(e) * sp, Math.abs(Math.sin(e)) * sp + 2, Math.sin(a) * Math.cos(e) * sp,
        rr(0.35, 0.8) * (0.8 + 0.2 * s), 2.2 * s, rr(5, 8) * s, FIRE0, FIRE1, 1, 3.5, 0, 3, 0, 2);
    }
    const ns = Math.ceil(26 * s * k);
    for (let i = 0; i < ns; i++) {
      const a = R() * 6.28, sp = rr(1, 7) * Math.sqrt(s);
      S.emit(p.x + rr(-1, 1) * s, p.y + rr(0, 2) * s, p.z + rr(-1, 1) * s,
        Math.cos(a) * sp, rr(2, 7) * Math.sqrt(s), Math.sin(a) * sp,
        rr(3, 7) * Math.sqrt(s), rr(2, 4) * s, rr(9, 16) * s, SMOKE0, SMOKE1, rr(0.55, 0.85), 0.9, 0, 0.9, 0.5, 1.2);
    }
    const nk = Math.ceil(28 * s * k);
    for (let i = 0; i < nk; i++) {
      const a = R() * 6.28, e = rr(0.2, 1.4), sp = rr(14, 38);
      F.emit(p.x, p.y + 0.5, p.z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp, Math.sin(a) * Math.cos(e) * sp,
        rr(0.5, 1.3), 0.35, 0.1, [10, 5, 1.5], [3, 0.6, 0.05], 1, 0.6, 9.8, 0, 0, 0.6);
    }
    if (onGround) {
      const c0 = water ? WATER0 : DIRT0, c1 = water ? WATER1 : DIRT1;
      const nd = Math.ceil((water ? 30 : 22) * s * k);
      for (let i = 0; i < nd; i++) {
        const a = R() * 6.28, out = rr(1, 6), up = rr(9, 22) * Math.sqrt(s);
        S.emit(p.x + rr(-0.5, 0.5), gy + 0.3, p.z + rr(-0.5, 0.5), Math.cos(a) * out, up, Math.sin(a) * out,
          rr(1.1, 2.2), rr(0.8, 1.5) * s, rr(2.5, 4) * s, c0, c1, 0.9, 0.6, 12, 0, 0, 1.1);
      }
      const nr = Math.ceil(14 * k * s);
      for (let i = 0; i < nr; i++) {
        const a = (i / nr) * 6.28, sp = rr(8, 14) * Math.sqrt(s);
        S.emit(p.x, gy + 0.6, p.z, Math.cos(a) * sp, 0.6, Math.sin(a) * sp, rr(1.4, 2.4), 1.5 * s, 6 * s, DUST0, DUST1, 0.45, 1.8, 0, 0.3, 0.6, 1.4);
      }
      if (!water) this.crater(p.x, p.z, 1.4 + s * 1.5);
    }
    const nb = Math.ceil((opts.debris ?? 6) * s);
    for (let i = 0; i < nb; i++) this.addDebris(p, s, i < (opts.burning ?? 0));
    if (this.onShake) this.onShake(p, s);
  }

  muzzle(p, dir, s = 1) {
    const F = this.fire, S = this.smoke;
    this.flash(p, 900 * s, 25 * s, '#ffc47a', 0.08);
    for (let i = 0; i < 6 * s; i++) {
      const sp = rr(6, 18) * s;
      F.emit(p.x, p.y, p.z, dir.x * sp + rr(-2, 2), dir.y * sp + rr(-2, 2), dir.z * sp + rr(-2, 2), rr(0.06, 0.15), 0.8 * s, 2.2 * s, [12, 8, 3], [5, 1.5, 0.2], 1, 4);
    }
    for (let i = 0; i < 6 * s * this.k; i++) {
      const sp = rr(2, 8) * s;
      S.emit(p.x, p.y, p.z, dir.x * sp + rr(-1, 1), dir.y * sp + rr(0, 1.5), dir.z * sp + rr(-1, 1), rr(1.5, 3.5), 0.8 * s, 4 * s, lin('#8b847a'), lin('#b5aea4'), 0.5, 1.2, 0, 0.4, 0.6);
    }
  }

  puff(p, s = 1, col = DUST0, col1 = DUST1) {
    for (let i = 0; i < 4; i++)
      this.smoke.emit(p.x, p.y + 0.2, p.z, rr(-1, 1), rr(0.5, 2), rr(-1, 1), rr(0.6, 1.2), 0.3 * s, 1.4 * s, col, col1, 0.6, 1.5);
  }

  splash(p) {
    for (let i = 0; i < 10; i++)
      this.smoke.emit(p.x, p.y, p.z, rr(-2, 2), rr(4, 9), rr(-2, 2), rr(0.6, 1.1), 0.4, 1.2, WATER0, WATER1, 0.8, 0.5, 12);
  }

  addFire(x, y, z, size = 1, opts = {}) {
    const e = { x, y, z, size, fire: opts.fire !== false, smoke: opts.smoke !== false, af: R(), as: R(), t: 0, life: opts.life ?? Infinity, smokeK: opts.smokeK ?? 1, alive: true, spread: opts.spread ?? 1 };
    this.emitters.push(e);
    if (this.emitters.length > 40) this.emitters.shift();
    return e;
  }

  addDebris(p, s, burning) {
    const d = this.debris[this.di];
    this.di = (this.di + 1) % this.DMAX;
    const a = R() * 6.28, sp = rr(6, 20) * Math.sqrt(s);
    d.p.copy(p);
    d.p.y += 0.5;
    d.v.set(Math.cos(a) * sp * 0.6, rr(8, 22) * Math.sqrt(s), Math.sin(a) * sp * 0.6);
    d.r.set(R() * 6, R() * 6, R() * 6);
    d.w.set(rr(-12, 12), rr(-12, 12), rr(-12, 12));
    d.s = rr(0.12, 0.55) * Math.min(s, 2);
    d.life = rr(4, 7);
    d.trail = burning ? rr(1.5, 3) : 0;
    d.ta = 0;
  }

  tracer(p, v, life = 2.2) {
    const t = this.tracers[this.ti];
    this.ti = (this.ti + 1) % this.TMAX;
    t.on = true;
    t.p.copy(p);
    t.v.copy(v);
    t.life = life;
    return t;
  }

  crater(x, z, rad) {
    const m = this.decals[this.dci];
    this.dci = (this.dci + 1) % this.decals.length;
    const g = m.geometry, base = g.userData.base, pa = g.attributes.position;
    const size = rad * 2.6, rot = R() * 6.28, c = Math.cos(rot), s = Math.sin(rot);
    for (let i = 0; i < pa.count; i++) {
      const lx = base[i * 3] * size, lz = base[i * 3 + 2] * size;
      const wx = x + lx * c - lz * s, wz = z + lx * s + lz * c;
      pa.setXYZ(i, wx, this.ground(wx, wz) + 0.06, wz);
    }
    pa.needsUpdate = true;
    g.computeVertexNormals();
    m.visible = true;
  }

  update(dt, camPos) {
    const wx = this.wind.x, wz = this.wind.z, F = this.fire, S = this.smoke, k = this.k;
    // Джерела вогню й диму.
    for (const e of this.emitters) {
      if (!e.alive) continue;
      e.t += dt;
      let inten = 1;
      if (e.t > e.life) inten = Math.max(0, 1 - (e.t - e.life) / 8);
      if (inten <= 0) { e.alive = false; continue; }
      const far = camPos ? Math.hypot(camPos.x - e.x, camPos.z - e.z) : 0;
      const lod = far > 900 ? 0.35 : far > 500 ? 0.6 : 1;
      if (e.fire) {
        e.af += dt * 24 * e.size * k * inten * lod;
        while (e.af > 1) {
          e.af -= 1;
          const sp = e.spread * e.size;
          F.emit(e.x + rr(-1.2, 1.2) * sp, e.y + rr(-0.3, 0.5), e.z + rr(-1.2, 1.2) * sp, rr(-0.4, 0.4), rr(2, 4.5) * Math.sqrt(e.size), rr(-0.4, 0.4),
            rr(0.45, 0.95), rr(1.4, 2.4) * e.size, 0.3 * e.size, FIRE0, FIREB, 0.85, 0.4, 0, 1.5, 0.4, 1.5);
        }
      }
      if (e.smoke) {
        e.as += dt * 5.5 * Math.sqrt(e.size) * e.smokeK * k * inten * lod;
        while (e.as > 1) {
          e.as -= 1;
          S.emit(e.x + rr(-1, 1) * e.size, e.y + 1.2 * e.size, e.z + rr(-1, 1) * e.size, rr(-0.5, 0.5), rr(3, 5.5) * Math.sqrt(e.size), rr(-0.5, 0.5),
            rr(7, 11), rr(1.6, 2.6) * e.size, rr(12, 20) * e.size, SMOKE0, SMOKE1, rr(0.45, 0.7), 0.15, 0, 0.25, 0.9, 1.3);
        }
      }
    }
    this.emitters = this.emitters.filter((e) => e.alive);

    F.update(dt, wx, wz);
    S.update(dt, wx, wz);

    for (const l of this.lights) {
      if (l.userData.t > 0) {
        l.userData.t -= dt;
        const t = Math.max(0, l.userData.t / l.userData.d0);
        l.intensity = l.userData.i0 * t * t;
      } else l.intensity = 0;
    }

    // Трасери.
    const m = this._m, q = this._q, sc = this._s, v = this._v;
    for (let i = 0; i < this.TMAX; i++) {
      const t = this.tracers[i];
      if (!t.on) { m.makeScale(0, 0, 0); this.tracerMesh.setMatrixAt(i, m); continue; }
      t.life -= dt;
      const x0 = t.p.x, y0 = t.p.y, z0 = t.p.z;
      t.v.y -= 9.8 * dt * 0.3;
      t.p.addScaledVector(t.v, dt);
      let dead = t.life <= 0;
      if (!dead && this.onTracer && this.onTracer(x0, y0, z0, t.p.x, t.p.y, t.p.z)) dead = true;
      const gy = this.ground(t.p.x, t.p.z);
      if (!dead && t.p.y < gy) { dead = true; this.puff({ x: t.p.x, y: gy, z: t.p.z }, 0.6); }
      if (dead) { t.on = false; m.makeScale(0, 0, 0); this.tracerMesh.setMatrixAt(i, m); continue; }
      v.copy(t.v).normalize();
      q.setFromUnitVectors(this._z, v);
      m.compose(t.p, q, sc.set(1, 1, 7));
      this.tracerMesh.setMatrixAt(i, m);
    }
    this.tracerMesh.instanceMatrix.needsUpdate = true;

    // Уламки.
    for (let i = 0; i < this.DMAX; i++) {
      const d = this.debris[i];
      if (d.life <= 0) { m.makeScale(0, 0, 0); this.debrisMesh.setMatrixAt(i, m); continue; }
      d.life -= dt;
      d.v.y -= 9.8 * dt;
      d.p.addScaledVector(d.v, dt);
      const gy = this.ground(d.p.x, d.p.z);
      if (d.p.y < gy + d.s * 0.5) {
        d.p.y = gy + d.s * 0.5;
        if (d.v.y < -2) this.puff(d.p, d.s * 2);
        d.v.y *= -0.25; d.v.x *= 0.5; d.v.z *= 0.5;
        d.w.multiplyScalar(0.5);
        d.trail = Math.min(d.trail, 0.3);
      } else {
        d.r.x += d.w.x * dt; d.r.y += d.w.y * dt; d.r.z += d.w.z * dt;
      }
      if (d.trail > 0) {
        d.trail -= dt;
        d.ta += dt;
        while (d.ta > 0.035) {
          d.ta -= 0.035;
          F.emit(d.p.x, d.p.y, d.p.z, 0, 0.5, 0, 0.35, 0.9, 0.3, FIRE0, FIRE1, 0.9, 1);
          S.emit(d.p.x, d.p.y, d.p.z, 0, 0.8, 0, rr(1.5, 2.5), 0.6, 2.2, SMOKE0, SMOKE1, 0.5, 0.5, 0, 0.3, 0.3);
        }
      }
      const sc2 = d.s * Math.min(1, d.life);
      q.setFromEuler(d.r);
      m.compose(d.p, q, sc.set(sc2, sc2 * 0.6, sc2 * 1.3));
      this.debrisMesh.setMatrixAt(i, m);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.fire.clear();
    this.smoke.clear();
    this.emitters = [];
    for (const t of this.tracers) t.on = false;
    for (const d of this.debris) d.life = 0;
    for (const d of this.decals) d.visible = false;
    for (const l of this.lights) { l.intensity = 0; l.userData.t = 0; }
  }
}

function craterTexture() {
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(22,18,15,0.97)');
  gr.addColorStop(0.25, 'rgba(36,30,24,0.95)');
  gr.addColorStop(0.42, 'rgba(92,76,58,0.85)');
  gr.addColorStop(0.62, 'rgba(60,50,40,0.5)');
  gr.addColorStop(1, 'rgba(40,34,28,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(20,16,12,0.35)';
  for (let i = 0; i < 26; i++) {
    const a = R() * 6.28, l = rr(30, 62);
    g.lineWidth = rr(1, 3);
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 18, 64 + Math.sin(a) * 18);
    g.lineTo(64 + Math.cos(a) * l, 64 + Math.sin(a) * l);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
