// Лісосмуги, будинки, тюки соломи, стовпи, протитанкові надовби, старі уламки.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, range, pick, segDist, clamp } from './util.js';
import { M, makeWreckProp, makeBase } from './models.js';
import { HALF, WATER } from './terrain.js';

function canopyGeometry(seed, detail = 1) {
  const r = rng(seed);
  const parts = [];
  const blobs = [[0, 0, 0, 1], [0.45, 0.3, 0.2, 0.72], [-0.4, 0.25, -0.25, 0.7], [0.05, 0.55, -0.1, 0.6]];
  for (const [x, y, z, s] of blobs) {
    const g = new THREE.IcosahedronGeometry(s, detail);
    g.translate(x, y, z);
    parts.push(g);
  }
  let geo = mergeGeometries(parts.map((p) => { p.deleteAttribute('uv'); p.deleteAttribute('normal'); return p; }));
  geo = mergeVertices(geo, 1e-3);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * 5.1 + z * 3.3) * Math.cos(y * 4.7 - x * 2.1) * 0.12 + (r() - 0.5) * 0.08;
    p.setXYZ(i, x * (1 + n), y * (1 + n) * 0.9, z * (1 + n));
  }
  geo.computeVertexNormals();
  // Нормалі назовні від центру — м'якше світло на кроні.
  const nn = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3(p.getX(i), p.getY(i) - 0.15, p.getZ(i)).normalize();
    const o = new THREE.Vector3(nn.getX(i), nn.getY(i), nn.getZ(i)).lerp(v, 0.6).normalize();
    nn.setXYZ(i, o.x, o.y, o.z);
  }
  return geo;
}

function deadTreeGeometry() {
  const parts = [];
  const t = new THREE.CylinderGeometry(0.06, 0.16, 1, 6);
  t.translate(0, 0.5, 0);
  parts.push(t);
  const add = (h, ang, rot, len) => {
    const b = new THREE.CylinderGeometry(0.02, 0.05, len, 4);
    b.translate(0, len / 2, 0);
    b.rotateZ(ang);
    b.rotateY(rot);
    b.translate(0, h, 0);
    parts.push(b);
  };
  add(0.55, 0.7, 0, 0.35); add(0.7, -0.6, 1.8, 0.3); add(0.45, 0.8, 3.6, 0.28); add(0.82, 0.5, 4.8, 0.2);
  return mergeGeometries(parts);
}

const leafColors = ['#3e5a26', '#4a682c', '#56712f', '#435f25', '#5d7334', '#6f7330', '#7c6a2a'];

// Сітка дерев для перевірки зіткнень.
class TreeHash {
  constructor() { this.cells = new Map(); this.size = 16; }
  key(x, z) { return Math.floor(x / this.size) * 10000 + Math.floor(z / this.size); }
  add(t) {
    const k = this.key(t.x, t.z);
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = []));
    c.push(t);
  }
  query(x, z, fn) {
    const cx = Math.floor(x / this.size), cz = Math.floor(z / this.size);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = this.cells.get((cx + i) * 10000 + (cz + j));
      if (c) for (const t of c) if (fn(t)) return true;
    }
    return false;
  }
}

export function buildProps(world) {
  const T = world.terrain, q = world.q, root = world.root;
  const r = rng(T.seed + 101);
  const hash = (world.trees = new TreeHash());
  const roadOk = (x, z) => Math.abs(x - T.roadX(z)) > 11;

  // ---------- Дерева ----------
  const CH = 8, chunk = (HALF * 2) / CH;
  const buckets = Array.from({ length: CH * CH }, () => ({ live: [], dead: [] }));
  const bucket = (x, z) => buckets[clamp(Math.floor((z + HALF) / chunk), 0, CH - 1) * CH + clamp(Math.floor((x + HALF) / chunk), 0, CH - 1)];
  const density = q.trees;
  const plant = (x, z, dead, scale = 1) => {
    if (Math.abs(x) > HALF - 5 || Math.abs(z) > HALF - 5) return;
    const y = T.heightAt(x, z);
    if (y < WATER + 0.3) return;
    const h = range(r, 7, 13) * scale;
    const t = { x, z, y, h, dead, cr: h * 0.27, col: pick(r, leafColors), rot: r() * 6.28 };
    bucket(x, z)[dead ? 'dead' : 'live'].push(t);
    hash.add({ x, z, y0: y + h * (dead ? 0.1 : 0.35), y1: y + h * (dead ? 0.85 : 1.05), r: dead ? 0.5 : t.cr * 0.95 });
  };
  for (const L of T.treeLines) {
    const dx = L.bx - L.ax, dz = L.bz - L.az, len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len;
    const step = 4.2 / density;
    let gap = 0;
    for (let s = 0; s < len; s += step * range(r, 0.7, 1.3)) {
      if (gap > 0) { gap -= step; continue; }
      if (r() < 0.015) gap = range(r, 10, 40);
      const rows = L.w;
      for (let k = 0; k < rows; k++) {
        const off = (rows > 1 ? (k - 0.5) * 4.5 : 0) + range(r, -1.4, 1.4);
        const x = L.ax + (dx * s) / len + nx * off, z = L.az + (dz * s) / len + nz * off;
        if (!roadOk(x, z)) continue;
        plant(x, z, r() < L.dead);
      }
    }
  }
  // Сади та дерева в селі.
  for (const h of T.houses) {
    const n = Math.floor(range(r, 1, 5) * density);
    const ca = Math.cos(h.rot), sa = Math.sin(h.rot);
    for (let i = 0; i < n; i++) {
      const lx = range(r, -h.w / 2 - 4, h.w / 2 + 4), lz = h.d / 2 + range(r, 5, 16);
      const x = h.x + lx * ca + lz * sa, z = h.z - lx * sa + lz * ca;
      if (roadOk(x, z)) plant(x, z, h.damaged && r() < 0.3, 0.7);
    }
  }
  // Поодинокі дерева біля річки.
  for (let i = 0; i < 260 * density; i++) {
    const x = range(r, -HALF, HALF), z = T.riverZ(x) + range(r, -55, 55);
    const y = T.heightAt(x, z);
    if (y > WATER + 0.4 && y < WATER + 4 && roadOk(x, z)) plant(x, z, false, range(r, 0.6, 1));
  }

  const canopy = canopyGeometry(5);
  const canopyLo = canopyGeometry(5, 0);
  const trunk = new THREE.CylinderGeometry(0.12, 0.22, 1, 6);
  trunk.translate(0, 0.5, 0);
  const dead = deadTreeGeometry();
  const leafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0 });
  // Листяна фактура та затінення знизу крони — процедурно в шейдері.
  leafMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLP;\nvarying float vAO;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position * 1.0;\nvAO = position.y;\n#ifdef USE_INSTANCING\nvLP += instanceMatrix[3].xyz * 0.29;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vLP;
varying float vAO;
float lh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float lvn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lh(i), lh(i + vec3(1, 0, 0)), f.x), mix(lh(i + vec3(0, 1, 0)), lh(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(lh(i + vec3(0, 0, 1)), lh(i + vec3(1, 0, 1)), f.x), mix(lh(i + vec3(0, 1, 1)), lh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float ln = lvn(vLP * 6.0) * 0.55 + lvn(vLP * 15.0) * 0.45;
  float clump = smoothstep(0.25, 0.75, ln);
  diffuseColor.rgb *= mix(0.5, 1.22, clump) * mix(0.5, 1.0, smoothstep(-0.95, 0.55, vAO));`);
  };
  const barkMat = new THREE.MeshStandardMaterial({ color: '#3b3127', roughness: 1 });
  const deadMat = new THREE.MeshStandardMaterial({ color: '#4a4038', roughness: 1 });
  world.own.push(canopy, canopyLo, trunk, dead, leafMat, barkMat, deadMat);
  world.lod = [];
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s4 = new THREE.Vector3(), p4 = new THREE.Vector3(), c4 = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0), e4 = new THREE.Euler();
  buckets.forEach((b, bi) => {
    if (b.live.length) {
      // Дві версії крони: детальна поблизу, проста вдалині (перемикає World.update).
      const can = new THREE.InstancedMesh(canopy, leafMat, b.live.length);
      const lo = new THREE.InstancedMesh(canopyLo, leafMat, b.live.length);
      const tr = new THREE.InstancedMesh(trunk, barkMat, b.live.length);
      b.live.forEach((t, i) => {
        q4.setFromAxisAngle(up, t.rot);
        m4.compose(p4.set(t.x, t.y - 0.2, t.z), q4, s4.set(t.h * 0.035, t.h * 0.55, t.h * 0.035));
        tr.setMatrixAt(i, m4);
        const sq = range(r, 0.85, 1.15);
        m4.compose(p4.set(t.x, t.y + t.h * 0.62, t.z), q4, s4.set(t.cr * sq, t.cr * 1.05, t.cr / sq));
        can.setMatrixAt(i, m4);
        lo.setMatrixAt(i, m4);
        c4.set(t.col).multiplyScalar(range(r, 0.85, 1.1));
        can.setColorAt(i, c4);
        lo.setColorAt(i, c4);
      });
      for (const m of [can, lo, tr]) {
        m.castShadow = q.shadows > 0;
        m.receiveShadow = m !== tr;
        m.computeBoundingSphere();
      }
      lo.visible = false;
      root.add(can, lo, tr);
      world.lod.push({ x: -HALF + ((bi % CH) + 0.5) * chunk, z: -HALF + (Math.floor(bi / CH) + 0.5) * chunk, hi: [can, tr], lo: [lo] });
    }
    if (b.dead.length) {
      const dm = new THREE.InstancedMesh(dead, deadMat, b.dead.length);
      b.dead.forEach((t, i) => {
        e4.set(range(r, -0.12, 0.12), t.rot, range(r, -0.12, 0.12));
        q4.setFromEuler(e4);
        const hh = t.h * range(r, 0.4, 0.95);
        m4.compose(p4.set(t.x, t.y - 0.2, t.z), q4, s4.set(hh * 0.12, hh, hh * 0.12));
        dm.setMatrixAt(i, m4);
      });
      dm.castShadow = q.shadows > 0;
      dm.computeBoundingSphere();
      root.add(dm);
    }
  });

  // ---------- Будинки ----------
  world.buildings = [];
  const wallMats = makeWallMaterials();
  world.own.push(...wallMats.all);
  const roofMats = ['#7b3b2a', '#5b6670', '#4c6a4a', '#8d8a80'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0.15, side: THREE.DoubleSide }));
  const insideMat = new THREE.MeshStandardMaterial({ color: '#211d19', roughness: 1 });
  const rubbleMat = new THREE.MeshStandardMaterial({ color: '#6b6259', roughness: 1 });
  world.own.push(...roofMats, insideMat, rubbleMat);
  const statics = [];
  for (const h of T.houses) {
    const g = buildHouse(h, r, wallMats, roofMats, insideMat, rubbleMat);
    statics.push(g);
    const y = T.heightAt(h.x, h.z);
    g.position.set(h.x, y - 0.3, h.z);
    g.rotation.y = h.rot;
    root.add(g);
    world.buildings.push({ x: h.x, z: h.z, c: Math.cos(h.rot), s: Math.sin(h.rot), hw: h.w / 2 + 0.3, hd: h.d / 2 + 0.3, y0: y - 1, y1: y + (h.big ? 7.5 : 5.2) });
  }

  // ---------- Тюки соломи ----------
  const bales = [];
  for (const f of T.fields) {
    if (f.type !== 'wheat' || r() > 0.45) continue;
    const n = Math.floor(range(r, 8, 22));
    for (let i = 0; i < n; i++) {
      const u = range(r, f.u0 + 15, f.u1 - 15), v = range(r, f.v0 + 15, f.v1 - 15);
      const p = T.uv2w(u, v);
      if (Math.abs(p.x) > HALF - 10 || Math.abs(p.z) > HALF - 10) continue;
      bales.push(p);
    }
  }
  if (bales.length) {
    const bg = new THREE.CylinderGeometry(0.75, 0.75, 1.3, 14);
    bg.rotateZ(Math.PI / 2);
    const bm = new THREE.MeshStandardMaterial({ color: '#b39752', roughness: 1 });
    world.own.push(bg, bm);
    const im = new THREE.InstancedMesh(bg, bm, bales.length);
    bales.forEach((p, i) => {
      q4.setFromAxisAngle(up, r() * 6.28);
      m4.compose(p4.set(p.x, T.heightAt(p.x, p.z) + 0.65, p.z), q4, s4.set(1, 1, 1));
      im.setMatrixAt(i, m4);
    });
    im.castShadow = q.shadows > 0;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    root.add(im);
  }

  // ---------- Стовпи вздовж траси ----------
  const poles = [];
  for (let z = -HALF; z < HALF; z += 42) {
    const x = T.roadX(z) + 9;
    poles.push({ x, z, tilt: r() < 0.25 ? range(r, 0.2, 0.9) : range(r, -0.04, 0.04) });
  }
  const pg = new THREE.CylinderGeometry(0.12, 0.16, 9, 6);
  pg.translate(0, 4.5, 0);
  const cross = new THREE.BoxGeometry(1.8, 0.12, 0.12);
  cross.translate(0, 8.4, 0);
  const poleGeo = mergeGeometries([pg, cross]);
  world.own.push(poleGeo, pg, cross);
  const pim = new THREE.InstancedMesh(poleGeo, M.concrete, poles.length);
  poles.forEach((p, i) => {
    e4.set(p.tilt, r() * 0.3, 0);
    q4.setFromEuler(e4);
    m4.compose(p4.set(p.x, T.heightAt(p.x, p.z) - 0.3, p.z), q4, s4.set(1, 1, 1));
    pim.setMatrixAt(i, m4);
  });
  pim.castShadow = q.shadows > 0;
  pim.computeBoundingSphere();
  root.add(pim);

  // ---------- Протитанкові надовби ----------
  const teeth = [];
  for (let x = -HALF + 30; x < HALF - 30; x += 3.2) {
    if (Math.abs(x - T.roadX(T.friendZ - 40)) < 12 || r() < 0.12) continue;
    teeth.push({ x: x + range(r, -0.5, 0.5), z: T.friendZ - 38 + Math.sin(x * 0.01) * 6 + range(r, -0.6, 0.6) });
  }
  const tg = new THREE.ConeGeometry(0.9, 1.3, 4);
  tg.translate(0, 0.55, 0);
  world.own.push(tg);
  const tim = new THREE.InstancedMesh(tg, M.concrete, teeth.length);
  teeth.forEach((p, i) => {
    e4.set(range(r, -0.15, 0.15), r() * 6, range(r, -0.15, 0.15));
    q4.setFromEuler(e4);
    m4.compose(p4.set(p.x, T.heightAt(p.x, p.z), p.z), q4, s4.set(1, 1, 1));
    tim.setMatrixAt(i, m4);
  });
  tim.castShadow = q.shadows > 0;
  tim.receiveShadow = true;
  tim.computeBoundingSphere();
  root.add(tim);

  // ---------- Старі уламки ----------
  world.wreckFires = [];
  T.wrecks.forEach((w, i) => {
    const o = makeWreckProp(w.type, T.seed + i);
    const y = T.heightAt(w.x, w.z);
    o.group.position.set(w.x, y - 0.25, w.z);
    o.group.rotation.set(range(r, -0.08, 0.08), w.rot, range(r, -0.08, 0.08));
    root.add(o.group);
    statics.push(o.group);
    if (w.smoke) world.wreckFires.push({ x: w.x, y: y + 1.5, z: w.z });
  });

  // ---------- База ----------
  const base = makeBase();
  base.position.set(T.base.x, T.heightAt(T.base.x, T.base.z), T.base.z);
  root.add(base);
  statics.push(base);
  mergeStatic(root, statics);
}

// Зливає нерухомі меші (будинки, уламки, база) за матеріалом і ділянкою карти:
// сотні дрібних об'єктів стають кількома десятками draw call.
const _wp = new THREE.Vector3();
function mergeStatic(root, groups, cell = 200) {
  const buckets = new Map();
  for (const grp of groups) {
    grp.updateMatrixWorld(true);
    const meshes = [];
    grp.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) meshes.push(o); });
    for (const o of meshes) {
      if (o.matrixWorld.determinant() < 0 || !o.geometry.attributes.normal) continue;
      o.getWorldPosition(_wp);
      const key = `${o.material.uuid}|${Math.floor(_wp.x / cell)},${Math.floor(_wp.z / cell)}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat: o.material, cast: o.castShadow, recv: o.receiveShadow, geos: [] }));
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      const keep = ['position', 'normal', 'uv'];
      if (o.material.vertexColors) keep.push('color');
      for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.morphAttributes = {};
      g.clearGroups();
      g.applyMatrix4(o.matrixWorld);
      b.geos.push(g);
      o.removeFromParent();
    }
  }
  for (const b of buckets.values()) {
    const geo = mergeGeometries(b.geos);
    for (const g of b.geos) g.dispose();
    if (!geo) continue;
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, b.mat);
    m.castShadow = b.cast;
    m.receiveShadow = b.recv;
    root.add(m);
  }
}

function makeWallMaterials() {
  const variants = [
    { base: '#d8d2c2', trim: '#f2efe6' }, { base: '#d6c18c', trim: '#efe3c0' },
    { base: '#a8b8bd', trim: '#e9eef0' }, { base: '#9a5b42', trim: '#c9a089', brick: true },
  ];
  const r = rng(55);
  const make = (v, burnt) => {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = v.base;
    g.fillRect(0, 0, 256, 128);
    if (v.brick) {
      g.strokeStyle = 'rgba(60,30,20,0.35)';
      g.lineWidth = 1;
      for (let y = 0; y < 128; y += 6) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke();
        for (let x = (y / 6) % 2 ? 0 : 7; x < 256; x += 14) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 6); g.stroke(); }
      }
    }
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `rgba(0,0,0,${r() * 0.06})`;
      g.fillRect(r() * 256, r() * 128, 3 + r() * 6, 2 + r() * 5);
    }
    const grad = g.createLinearGradient(0, 100, 0, 128);
    grad.addColorStop(0, 'rgba(60,50,40,0)');
    grad.addColorStop(1, 'rgba(60,50,40,0.5)');
    g.fillStyle = grad;
    g.fillRect(0, 100, 256, 28);
    for (const x of [40, 160]) {
      g.fillStyle = v.trim;
      g.fillRect(x - 4, 34, 56, 52);
      g.fillStyle = '#1b2024';
      g.fillRect(x, 38, 48, 44);
      g.fillStyle = v.trim;
      g.fillRect(x + 22, 38, 4, 44);
      if (burnt) {
        const sg = g.createRadialGradient(x + 24, 30, 2, x + 24, 20, 50);
        sg.addColorStop(0, 'rgba(15,12,10,0.9)');
        sg.addColorStop(1, 'rgba(15,12,10,0)');
        g.fillStyle = sg;
        g.fillRect(x - 30, 0, 110, 80);
      }
    }
    if (burnt) {
      for (let i = 0; i < 6; i++) {
        g.fillStyle = 'rgba(30,25,22,0.85)';
        g.beginPath();
        g.arc(r() * 256, r() * 128, 2 + r() * 7, 0, 6.28);
        g.fill();
      }
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, metalness: 0 });
  };
  const clean = variants.map((v) => make(v, false));
  const burnt = variants.map((v) => make(v, true));
  return { clean, burnt, all: [...clean, ...burnt] };
}

function roofGeometry(w, d, rh) {
  const hw = w / 2, hd = d / 2;
  const v = [
    -hw, 0, hd, hw, 0, hd, hw, rh, 0, -hw, 0, hd, hw, rh, 0, -hw, rh, 0,
    hw, 0, -hd, -hw, 0, -hd, -hw, rh, 0, hw, 0, -hd, -hw, rh, 0, hw, rh, 0,
    hw, 0, hd, hw, 0, -hd, hw, rh, 0,
    -hw, 0, -hd, -hw, 0, hd, -hw, rh, 0,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

function buildHouse(h, r, wallMats, roofMats, insideMat, rubbleMat) {
  const g = new THREE.Group();
  const H = h.big ? 6.4 : range(r, 2.9, 3.4);
  const wm = (h.damaged ? wallMats.burnt : wallMats.clean)[h.wall];
  const mats = [wm, wm, h.damaged ? insideMat : wm, wm, wm, wm];
  if (h.big && h.damaged) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(h.w * 0.6, H, h.d), mats);
    a.position.set(-h.w * 0.2, H / 2, 0);
    const b = new THREE.Mesh(new THREE.BoxGeometry(h.w * 0.4, H * 0.55, h.d * 0.7), mats);
    b.position.set(h.w * 0.3, H * 0.275, -h.d * 0.15);
    g.add(a, b);
  } else {
    const m = new THREE.Mesh(new THREE.BoxGeometry(h.w, H, h.d), mats);
    m.position.y = H / 2;
    g.add(m);
  }
  if (!h.big) {
    const rh = range(r, 1.8, 2.6);
    const roof = new THREE.Mesh(roofGeometry(h.w + 0.7, h.d + 0.9, rh), roofMats[h.roof]);
    roof.position.y = H;
    if (h.damaged) {
      if (r() < 0.5) roof.visible = false;
      else { roof.scale.set(range(r, 0.45, 0.7), 1, 1); roof.position.x = (r() < 0.5 ? -1 : 1) * h.w * 0.18; roof.rotation.z = range(r, -0.12, 0.12); }
    }
    g.add(roof);
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.6, 0.5), wm);
    ch.position.set(h.w * 0.25, H + rh * 0.7, -h.d * 0.12);
    g.add(ch);
  }
  if (h.damaged) {
    for (let i = 0; i < 7; i++) {
      const s = range(r, 0.4, 1.3);
      const m = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.6, s * 0.8), r() < 0.5 ? rubbleMat : wm);
      const side = r() < 0.5 ? -1 : 1;
      m.position.set(range(r, -h.w / 2, h.w / 2), s * 0.3, side * (h.d / 2 + range(r, 0.3, 1.8)));
      m.rotation.set(r() * 3, r() * 3, r() * 3);
      g.add(m);
    }
  }
  g.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return g;
}
