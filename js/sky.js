// Небо, туман, сонце та освітлення для різного часу доби.
import * as THREE from 'three';

export const TIMES = {
  dawn: { label: 'Світанок', elev: 7, az: 100, horizon: '#c9ae93', zenith: '#53739a', sun: '#ffb57a', sunI: 2.6, hemiSky: '#a9b6c4', hemiGround: '#4b4232', hemiI: 0.9, fog: 0.00105, clouds: 0.45, cloud: '#ecc9b0', envI: 0.6, exposure: 1.22 },
  morning: { label: 'Ранок', elev: 30, az: 140, horizon: '#bfc8cb', zenith: '#4673a8', sun: '#fff1dc', sunI: 3.2, hemiSky: '#b5c6d6', hemiGround: '#54503a', hemiI: 0.8, fog: 0.00085, clouds: 0.38, cloud: '#ffffff', envI: 0.65, exposure: 1.0 },
  overcast: { label: 'Хмарно', elev: 45, az: 200, horizon: '#a4a9a7', zenith: '#6f7c86', sun: '#e8e6df', sunI: 1.2, hemiSky: '#b3b8bb', hemiGround: '#4e4b3c', hemiI: 1.5, fog: 0.00115, clouds: 0.85, cloud: '#c3c7c7', envI: 0.95, exposure: 1.05 },
  dusk: { label: 'Сутінки', elev: 3.5, az: 265, horizon: '#cf8d60', zenith: '#2f3f5e', sun: '#ff8d4a', sunI: 2.1, hemiSky: '#8c90a8', hemiGround: '#3d3228', hemiI: 0.75, fog: 0.00115, clouds: 0.5, cloud: '#e89a70', envI: 0.55, exposure: 1.3 },
  fog: { label: 'Туман', elev: 16, az: 120, horizon: '#a9aea7', zenith: '#8a98a2', sun: '#f1e7d6', sunI: 1.4, hemiSky: '#b0b6b4', hemiGround: '#57543f', hemiI: 1.3, fog: 0.0023, clouds: 0.6, cloud: '#d8dcd8', envI: 0.85, exposure: 1.0 },
  sunset: { label: 'Захід сонця', elev: 9, az: 250, horizon: '#e0a372', zenith: '#4a5f88', sun: '#ffa564', sunI: 2.7, hemiSky: '#a3a6b8', hemiGround: '#4a3c2c', hemiI: 0.8, fog: 0.001, clouds: 0.45, cloud: '#f0b088', envI: 0.6, exposure: 1.12 },
};

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const skyFrag = /* glsl */ `
uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uCloudCol;
uniform float uClouds; uniform float uTime;
varying vec3 vDir;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.45));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 6.0) * 0.3 + pow(sd, 90.0) * 0.8);
  if (h > 0.0) {
    vec2 cp = d.xz / (h + 0.1) * 1.4 + vec2(uTime * 0.006, uTime * 0.0025);
    float c = fbm(cp);
    float cov = smoothstep(1.0 - uClouds, 1.0 - uClouds + 0.32, c);
    float fade = smoothstep(0.0, 0.22, h);
    vec3 cc = mix(uCloudCol * 0.62, uCloudCol * 1.08, smoothstep(0.35, 0.95, c)) + uSunCol * pow(sd, 5.0) * 0.45;
    col = mix(col, cc, cov * fade * 0.92);
  }
  col += uSunCol * smoothstep(0.99935, 0.99975, sd) * 25.0;
  col = mix(col, uHorizon, smoothstep(0.0, -0.06, h));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Atmosphere {
  constructor(scene, renderer, name, q) {
    const P = (this.p = TIMES[name] || TIMES.morning);
    this.scene = scene;
    const e = (P.elev * Math.PI) / 180, a = (P.az * Math.PI) / 180;
    this.sunDir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
    this.fogColor = new THREE.Color(P.horizon);
    this.density = P.fog;
    scene.fog = new THREE.FogExp2(this.fogColor, P.fog);
    scene.background = this.fogColor.clone();

    this.uniforms = {
      uHorizon: { value: new THREE.Color(P.horizon) },
      uZenith: { value: new THREE.Color(P.zenith) },
      uSunDir: { value: this.sunDir },
      uSunCol: { value: new THREE.Color(P.sun) },
      uCloudCol: { value: new THREE.Color(P.cloud) },
      uClouds: { value: P.clouds },
      uTime: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: skyVert, fragmentShader: skyFrag,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;

    // Карта оточення для металу й скла.
    const pm = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const envDome = new THREE.Mesh(this.dome.geometry, mat);
    envScene.add(envDome);
    this.env = pm.fromScene(envScene, 0, 0.1, 200);
    pm.dispose();
    scene.environment = this.env.texture;
    scene.environmentIntensity = P.envI;
    scene.add(this.dome);

    this.hemi = new THREE.HemisphereLight(P.hemiSky, P.hemiGround, P.hemiI);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(P.sun, P.sunI);
    this.sun.castShadow = q.shadows > 0;
    if (q.shadows > 0) {
      this.sun.shadow.mapSize.set(q.shadows, q.shadows);
      const s = q.shadowRange;
      const c = this.sun.shadow.camera;
      c.left = -s; c.right = s; c.top = s; c.bottom = -s; c.near = 1; c.far = 900;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.35;
      this.shadowStep = (s * 2) / q.shadows;
    }
    scene.add(this.sun, this.sun.target);
    renderer.toneMappingExposure = P.exposure;
  }

  update(dt, camera, focus) {
    this.uniforms.uTime.value += dt;
    this.dome.position.copy(camera.position);
    // Тінь іде за точкою, на яку дивиться гравець; крок прив'язки прибирає мерехтіння.
    const st = this.shadowStep || 1;
    const fx = Math.round(focus.x / st) * st, fz = Math.round(focus.z / st) * st;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx + this.sunDir.x * 450, focus.y + this.sunDir.y * 450, fz + this.sunDir.z * 450);
  }

  dispose() {
    this.scene.remove(this.dome, this.hemi, this.sun, this.sun.target);
    this.dome.geometry.dispose();
    this.dome.material.dispose();
    this.env.dispose();
    this.sun.shadow.map?.dispose();
    this.scene.environment = null;
    this.scene.fog = null;
  }
}
