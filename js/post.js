// Пост-обробка: світіння вогню та аналогова картинка FPV-окулярів.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const FPVShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1280, 720) },
    uNoise: { value: 0.05 },
    uStatic: { value: 0 },
    uAberr: { value: 0.004 },
    uDistort: { value: 0.12 },
    uVignette: { value: 0.55 },
    uScan: { value: 0.05 },
    uTear: { value: 0 },
    uDamage: { value: 0 },
    uDesat: { value: 0.08 },
    uBlack: { value: 0 },
    uGrade: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes;
    uniform float uNoise, uStatic, uAberr, uDistort, uVignette, uScan, uTear, uDamage, uDesat, uBlack, uGrade;
    varying vec2 vUv;
    float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main() {
      vec2 cc = vUv - 0.5;
      float r2 = dot(cc, cc);
      vec2 uv = 0.5 + cc * (1.0 - uDistort * 0.25 + uDistort * r2);
      float band = floor(uv.y * 38.0 + uTime * 5.0);
      float tick = floor(uTime * 18.0);
      float tear = (hash(vec2(band, tick)) - 0.5) * uTear * step(0.72, hash(vec2(band * 0.37, tick + 3.0)));
      uv.x += tear;
      vec2 dir = cc * uAberr * (1.0 + 3.0 * uTear);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + dir).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - dir).b;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) col = vec3(0.0);
      // Легке тонування під FPV-камеру.
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.25 * uGrade);
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l), uDesat);
      col *= 1.0 - uScan * (0.5 + 0.5 * sin(vUv.y * uRes.y * 1.3 + uTime * 3.0));
      float n = hash(vUv * uRes + fract(uTime * 7.3) * 91.0);
      col += (n - 0.5) * uNoise;
      vec2 sp = floor(vUv * uRes / 2.0);
      float s = hash(sp + floor(uTime * 30.0) * 1.37);
      float lines = step(0.5, hash(vec2(floor(vUv.y * uRes.y / 3.0), floor(uTime * 24.0))));
      col = mix(col, vec3(s * (0.75 + 0.25 * lines)), uStatic);
      col *= 1.0 - uVignette * smoothstep(0.35, 0.85, length(cc * vec2(1.0, 0.85)) * 1.25);
      col = mix(col, vec3(0.85, 0.08, 0.04), uDamage * 0.4 * (0.4 + smoothstep(0.2, 0.7, length(cc))));
      col *= 1.0 - uBlack;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class Post {
  constructor(renderer, scene, camera, q) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.build(q);
  }
  build(q) {
    this.q = q;
    this.composer?.dispose?.();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.55, 0.45, 0.92);
    this.bloom.enabled = q.bloom;
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.fpv = new ShaderPass(FPVShader);
    this.composer.addPass(this.fpv);
    this.u = this.fpv.uniforms;
    this.resize();
  }
  resize() {
    const r = this.renderer;
    const w = r.domElement.clientWidth || window.innerWidth, h = r.domElement.clientHeight || window.innerHeight;
    this.composer.setPixelRatio(r.getPixelRatio());
    this.composer.setSize(w, h);
    const s = r.getDrawingBufferSize(new THREE.Vector2());
    this.u.uRes.value.set(s.x, s.y);
  }
  render(dt) {
    this.u.uTime.value += dt;
    this.composer.render(dt);
  }
}
