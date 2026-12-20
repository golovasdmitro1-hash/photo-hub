// 3D-моделі техніки й дронів, зібрані з примітивів, та спільні матеріали.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './util.js';

export const M = {};

function std(color, rough, metal, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
}

function camoTexture() {
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const r = rng(321);
  g.fillStyle = '#4f5636';
  g.fillRect(0, 0, S, S);
  const cols = ['#3b4129', '#6a6946', '#2f3323', '#5a5f3c'];
  for (let i = 0; i < 70; i++) {
    g.fillStyle = cols[i % cols.length];
    const x = r() * S, y = r() * S;
    g.beginPath();
    for (let a = 0; a < 6.28; a += 0.5) {
      const rad = 10 + r() * 22;
      const px = x + Math.cos(a) * rad * 1.6, py = y + Math.sin(a) * rad;
      a === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
    // Дублюємо біля країв, щоб текстура тайлилась.
  }
  for (let i = 0; i < 3000; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,230'},0.06)`;
    g.fillRect(r() * S, r() * S, 2, 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function netTexture() {
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const r = rng(77);
  const cols = ['#4b5330', '#5e5a3a', '#3d4428', '#6d6644', '#4a4a30'];
  for (let i = 0; i < 900; i++) {
    g.fillStyle = cols[i % cols.length];
    g.save();
    g.translate(r() * S, r() * S);
    g.rotate(r() * 6.28);
    g.fillRect(-7, -3, 14, 6);
    g.restore();
  }
  g.strokeStyle = '#2a2a1e';
  g.lineWidth = 1.2;
  for (let i = 0; i < S; i += 16) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.moveTo(0, i); g.lineTo(S, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function initMaterials() {
  if (M.ready) return;
  const camo = camoTexture();
  M.camo = std('#ffffff', 0.8, 0.22, { map: camo });
  M.camoDark = std('#a0a094', 0.85, 0.2, { map: camo });
  M.metal = std('#2f312c', 0.5, 0.65);
  M.rubber = std('#191918', 0.95, 0);
  M.tarp = std('#5c5e41', 1, 0);
  M.glass = std('#1d262b', 0.12, 0.85);
  M.burnt = std('#1e1b18', 1, 0.12);
  M.burnt2 = std('#33291f', 0.95, 0.25);
  M.crate = std('#5d5436', 0.92, 0.02);
  M.crate2 = std('#4c5130', 0.9, 0.05);
  M.shell = std('#8a7238', 0.35, 0.85);
  M.concrete = std('#8f8d86', 0.95, 0);
  M.carbon = std('#222426', 0.42, 0.35);
  M.plastic = std('#3b3f42', 0.6, 0.1);
  M.battery = std('#b8972a', 0.5, 0.2);
  M.bomb = std('#55613d', 0.55, 0.35);
  M.sand = std('#9a8a62', 1, 0);
  M.pickup = std('#6f6f5e', 0.6, 0.4);
  M.prop = new THREE.MeshBasicMaterial({ color: '#0d0d0d', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  M.red = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 0.4, 0.25) });
  M.green = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 7, 0.5) });
  M.blue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.6, 9) });
  M.net = std('#ffffff', 1, 0, { map: netTexture(), alphaTest: 0.5, side: THREE.DoubleSide, transparent: false });
  M.ready = true;
}

// ---------- Помічники ----------
function box(w, h, d, mat, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
function cyl(rt, rb, h, seg, mat, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
function wheel(r, w, x, y, z, parent) {
  const m = cyl(r, r, w, 14, M.rubber, x, y, z, parent);
  m.rotation.z = Math.PI / 2;
  const hub = cyl(r * 0.5, r * 0.5, w + 0.04, 8, M.metal, x, y, z, parent);
  hub.rotation.z = Math.PI / 2;
  return m;
}
function finish(o) {
  o.group.traverse((c) => {
    if (c.isMesh && c.material !== M.prop && !c.material.isMeshBasicMaterial) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return compact(o);
}

// Зливає сусідні нерухомі деталі з однаковим матеріалом в один меш.
// Об'єкти, на які посилається модель (башта, ствол, гвинти, скиди), лишаються окремими.
function compact(o) {
  const keep = new Set();
  for (const v of Object.values(o)) {
    if (v && v.isObject3D) keep.add(v);
    else if (Array.isArray(v)) for (const x of v) if (x && x.isObject3D) keep.add(x);
  }
  const nodes = [];
  o.group.traverse((n) => nodes.push(n));
  for (const n of nodes) {
    const by = new Map();
    for (const c of n.children) {
      if (!c.isMesh || c.isInstancedMesh || c.children.length || keep.has(c) || Array.isArray(c.material) || !c.visible) continue;
      c.updateMatrix();
      if (c.matrix.determinant() < 0) continue;
      if (!by.has(c.material)) by.set(c.material, []);
      by.get(c.material).push(c);
    }
    for (const [mat, list] of by) {
      if (list.length < 2) continue;
      const geos = list.map((c) => {
        const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
        for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        g.clearGroups();
        g.morphAttributes = {};
        g.applyMatrix4(c.matrix);
        return g;
      });
      const merged = mergeGeometries(geos);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = list[0].castShadow;
      m.receiveShadow = list[0].receiveShadow;
      for (const c of list) { n.remove(c); c.geometry.dispose(); }
      n.add(m);
    }
  }
  return o;
}

// ---------- Техніка (перед машини — напрям −Z) ----------
export function makeTank() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    box(0.8, 0.95, 6.9, M.rubber, s * 1.72, 0.55, 0, g);
    for (let i = 0; i < 6; i++) wheel(0.42, 0.34, s * 1.8, 0.47, -2.55 + i * 1.02, g);
    box(0.92, 0.08, 7.0, M.camoDark, s * 1.72, 1.07, 0, g);
  }
  box(3.0, 0.9, 6.3, M.camo, 0, 0.98, 0.1, g);
  const gl = box(3.0, 0.5, 1.6, M.camo, 0, 1.18, -3.0, g);
  gl.rotation.x = 0.45;
  box(3.1, 0.34, 2.0, M.camoDark, 0, 1.6, 2.2, g);
  for (const s of [-1, 1]) {
    const d = cyl(0.3, 0.3, 1.0, 10, M.metal, s * 0.8, 1.55, 3.45, g);
    d.rotation.z = Math.PI / 2;
  }
  const turret = new THREE.Group();
  turret.position.set(0, 1.62, 0.3);
  g.add(turret);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.camo);
  dome.scale.set(1, 0.5, 1.15);
  turret.add(dome);
  for (let i = -2; i <= 2; i++) {
    const e = box(0.42, 0.22, 0.5, M.camoDark, i * 0.45, 0.3, -1.3 + Math.abs(i) * 0.12, turret);
    e.rotation.x = 0.35;
  }
  cyl(0.36, 0.36, 0.14, 12, M.camoDark, 0.55, 0.74, 0.35, turret);
  box(0.08, 0.08, 1.0, M.metal, 0.55, 0.95, -0.1, turret);
  box(0.9, 0.5, 0.7, M.camoDark, 0, 0.35, 1.55, turret);
  const barrel = new THREE.Group();
  barrel.position.set(0, 0.36, -1.4);
  turret.add(barrel);
  const b = cyl(0.13, 0.1, 5.4, 10, M.metal, 0, 0, -2.7, barrel);
  b.rotation.x = Math.PI / 2;
  const sl = cyl(0.18, 0.18, 1.3, 10, M.camoDark, 0, 0, -1.6, barrel);
  sl.rotation.x = Math.PI / 2;
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -5.5);
  barrel.add(muzzle);
  return finish({ group: g, turret, barrel, muzzle });
}

export function makeAPC() {
  const g = new THREE.Group();
  box(2.9, 1.3, 6.6, M.camo, 0, 1.35, 0.2, g);
  const nose = box(2.9, 1.0, 1.5, M.camo, 0, 1.25, -3.5, g);
  nose.rotation.x = -0.65;
  box(2.4, 0.5, 4.0, M.camoDark, 0, 2.2, 0.7, g);
  for (const s of [-1, 1]) {
    for (const z of [-2.6, -1.2, 1.1, 2.5]) wheel(0.6, 0.46, s * 1.5, 0.6, z, g);
    box(0.06, 0.7, 1.2, M.camoDark, s * 1.46, 1.55, 0.0, g);
  }
  const turret = new THREE.Group();
  turret.position.set(0, 2.45, -0.6);
  g.add(turret);
  cyl(0.6, 0.66, 0.5, 14, M.camo, 0, 0, 0, turret);
  const barrel = new THREE.Group();
  barrel.position.set(0, 0.05, -0.5);
  turret.add(barrel);
  const b = cyl(0.05, 0.06, 2.3, 8, M.metal, 0, 0, -1.15, barrel);
  b.rotation.x = Math.PI / 2;
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -2.4);
  barrel.add(muzzle);
  cyl(0.3, 0.3, 0.1, 10, M.camoDark, 0.7, 2.48, 1.6, g);
  box(0.5, 0.25, 0.6, M.metal, -0.9, 2.1, 2.9, g);
  return finish({ group: g, turret, barrel, muzzle });
}

function truckBase(g, cabMat = M.camo) {
  box(2.1, 0.4, 7.2, M.metal, 0, 0.95, 0, g);
  box(2.3, 1.45, 1.8, cabMat, 0, 1.95, -2.45, g);
  box(2.0, 0.85, 1.1, cabMat, 0, 1.55, -3.75, g);
  box(2.0, 0.6, 0.06, M.glass, 0, 2.25, -3.37, g);
  for (const s of [-1, 1]) box(0.06, 0.5, 0.8, M.glass, s * 1.16, 2.25, -2.5, g);
  box(2.2, 0.25, 0.3, M.metal, 0, 1.1, -4.35, g);
  for (const s of [-1, 1]) for (const z of [-2.9, 1.0, 2.5]) wheel(0.54, 0.42, s * 1.08, 0.54, z, g);
}

export function makeTruck() {
  const g = new THREE.Group();
  truckBase(g);
  box(2.4, 0.45, 4.5, M.camoDark, 0, 1.38, 1.2, g);
  box(2.38, 0.95, 4.4, M.tarp, 0, 2.05, 1.2, g);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.19, 1.19, 4.4, 16, 1, false, -Math.PI / 2, Math.PI), M.tarp);
  top.rotation.x = -Math.PI / 2;
  top.scale.set(1, 1, 0.4);
  top.position.set(0, 2.52, 1.2);
  g.add(top);
  return finish({ group: g });
}

export function makeArtillery() {
  const g = new THREE.Group();
  wheel(0.68, 0.36, -1.15, 0.68, 0, g);
  wheel(0.68, 0.36, 1.15, 0.68, 0, g);
  box(2.2, 0.18, 0.25, M.metal, 0, 0.68, 0, g);
  box(0.9, 0.6, 1.8, M.camo, 0, 1.15, 0.1, g);
  const sh = box(2.7, 1.4, 0.08, M.camo, 0, 1.55, -0.55, g);
  sh.rotation.x = -0.12;
  for (const s of [-1, 1]) {
    const t = box(0.26, 0.26, 4.4, M.camoDark, s * 0.95, 0.42, 2.4, g);
    t.rotation.y = s * 0.33;
    t.rotation.x = 0.1;
    box(0.5, 0.06, 0.5, M.metal, s * 1.7, 0.08, 4.4, g);
  }
  const barrel = new THREE.Group();
  barrel.position.set(0, 1.4, -0.1);
  barrel.rotation.x = 0.42;
  g.add(barrel);
  const recoil = new THREE.Group();
  barrel.add(recoil);
  const b = cyl(0.16, 0.11, 6.2, 12, M.metal, 0, 0, -3.0, recoil);
  b.rotation.x = Math.PI / 2;
  box(0.34, 0.26, 0.55, M.metal, 0, 0, -6.15, recoil);
  const rc = cyl(0.08, 0.08, 2.4, 8, M.camoDark, 0, 0.23, -1.2, recoil);
  rc.rotation.x = Math.PI / 2;
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -6.5);
  recoil.add(muzzle);
  for (let i = 0; i < 3; i++) box(1.0, 0.4, 0.6, M.crate2, 2.4, 0.2 + i * 0.41, 1.6, g);
  for (let i = 0; i < 4; i++) {
    const s = cyl(0.08, 0.08, 0.75, 8, M.shell, 2.2 + i * 0.2, 0.08, 3.0, g);
    s.rotation.x = Math.PI / 2;
  }
  return finish({ group: g, barrel, recoil, muzzle });
}

export function makeAA() {
  const g = new THREE.Group();
  truckBase(g);
  box(2.4, 0.4, 4.5, M.camoDark, 0, 1.35, 1.2, g);
  for (const s of [-1, 1]) box(0.06, 0.5, 4.5, M.camoDark, s * 1.2, 1.75, 1.2, g);
  const turret = new THREE.Group();
  turret.position.set(0, 1.75, 1.4);
  g.add(turret);
  cyl(0.7, 0.85, 0.35, 14, M.camo, 0, 0, 0, turret);
  box(0.3, 0.5, 0.3, M.metal, -0.5, 0.4, 0.3, turret);
  const barrel = new THREE.Group();
  barrel.position.set(0, 0.6, 0);
  turret.add(barrel);
  box(0.75, 0.45, 1.0, M.camoDark, 0, 0, 0.1, barrel);
  const muzzles = [];
  for (const s of [-1, 1]) {
    const b = cyl(0.045, 0.055, 2.8, 8, M.metal, s * 0.22, 0.05, -1.5, barrel);
    b.rotation.x = Math.PI / 2;
    const m = new THREE.Object3D();
    m.position.set(s * 0.22, 0.05, -2.95);
    barrel.add(m);
    muzzles.push(m);
  }
  box(0.4, 0.35, 0.5, M.crate2, 0.55, 0.05, 0.3, barrel);
  return finish({ group: g, turret, barrel, muzzle: muzzles[0], muzzles });
}

export function makeEW() {
  const g = new THREE.Group();
  truckBase(g);
  box(2.45, 2.2, 4.3, M.camo, 0, 2.3, 1.2, g);
  box(0.6, 0.4, 0.6, M.metal, -0.6, 3.6, 0.2, g);
  const mast = cyl(0.06, 0.12, 11, 8, M.metal, 0.7, 3.4 + 5.5, 2.8, g);
  mast.castShadow = true;
  const head = new THREE.Group();
  head.position.set(0.7, 14.6, 2.8);
  g.add(head);
  for (let i = 0; i < 3; i++) {
    const p = box(0.55, 1.0, 0.08, M.camoDark, Math.cos((i * 2.09)) * 0.32, 0, Math.sin(i * 2.09) * 0.32, head);
    p.rotation.y = -i * 2.09 + Math.PI / 2;
  }
  const dish = cyl(0.55, 0.12, 0.25, 16, M.metal, 0, -1.2, 0, head);
  dish.rotation.x = 1.2;
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), M.red);
  light.position.set(0, 0.7, 0);
  head.add(light);
  for (let i = 0; i < 4; i++) {
    const w = cyl(0.01, 0.01, 7.5, 3, M.metal, 0.7 + Math.cos(i * 1.57) * 2.2, 11, 2.8 + Math.sin(i * 1.57) * 2.2, g);
    w.rotation.set(Math.sin(i * 1.57) * 0.3, 0, -Math.cos(i * 1.57) * 0.3);
  }
  return finish({ group: g, head, light });
}

export function makeDepot(seed = 1) {
  const g = new THREE.Group();
  const r = rng(seed);
  for (let i = 0; i < 7; i++) {
    const x = -6 + (i % 4) * 4 + (r() - 0.5), z = -3 + Math.floor(i / 4) * 5 + (r() - 0.5);
    const levels = 2 + Math.floor(r() * 3);
    const rot = (r() - 0.5) * 0.3;
    for (let l = 0; l < levels; l++) {
      for (let k = 0; k < 2; k++) {
        const c = box(1.3, 0.45, 0.75, l % 2 ? M.crate : M.crate2, x, 0.23 + l * 0.46, z + k * 0.8, g);
        c.rotation.y = rot + (r() - 0.5) * 0.08;
      }
    }
  }
  for (let i = 0; i < 10; i++) {
    const s = cyl(0.09, 0.09, 0.8, 8, M.shell, 3 + (i % 5) * 0.2, 0.09 + Math.floor(i / 5) * 0.18, 3.5, g);
    s.rotation.x = Math.PI / 2;
  }
  const geo = new THREE.PlaneGeometry(18, 13, 12, 9);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const edge = Math.max(Math.abs(x) / 9, Math.abs(z) / 6.5);
    p.setY(i, 2.6 - edge * edge * 1.9 + Math.sin(x * 1.3) * Math.cos(z * 1.1) * 0.15);
  }
  geo.computeVertexNormals();
  const net = new THREE.Mesh(geo, M.net);
  net.receiveShadow = true;
  g.add(net);
  for (const [x, z] of [[-5, -3], [5, -3], [-5, 3], [5, 3]]) cyl(0.05, 0.05, 2.6, 5, M.crate, x, 1.3, z, g);
  const o = finish({ group: g });
  net.castShadow = false;
  return o;
}

export function makeWreckProp(type, seed) {
  const o = type === 'tank' ? makeTank() : type === 'apc' ? makeAPC() : makeTruck();
  burn(o.group, seed);
  if (o.turret && type === 'tank') {
    o.turret.rotation.set(0.25, 1.2, 0.3);
    o.turret.position.x += 1.8;
    o.turret.position.y -= 0.9;
  }
  return o;
}

export function burn(group, seed = 1) {
  const r = rng(seed);
  group.traverse((c) => {
    if (!c.isMesh) return;
    if (c.material === M.prop || c.material.isMeshBasicMaterial) { c.visible = false; return; }
    if (c.material === M.net) { c.visible = false; return; }
    c.material = r() < 0.7 ? M.burnt : M.burnt2;
  });
}

// ---------- Дрони ----------
export function makeInterceptor() {
  const g = new THREE.Group();
  box(0.16, 0.07, 0.26, M.carbon, 0, 0, 0, g);
  for (const a of [0.785, -0.785]) {
    const arm = box(0.5, 0.025, 0.04, M.carbon, 0, 0, 0, g);
    arm.rotation.y = a;
  }
  const props = [];
  for (const [x, z] of [[0.17, 0.17], [-0.17, 0.17], [0.17, -0.17], [-0.17, -0.17]]) {
    cyl(0.03, 0.03, 0.05, 8, M.metal, x, 0.03, z, g);
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), M.prop);
    d.rotation.x = -Math.PI / 2;
    d.position.set(x, 0.065, z);
    g.add(d);
    props.push(d);
  }
  const w = cyl(0.04, 0.05, 0.36, 8, M.bomb, 0, -0.06, -0.06, g);
  w.rotation.x = Math.PI / 2;
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), M.red);
  led.position.set(0, 0.05, 0.13);
  g.add(led);
  g.scale.setScalar(1.6);
  return compact({ group: g, led, props });
}

function vog(parent, x, y, z, s = 1) {
  const b = new THREE.Group();
  b.position.set(x, y, z);
  b.scale.setScalar(s);
  parent.add(b);
  cyl(0.03, 0.034, 0.13, 10, M.bomb, 0, 0, 0, b);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.06, 10), M.bomb);
  tip.rotation.x = Math.PI;
  tip.position.y = -0.095;
  b.add(tip);
  box(0.09, 0.05, 0.004, M.plastic, 0, 0.09, 0, b);
  box(0.004, 0.05, 0.09, M.plastic, 0, 0.09, 0, b);
  return b;
}

export function makeBombMesh(kind) {
  const g = new THREE.Group();
  vog(g, 0, 0, 0, kind === 'heavy' ? 3.2 : 1.4);
  return g;
}

export function makeDroneModel(id) {
  const g = new THREE.Group();
  const props = [];
  const bombs = [];
  if (id === 'fpv') {
    box(0.12, 0.05, 0.2, M.carbon, 0, 0, 0, g);
    box(0.1, 0.04, 0.12, M.battery, 0, 0.045, 0.02, g);
    for (const a of [0.785, -0.785]) {
      const arm = box(0.46, 0.018, 0.035, M.carbon, 0, -0.01, 0, g);
      arm.rotation.y = a;
    }
    for (const [x, z] of [[0.16, 0.16], [-0.16, 0.16], [0.16, -0.16], [-0.16, -0.16]]) {
      cyl(0.025, 0.025, 0.04, 8, M.metal, x, 0.02, z, g);
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.13, 18), M.prop);
      d.rotation.x = -Math.PI / 2;
      d.position.set(x, 0.05, z);
      g.add(d);
      const blade = box(0.25, 0.004, 0.02, M.carbon, x, 0.05, z, g);
      props.push(blade);
    }
    box(0.035, 0.035, 0.03, M.plastic, 0, 0.01, -0.11, g);
    const w = cyl(0.045, 0.062, 0.42, 12, M.bomb, 0, -0.06, -0.12, g);
    w.rotation.x = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 12), M.bomb);
    tip.rotation.x = -Math.PI / 2;
    tip.position.set(0, -0.06, -0.38);
    g.add(tip);
    const ant = cyl(0.004, 0.004, 0.14, 4, M.plastic, 0, 0.06, 0.14, g);
    ant.rotation.x = -0.7;
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), M.green);
    led.position.set(0, 0.02, 0.11);
    g.add(led);
  } else {
    const heavy = id === 'heavy';
    const root = new THREE.Group();
    g.add(root);
    if (heavy) root.scale.setScalar(1.7);
    box(0.42, 0.14, 0.42, M.carbon, 0, 0, 0, root);
    box(0.36, 0.03, 0.36, M.plastic, 0, 0.085, 0, root);
    box(0.16, 0.1, 0.32, M.battery, 0, 0.15, 0, root);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const cx = Math.sin(a), cz = Math.cos(a);
      const arm = box(0.62, 0.035, 0.05, M.carbon, cx * 0.36, 0, cz * 0.36, root);
      arm.rotation.y = a - Math.PI / 2;
      cyl(0.055, 0.055, 0.07, 10, M.metal, cx * 0.68, 0.04, cz * 0.68, root);
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.29, 22), M.prop);
      d.rotation.x = -Math.PI / 2;
      d.position.set(cx * 0.68, 0.085, cz * 0.68);
      root.add(d);
      props.push(box(0.56, 0.006, 0.04, M.carbon, cx * 0.68, 0.085, cz * 0.68, root));
    }
    for (const s of [-1, 1]) {
      box(0.025, 0.25, 0.025, M.plastic, s * 0.16, -0.18, -0.12, root);
      box(0.025, 0.25, 0.025, M.plastic, s * 0.16, -0.18, 0.12, root);
      box(0.025, 0.025, 0.5, M.plastic, s * 0.16, -0.3, 0, root);
    }
    box(0.08, 0.08, 0.08, M.plastic, 0, -0.1, -0.22, root);
    for (const s of [-1, 1]) {
      const a = cyl(0.005, 0.005, 0.22, 4, M.plastic, s * 0.12, 0.17, 0.18, root);
      a.rotation.z = s * 0.4;
    }
    const n = heavy ? 2 : 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = heavy ? vog(root, Math.sin(a) * 0.1, -0.2, Math.cos(a) * 0.1, 1.9) : vog(root, Math.sin(a) * 0.12, -0.17, Math.cos(a) * 0.12, 1);
      bombs.push(b);
    }
    const l1 = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), M.red);
    l1.position.set(0, 0, -0.22);
    root.add(l1);
    const l2 = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), M.green);
    l2.position.set(0, 0, 0.22);
    root.add(l2);
  }
  g.traverse((c) => { if (c.isMesh && c.material !== M.prop && !c.material.isMeshBasicMaterial) c.castShadow = true; });
  return compact({ group: g, props, bombs });
}

export function makeBase() {
  const g = new THREE.Group();
  const bag = new THREE.BoxGeometry(0.8, 0.32, 0.45);
  const n = 34;
  for (let l = 0; l < 3; l++) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + l * 0.05;
      if (a > 1.2 && a < 1.9) continue;
      const m = new THREE.Mesh(bag, M.sand);
      m.position.set(Math.cos(a) * 4.6, 0.16 + l * 0.3, Math.sin(a) * 4.6);
      m.rotation.y = -a + Math.PI / 2;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
  }
  const pk = new THREE.Group();
  truckBase(pk, M.pickup);
  box(2.2, 0.6, 2.6, M.pickup, 0, 1.4, 1.8, pk);
  pk.position.set(12, 0, 4);
  pk.rotation.y = 0.6;
  pk.scale.setScalar(0.8);
  g.add(pk);
  cyl(0.05, 0.08, 7, 6, M.metal, -7, 3.5, -3, g);
  box(1.6, 0.8, 1.2, M.crate2, -6, 0.4, 3, g);
  box(1.2, 0.6, 0.9, M.crate, -7.5, 0.3, 4.5, g);
  const pad = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 0.9, 2.5), transparent: true, opacity: 0.7, depthWrite: false }));
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.06;
  g.add(pad);
  finish({ group: g });
  return g;
}
