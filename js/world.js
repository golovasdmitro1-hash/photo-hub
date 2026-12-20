// Світ місії: рельєф, вода, околиці, пропси, атмосфера та зіткнення.
import * as THREE from 'three';
import { Terrain, HALF, WATER, makeDetailTexture, terrainMaterial } from './terrain.js';
import { buildProps } from './props.js';
import { Atmosphere } from './sky.js';
import { M } from './models.js';

let detailTex = null;

function waterNormals() {
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const im = g.createImageData(S, S);
  const h = (x, y) => Math.sin(x * 0.098 + Math.sin(y * 0.05) * 2) + Math.sin(y * 0.147 + x * 0.03) * 0.7 + Math.sin((x + y) * 0.245) * 0.3;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1);
    const i = (y * S + x) * 4;
    im.data[i] = 128 - dx * 40; im.data[i + 1] = 128 - dy * 40; im.data[i + 2] = 255; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export class World {
  constructor(scene, renderer, seed, timeName, q) {
    this.scene = scene;
    this.q = q;
    this.own = [];
    this.root = new THREE.Group();
    scene.add(this.root);
    const T = (this.terrain = new Terrain(seed, q));
    if (!detailTex) detailTex = makeDetailTexture(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    detailTex.anisotropy = q.aniso;

    const tex = new THREE.CanvasTexture(T.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = q.aniso;
    const mat = terrainMaterial(tex, detailTex);
    const mesh = new THREE.Mesh(T.geometry, mat);
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.own.push(tex, mat, T.geometry);

    // Околиці за межами карти (ховаються в тумані).
    const miniTex = new THREE.CanvasTexture(T.mini);
    miniTex.colorSpace = THREE.SRGBColorSpace;
    miniTex.wrapS = miniTex.wrapT = THREE.RepeatWrapping;
    const outerMat = terrainMaterial(miniTex, detailTex);
    this.own.push(miniTex, outerMat);
    const F = 6000;
    for (const [x0, z0, x1, z1] of [[-F, -F, F, -HALF], [-F, HALF, F, F], [-F, -HALF, -HALF, HALF], [HALF, -HALF, F, HALF]]) {
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1);
      g.rotateX(-Math.PI / 2);
      g.translate((x0 + x1) / 2, 11.95, (z0 + z1) / 2);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + HALF) / (HALF * 2), 1 - (p.getZ(i) + HALF) / (HALF * 2));
      const m = new THREE.Mesh(g, outerMat);
      m.receiveShadow = true;
      this.root.add(m);
      this.own.push(g);
    }

    // Річка.
    const wn = waterNormals();
    wn.repeat.set(40, 10);
    this.waterTex = wn;
    const wmat = new THREE.MeshStandardMaterial({ color: '#27352f', roughness: 0.08, metalness: 0.2, normalMap: wn, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.9 });
    const wgeo = new THREE.PlaneGeometry(HALF * 2, 380, 1, 1);
    wgeo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(wgeo, wmat);
    water.position.set(0, WATER, T.river.z0);
    water.receiveShadow = true;
    this.root.add(water);
    this.own.push(wn, wmat, wgeo);

    buildProps(this);
    this.atmo = new Atmosphere(scene, renderer, timeName, q);
    this.L = T.layoutApi();
  }

  heightAt(x, z) { return this.terrain.heightAt(x, z); }
  groundAt(x, z) { return Math.max(this.terrain.heightAt(x, z), WATER); }

  collide(x, y, z, r) {
    for (const b of this.buildings) {
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx) > 16 || Math.abs(dz) > 16 || y > b.y1 + r) continue;
      const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      if (Math.abs(lx) < b.hw + r && Math.abs(lz) < b.hd + r) return 'building';
    }
    const hit = this.trees.query(x, z, (t) => {
      if (y < t.y0 - r || y > t.y1 + r) return false;
      const dx = x - t.x, dz = z - t.z, rr = t.r + r;
      return dx * dx + dz * dz < rr * rr;
    });
    return hit ? 'tree' : null;
  }

  update(dt, camera, focus) {
    // Дерева: детальна крона лише поблизу камери.
    const cx = camera.position.x, cz = camera.position.z;
    for (const c of this.lod) {
      const near = Math.hypot(c.x - cx, c.z - cz) < 330;
      if (c.hi[0].visible !== near) {
        for (const m of c.hi) m.visible = near;
        for (const m of c.lo) m.visible = !near;
      }
    }
    this.waterTex.offset.x += dt * 0.01;
    this.waterTex.offset.y += dt * 0.004;
    this.atmo.update(dt, camera, focus);
  }

  dispose() {
    this.scene.remove(this.root);
    const shared = new Set(Object.values(M));
    // iOS тримає пам'ять полотен, доки їх не зменшити до нуля.
    const free = (t) => { if (!t) return; t.dispose(); const im = t.image; if (im && im.getContext) im.width = im.height = 0; };
    this.root.traverse((c) => {
      if (c.geometry) c.geometry.dispose();
      const mats = Array.isArray(c.material) ? c.material : c.material ? [c.material] : [];
      for (const m of mats) if (!shared.has(m)) { free(m.map); m.dispose(); }
    });
    for (const o of this.own) {
      if (o.isTexture) free(o);
      else { if (o.isMaterial) free(o.map); o.dispose?.(); }
    }
    this.atmo.dispose();
  }
}
