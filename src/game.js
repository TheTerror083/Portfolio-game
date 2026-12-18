import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Water } from 'three/addons/objects/Water.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FONT_DATA = /*FONT_JSON*/null;
const $ = s => document.querySelector(s);
const TEST = new URLSearchParams(location.search).has('test');
const TOUCH = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window || new URLSearchParams(location.search).has('touch');
const V3 = THREE.Vector3, C3 = THREE.Color;

// ---------------- helpers ----------------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapA = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rand = rng(1337);
const UP = new V3(0, 1, 0);
const hdr = (c, k) => new C3(c).multiplyScalar(k);
function prof(keys) {
  return u => {
    const n = keys.length;
    if (u <= keys[0][0]) return keys[0][1];
    if (u >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (u > keys[i + 1][0]) i++;
    const p0 = keys[Math.max(i - 1, 0)][1], p1 = keys[i][1], p2 = keys[i + 1][1], p3 = keys[Math.min(i + 2, n - 1)][1];
    const t = (u - keys[i][0]) / (keys[i + 1][0] - keys[i][0]), t2 = t * t, t3 = t2 * t;
    return .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
}
function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------- constants ----------------
const ROAD_W = 16, HW = ROAD_W / 2, ROAD_Y = 0.6, R_EDGE = 560, TSC = 1.625;
const RED = new C3('#ff1e3c');
const STRIPES = { RED: '#ff1e3c', CYAN: '#22e6ff', VIOLET: '#a24bff', LIME: '#8dff2e', GOLD: '#ffb21e' };
const FOG_D = 0.0026;

// ---------------- renderer ----------------
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); window.pgReady = false; if (window.pgFail) pgFail('The graphics card stopped the 3D view (WebGL context lost).'); });
let PR = Math.min(window.devicePixelRatio || 1, TOUCH ? 1.8 : 1.75);
renderer.setPixelRatio(PR);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.localClippingEnabled = true;
const SHADOWS = !TOUCH;
if (SHADOWS) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }

const scene = new THREE.Scene();
scene.background = new C3('#243246');
scene.fog = new THREE.FogExp2('#243246', FOG_D);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.5, 6000);
const world = new THREE.Group(); scene.add(world);

const rt = new THREE.WebGLRenderTarget(innerWidth * PR, innerHeight * PR, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(PR); composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform sampler2D tDiffuse;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);if(any(isnan(c))||any(isinf(c))||c.r!=c.r||c.g!=c.g||c.b!=c.b)c=vec4(0.,0.,0.,1.);gl_FragColor=vec4(clamp(c.rgb,0.,48.),1.);}`
}));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.45, 0.92);
composer.addPass(bloom);
const FX = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGlitch: { value: 0 }, uRes: { value: new THREE.Vector2(innerWidth, innerHeight) } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uTime,uGlitch;uniform vec2 uRes;varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  void main(){vec2 uv=vUv;float row=floor(uv.y*26.);float g=step(.72,h(vec2(row,floor(uTime*24.))))*smoothstep(.25,1.,uGlitch);
  uv.x+=(h(vec2(row*1.3,floor(uTime*30.)))-.5)*.06*g;
  vec2 c=uv-.5;float r2=dot(c,c);float ca=.0003+r2*.0016+uGlitch*.01;
  vec3 col=vec3(texture2D(tDiffuse,uv+c*ca*2.).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-c*ca*2.).b);
  col*=1.-r2*.75;
  col+=(h(vUv*uRes+fract(uTime)*91.)-.5)*.006;
  gl_FragColor=vec4(max(col,0.),1.);}`
});
composer.addPass(FX);
composer.addPass(new OutputPass());

// environment map: moonlit sky for soft reflections on glossy paint
function makeEnv() {
  const es = new THREE.Scene();
  const dome = new THREE.SphereGeometry(50, 32, 16), cols = [];
  const top = new C3('#3d5074'), hor = new C3('#2a3852'), bot = new C3('#0a0f18');
  for (let i = 0; i < dome.attributes.position.count; i++) { const y = dome.attributes.position.getY(i) / 50; const c = y > 0 ? hor.clone().lerp(top, Math.pow(y, .6)) : hor.clone().lerp(bot, Math.min(1, -y * 3)); cols.push(c.r, c.g, c.b); }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  es.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const box = new THREE.BoxGeometry(1, 1, 1);
  const add = (c, k, p, s) => { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: hdr(c, k) })); m.position.set(...p); m.scale.set(...s); es.add(m); };
  add('#dfe9ff', 2.2, [-14, 22, 10], [6, .3, 6]);
  add('#8fa6d0', 1.1, [0, 9, -30], [60, .4, .4]);
  add('#8fa6d0', .8, [30, 7, 0], [.4, .4, 60]);
  const pm = new THREE.PMREMGenerator(renderer);
  return pm.fromScene(es, 0.03).texture;
}
scene.environment = makeEnv();
scene.add(new THREE.HemisphereLight('#8399c2', '#121822', 1.55));
const moon = new THREE.DirectionalLight('#cbd9ff', 1.55); moon.position.set(-120, 220, 90); scene.add(moon, moon.target);
const MOON_DIR = new V3(-.42, 1, .3).normalize();
if (SHADOWS) { moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); const sc = moon.shadow.camera; sc.left = sc.bottom = -85; sc.right = sc.top = 85; sc.near = 20; sc.far = 420; moon.shadow.bias = -.0004; moon.shadow.normalBias = .04; }

const glowTex = canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });

const softTex = canvasTex(256, 256, (g) => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); [[0, 1], [.12, .85], [.25, .55], [.4, .28], [.55, .12], [.7, .045], [.85, .012], [1, 0]].forEach(([t, a]) => r.addColorStop(t, `rgba(255,255,255,${a})`)); g.fillStyle = r; g.fillRect(0, 0, 256, 256); });
// ---------------- particles ----------------
class Particles {
  constructor(max) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.c = new Float32Array(max * 3);
    this.age = new Float32Array(max); this.life = new Float32Array(max); this.sz = new Float32Array(max); this.dr = new Float32Array(max); this.gr = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.pa = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.ca = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sa = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pa); g.setAttribute('color', this.ca); g.setAttribute('size', this.sa);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 500 } },
      vertexShader: `attribute float size;attribute vec3 color;varying vec3 vC;uniform float uScale;void main(){vC=color;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(size*uScale/-mv.z,1.,90.);gl_Position=projectionMatrix*mv;}`,
      fragmentShader: `varying vec3 vC;void main(){float d=length(gl_PointCoord-.5);float a=1.-smoothstep(0.,.5,d);gl_FragColor=vec4(vC*a*a,1.);}`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  emit(x, y, z, vx, vy, vz, col, size, life, drag = 1, grav = 0) {
    if (this.n >= this.max) return; const i = this.n++, j = i * 3;
    this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz;
    this.c[j] = col.r; this.c[j + 1] = col.g; this.c[j + 2] = col.b;
    this.age[i] = 0; this.life[i] = life; this.sz[i] = size; this.dr[i] = drag; this.gr[i] = grav;
  }
  update(dt) {
    const P = this.pa.array, Cc = this.ca.array, S = this.sa.array;
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        const l = --this.n;
        if (i !== l) { for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[l * 3 + k]; this.v[i * 3 + k] = this.v[l * 3 + k]; this.c[i * 3 + k] = this.c[l * 3 + k]; } this.age[i] = this.age[l]; this.life[i] = this.life[l]; this.sz[i] = this.sz[l]; this.dr[i] = this.dr[l]; this.gr[i] = this.gr[l]; }
        continue;
      }
      const j = i * 3, f = Math.exp(-this.dr[i] * dt);
      this.v[j] *= f; this.v[j + 1] = this.v[j + 1] * f - this.gr[i] * dt; this.v[j + 2] *= f;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      const fade = 1 - this.age[i] / this.life[i];
      P[j] = this.p[j]; P[j + 1] = this.p[j + 1]; P[j + 2] = this.p[j + 2];
      Cc[j] = this.c[j] * fade; Cc[j + 1] = this.c[j + 1] * fade; Cc[j + 2] = this.c[j + 2] * fade;
      S[i] = this.sz[i] * (.5 + .5 * fade);
      i++;
    }
    this.points.geometry.setDrawRange(0, this.n);
    this.pa.needsUpdate = this.ca.needsUpdate = this.sa.needsUpdate = true;
  }
}
const FXP = new Particles(2600); scene.add(FXP.points);

// ---------------- light trails ----------------
class Trail {
  constructor(color, life = 1.1, max = 150, parent = scene, flat = false) {
    this.max = max; this.life = life; this.flat = flat;
    const n = max + 1;
    this.pos = new Float32Array(n * 6); this.al = new Float32Array(n * 2); const edge = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { edge[i * 2] = -1; edge[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry();
    this.pa = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aa = new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pa); g.setAttribute('alpha', this.aa); g.setAttribute('edge', new THREE.BufferAttribute(edge, 1));
    const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: color } },
      vertexShader: `attribute float alpha,edge;varying float vA,vE;void main(){vA=alpha;vE=edge;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform vec3 uColor;varying float vA,vE;void main(){float e=clamp(1.-vE*vE,0.,1.);gl_FragColor=vec4(uColor*vA*vA*e*e*(.6+.4*e),1.);}`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
    parent.add(this.mesh);
    this.side = new V3(1, 0, 0); this._t = new V3(); this._v = new V3(); this._s = new V3();
  }
  reset() { this.n = 0; this.mesh.geometry.setDrawRange(0, 0); }
  update(a, b, now, emitting) {
    if (!this.buf) { this.buf = []; for (let i = 0; i < this.max; i++) this.buf.push({ a: new V3(), b: new V3(), c: new V3(), w: 0, t: -1e9 }); this.head = 0; this.n = 0; this.headP = { a: new V3(), b: new V3(), c: new V3(), w: 0, t: 0 }; }
    const lastP = this.n ? this.buf[(this.head - 1 + this.max) % this.max] : null;
    if (emitting && (!lastP || lastP.a.distanceToSquared(a) > 0.2)) {
      const p = this.buf[this.head]; p.a.copy(a); p.b.copy(b); p.c.addVectors(a, b).multiplyScalar(.5); p.w = Math.max(.11, a.distanceTo(b) * .5); p.t = now;
      this.head = (this.head + 1) % this.max; this.n = Math.min(this.n + 1, this.max);
    }
    while (this.n && now - this.buf[(this.head - this.n + this.max) % this.max].t > this.life) this.n--;
    // ordered list: live head first, then stored points newest -> oldest
    const H = this.headP; H.a.copy(a); H.b.copy(b); H.c.addVectors(a, b).multiplyScalar(.5); H.w = Math.max(.11, a.distanceTo(b) * .5); H.t = now;
    const pts = this._pts || (this._pts = []); pts.length = 0; if (emitting && this.n) pts.push(H);
    for (let i = 1; i <= this.n; i++) pts.push(this.buf[(this.head - i + this.max) % this.max]);
    const P = this.pos, AL = this.al, cam = camera.position;
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k], al = Math.max(0, 1 - (now - p.t) / this.life), s = .3 + .7 * al, o = k * 6;
      if (this.flat) {
        P[o] = p.c.x + (p.a.x - p.c.x) * s; P[o + 1] = p.c.y + (p.a.y - p.c.y) * s; P[o + 2] = p.c.z + (p.a.z - p.c.z) * s;
        P[o + 3] = p.c.x + (p.b.x - p.c.x) * s; P[o + 4] = p.c.y + (p.b.y - p.c.y) * s; P[o + 5] = p.c.z + (p.b.z - p.c.z) * s;
      } else {
        const p0 = pts[Math.max(0, k - 1)].c, p1 = pts[Math.min(pts.length - 1, k + 1)].c;
        this._t.subVectors(p0, p1); this._v.subVectors(cam, p.c); this._s.crossVectors(this._t, this._v);
        const l = this._s.length(); if (l > 1e-6) this.side.copy(this._s).multiplyScalar(1 / l);
        const w = p.w * s;
        P[o] = p.c.x + this.side.x * w; P[o + 1] = p.c.y + this.side.y * w; P[o + 2] = p.c.z + this.side.z * w;
        P[o + 3] = p.c.x - this.side.x * w; P[o + 4] = p.c.y - this.side.y * w; P[o + 5] = p.c.z - this.side.z * w;
      }
      AL[k * 2] = AL[k * 2 + 1] = al;
    }
    this.mesh.geometry.setDrawRange(0, Math.max(0, (pts.length - 1) * 6));
    this.pa.needsUpdate = this.aa.needsUpdate = true;
  }
}
// ---------------- track ----------------
const T = {};
const RAW = [[-150, 90], [-40, 105], [80, 100], [150, 70], [170, 10], [140, -40], [80, -50], [40, -90], [60, -140], [10, -170], [-70, -150], [-110, -100], [-90, -50], [-150, -20], [-185, 30]];
function buildTrackData() {
  const ctrl = RAW.map(([x, z]) => new V3((x + 4) * TSC, 0, (z + 27) * TSC));
  const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal');
  const N = 1800, L = curve.getLength(), sp = curve.getSpacedPoints(N);
  let i0 = 0, bd = 1e12; for (let i = 0; i < N; i++) { const d = sp[i].distanceToSquared(ctrl[1]); if (d < bd) { bd = d; i0 = i; } }
  Object.assign(T, { N, L, DS: L / N, X: new Float32Array(N), Z: new Float32Array(N), TX: new Float32Array(N), TZ: new Float32Array(N), NX: new Float32Array(N), NZ: new Float32Array(N), K: new Float32Array(N), KS: new Float32Array(N), LINE: new Float32Array(N), VP: new Float32Array(N) });
  for (let k = 0; k < N; k++) { const p = sp[(k + i0) % N]; T.X[k] = p.x; T.Z[k] = p.z; }
  for (let k = 0; k < N; k++) {
    const a = (k - 1 + N) % N, b = (k + 1) % N; let tx = T.X[b] - T.X[a], tz = T.Z[b] - T.Z[a]; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    T.TX[k] = tx; T.TZ[k] = tz; T.NX[k] = -tz; T.NZ[k] = tx;
  }
  for (let k = 0; k < N; k++) { const a = (k - 3 + N) % N, b = (k + 3) % N; T.K[k] = (T.TX[a] * T.TZ[b] - T.TZ[a] * T.TX[b]) / (6 * T.DS); }
  const sm = (src, dst, w) => { for (let k = 0; k < N; k++) { let s = 0; for (let j = -w; j <= w; j++) s += src[(k + j + N) % N]; dst[k] = s / (2 * w + 1); } };
  sm(T.K, T.KS, 8);
  const tmp = new Float32Array(N); for (let k = 0; k < N; k++) tmp[k] = clamp(T.KS[k] * 120, -(HW - 2.2), HW - 2.2);
  sm(tmp, T.LINE, 30);
  const VMAX = 57, ALAT = 33, DEC = 24;
  for (let k = 0; k < N; k++) T.VP[k] = Math.min(VMAX, Math.sqrt(ALAT / Math.max(Math.abs(T.KS[k]), 1e-4)));
  for (let r = 0; r < 2; r++) for (let k = N - 1; k >= 0; k--) T.VP[k] = Math.min(T.VP[k], Math.sqrt(T.VP[(k + 1) % N] ** 2 + 2 * DEC * T.DS));
  // two raised bridge sections: the road climbs over the water on pillars, boats sail underneath
  T.H = new Float32Array(N); T.BR = [];
  for (const fc of [.37, .7]) { const c = fc * L; T.BR.push(c); for (let k = 0; k < N; k++) { let d = Math.abs(k * T.DS - c); d = Math.min(d, L - d); T.H[k] = Math.max(T.H[k], 7.5 * (1 - smooth(30, 88, d))); } }
  // camera azimuth: start straight runs left -> right, slightly diagonal
  T.AZ = Math.atan2(-T.TZ[0], T.TX[0]) + 0.36;
  const fx = -Math.sin(T.AZ), fz = -Math.cos(T.AZ);
  T.FAR = Math.sign(T.NX[0] * fx + T.NZ[0] * fz) || 1; // lateral side of start straight away from the camera
}
function nearest(x, z) {
  let best = 1e18, bi = 0; const X = T.X, Z = T.Z;
  for (let i = 0; i < T.N; i++) { const dx = x - X[i], dz = z - Z[i], d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } }
  const dx = x - X[bi], dz = z - Z[bi];
  let s = bi * T.DS + dx * T.TX[bi] + dz * T.TZ[bi]; s = ((s % T.L) + T.L) % T.L;
  return { i: bi, lat: dx * T.NX[bi] + dz * T.NZ[bi], s, d: Math.sqrt(best) };
}
function trackPoint(s, lat = 0) {
  const fi = (((s % T.L) + T.L) % T.L) / T.DS, i0 = Math.floor(fi) % T.N, i1 = (i0 + 1) % T.N, f = fi - Math.floor(fi);
  const nx = lerp(T.NX[i0], T.NX[i1], f), nz = lerp(T.NZ[i0], T.NZ[i1], f);
  return { x: lerp(T.X[i0], T.X[i1], f) + nx * lat, z: lerp(T.Z[i0], T.Z[i1], f) + nz * lat, i: i0, h: Math.atan2(lerp(T.TX[i0], T.TX[i1], f), lerp(T.TZ[i0], T.TZ[i1], f)), y: lerp(T.H[i0], T.H[i1], f) };
}
function tunD(s) { return s - TP.TUN.c; }
function tunW(d) { const u = Math.abs(d) / TP.TUN.Ls; return u > .96 ? -1 : TP.TUN.W * Math.sqrt(1 - u * u); }
function inTunnelLand(x, z, m = 0) { if (!TP) return false; const q = pathNearest(TP, x, z, 60 + m); if (!q) return false; const d = tunD(q.s); if (Math.abs(d) > TP.TUN.Ls * .96 + m) return false; const u = clamp(Math.abs(d) / TP.TUN.Ls, 0, 1); return Math.abs(q.lat) < HW + .3 + Math.max(TP.TUN.W * Math.sqrt(1 - u * u), 6) + m; }
function hAtTrack(s) { const fi = (((s % T.L) + T.L) % T.L) / T.DS, i0 = Math.floor(fi) % T.N, f = fi - Math.floor(fi); return lerp(T.H[i0], T.H[(i0 + 1) % T.N], f); }
function ribbonGeo(la, lb, ya, yb, vs) {
  const n = T.N, pos = new Float32Array((n + 1) * 6), uv = new Float32Array((n + 1) * 4), idx = [];
  for (let k = 0; k <= n; k++) {
    const i = k % n, x = T.X[i], z = T.Z[i], nx = T.NX[i], nz = T.NZ[i];
    pos.set([x + nx * la, ya, z + nz * la, x + nx * lb, yb, z + nz * lb], k * 6);
    const v = k * T.DS / vs; uv.set([0, v, 1, v], k * 4);
    if (k < n) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const gateRings = []; const startLights = [];
// ---- shared world look: matte slate diorama under moonlight ----
const MAT = {};
let foamTex;
function makeWorldMats() {
  const asphalt = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#e9ebef'; g.fillRect(0, 0, w, h); for (let i = 0; i < 16000; i++) { const v = 190 + rand() * 65 | 0; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(rand() * w, rand() * h, 1.5, 1.5); } }, { repeat: true });
  asphalt.repeat.set(1, 1);
  foamTex = canvasTex(128, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(.06, 'rgba(255,255,255,.28)'); gr.addColorStop(.3, 'rgba(255,255,255,.04)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const u = Math.pow(rand(), 2.6), x = u * w, y = rand() * h; g.fillStyle = `rgba(255,255,255,${(1 - u) * .5 * rand()})`; g.beginPath(); g.ellipse(x, y, .6 + rand() * 1.4, 2 + rand() * 7, 0, 0, Math.PI * 2); g.fill(); }
  }, { repeat: true });
  MAT.road = new THREE.MeshStandardMaterial({ color: '#3a3e47', map: asphalt, roughness: .86, metalness: .04 });
  MAT.curb = new THREE.MeshStandardMaterial({ color: '#484d57', roughness: .62, metalness: .08, side: THREE.DoubleSide });
  MAT.ground = new THREE.MeshStandardMaterial({ color: '#3a3e47', map: asphalt, roughness: .84, metalness: .04, side: THREE.DoubleSide });
  MAT.bld = new THREE.MeshStandardMaterial({ color: '#363b45', roughness: .74, metalness: .08 });
  MAT.led = new THREE.MeshBasicMaterial({ color: new C3(3.2, 3.35, 3.7) });
  MAT.foam = new THREE.MeshBasicMaterial({ map: foamTex, color: '#d4e0f4', transparent: true, opacity: .42, depthWrite: false });
}
// generic path: {N, X, Z, TX, TZ, NX, NZ, DS, closed}
function makePath(xs, zs, closed) {
  const N = xs.length, P = { N, closed, X: Float32Array.from(xs), Z: Float32Array.from(zs), TX: new Float32Array(N), TZ: new Float32Array(N), NX: new Float32Array(N), NZ: new Float32Array(N) };
  let len = 0;
  for (let i = 0; i < N; i++) {
    const a = closed ? (i - 1 + N) % N : Math.max(0, i - 1), b = closed ? (i + 1) % N : Math.min(N - 1, i + 1);
    let tx = P.X[b] - P.X[a], tz = P.Z[b] - P.Z[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    P.TX[i] = tx; P.TZ[i] = tz; P.NX[i] = -tz; P.NZ[i] = tx;
    if (i) len += Math.hypot(P.X[i] - P.X[i - 1], P.Z[i] - P.Z[i - 1]);
  }
  P.DS = len / Math.max(1, N - 1); P.len = len;
  P.x0 = Math.min(...P.X); P.x1 = Math.max(...P.X); P.z0 = Math.min(...P.Z); P.z1 = Math.max(...P.Z);
  return P;
}
function circlePath(cx, cz, n = 72) {
  const P = { N: n, closed: true, X: new Float32Array(n).fill(cx), Z: new Float32Array(n).fill(cz), TX: new Float32Array(n), TZ: new Float32Array(n), NX: new Float32Array(n), NZ: new Float32Array(n), DS: 1 };
  for (let k = 0; k < n; k++) { const a = -k / n * Math.PI * 2; P.NX[k] = Math.cos(a); P.NZ[k] = Math.sin(a); P.TX[k] = Math.sin(a); P.TZ[k] = -Math.cos(a); }
  return P;
}
function sweepGeo(P, prof, vs = 20, dsOverride, gap) {
  const M = prof.length, cnt = P.closed ? P.N + 1 : P.N, ds = dsOverride || P.DS;
  const pos = new Float32Array(cnt * M * 3), uv = new Float32Array(cnt * M * 2), idx = [];
  for (let k = 0; k < cnt; k++) { const i = k % P.N, h = P.H ? P.H[i] : 0, gp = gap && gap[i]; for (let j = 0; j < M; j++) { const [l, y, m] = prof[j], o = k * M + j; pos[o * 3] = P.X[i] + P.NX[i] * l; pos[o * 3 + 1] = gp ? (m === 'f' ? -2.5 : ROAD_Y + h - .09) : m === 'b' && P.NOWALL && P.NOWALL[i] ? ROAD_Y + h - .03 : m === 'b' ? (h >= 0 ? lerp(y, ROAD_Y + h - 1.25, smooth(.6, 1.8, h)) : lerp(y, ROAD_Y + .3, smooth(-.05, -.5, h))) : m === 'f' ? (h > .5 || h < -.05 ? -2.5 : y) : m === 'u' ? ROAD_Y + h - 1.25 : y + h; pos[o * 3 + 2] = P.Z[i] + P.NZ[i] * l; uv[o * 2] = j / (M - 1); uv[o * 2 + 1] = k * ds / vs; } }
  for (let k = 0; k < cnt - 1; k++) for (let j = 0; j < M - 1; j++) { const a = k * M + j, b = a + 1, c = a + M, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const edgeProf = w => [[w - .55, ROAD_Y], [w - .42, ROAD_Y + .1], [w - .25, ROAD_Y + .17], [w + .12, ROAD_Y + .17], [w + .28, ROAD_Y + .06], [w + .3, -3.2, 'b']];
const mirrorProf = p => p.map(([l, y, m]) => [-l, y, m]).reverse();
const LED = [], FOAM = [], CURBS = [], TOPS = [];
function ledsAlong(P, lat, y, spacing, sides = [-1, 1]) {
  const step = Math.max(1, Math.round(spacing / P.DS));
  for (let i = 0; i < P.N; i += step) for (const s of sides) if (!((s > 0 ? P.GAPL : P.GAPR) || [])[i]) LED.push([P.X[i] + P.NX[i] * lat * s, y + (P.H ? P.H[i] : 0), P.Z[i] + P.NZ[i] * lat * s, Math.atan2(P.TX[i], P.TZ[i])]);
}
// a full road (top, both curbs with walls, LED markers, foam) along a path
function addRoad(P, w, opts = {}) {
  TOPS.push(sweepGeo(P, [[-(w - .5), ROAD_Y], [w - .5, ROAD_Y]], 24));
  CURBS.push(sweepGeo(P, edgeProf(w), 24, undefined, P.GAPL), sweepGeo(P, mirrorProf(edgeProf(w)), 24, undefined, P.GAPR));
  ledsAlong(P, w + .29, ROAD_Y + .03, opts.led || 13);
  FOAM.push(sweepGeo(P, [[w + .3, .04, 'f'], [w + 1.7, .04, 'f']], 6, undefined, P.GAPL), sweepGeo(P, [[-(w + .3), .04, 'f'], [-(w + 1.7), .04, 'f']], 6, undefined, P.GAPR));
  if (!P.H) return;
  // bridge deck underside + pillars standing in the water (solid for boats)
  CURBS.push(sweepGeo(P, [[w + .3, 0, 'u'], [-(w + .3), 0, 'u']], 24));
  const step = opts.pillar, lat = opts.pillarLat || 0, r = opts.pillarR || .9; if (!step) return;
  let last = -1e9;
  for (let i = 0; i < P.N; i++) {
    if (P.H[i] < 2.8 || i * P.DS - last < step) continue; last = i * P.DS;
    const top = ROAD_Y + P.H[i] - 1.15, hd = Math.atan2(P.TX[i], P.TZ[i]);
    for (const sd of lat ? [-1, 1] : [0]) {
      const x = P.X[i] + P.NX[i] * lat * sd, z = P.Z[i] + P.NZ[i] * lat * sd;
      CURBS.push(new THREE.CylinderGeometry(r, r * 1.18, top + 3, 24).translate(x, (top - 3) / 2, z));
      WCOL.push({ t: 'c', cx: x, cz: z, e: r + 1, r });
    }
    CURBS.push(new THREE.BoxGeometry(2 * lat + r * 2.6, .7, r * 2.2).rotateY(hd).translate(P.X[i], top - .3, P.Z[i]));
  }
  // slim lamp posts along the high part of the bridge
  last = -1e9;
  for (let i = 0; i < P.N; i++) {
    if (P.H[i] < 3.5 || i * P.DS - last < (opts.lamp || 36)) continue; last = i * P.DS;
    for (const sd of [-1, 1]) {
      const l = (w + .05) * sd, x = P.X[i] + P.NX[i] * l, z = P.Z[i] + P.NZ[i] * l, y = ROAD_Y + P.H[i] + .17;
      CURBS.push(new THREE.CylinderGeometry(.07, .1, 3.4, 8).translate(x, y + 1.7, z));
      CURBS.push(new THREE.BoxGeometry(.12, .1, 1.1).translate(0, 0, -.35).rotateY(Math.atan2(-P.NX[i] * sd, -P.NZ[i] * sd)).translate(x, y + 3.4, z));
      LED.push([x - P.NX[i] * sd * .7, y + 3.32, z - P.NZ[i] * sd * .7, Math.atan2(P.TX[i], P.TZ[i])]);
      colliders.push({ t: 'c', cx: x, cz: z, e: 1.2, r: .12 });
    }
  }
}
function finishWorldGeometry() {
  const top = new THREE.Mesh(mergeGeometries(TOPS), MAT.road); top.receiveShadow = true; world.add(top);
  const curb = new THREE.Mesh(mergeGeometries(CURBS), MAT.curb); curb.receiveShadow = true; curb.castShadow = true; world.add(curb);
  const foam = new THREE.Mesh(mergeGeometries(FOAM), MAT.foam); foam.renderOrder = 1; world.add(foam);
  const leds = new THREE.InstancedMesh(new THREE.BoxGeometry(.08, .08, 1.05), MAT.led, LED.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new V3(1, 1, 1);
  LED.forEach(([x, y, z, h], i) => { q.setFromAxisAngle(UP, h); m4.compose(new V3(x, y, z), q, one); leds.setMatrixAt(i, m4); });
  world.add(leds);
}
// ---------------- underground on the middle route: trench, arched cave tube and a round domed cavern ----------------
let caveCover = null; const fadeMats = []; const CAVE = { x: 0, z: 0, r: 20, h: -9, side: 1 }; const CAFE = {};
function stripGeo(A, B) {
  const n = A.length, pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), ind = [];
  for (let k = 0; k < n; k++) { pos.set(A[k], k * 6); pos.set(B[k], k * 6 + 3); uv.set([0, k / 4, 1, k / 4], k * 4); if (k) { const a = (k - 1) * 2; ind.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ind); g.computeVertexNormals(); return g;
}
// grid surface from rows of points; normals flipped to face `inside(p)` (a point the surface should face)
function gridGeo(rows, face) {
  const R = rows.length, C = rows[0].length, pos = [], uv = [], ind = [];
  rows.forEach((row, r) => row.forEach((p, c) => { pos.push(p[0], p[1], p[2]); uv.push(c / (C - 1), r / Math.max(1, R - 1)); }));
  for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) { const a = r * C + c, b = a + 1, d = a + C, e = d + 1; ind.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ind); g.computeVertexNormals();
  const mr = Math.floor(R / 2), mc = Math.floor(C / 2), k = (mr * C + mc) * 3, n = g.attributes.normal, f = face(rows[mr][mc]);
  if ((f[0] - pos[k]) * n.getX(mr * C + mc) + (f[1] - pos[k + 1]) * n.getY(mr * C + mc) + (f[2] - pos[k + 2]) * n.getZ(mr * C + mc) < 0) { for (let i = 0; i < ind.length; i += 3) { const t = ind[i + 1]; ind[i + 1] = ind[i + 2]; ind[i + 2] = t; } g.setIndex(ind); g.computeVertexNormals(); }
  return g;
}
function circLat(i, R) { const px = TP.X[i] - CAVE.x, pz = TP.Z[i] - CAVE.z, b = px * TP.NX[i] + pz * TP.NZ[i], c = px * px + pz * pz - R * R, D = b * b - c; if (D < 0) return null; const s = Math.sqrt(D); return [-b - s, -b + s]; }
const VW = HW + .3, VWALL = 1.6, VRISE = 3.4, VRA = (VW * VW + VRISE * VRISE) / (2 * VRISE);
function vaultProfile(k = 1, n = 22) { const pts = [[-VW, 0], [-VW, VWALL]]; for (let j = 1; j < n; j++) { const l = -VW + 2 * VW * j / n; pts.push([l, VWALL + Math.sqrt(VRA * VRA - l * l) - (VRA - VRISE)]); } pts.push([VW, VWALL], [VW, 0]); return pts.map(([l, y]) => [l * k, y * k]); }
function buildTunnelIsland() {
  const TU = TP.TUN, n0 = Math.max(0, Math.round((TU.c - TU.Ls * .96) / TP.DS)), n1 = Math.min(TP.N - 1, Math.round((TU.c + TU.Ls * .96) / TP.DS)), idx = [];
  for (let k = n0; k <= n1; k++) idx.push(k);
  const S = i => tunD(i * TP.DS), at = (i, lat, y) => [TP.X[i] + TP.NX[i] * lat, y, TP.Z[i] + TP.NZ[i] * lat], CR = CAVE.r, CRc = CR + .7, yF = ROAD_Y + CAVE.h;
  const ext = (i, sd) => { if (Math.abs(S(i)) > TU.roof) return VW; const L = circLat(i, CRc); let e = VW; if (L) e = Math.max(e, sd > 0 ? L[1] : -L[0]); return e; };
  // ground on both sides of the trench (the part over the cave is the fading cover)
  for (const sd of [1, -1]) CURBS.push(stripGeo(idx.map(i => at(i, sd * ext(i, sd), ROAD_Y)), idx.map(i => at(i, sd * Math.max(ext(i, sd) + .5, VW + Math.max(0, tunW(S(i)))), ROAD_Y))));
  for (const sd of [1, -1]) {
    const ring = [], a = idx[0], b = idx[idx.length - 1], Wa = tunW(S(a)), Wb = tunW(S(b));
    for (let t = 0; t <= 8; t++) ring.push(at(a, sd * (HW + 1.2 + (Wa - .9) * t / 8), 0));
    for (let k = 1; k < idx.length - 1; k++) ring.push(at(idx[k], sd * (VW + tunW(S(idx[k]))), 0));
    for (let t = 8; t >= 0; t--) ring.push(at(b, sd * (HW + 1.2 + (Wb - .9) * t / 8), 0));
    const pts = sd > 0 ? ring : ring.reverse(), P = makePath(pts.map(p => p[0]), pts.map(p => p[2]), false);
    CURBS.push(sweepGeo(P, edgeProf(0), 24)); ledsAlong(P, .29, ROAD_Y + .03, 9, [1]); FOAM.push(sweepGeo(P, [[.3, .04], [1.7, .04]], 6));
  }
  const ri = idx.filter(i => Math.abs(S(i)) <= TU.roof);
  const coverMat = MAT.curb.clone(); coverMat.transparent = true; coverMat.side = THREE.DoubleSide; fadeMats.push(coverMat);
  caveCover = new THREE.Mesh(stripGeo(ri.map(i => at(i, -ext(i, -1), ROAD_Y + .004)), ri.map(i => at(i, ext(i, 1), ROAD_Y + .004))), coverMat); caveCover.castShadow = caveCover.receiveShadow = true; caveCover.renderOrder = 2; world.add(caveCover);
  // rock: arched tube, cavern wall and dome (faces point inward, so from above you look straight into the cave)
  const rockTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#4a505c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { const v = 50 + rand() * 60 | 0; g.fillStyle = `rgba(${v},${v + 4},${v + 12},${.25 + rand() * .4})`; const s = 2 + rand() * 9; g.fillRect(rand() * w, rand() * h, s, s * .6); } }, { repeat: true });
  rockTex.repeat.set(3, 2);
  const rock = new THREE.MeshStandardMaterial({ color: '#59606e', map: rockTex, roughness: .96, metalness: 0, emissive: '#0d1320' });
  const caveG = [], ledG = [], prof = vaultProfile(), tube = (pts, r) => ledG.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(...p))), Math.max(8, pts.length * 2), r, 6, false));
  const runs = []; let cur = [];
  for (const i of ri) { const inside = Math.hypot(TP.X[i] - CAVE.x, TP.Z[i] - CAVE.z) < CR - 1.5; if (inside) { if (cur.length) runs.push(cur); cur = []; } else cur.push(i); }
  if (cur.length) runs.push(cur);
  for (const run of runs) {
    caveG.push(gridGeo(run.map(i => prof.map(([l, y]) => at(i, l, ROAD_Y + TP.H[i] + y))), p => { const i = run[Math.floor(run.length / 2)]; return at(i, 0, ROAD_Y + TP.H[i] + 2.2); }));
    for (let k = 3; k < run.length - 2; k += 6) { const i = run[k]; tube(vaultProfile(.95).map(([l, y]) => at(i, l, ROAD_Y + TP.H[i] + y)), .07); }
    // portal: stone face from the arch up to the ground + a glowing arch outline
    const e = Math.abs(S(run[0])) > Math.abs(S(run[run.length - 1])) ? run[0] : run[run.length - 1], ry = ROAD_Y + TP.H[e];
    CURBS.push(stripGeo(prof.map(([l, y]) => at(e, l, ry + y)), prof.map(([l]) => at(e, l, ROAD_Y + .02))));
    tube(vaultProfile(1.02).map(([l, y]) => at(e, l, ry + y)), .13);
  }
  // the round cavern
  const C = new V3(CAVE.x, 0, CAVE.z), WH = 5.4, RISE = 3.2, RS = (CR * CR + RISE * RISE) / (2 * RISE), dome = rho => yF + WH + Math.sqrt(RS * RS - rho * rho) - (RS - RISE);
  const NA = 120, ang = k => k / NA * Math.PI * 2, rim = k => [C.x + Math.cos(ang(k)) * CR, C.z + Math.sin(ang(k)) * CR];
  const open = k => { const [x, z] = rim(k), q = pathNearest(TP, x, z); return Math.abs(q.lat) < VW - .2 && Math.abs(tunD(q.s)) < CR + 2; };
  let wr = []; const wallRuns = [];
  for (let k = 0; k <= NA; k++) { if (open(k % NA)) { if (wr.length > 1) wallRuns.push(wr); wr = []; } else wr.push(k); }
  if (wr.length > 1) wallRuns.push(wr);
  if (wallRuns.length > 1 && wallRuns[0][0] === 0 && wallRuns[wallRuns.length - 1].at(-1) === NA) { const last = wallRuns.pop(); wallRuns[0] = last.concat(wallRuns[0].slice(1)); }
  for (const run of wallRuns) caveG.push(gridGeo(run.map(k => { const [x, z] = rim(k); return [[x, yF - .05, z], [x, yF + WH, z]]; }), () => [C.x, yF + 2, C.z]));
  const drows = []; for (let r = 0; r <= 14; r++) { const rho = CR * (1 - r / 14) + .01, row = []; for (let k = 0; k <= NA; k++) row.push([C.x + Math.cos(ang(k)) * rho, dome(rho), C.z + Math.sin(ang(k)) * rho]); drows.push(row); }
  caveG.push(gridGeo(drows, () => [C.x, yF, C.z]));
  const caveMesh = new THREE.Mesh(mergeGeometries(caveG), rock); caveMesh.castShadow = caveMesh.receiveShadow = true; world.add(caveMesh);
  const floorTex = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#2c313b'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5000; i++) { const v = 30 + rand() * 50 | 0; g.fillStyle = `rgba(${v},${v + 3},${v + 10},.6)`; const s = 2 + rand() * 12; g.beginPath(); g.ellipse(rand() * w, rand() * h, s, s * .7, rand() * 3, 0, 7); g.fill(); } });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(CR, 96), new THREE.MeshStandardMaterial({ map: floorTex, roughness: .95, emissive: '#0a101a' })); floor.rotation.x = -Math.PI / 2; floor.position.set(C.x, yF - .03, C.z); floor.receiveShadow = true; world.add(floor);
  // light: rings, meridian ribs, oculus
  for (const [rho, y] of [[CR - .15, yF + .12], [CR - .25, yF + WH - .1]]) { const pts = []; for (let k = 0; k <= 96; k++) { const a = k / 96 * Math.PI * 2; pts.push([C.x + Math.cos(a) * rho, y, C.z + Math.sin(a) * rho]); } tube(pts, .09); }
  for (let m = 0; m < 12; m++) { const a = m / 12 * Math.PI * 2 + .13, pts = []; for (let r = 0; r <= 12; r++) { const rho = (CR - .3) * (1 - r / 12 * .9); pts.push([C.x + Math.cos(a) * rho, dome(rho) - .15, C.z + Math.sin(a) * rho]); } tube(pts, .06); }
  { const pts = []; for (let k = 0; k <= 40; k++) { const a = k / 40 * Math.PI * 2; pts.push([C.x + Math.cos(a) * 2, dome(2) - .12, C.z + Math.sin(a) * 2]); } tube(pts, .1); }
  world.add(new THREE.Mesh(mergeGeometries(ledG), new THREE.MeshBasicMaterial({ color: new C3(1.05, 1.5, 1.85) })));
  // crystals, stalagmites, stalactites
  const cry = [], ok = (x, z) => { const q = pathNearest(TP, x, z); return !(Math.abs(q.lat) < VW + 2.5 && Math.abs(tunD(q.s)) < CR + 3); };
  for (let k = 0; k < 26; k++) {
    const a = rand() * Math.PI * 2, rho = 13.5 + rand() * 5, x = C.x + Math.cos(a) * rho, z = C.z + Math.sin(a) * rho; if (!ok(x, z)) continue;
    if (k % 2) { for (let j = 0; j < 3 + (rand() * 3 | 0); j++) { const hgt = 1.2 + rand() * 2.2; cry.push(new THREE.OctahedronGeometry(1, 0).scale(.32, hgt, .32).rotateZ((rand() - .5) * .9).rotateX((rand() - .5) * .9).translate(x + (rand() - .5) * 1.4, yF + hgt * .55, z + (rand() - .5) * 1.4)); }
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: new C3(.15, .55, .7), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); gl.position.set(x, yF + 1.2, z); gl.scale.setScalar(7); world.add(gl); }
    else { const r = .8 + rand() * .8, hgt = 2 + rand() * 2.5; BLD.push(new THREE.ConeGeometry(r, hgt, 7).translate(x, yF + hgt / 2, z)); colliders.push({ t: 'c', cx: x, cz: z, e: r + 1, r: r * .8, y0: yF - 1, y1: yF + 3 }); }
  }
  for (let k = 0; k < 34; k++) { const a = rand() * Math.PI * 2, rho = 4 + rand() * 14.5, x = C.x + Math.cos(a) * rho, z = C.z + Math.sin(a) * rho, len = 1.2 + rand() * 2.2; BLD.push(new THREE.ConeGeometry(.3 + rand() * .4, len, 6).rotateX(Math.PI).translate(x, dome(rho) - len / 2 + .1, z)); }
  world.add(new THREE.Mesh(mergeGeometries(cry), new THREE.MeshBasicMaterial({ color: new C3(.6, 2.4, 2.9) })));
  // light strips along the sunken walls of the open trench
  for (let k = 0; k < idx.length; k += 3) { const i = idx[k], h = TP.H[i]; if (h > -2.4 || Math.abs(S(i)) <= TU.roof) continue; for (const sd of [1, -1]) { const p = at(i, sd * (HW + .22), ROAD_Y + h + 1.1); LED.push([p[0], p[1], p[2], Math.atan2(TP.TX[i], TP.TZ[i])]); } }
  // trees and a few low buildings on the ground beside the trench
  for (let k = 6; k < idx.length - 6; k += 9) {
    const i = idx[k], W = tunW(S(i)); if (W < 14) continue;
    for (const sd of [1, -1]) {
      if (rand() < .35) continue; const lat = sd * (HW + 6 + rand() * (W - 11)), p = at(i, lat, 0);
      if (Math.hypot(p[0] - C.x, p[2] - C.z) < CR + 12 || (sd > 0 && S(i) > -120 && S(i) < -76)) continue;
      if (rand() < .22) addBox(p[0], p[2], 5 + rand() * 3, 5 + rand() * 3, 4 + rand() * 5, ROAD_Y, true, Math.atan2(TP.TX[i], TP.TZ[i])); else addTree(p[0], p[2], .8 + rand() * .35);
    }
  }
  buildTowers();
}
// ---- knockable café props (tables, chairs, parasols) ----
const PROPS = [];
function addProp(g, r, lie, kind) { PROPS.push({ g, home: g.position.clone(), hrot: g.rotation.clone(), vel: new V3(), av: new V3(), state: 'home', t: 0, r, lie, kind, snd: -9 }); }
function propSound(B, k) { if (simTime - B.snd < .08 || k < .05) return; B.snd = simTime; const p = B.g.position, a = sndAt(p.x, p.y, p.z); if (B.kind === 'table') sfx.barrel(k * .6 * a.g, a.pan); else sfx.brick(k * (B.kind === 'parasol' ? .45 : .65) * a.g, a.pan); }
function propReturn(B) { B.state = 'return'; B.t = 0; B.from = B.g.position.clone(); B.fromRot = B.g.rotation.clone(); }
function updateProps(dt) {
  for (const B of PROPS) {
    const p = B.g.position, r = B.g.rotation;
    if (B.state === 'home' || B.state === 'rest') for (const V of VEH) {
      if (V.phys !== 'car' || !V.rig.visible || Math.abs(p.y - V.pos.y) > 2.5) continue;
      const vsp = Math.hypot(V.vel.x, V.vel.z), dx = p.x - V.pos.x, dz = p.z - V.pos.z, d = Math.hypot(dx, dz) || 1;
      if (d < B.r + 1.5 && vsp > 1.2) {
        const k = .8 + rand() * .5; B.state = 'fly'; B.t = 0;
        B.vel.set(V.vel.x * k + dx / d * 3, 3 + vsp * .25 + rand() * 3, V.vel.z * k + dz / d * 3); B.av.set((rand() - .5) * vsp * .6, (rand() - .5) * vsp * .4, (rand() - .5) * vsp * .6);
        propSound(B, .4 + vsp / 40); burst(p.x, p.y + .6, p.z, new C3(.8, .7, .55), 8, 5); if (V === player) shake = Math.min(1, shake + .06); break;
      }
    }
    if (B.state === 'fly') {
      B.t += dt; B.vel.y -= 24 * dt; p.addScaledVector(B.vel, dt); r.x += B.av.x * dt; r.y += B.av.y * dt; r.z += B.av.z * dt;
      const L = probeLand(p.x, p.z, Infinity, p.y), land = L.d < -.2, gy = ROAD_Y + (land ? L.h : 0);
      if (land && p.y < gy + .15 && B.vel.y < 0 && p.y > gy - 2.5) {
        const imp = -B.vel.y; propSound(B, imp / 12); p.y = gy + .15; B.vel.y *= -.3; B.vel.x *= .6; B.vel.z *= .6; B.av.multiplyScalar(.5);
        if (imp < 3 && Math.hypot(B.vel.x, B.vel.z) < 3) { B.state = 'rest'; B.t = 0; const up = B.kind === 'chair' && rand() < .35; r.x = up ? 0 : (rand() < .5 ? 1 : -1) * Math.PI / 2; r.z = 0; p.y = gy + (up ? 0 : B.lie); }
      } else if (!land && p.y < .2) { B.state = 'float'; B.t = 0; B.vel.multiplyScalar(.4); B.vel.y = 0; splash(p.x, p.z, .15); const a = sndAt(p.x, 0, p.z); sfx.wsplash(.8 * a.g, a.pan, B.kind === 'parasol' ? .8 : B.kind === 'table' ? .7 : .5); }
      if (B.t > 9) propReturn(B);
    } else if (B.state === 'float') {
      B.t += dt; B.vel.multiplyScalar(Math.exp(-.7 * dt)); p.x += B.vel.x * dt; p.z += B.vel.z * dt; p.y = damp(p.y, .05 + Math.sin(simTime * 2 + B.home.x) * .06, 4, dt); r.x = damp(r.x, Math.PI / 2, 3, dt);
      if (B.t > 8) propReturn(B);
    } else if (B.state === 'rest') { B.t += dt; if (B.t > 6) propReturn(B); }
    else if (B.state === 'return') {
      B.t += dt / 1.5; const e = ease(clamp(B.t, 0, 1)); p.lerpVectors(B.from, B.home, e); p.y += Math.sin(Math.PI * e) * 4;
      r.set(lerp(B.fromRot.x, B.hrot.x, e), lerp(B.fromRot.y, B.hrot.y + Math.round((B.fromRot.y - B.hrot.y) / (2 * Math.PI)) * 2 * Math.PI, e), lerp(B.fromRot.z, B.hrot.z, e));
      if (B.t >= 1) { B.state = 'home'; p.copy(B.home); r.copy(B.hrot); propSound(B, .25); }
    }
  }
}
// cut the water away where the road and the cave are below sea level
function buildWaterHole() {
  const ids = []; for (let i = 0; i < TP.N; i++) if (TP.H[i] < -.02) ids.push(i); if (!ids.length) return;
  const m = HW + 1.4; let x0 = CAVE.x - CAVE.r - 4, x1 = CAVE.x + CAVE.r + 4, z0 = CAVE.z - CAVE.r - 4, z1 = CAVE.z + CAVE.r + 4;
  for (const i of ids) for (const s of [-m, m]) { const x = TP.X[i] + TP.NX[i] * s, z = TP.Z[i] + TP.NZ[i] * s; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  x0 -= 4; z0 -= 4; x1 += 4; z1 += 4;
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), sx = 1024 / (x1 - x0), sz = 1024 / (z1 - z0);
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#fff';
  const P = (i, s) => [(TP.X[i] + TP.NX[i] * s - x0) * sx, (TP.Z[i] + TP.NZ[i] * s - z0) * sz];
  for (let k = 0; k < ids.length - 1; k++) { const a = ids[k], b = ids[k + 1]; if (b !== a + 1) continue; g.beginPath(); g.moveTo(...P(a, -m)); g.lineTo(...P(a, m)); g.lineTo(...P(b, m)); g.lineTo(...P(b, -m)); g.closePath(); g.fill(); }
  g.beginPath(); g.ellipse((CAVE.x - x0) * sx, (CAVE.z - z0) * sz, (CAVE.r + 1.5) * sx, (CAVE.r + 1.5) * sz, 0, 0, 7); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.LinearFilter;
  const U = water.material.uniforms; U.uHole = { value: tex }; U.uHoleBox = { value: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) };
  water.material.fragmentShader = 'uniform sampler2D uHole; uniform vec4 uHoleBox;\n' + water.material.fragmentShader.replace('void main() {', 'void main() {\n vec2 hq = (worldPosition.xz - uHoleBox.xy) * uHoleBox.zw; if (hq.x > 0. && hq.y > 0. && hq.x < 1. && hq.y < 1. && texture2D(uHole, hq).r > .5) discard;');
  water.material.needsUpdate = true;
}

// café right on the water, beside the waterfront route: deck, kiosk, black parasols and chairs you can knock over
function cafeFrame() {
  const P = WR; if (!P) return;
  let ic = 0, bd = 1e18; for (let i = 0; i < P.N; i++) { const d = (P.X[i] - 352) ** 2 + (P.Z[i] - 150) ** 2; if (d < bd) { bd = d; ic = i; } }
  const sd = Math.hypot(P.X[ic] + P.NX[ic] * 30, P.Z[ic] + P.NZ[ic] * 30) > Math.hypot(P.X[ic] - P.NX[ic] * 30, P.Z[ic] - P.NZ[ic] * 30) ? 1 : -1;
  const tx = P.TX[ic], tz = P.TZ[ic], nx = P.NX[ic] * sd, nz = P.NZ[ic] * sd, ox = P.X[ic] + nx * (HW + .3), oz = P.Z[ic] + nz * (HW + .3);
  const cp = (a, b, y = ROAD_Y) => new V3(ox + tx * a + nx * b, y, oz + tz * a + nz * b);
  Object.assign(CAFE, { tx, tz, nx, nz, cp, ic, sd, HL: 17, DP: 20 });
  const c = cp(0, (CAFE.DP - 1.2) / 2);
  LANDBOX.push({ block: true, cafe: true, cx: c.x, cz: c.z, tx, tz, bx: nx, bz: nz, hl: CAFE.HL, hd: (CAFE.DP + 1.2) / 2 });
  const gap = sd > 0 ? P.GAPL : P.GAPR;
  for (let i = 0; i < P.N; i++) { const x = P.X[i] + P.NX[i] * sd * HW - ox, z = P.Z[i] + P.NZ[i] * sd * HW - oz, a = x * tx + z * tz; if (Math.abs(a) < CAFE.HL - .5 && Math.abs(i - ic) < 40) gap[i] = 1; }
}
function buildCafe() {
  if (!CAFE.cp) return;
  const { cp, nx, nz, HL, DP } = CAFE, yaw = Math.atan2(nx, nz), grp = new THREE.Group(); world.add(grp); CAFE.grp = grp;
  // the plot: road on one side, water on the other three
  const sh = new THREE.Shape(); sh.moveTo(-HL, -1.4); sh.lineTo(HL, -1.4); sh.lineTo(HL, DP - 4); sh.absarc(HL - 4, DP - 4, 4, 0, Math.PI / 2); sh.lineTo(-HL + 4, DP); sh.absarc(-HL + 4, DP - 4, 4, Math.PI / 2, Math.PI); sh.closePath();
  const tg = new THREE.ShapeGeometry(sh, 12), tp = tg.attributes.position; for (let i = 0; i < tp.count; i++) { const p = cp(tp.getX(i), tp.getY(i)); tp.setXYZ(i, p.x, p.y, p.z); } tg.computeVertexNormals(); CURBS.push(tg);
  const ring = []; for (let b = -.4; b < DP - 4; b += 1) ring.push([-HL, b]); for (let k = 0; k <= 8; k++) { const a = Math.PI - k / 8 * Math.PI / 2; ring.push([-HL + 4 + Math.cos(a) * 4, DP - 4 + Math.sin(a) * 4]); }
  for (let a = -HL + 5; a < HL - 4; a += 1) ring.push([a, DP]); for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 - k / 8 * Math.PI / 2; ring.push([HL - 4 + Math.cos(a) * 4, DP - 4 + Math.sin(a) * 4]); } for (let b = DP - 5; b >= -.4; b -= 1) ring.push([HL, b]);
  let pts = ring.map(([a, b]) => cp(a, b)), Pc = makePath(pts.map(p => p.x), pts.map(p => p.z), false); const m = Pc.N >> 1, cc = cp(0, DP / 2);
  if ((Pc.X[m] - cc.x) * Pc.NX[m] + (Pc.Z[m] - cc.z) * Pc.NZ[m] < 0) { pts = pts.reverse(); Pc = makePath(pts.map(p => p.x), pts.map(p => p.z), false); }
  CURBS.push(sweepGeo(Pc, edgeProf(0), 24)); ledsAlong(Pc, .29, ROAD_Y + .03, 9, [1]); FOAM.push(sweepGeo(Pc, [[.3, .04], [1.7, .04]], 6));
  const mat = o => new THREE.MeshStandardMaterial({ roughness: .8, ...o }), put = (geo, m2, p, ry = yaw) => { const o = new THREE.Mesh(geo, m2); o.position.copy(p); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; grp.add(o); return o; };
  const wood = mat({ color: '#5a4636', roughness: .9 }), white = mat({ color: '#c9c4ba' }), dark = mat({ color: '#1b1e25', metalness: .4, roughness: .5 }), black = mat({ color: '#0d0e11', roughness: .45, metalness: .25 }), canopyM = mat({ color: '#111317', side: THREE.DoubleSide, roughness: .55, metalness: .1 });
  put(new THREE.BoxGeometry(29, .14, 12.4), wood, cp(0, 13.3, ROAD_Y + .07));
  // kiosk between the road and the deck
  put(new THREE.BoxGeometry(4.4, 3, 7.2), white, cp(-10.5, 3.6, ROAD_Y + 1.5), yaw + Math.PI / 2); put(new THREE.BoxGeometry(5.4, .25, 8.6), dark, cp(-10.5, 3.7, ROAD_Y + 3.12), yaw + Math.PI / 2);
  put(new THREE.PlaneGeometry(6.2, 1.9), new THREE.MeshBasicMaterial({ color: new C3(2.2, 1.45, .7) }), cp(-10.5, 5.84, ROAD_Y + 1.55));
  const sign = canvasTex(512, 128, g => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffd9a6'; g.shadowColor = '#ffae5a'; g.shadowBlur = 22; g.font = '900 78px PGDisplay, sans-serif'; g.fillText('CAFÉ', 256, 66); });
  const sm = new THREE.MeshBasicMaterial({ map: sign, color: new C3(1.8, 1.6, 1.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  put(new THREE.PlaneGeometry(5.2, 1.3), sm, cp(-10.5, 1.3, ROAD_Y + 3.95), yaw + Math.PI);
  { const c = cp(-10.5, 3.6); colliders.push({ t: 'o', cx: c.x, cz: c.z, e: 6, ux: CAFE.tx, uz: CAFE.tz, hl: 3.6, hd: 2.2 }); }
  // tables, black chairs and black parasols
  const prop = (parts, p, ry, r, lie, kind, extra) => { const g = new THREE.Group(); g.position.copy(p); g.rotation.y = ry; for (const [geo, m2, x, y, z] of parts) { const o = new THREE.Mesh(geo, m2); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); } if (extra) extra(g); grp.add(g); addProp(g, r, lie, kind); return g; };
  const legs = [-.19, .19].flatMap(x => [-.19, .19].map(z => [new THREE.BoxGeometry(.05, .44, .05), black, x, .22, z]));
  for (const a of [-8, -1.5, 5, 11.5]) for (const b of [10.4, 16]) {
    if (a === 11.5 && b === 10.4) continue;
    const c = cp(a, b);
    prop([[new THREE.CylinderGeometry(.62, .62, .06, 18), white, 0, .9, 0], [new THREE.CylinderGeometry(.06, .1, .86, 8), black, 0, .45, 0], [new THREE.CylinderGeometry(.36, .42, .05, 14), black, 0, .025, 0]], cp(a, b, ROAD_Y + .14), yaw, .7, .62, 'table');
    for (let j = 0; j < 3; j++) { const q = j / 3 * Math.PI * 2 + .4, ch = cp(a + Math.cos(q) * 1.1, b + Math.sin(q) * 1.1, ROAD_Y + .14), ry = Math.atan2(c.x - ch.x, c.z - ch.z); prop([[new THREE.BoxGeometry(.46, .06, .46), black, 0, .46, 0], [new THREE.BoxGeometry(.46, .52, .05), black, 0, .75, -.21], ...legs], ch, ry, .42, .26, 'chair'); }
    prop([[new THREE.CylinderGeometry(.045, .045, 2.78, 6), black, 0, 1.39, 0], [new THREE.ConeGeometry(1.75, .55, 8, 1, true), canopyM, 0, 2.85, 0], [new THREE.SphereGeometry(.07, 8, 6), black, 0, 3.14, 0]], cp(a, b, ROAD_Y + .15), yaw, .45, .4, 'parasol',
      g => { const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: new C3(.75, .5, .25), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); glow.position.y = 2.3; glow.scale.setScalar(3.4); g.add(glow); });
  }
  // string lights around the deck
  const poles = [[-14.2, 7.4], [0, 7.4], [14.2, 7.4], [14.2, 19.2], [0, 19.2], [-14.2, 19.2], [-14.2, 7.4]], bulbs = [];
  poles.slice(0, -1).forEach(([a, b]) => { put(new THREE.CylinderGeometry(.06, .08, 3.6, 6), dark, cp(a, b, ROAD_Y + 1.8)); const q = cp(a, b); colliders.push({ t: 'c', cx: q.x, cz: q.z, e: 1, r: .15 }); });
  for (let k = 0; k < poles.length - 1; k++) { const [a0, b0] = poles[k], [a1, b1] = poles[k + 1]; for (let s = 0; s <= 14; s++) { const u = s / 14; bulbs.push(cp(lerp(a0, a1, u), lerp(b0, b1, u), ROAD_Y + 3.55 - Math.sin(Math.PI * u) * .7)); } }
  const bi = new THREE.InstancedMesh(new THREE.SphereGeometry(.075, 8, 6), new THREE.MeshBasicMaterial({ color: new C3(2.8, 1.9, .95) }), bulbs.length), m4 = new THREE.Matrix4();
  bulbs.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); bi.setMatrixAt(i, m4); }); grp.add(bi);
  // a low glass rail along the water's edge
  const r0 = cp(-14.6, 19.75, ROAD_Y + 1.05), r1 = cp(14.6, 19.75, ROAD_Y + 1.05);
  grp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(r0, r1), 4, .05, 6), new THREE.MeshBasicMaterial({ color: new C3(1.7, 1.9, 2.2) })));
  { const g = new THREE.PlaneGeometry(29.2, 1); g.rotateY(yaw); const c = cp(0, 19.75, ROAD_Y + .55); g.translate(c.x, c.y, c.z); grp.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new C3(.08, .14, .2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))); }
  colliders.push({ t: 'c', cx: (r0.x + r1.x) / 2, cz: (r0.z + r1.z) / 2, e: 17, r: .01, seg: [r0.x, r0.z, r1.x, r1.z] });
  for (const [a, b] of [[-14, 2], [-7, 2], [14, 2.5], [6.5, 2]]) { put(new THREE.BoxGeometry(.8, .5, .8), dark, cp(a, b, ROAD_Y + .3)); put(new THREE.SphereGeometry(.65, 12, 8), mat({ color: '#2f4a3c' }), cp(a, b, ROAD_Y + .95)); const q = cp(a, b); colliders.push({ t: 'c', cx: q.x, cz: q.z, e: 1.5, r: .55 }); }
  CAFE.ft = cp(9, 3.2);
}
// three small towers right beside the middle route (plain, like the other buildings)
const TOWERS = { list: [] }; let towerLights = [];
function buildTowers() {
  const P = TP; if (!P) return;
  const dk = new THREE.MeshStandardMaterial({ color: '#191d25', roughness: .5, metalness: .5 }), led = new THREE.MeshBasicMaterial({ color: new C3(1.6, 2.1, 2.6) });
  const defs = [
    { d: -98, h: 15, geo: () => new THREE.CylinderGeometry(2.4, 2.5, 15, 32), top: () => [new THREE.Mesh(new THREE.TorusGeometry(2.45, .06, 8, 48).rotateX(Math.PI / 2), led)], kind: 'ci', r: 2.5, ant: 1 },
    { d: -92.4, h: 19, geo: () => new THREE.BoxGeometry(4.6, 19, 4.6), top: () => [new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 2.6).translate(0, .7, 0), MAT.bld)], kind: 'sq', r: 2.3, ant: 2 },
    { d: -86.6, h: 12, geo: () => new THREE.CylinderGeometry(3, 3.1, 12, 3), top: () => [new THREE.Mesh(new THREE.CylinderGeometry(.06, 3, 4, 3).translate(0, 2, 0), MAT.bld)], kind: 'tr', r: 2.6, ant: 4.2 }
  ];
  for (const t of defs) {
    const p = pathPoint(P, P.TUN.c + t.d, HW + 7.2), grp = new THREE.Group(); grp.position.set(p.x, ROAD_Y, p.z); grp.rotation.y = p.h; world.add(grp);
    const m = new THREE.Mesh(t.geo(), MAT.bld); m.position.y = t.h / 2; m.castShadow = m.receiveShadow = true; grp.add(m);
    t.top().forEach(o => { o.position.y += t.h; o.castShadow = true; grp.add(o); });
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(.05, .09, 3, 6), dk); ant.position.y = t.h + t.ant + 1.5; grp.add(ant);
    const red = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: new C3(2.2, .2, .15), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); red.position.y = ant.position.y + 1.6; red.scale.setScalar(1.8); grp.add(red); towerLights.push(red);
    colliders.push(t.kind === 'sq' ? { t: 'o', cx: p.x, cz: p.z, e: 4, ux: Math.sin(p.h), uz: Math.cos(p.h), hl: 2.3, hd: 2.3 } : { t: 'c', cx: p.x, cz: p.z, e: t.r + 1, r: t.r });
    TOWERS.list.push({ x: p.x, z: p.z, kind: t.kind });
  }
}

// ---------------- route options: alternate full-width roads that split from and rejoin the main loop ----------------
const BRANCHES = []; let TP = null, WR = null;
function pathNearest(P, x, z, maxD = Infinity) {
  if (x < P.x0 - maxD || x > P.x1 + maxD || z < P.z0 - maxD || z > P.z1 + maxD) return null;
  let best = 1e18, bi = 0; for (let i = 0; i < P.N; i++) { const dx = x - P.X[i], dz = z - P.Z[i], d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } }
  const dx = x - P.X[bi], dz = z - P.Z[bi]; return { i: bi, s: clamp(bi * P.DS + dx * P.TX[bi] + dz * P.TZ[bi], 0, P.len), lat: dx * P.NX[bi] + dz * P.NZ[bi], d: Math.sqrt(best) };
}
function pathPoint(P, s, lat = 0) {
  const fi = clamp(s / P.DS, 0, P.N - 1.0001), i0 = Math.floor(fi), i1 = i0 + 1, f = fi - i0, nx = lerp(P.NX[i0], P.NX[i1], f), nz = lerp(P.NZ[i0], P.NZ[i1], f);
  return { x: lerp(P.X[i0], P.X[i1], f) + nx * lat, z: lerp(P.Z[i0], P.Z[i1], f) + nz * lat, i: i0, h: Math.atan2(lerp(P.TX[i0], P.TX[i1], f), lerp(P.TZ[i0], P.TZ[i1], f)), y: P.H ? lerp(P.H[i0], P.H[i1], f) : 0 };
}
function hAtPath(P, s) { const fi = clamp(s / P.DS, 0, P.N - 1.0001), i0 = Math.floor(fi); return lerp(P.H[i0], P.H[i0 + 1], fi - i0); }
function trackDist(x, z) { let d = nearest(x, z).d; for (const B of BRANCHES) { const q = pathNearest(B.P, x, z, d); if (q && q.d < d) d = q.d; } return d; }
function branchS(B, bs) { return (B.sA + clamp(bs / B.P.len, 0, 1) * B.span) % T.L; }
function makeBranch(name, fA, fB, via, opts = {}) {
  const sA = fA * T.L, sB = fB * T.L, P0 = s => { const p = trackPoint(s, 0); return new V3(p.x, 0, p.z); };
  const pts = [P0(sA - 24), P0(sA - 12), P0(sA), ...via.map(v => Array.isArray(v) ? new V3(v[0], 0, v[1]) : v), P0(sB), P0(sB + 12), P0(sB + 24)];
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), sp = c.getSpacedPoints(Math.round(c.getLength() / 1.1));
  const close = q => { let bi = 0, bd = 1e18; sp.forEach((p, i) => { const d = p.distanceToSquared(q); if (d < bd) { bd = d; bi = i; } }); return bi; };
  const seg = sp.slice(close(pts[2]), close(pts[pts.length - 3]) + 1), P = makePath(seg.map(p => p.x), seg.map(p => p.z), false);
  P.w = HW; P.branch = true; P.H = new Float32Array(P.N).fill(.015);
  // racing line + speed profile for the computer car
  const K = new Float32Array(P.N), KS = new Float32Array(P.N); P.VP = new Float32Array(P.N); P.LINE = new Float32Array(P.N);
  for (let k = 3; k < P.N - 3; k++) K[k] = (P.TX[k - 3] * P.TZ[k + 3] - P.TZ[k - 3] * P.TX[k + 3]) / (6 * P.DS);
  for (let k = 0; k < P.N; k++) { let s = 0, n = 0; for (let j = -8; j <= 8; j++) { const q = k + j; if (q >= 0 && q < P.N) { s += K[q]; n++; } } KS[k] = s / n; }
  for (let k = 0; k < P.N; k++) { let s = 0, n = 0; for (let j = -30; j <= 30; j++) { const q = k + j; if (q >= 0 && q < P.N) { s += clamp(KS[q] * 120, -(HW - 2.2), HW - 2.2); n++; } } P.LINE[k] = s / n * smooth(0, 40, k * P.DS) * smooth(0, 40, (P.N - 1 - k) * P.DS); }
  for (let k = 0; k < P.N; k++) P.VP[k] = Math.min(57, Math.sqrt(33 / Math.max(Math.abs(KS[k]), 1e-4)));
  for (let r = 0; r < 2; r++) for (let k = P.N - 2; k >= 0; k--) P.VP[k] = Math.min(P.VP[k], Math.sqrt(P.VP[k + 1] ** 2 + 2 * 24 * P.DS));
  const B = { name, P, sA, sB, span: ((sB - sA) % T.L + T.L) % T.L, ai: opts.ai ?? .5 }; P.br = B; BRANCHES.push(B); ROADS.push(P); return B;
}
function buildBranches() {
  const L = T.L, off = (f, lat) => { const p = trackPoint(f * L, lat); return [p.x, p.z]; };
  // the middle route: a shortcut straight through the middle of the map, with the underground cave
  const mr = makeBranch('MIDDLE', .3, .77, [off(.3 + 46 / L, -15), [150, 18], [70, 26], [0, 24], [-70, 20], [-135, 16], off(.77 - 46 / L, -15)], { ai: .5 });
  TP = mr.P;
  // the waterfront route: a longer, scenic sweep along the sea with the café
  const wr = makeBranch('WATERFRONT', .085, .255, [off(.085 + 44 / L, 14), [218, 262], [292, 246], [346, 186], [362, 116], off(.255 - 46 / L, 14)], { ai: .35 });
  WR = wr.P;
  // underground on the middle route
  let ci = 0, bd = 1e18; for (let i = 0; i < TP.N; i++) { const d = TP.X[i] ** 2 + (TP.Z[i] - 22) ** 2; if (d < bd) { bd = d; ci = i; } }
  TP.TUN = { c: ci * TP.DS, Ls: 118, W: 30, roof: 58, depth: 9 };
  for (let k = 0; k < TP.N; k++) { const d = Math.abs(k * TP.DS - TP.TUN.c); TP.H[k] = Math.min(TP.H[k], .015 - TP.TUN.depth * (1 - smooth(34, 92, d))); }
}
// curbs open up where two roads merge, so you drive straight across
function computeGaps() {
  const MP = { N: T.N, X: T.X, Z: T.Z, NX: T.NX, NZ: T.NZ };
  const gaps = (A, inOther) => { A.GAPL = new Uint8Array(A.N); A.GAPR = new Uint8Array(A.N); for (let i = 0; i < A.N; i++) for (const [sd, arr] of [[1, A.GAPL], [-1, A.GAPR]]) { const x = A.X[i] + A.NX[i] * sd * HW, z = A.Z[i] + A.NZ[i] * sd * HW; if (inOther(x, z)) arr[i] = 1; } };
  gaps(MP, (x, z) => BRANCHES.some(B => { const q = pathNearest(B.P, x, z, 20); return q && q.d < HW + .4; }));
  T.GAPL = MP.GAPL; T.GAPR = MP.GAPR;
  for (const B of BRANCHES) gaps(B.P, (x, z) => nearest(x, z).d < HW + .4);
}

function buildTrack() {
  makeWorldMats();
  buildBranches(); computeGaps(); cafeFrame();
  { const p = pathPoint(TP, TP.TUN.c, 0); CAVE.x = p.x; CAVE.z = p.z; CAVE.side = 1; }
  TP.NOWALL = new Uint8Array(TP.N); for (let i = 0; i < TP.N; i++) { let inside = true; for (const s2 of [-VW, VW]) if (Math.hypot(TP.X[i] + TP.NX[i] * s2 - CAVE.x, TP.Z[i] + TP.NZ[i] * s2 - CAVE.z) > CAVE.r - .6) inside = false; TP.NOWALL[i] = inside ? 1 : 0; }
  addRoad({ N: T.N, X: T.X, Z: T.Z, TX: T.TX, TZ: T.TZ, NX: T.NX, NZ: T.NZ, DS: T.DS, H: T.H, GAPL: T.GAPL, GAPR: T.GAPR, closed: true }, HW, { led: 14, pillar: 19, pillarLat: 4.6, pillarR: 1.15 });
  for (const B of BRANCHES) addRoad(B.P, HW, { led: 14 });
  buildTunnelIsland(); buildCafe();
  // start line
  const chk = canvasTex(256, 32, (g) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#2a2e35' : '#d9dee8'; g.fillRect(x * 16, y * 16, 16, 16); } });
  const sl = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W - 1, 1.6), new THREE.MeshStandardMaterial({ map: chk, roughness: .8 }));
  sl.geometry.rotateX(-Math.PI / 2); sl.position.set(T.X[0], ROAD_Y + .012, T.Z[0]); sl.rotation.y = Math.atan2(T.TX[0], T.TZ[0]); sl.receiveShadow = true; world.add(sl);
  // minimal start gantry with the start lights
  const arch = new THREE.Group(); arch.position.copy(sl.position); arch.position.y = 0; arch.rotation.y = sl.rotation.y; world.add(arch);
  for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(.8, 11, .8), MAT.bld); post.position.set(s * (HW + 1.1), 5, 0); post.castShadow = true; arch.add(post); }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(ROAD_W + 3, 1.6, .8), MAT.bld); beam.position.set(0, 10.2, 0); beam.castShadow = true; arch.add(beam);
  const signTex = canvasTex(1024, 96, (g, w, h) => { const txt = 'P O R T F O L I O   G A M E   V 1'; let px = 54; g.font = `700 ${px}px PGDisplay, sans-serif`; const m = g.measureText(txt).width; if (m > 980) { px = Math.floor(px * 980 / m); g.font = `700 ${px}px PGDisplay, sans-serif`; } g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e8eef8'; g.fillText(txt, w / 2, h / 2 + 3); });
  for (const s of [-1, 1]) { const sign = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W - 2, 1.0), new THREE.MeshBasicMaterial({ map: signTex, color: new C3(1.3, 1.35, 1.5), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); sign.position.set(0, 10.2, s * .42); if (s < 0) sign.rotation.y = Math.PI; arch.add(sign); }
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(.36, 24), new THREE.MeshBasicMaterial({ color: new C3('#1a1d24') }));
    m.position.set((i - 2) * 1.1, 8.7, .46); arch.add(m);
    const m2 = m.clone(); m2.material = m.material; m2.position.z = -.46; m2.rotation.y = Math.PI; arch.add(m2);
    startLights.push(m.material);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(.95, .95, .86), MAT.bld); hood.position.set((i - 2) * 1.1, 8.7, 0); arch.add(hood);
  }
}

// ---------------- water & sky ----------------
let water, sky;
function makeWaterNormals() {
  const S = 256, data = new Uint8Array(S * S * 4);
  const W = [[1, 2, .9, .3], [3, 1, .55, 1.1], [2, -3, .45, 2.2], [5, 2, .28, .7], [-4, 5, .22, 1.9], [7, -6, .14, .2], [9, 4, .11, 2.9], [-11, 8, .08, 1.3], [13, 15, .05, .4]];
  const H = (x, y) => { let h = 0; for (const [kx, ky, a, ph] of W) h += a * Math.sin((kx * x + ky * y) / S * Math.PI * 2 + ph); return h; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * 3.2, dy = (H(x, y + 1) - H(x, y - 1)) * 3.2, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    data[i] = (-dx / l * .5 + .5) * 255; data[i + 1] = (-dy / l * .5 + .5) * 255; data[i + 2] = (1 / l * .5 + .5) * 255; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
function buildWater() {
  water = new Water(new THREE.PlaneGeometry(5000, 5000), {
    textureWidth: TOUCH ? 256 : 512, textureHeight: TOUCH ? 256 : 512, waterNormals: makeWaterNormals(), sunDirection: new V3(-.35, .55, -.75).normalize(),
    sunColor: '#a9bde2', waterColor: '#1f4068', distortionScale: 2.4, fog: true
  });
  const e = .62; water.material.uniforms.sunDirection.value.set(-Math.sin(T.AZ) * Math.cos(e), Math.sin(e), -Math.cos(T.AZ) * Math.cos(e));
  water.material.fragmentShader = water.material.fragmentShader
    .replace('sunColor * diffuseLight * 0.3', 'sunColor * diffuseLight * 0.1')
    .replace('vec3( 0.1 ) + reflectionSample * 0.9 + reflectionSample * specularLight', 'reflectionSample * 0.95 + specularLight * 0.14')
    .replace('sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5', 'sunLight( surfaceNormal, eyeDirection, 160.0, 2.0, 0.5');
  water.rotation.x = -Math.PI / 2; water.material.uniforms.size.value = 2.6; world.add(water);
  buildWaterHole();
}
const NOISE = `float h13(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}`;
function buildSky() {
  sky = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSpace: { value: 0 } },
    vertexShader: `varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}`,
    fragmentShader: `uniform float uTime,uSpace;varying vec3 vDir;${NOISE}
    float stars(vec3 d,float sc,float th){vec3 p=d*sc;vec3 c=floor(p);float r=h13(c);if(r<th)return 0.;vec3 o=vec3(h13(c+11.),h13(c+23.),h13(c+37.));float dd=length(p-(c+.25+.5*o));return (1.-smoothstep(0.,.16,dd))*(.4+.6*h13(c+5.));}
    void main(){vec3 d=normalize(vDir);float y=d.y;
    vec3 zen=vec3(.004,.007,.017),hor=vec3(.018,.031,.058);
    vec3 w=mix(hor,zen,pow(clamp(y,0.,1.),.55));w+=vec3(.02,.03,.05)*pow(max(1.-abs(y),0.),10.);
    w+=stars(d,220.,.99)*smoothstep(.15,.5,y)*.25;if(y<0.)w=hor;
    vec3 s=vec3(.016,.012,.042);
    vec3 bn=normalize(vec3(.35,.75,.55));float bq=dot(d,bn)*2.6;float band=exp(-bq*bq);
    float n1=fbm(d*2.3+vec3(0.,uTime*.004,0.)),n2=fbm(d*4.6+vec3(5.2,1.3,2.8)),n3=fbm(d*9.+vec3(2.,7.,1.));
    vec3 neb=vec3(.6,.07,.36)*smoothstep(.42,.86,n1)+vec3(.13,.1,.6)*smoothstep(.36,.82,n2)+vec3(0.,.38,.5)*smoothstep(.55,.95,n1*n2*1.9);
    neb*=.55+.6*n3;s+=neb*(.35+1.1*band);s+=vec3(.55,.45,.85)*band*.09;
    float st=stars(d,300.,.955)+stars(d,720.,.965)*.7+stars(d,120.,.992)*2.2+stars(d,1400.,.97)*.4*band;
    s+=vec3(st)*vec3(.95,.92,1.)*(.85+.35*sin(uTime*3.+st*40.));
    gl_FragColor=vec4(mix(w,s,uSpace),1.);}`,
    side: THREE.BackSide, depthWrite: false, fog: false
  }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
}

// ---------------- islands, canal district, bridges, side roads, edge ----------------
const islands = []; const ROADS = []; const colliders = []; const WCOL = []; const LANDBOX = []; let edgeWall, holoSign;
const BLD = [];
function boxCol(x, z, w, d, ang) { if (!ang) colliders.push({ t: 'b', cx: x, cz: z, e: Math.max(w, d) / 2 + 1, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }); else colliders.push({ t: 'o', cx: x, cz: z, e: Math.hypot(w, d) / 2 + 1, ux: Math.cos(ang), uz: -Math.sin(ang), hl: w / 2, hd: d / 2 }); }
function addBox(x, z, w, d, h, y0 = ROAD_Y, solid = true, ang = 0) { BLD.push(new THREE.BoxGeometry(w, h, d).rotateY(ang).translate(x, y0 + h / 2, z)); if (solid) boxCol(x, z, w, d, ang); }
function addCyl(x, z, r, h, y0 = ROAD_Y, solid = true, seg = 28) { BLD.push(new THREE.CylinderGeometry(r, r, h, seg).translate(x, y0 + h / 2, z)); if (solid) colliders.push({ t: 'c', cx: x, cz: z, e: r + 1, r }); }
function addTree(x, z, s = 1, y0 = ROAD_Y, solid = true) {
  BLD.push(new THREE.BoxGeometry(1.7 * s, .28, 1.7 * s).translate(x, y0 + .14, z));
  BLD.push(new THREE.CylinderGeometry(.16 * s, .22 * s, 3.2 * s, 10).translate(x, y0 + 1.6 * s, z));
  BLD.push(new THREE.SphereGeometry(1.9 * s, 24, 16).translate(x, y0 + 3.2 * s + 1.5 * s, z));
  if (solid) colliders.push({ t: 'c', cx: x, cz: z, e: 2, r: .9 * s });
}
// stepped tower: three set-back tiers and a mast with a light
function addTower(x, z, w, d, h, ang = 0) {
  const h1 = h * .55, h2 = h * .3, h3 = h * .15;
  BLD.push(new THREE.BoxGeometry(w, h1, d).rotateY(ang).translate(x, ROAD_Y + h1 / 2, z));
  BLD.push(new THREE.BoxGeometry(w * .74, h2, d * .74).rotateY(ang).translate(x, ROAD_Y + h1 + h2 / 2, z));
  BLD.push(new THREE.BoxGeometry(w * .48, h3, d * .48).rotateY(ang).translate(x, ROAD_Y + h1 + h2 + h3 / 2, z));
  BLD.push(new THREE.CylinderGeometry(.12, .16, 5, 8).translate(x, ROAD_Y + h + 2.5, z));
  LED.push([x, ROAD_Y + h + 5.1, z, 0]);
  boxCol(x, z, w, d, ang);
}
// low building with a stepped roof and a rooftop box
function addHouse(x, z, w, d, h, ang = 0) {
  BLD.push(new THREE.BoxGeometry(w, h, d).rotateY(ang).translate(x, ROAD_Y + h / 2, z));
  BLD.push(new THREE.BoxGeometry(w * .55, 1.4, d * .5).rotateY(ang).translate(x + Math.cos(ang) * w * .15, ROAD_Y + h + .7, z - Math.sin(ang) * w * .15));
  boxCol(x, z, w, d, ang);
}
function addDome(x, z, r) { BLD.push(new THREE.CylinderGeometry(r, r, 3, 32).translate(x, ROAD_Y + 1.5, z)); BLD.push(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, ROAD_Y + 3, z)); colliders.push({ t: 'c', cx: x, cz: z, e: r + 1, r }); }
function addIslandShape(is, land = true) {
  const P = circlePath(is.x, is.z, 80);
  CURBS.push(sweepGeo(P, [[0, ROAD_Y], [is.r - .5, ROAD_Y]], 30, 2 * Math.PI * is.r / 80));
  CURBS.push(sweepGeo(P, edgeProf(is.r), 30, 2 * Math.PI * is.r / 80));
  const nl = Math.max(8, Math.round(2 * Math.PI * is.r / 9));
  for (let k = 0; k < nl; k++) { const a = k / nl * Math.PI * 2, rr = is.r + .29; LED.push([is.x + Math.cos(a) * rr, ROAD_Y + .03, is.z + Math.sin(a) * rr, Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI / 2]); }
  FOAM.push(sweepGeo(P, [[is.r + .3, .04], [is.r + 1.9, .04]], 6, 2 * Math.PI * is.r / 80));
}
// rectangular city block (rounded corners) with curbs, LEDs and foam
function rectPath(b, rad = 4, step = 1.5) {
  const pts = [], hl = b.hl, hd = b.hd;
  const seg = (u0, v0, u1, v1, nu, nv) => { const n = Math.max(1, Math.round(Math.hypot(u1 - u0, v1 - v0) / step)); for (let k = 0; k < n; k++) { const t = k / n; pts.push([u0 + (u1 - u0) * t, v0 + (v1 - v0) * t, nu, nv]); } };
  const arc = (cu, cv, a0) => { for (let k = 0; k < 6; k++) { const a = a0 + k / 6 * Math.PI / 2; pts.push([cu + Math.cos(a) * rad, cv + Math.sin(a) * rad, Math.cos(a), Math.sin(a)]); } };
  seg(-hl + rad, -hd, hl - rad, -hd, 0, -1); arc(hl - rad, -hd + rad, -Math.PI / 2);
  seg(hl, -hd + rad, hl, hd - rad, 1, 0); arc(hl - rad, hd - rad, 0);
  seg(hl - rad, hd, -hl + rad, hd, 0, 1); arc(-hl + rad, hd - rad, Math.PI / 2);
  seg(-hl, hd - rad, -hl, -hd + rad, -1, 0); arc(-hl + rad, -hd + rad, Math.PI);
  const N = pts.length, P = { N, closed: true, X: new Float32Array(N), Z: new Float32Array(N), TX: new Float32Array(N), TZ: new Float32Array(N), NX: new Float32Array(N), NZ: new Float32Array(N), DS: step };
  pts.forEach(([u, v, nu, nv], i) => { P.X[i] = b.cx + b.tx * u + b.bx * v; P.Z[i] = b.cz + b.tz * u + b.bz * v; const nx = b.tx * nu + b.bx * nv, nz = b.tz * nu + b.bz * nv; P.NX[i] = nx; P.NZ[i] = nz; P.TX[i] = nz; P.TZ[i] = -nx; });
  P.local = pts; return P;
}
function addBlockShape(b) {
  const P = rectPath(b);
  const contour = P.local.map(([u, v]) => new THREE.Vector2(u, v)), tri = THREE.ShapeUtils.triangulateShape(contour, []);
  const pos = [], uv = [];
  for (const [u, v] of P.local) { pos.push(b.cx + b.tx * u + b.bx * v, ROAD_Y, b.cz + b.tz * u + b.bz * v); uv.push(u / 24, v / 24); }
  const idx = []; for (const t of tri) idx.push(...t);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  CURBS.push(g);
  CURBS.push(sweepGeo(P, edgeProf(0), 24));
  ledsAlong(P, .29, ROAD_Y + .03, 10, [1]);
  FOAM.push(sweepGeo(P, [[.3, .04], [1.7, .04]], 6));
}
function boxDist(b, x, z) { const dx = x - b.cx, dz = z - b.cz; return Math.max(Math.abs(dx * b.tx + dz * b.tz) - b.hl, Math.abs(dx * b.bx + dz * b.bz) - b.hd); }
function connectorPath(S, sdir, E, edir, amp) {
  const A = S.clone().addScaledVector(sdir, 11), B = E.clone().addScaledVector(edir, 11), D = A.distanceTo(B);
  const pts = [S, A], perp = new V3(-(B.z - A.z), 0, B.x - A.x).normalize(), nb = clamp(Math.round(D / 48), 1, 4);
  for (let b = 1; b <= nb; b++) pts.push(A.clone().lerp(B, b / (nb + 1)).addScaledVector(perp, amp * (b % 2 ? 1 : -1)));
  pts.push(B, E);
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), n = Math.max(20, Math.round(c.getLength() / 1.1)), sp = c.getSpacedPoints(n);
  return makePath(sp.map(p => p.x), sp.map(p => p.z), false);
}
function roadOk(P, w, trackSkip, ignore) {
  for (let i = 0; i < P.N; i++) {
    const x = P.X[i], z = P.Z[i], dA = i * P.DS, dB = (P.N - 1 - i) * P.DS;
    if (Math.hypot(x, z) > R_EDGE - 25) return false;
    if (dA > trackSkip && trackDist(x, z) < HW + w + 3) return false;
    if (inPlaza(x, z, w + 4)) return false;
    if (inTunnelLand(x, z, w + 3)) return false;
    if (HARB.keep && Math.hypot(x - HARB.keep.x, z - HARB.keep.z) < HARB.keep.r + w) return false;
    for (const o of islands) if (!ignore.includes(o) && Math.hypot(x - o.x, z - o.z) < o.r + w + 3) return false;
    for (const b of LANDBOX) if (b.block && !ignore.includes(b) && boxDist(b, x, z) < w + 3) return false;
    if (dA > 14 && dB > 14) for (const r of ROADS) for (let j = 0; j < r.N; j += 3) if (Math.hypot(x - r.X[j], z - r.Z[j]) < w + r.w + 4) return false;
  }
  return true;
}
// side roads lift into bridges in their middle so boats can pass underneath
function liftRoad(P, Hm = 5.5) {
  if (P.len < 75) return; P.H = new Float32Array(P.N);
  for (let i = 0; i < P.N; i++) { const a = i * P.DS, b = (P.N - 1 - i) * P.DS; P.H[i] = Hm * smooth(9, 32, Math.min(a, b)); }
}
function nearRoads(x, z, rad) { for (const r of ROADS) for (let j = 0; j < r.N; j += 2) if (Math.hypot(x - r.X[j], z - r.Z[j]) < r.w + rad + 1.5) return true; return false; }
function buildCity() {
  const W2 = 3.6;
  // --- stadium island: a football pitch surrounded by water ---
  placeStadium();
  // --- harbor (off-road) with piers, steamboats and three towers ---
  placeHarbor();
  const blocks = LANDBOX.filter(b => b.block);
  // --- islands ---
  const tryIsland = (x, z, r) => {
    if (Math.hypot(x, z) > R_EDGE - 50 - r) return false;
    if (inTunnelLand(x, z, r + 24)) return false;
    if (trackDist(x, z) < r + HW + 22) return false;
    if (Math.hypot(x - PLAZA.c.x, z - PLAZA.c.z) < r + 50) return false;
    for (const b of blocks) if (boxDist(b, x, z) < r + 34) return false;
    if (HARB.keep && Math.hypot(x - HARB.keep.x, z - HARB.keep.z) < r + HARB.keep.r + 10) return false;
    for (const o of islands) if (Math.hypot(x - o.x, z - o.z) < r + o.r + 34) return false;
    islands.push({ x, z, r, entries: [] }); return true;
  };
  if (!blocks.length) tryIsland(-5, -5, 30);
  for (let k = 0; k < 1200 && islands.length < 9; k++) { const a = rand() * Math.PI * 2, d = 40 + rand() * (R_EDGE - 80); tryIsland(Math.cos(a) * d, Math.sin(a) * d, 13 + rand() * 15); }
  // --- side roads to the main track (avoid the raised sections and the start) ---
  const trackLow = i => [0, 30, -30, 60, -60].every(o => Math.abs(T.H[(i + o + T.N) % T.N]) < .05) && Math.min(i, T.N - i) * T.DS > 170 && BRANCHES.every(B => { const a = Math.abs(i * T.DS - B.sA), b = Math.abs(i * T.DS - B.sB); return Math.min(a, T.L - a) > 70 && Math.min(b, T.L - b) > 70; });
  if (STAD.b) stadiumConnector(W2, trackLow);
  if (HARB.b) harborConnector(W2, trackLow);
  const connected = new Set();
  const byDist = islands.map(is => ({ is, q: nearest(is.x, is.z) })).sort((a, b) => a.q.d - b.q.d);
  for (const { is, q } of byDist) {
    if (q.d - is.r > 150 || !trackLow(q.i) || Math.abs(T.X[q.i] - T.X[0]) + Math.abs(T.Z[q.i] - T.Z[0]) < 90) continue;
    const side = Math.sign(q.lat) || 1, nx = T.NX[q.i] * side, nz = T.NZ[q.i] * side;
    const S = new V3(T.X[q.i] + nx * (HW + .3), 0, T.Z[q.i] + nz * (HW + .3)), u = new V3(S.x - is.x, 0, S.z - is.z).normalize();
    const E = new V3(is.x + u.x * (is.r + .1), 0, is.z + u.z * (is.r + .1));
    for (const amp of [13, -13, 7, -7, 0]) { const P = connectorPath(S, new V3(nx, 0, nz), E, u, amp); if (roadOk(P, W2, 14, [is])) { P.w = W2; liftRoad(P); ROADS.push(P); is.entries.push(Math.atan2(u.z, u.x)); connected.add(is); break; } }
  }
  for (const is of islands) {
    if (connected.has(is)) continue;
    const other = [...connected].sort((a, b) => Math.hypot(a.x - is.x, a.z - is.z) - Math.hypot(b.x - is.x, b.z - is.z))[0];
    if (!other || Math.hypot(other.x - is.x, other.z - is.z) > 190) continue;
    const u = new V3(is.x - other.x, 0, is.z - other.z).normalize();
    const S = new V3(other.x + u.x * (other.r + .1), 0, other.z + u.z * (other.r + .1)), E = new V3(is.x - u.x * (is.r + .1), 0, is.z - u.z * (is.r + .1));
    for (const amp of [12, -12, 6, 0]) { const P = connectorPath(S, u, E, u.clone().negate(), amp); if (roadOk(P, W2, -1, [is, other])) { P.w = W2; liftRoad(P); ROADS.push(P); is.entries.push(Math.atan2(-u.z, -u.x)); other.entries.push(Math.atan2(u.z, u.x)); connected.add(is); break; } }
  }
  for (const P of ROADS) if (!P.branch) addRoad(P, P.w, { led: P.bridge ? 6 : 11, pillar: P.bridge ? 0 : 15, pillarR: .75 });
  if (STAD.b) buildStadiumProps();
  if (HARB.b) buildHarborProps();
  // --- island platforms with buildings, round trees and barrels ---
  islands.forEach((is, ii) => {
    addIslandShape(is);
    const free = (x, z, rad) => {
      const dx = x - is.x, dz = z - is.z, d = Math.hypot(dx, dz); if (d > is.r - rad - 2) return false;
      for (const a of is.entries) { const ex = Math.cos(a), ez = Math.sin(a), along = dx * ex + dz * ez, across = Math.abs(-dx * ez + dz * ex); if (along > -4 && across < rad + 5.5) return false; }
      for (const c of colliders) if (Math.hypot(x - c.cx, z - c.cz) < rad + c.e + 1.2) return false;
      for (const B of BARRELS) if (Math.hypot(x - B.home.x, z - B.home.z) < rad + 1.5) return false;
      return true;
    };
    const place = (rad, fn, tries = 50) => { for (let t = 0; t < tries; t++) { const a = rand() * Math.PI * 2, d = rand() * (is.r - rad - 2), x = is.x + Math.cos(a) * d, z = is.z + Math.sin(a) * d; if (free(x, z, rad)) { fn(x, z); return true; } } return false; };
    if (ii === 0 && !blocks.length) { place(7, (x, z) => addTower(x, z, 9, 9, 34)); place(6, (x, z) => addCyl(x, z, 5.5, 12)); place(5, (x, z) => addBox(x, z, 6, 6, 14)); }
    const kind = ii % 4;
    if (kind === 0) { place(5, (x, z) => addTower(x, z, 7 + rand() * 3, 7 + rand() * 3, 18 + rand() * 16)); place(4, (x, z) => addBox(x, z, 5, 5, 6 + rand() * 4)); }
    else if (kind === 1) { place(5, (x, z) => addCyl(x, z, 3.5 + rand() * 2, 6 + rand() * 8)); place(4, (x, z) => addBox(x, z, 5, 5, 6)); if (is.r > 20) place(5, (x, z) => addBox(x, z, 7, 6, 12 + rand() * 8)); }
    else if (kind === 2) { place(6, (x, z) => addDome(x, z, 4.5 + rand() * 1.5)); place(4, (x, z) => addBox(x, z, 5, 6, 8)); }
    else { place(5, (x, z) => addBox(x, z, 7, 7, 5 + rand() * 4)); place(5, (x, z) => addBox(x, z, 6, 5, 10 + rand() * 8)); }
    for (let t = 0; t < 2 + (is.r > 20 ? 1 : 0); t++) place(2.4, (x, z) => addTree(x, z, .8 + rand() * .4));
    for (let t = 0; t < 2 + (is.r > 18 ? 2 : 1); t++) place(.9, (x, z) => addBarrel(x, z));
  });
  // a little stack of barrels on the start plaza to play with
  // a stacked pyramid of barrels on the start plaza (4-3-2-1): hit the bottom and the whole stack comes down
  { const cx = PLAZA.c.x + PLAZA.tx * (PLAZA.len / 2 - 10) + PLAZA.bx * 2, cz = PLAZA.c.z + PLAZA.tz * (PLAZA.len / 2 - 10) + PLAZA.bz * 2, rows = [];
    for (let r = 0; r < 4; r++) { const n = 4 - r, row = []; for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * .9; row.push(addBarrel(cx + PLAZA.tx * o, cz + PLAZA.tz * o, ROAD_Y + .56 + r * 1.12, r ? [rows[r - 1][k], rows[r - 1][k + 1]] : null)); } rows.push(row); } }
  // distant, unreachable scenery past the edge, fading into the haze
  for (let k = 0; k < 18; k++) {
    const a = k / 18 * Math.PI * 2 + rand() * .2, d = R_EDGE + 90 + rand() * 380, x = Math.cos(a) * d, z = Math.sin(a) * d, r = 10 + rand() * 18;
    addIslandShape({ x, z, r }, false);
    if (rand() < .7) addBox(x + (rand() - .5) * r * .6, z + (rand() - .5) * r * .6, 6 + rand() * 6, 6 + rand() * 6, 6 + rand() * 20, ROAD_Y, false);
    if (rand() < .8) addTree(x + (rand() - .5) * r, z + (rand() - .5) * r, 1, ROAD_Y, false);
  }
  for (let k = 0; k < 10; k++) {
    const a = rand() * Math.PI * 2, d = R_EDGE + 40 + rand() * 380, x = Math.cos(a) * d, z = Math.sin(a) * d, r = 7 + rand() * 5;
    BLD.push(new THREE.TorusGeometry(r, 1.1, 10, 48).rotateX(Math.PI / 2).translate(x, .35, z));
    for (let j = 0; j < 10; j++) { const b = j / 10 * Math.PI * 2; LED.push([x + Math.cos(b) * (r + 1.05), .55, z + Math.sin(b) * (r + 1.05), -b]); }
  }
  const bm = new THREE.Mesh(mergeGeometries(BLD), MAT.bld); bm.castShadow = bm.receiveShadow = true; world.add(bm);
  buildBarrels(); buildStadiumVisuals(); buildHarborVisuals(); addWorldFT();
  // floating hint near the first corner
  const hint = canvasTex(1024, 256, (g, w, h) => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e6edf8'; g.font = '700 64px PGDisplay, sans-serif'; g.fillText('THE ROAD IS', w / 2, 82); g.fillText('JUST A SUGGESTION', w / 2, 172); });
  const hp = trackPoint(T.L * .09, -T.FAR * (HW + 20));
  holoSign = new THREE.Mesh(new THREE.PlaneGeometry(24, 6), new THREE.MeshBasicMaterial({ map: hint, color: new C3(.85, .9, 1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  holoSign.position.set(hp.x, 6, hp.z); world.add(holoSign);
  // edge of the map: ring of buoy lights + a faint light curtain
  const nb = Math.round(2 * Math.PI * R_EDGE / 18), buoyG = [];
  for (let k = 0; k < nb; k++) { const a = k / nb * Math.PI * 2, x = Math.cos(a) * R_EDGE, z = Math.sin(a) * R_EDGE; buoyG.push(new THREE.CylinderGeometry(.45, .6, 1.4, 14).translate(x, .2, z)); BUOYS.push([x, z]); }
  world.add(new THREE.Mesh(mergeGeometries(buoyG), MAT.bld));
  const bl = new THREE.InstancedMesh(new THREE.SphereGeometry(.22, 12, 8), MAT.led, BUOYS.length); const m4 = new THREE.Matrix4();
  BUOYS.forEach(([x, z], i) => { m4.makeTranslation(x, 1.05, z); bl.setMatrixAt(i, m4); }); world.add(bl);
  edgeWall = new THREE.Mesh(new THREE.CylinderGeometry(R_EDGE, R_EDGE, 46, 220, 24, true), new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uNear: { value: 0 }, uHitT: { value: -1 }, uHit: { value: new V3() }, uR: { value: R_EDGE } },
    vertexShader: `varying vec2 vUv;varying vec3 vW;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float uTime,uNear,uHitT,uR;uniform vec3 uHit;varying vec2 vUv;varying vec3 vW;
    float hs(float n){return fract(sin(n*127.1)*43758.5453);}
    void main(){float y=clamp(vUv.y,0.,1.);float fade=pow(1.-y,3.);float s=.75+.25*sin(vUv.x*900.+uTime*1.5);
    vec3 col=vec3(.62,.75,1.)*fade*s*(.012+uNear*.22);
    if(uHitT>=0.){
      float th=atan(vW.z,vW.x+1e-5),th0=atan(uHit.z,uHit.x+1e-5),dth=th-th0;dth=dth-6.2831853*floor((dth+3.1415927)/6.2831853);
      vec2 p=vec2(dth*uR,vW.y-uHit.y);float r=length(p)+1e-4;float ang=atan(p.y,p.x+1e-5);
      float hole=min(uHitT*26.,9.)*(.85+.3*hs(floor(ang*3.)));if(r<hole)discard;
      float spread=min(uHitT*60.,30.);float mask=1.-smoothstep(spread-5.,spread,r);
      float k=ang*17./6.2831853,ri=floor(k+.5),seg=r/2.2,j=mix(hs(ri*13.1+floor(seg)),hs(ri*13.1+floor(seg)+1.),fract(seg))-.5;
      float rays=(1.-smoothstep(.025,.075,abs(k-ri-j*.38)*6.2831853/17.*r))*(1.-smoothstep(0.,4.,r-(7.+hs(ri*7.7)*19.)));
      float rq=r/5.2,rk=floor(rq),rj=mix(hs(rk*3.3+floor(ang*4.)),hs(rk*3.3+floor(ang*4.)+1.),fract(ang*4.))-.5;
      float rings=(1.-smoothstep(.02,.07,abs(r-(rk+.5+rj*.3)*5.2)))*step(.45,hs(rk*7.+floor(ang*2.6)))*step(r,24.);
      float glow=1.3*exp(-uHitT*1.2)+.3*exp(-uHitT*.38);
      col+=vec3(.78,.9,1.)*(rays+rings*.8)*mask*glow;
      col+=vec3(.8,.9,1.)*exp(-r*.16)*exp(-uHitT*5.)*2.4;
    }
    gl_FragColor=vec4(col,1.);}`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false
  }));
  edgeWall.position.y = 22.5; world.add(edgeWall);
  // glass shards for the break-through
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.32, 0, .55, -.28, 0, .06, .52, 0], 3)); sg.computeVertexNormals();
  SHARDS.mesh = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: new C3(.9, 1.15, 1.6), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 90);
  SHARDS.mesh.count = 0; SHARDS.mesh.frustumCulled = false; world.add(SHARDS.mesh);
}
// ---------------- barrels: knock them around like the letters ----------------
const BARRELS = []; let barrelMesh, barrelGlow; const G_DBG = {};
function addBarrel(x, z, y = ROAD_Y + .56, sup = null) { const B = { home: new V3(x, y, z), pos: new V3(x, y, z), vel: new V3(), rot: new THREE.Euler(0, rand() * 6, 0), av: new V3(), state: 'home', t: 0, dirty: true, sup }; BARRELS.push(B); return B; }
function buildBarrels() {
  const col = (g, c) => { const cc = new C3(c), a = []; for (let i = 0; i < g.attributes.position.count; i++) a.push(cc.r, cc.g, cc.b); g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); return g; };
  const body = col(new THREE.CylinderGeometry(.42, .42, 1.1, 22, 1), '#3c424c');
  const r1 = col(new THREE.TorusGeometry(.43, .04, 6, 28).rotateX(Math.PI / 2).translate(0, .28, 0), '#aab3c2');
  const r2 = col(new THREE.TorusGeometry(.43, .04, 6, 28).rotateX(Math.PI / 2).translate(0, -.28, 0), '#aab3c2');
  const cap = col(new THREE.CylinderGeometry(.33, .33, .03, 22).translate(0, .56, 0), '#262a31');
  barrelMesh = new THREE.InstancedMesh(mergeGeometries([body, r1, r2, cap]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .4 }), Math.max(1, BARRELS.length));
  barrelMesh.castShadow = barrelMesh.receiveShadow = true; barrelMesh.frustumCulled = false; world.add(barrelMesh);
  // a thin glowing band so the drums read at night
  barrelGlow = new THREE.InstancedMesh(new THREE.CylinderGeometry(.428, .428, .07, 22, 1, true), MAT.led, Math.max(1, BARRELS.length)); barrelGlow.frustumCulled = false; world.add(barrelGlow);
  writeBarrels(true);
}
const _bq = new THREE.Quaternion(), _bm = new THREE.Matrix4(), _b1 = new V3(1, 1, 1);
function writeBarrels(all) { BARRELS.forEach((B, i) => { if (!all && !B.dirty) return; _bq.setFromEuler(B.rot); _bm.compose(B.pos, _bq, _b1); barrelMesh.setMatrixAt(i, _bm); barrelGlow.setMatrixAt(i, _bm); B.dirty = false; }); barrelMesh.instanceMatrix.needsUpdate = barrelGlow.instanceMatrix.needsUpdate = true; }
const VEH = [];
function barrelSound(B, k) { if (simTime - (B.snd || -9) < .08 || k < .05) return; B.snd = simTime; const a = sndAt(B.pos.x, B.pos.y, B.pos.z); sfx.barrel(k * a.g, a.pan); }
function updateBarrels(dt) {
  if (!barrelMesh) return; let any = false;
  const P = player, psp = Math.hypot(P.vel.x, P.vel.z);
  for (const B of BARRELS) {
    for (const V of VEH) {
      if (V.phys !== 'car' || !(B.state === 'home' || B.state === 'rest') || Math.abs(B.pos.y - V.pos.y) > 2.2) continue;
      const vsp = Math.hypot(V.vel.x, V.vel.z), dx = B.pos.x - V.pos.x, dz = B.pos.z - V.pos.z, d = Math.hypot(dx, dz);
      if (d < 1.9 && vsp > 1.2) {
        const k = .85 + rand() * .45; B.state = 'fly';
        B.vel.set(V.vel.x * k + dx / d * 3, 2.5 + vsp * .2 + rand() * 3, V.vel.z * k + dz / d * 3);
        B.av.set((rand() - .5) * vsp * .5, (rand() - .5) * vsp * .3, (rand() - .5) * vsp * .5);
        if (V === player) { V.vel.multiplyScalar(.97); shake = Math.min(1, shake + .12); }
        barrelSound(B, .5 + vsp / 35); burst(B.pos.x, B.pos.y, B.pos.z, new C3(.8, .88, 1), 12, 6);
      }
    }
    // stacked barrels topple when what holds them is knocked away
    if (B.state === 'home' && B.sup && B.sup.some(o => o.state !== 'home' && o.state !== 'return')) { B.state = 'fly'; B.vel.set((rand() - .5) * 3, rand() * 1.5, (rand() - .5) * 3); B.av.set((rand() - .5) * 4, (rand() - .5) * 2, (rand() - .5) * 4); }
    if (P.phys === 'boat' && B.state === 'float') {
      const dx = B.pos.x - P.pos.x, dz = B.pos.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d < 2.4) { B.vel.x += dx / d * 4 + P.vel.x * .5; B.vel.z += dz / d * 4 + P.vel.z * .5; B.pos.x += dx / d * (2.4 - d); B.pos.z += dz / d * (2.4 - d); barrelSound(B, .25 + psp / 60); }
    }
    if (B.state === 'fly') {
      any = B.dirty = true;
      B.vel.y -= 26 * dt; B.pos.addScaledVector(B.vel, dt); B.rot.x += B.av.x * dt; B.rot.y += B.av.y * dt; B.rot.z += B.av.z * dt;
      const L = probeLand(B.pos.x, B.pos.z), land = L.d < -.3, gy = ROAD_Y + (land ? L.h : 0) + .43;
      if (land && B.pos.y < gy && B.vel.y < 0 && B.pos.y > gy - 2) {
        const imp = -B.vel.y; barrelSound(B, imp / 12);
        B.pos.y = gy; B.vel.y *= -.34; B.vel.x *= .72; B.vel.z *= .72; B.av.multiplyScalar(.6);
        if (imp < 2.6 && Math.hypot(B.vel.x, B.vel.z) < 3) { B.state = 'rest'; B.t = 0; B.rot.x = Math.PI / 2; B.rot.z = 0; B.av.set(0, 0, 0); }
      } else if (!land && B.pos.y < .3) {
        B.state = 'float'; B.t = 0; B.vel.y = 0; B.vel.multiplyScalar(.45); splash(B.pos.x, B.pos.z, .18); const a = sndAt(B.pos.x, 0, B.pos.z); sfx.wsplash(.85 * a.g, a.pan, .7);
      }
    } else if (B.state === 'float') {
      any = B.dirty = true; B.t += dt;
      B.vel.multiplyScalar(Math.exp(-.7 * dt)); B.pos.x += B.vel.x * dt; B.pos.z += B.vel.z * dt;
      B.pos.y = damp(B.pos.y, .14 + Math.sin(simTime * 2.1 + B.home.x) * .07, 4, dt);
      B.rot.x = damp(B.rot.x, Math.PI / 2, 3, dt); B.rot.z = Math.sin(simTime * 1.4 + B.home.z) * .12; B.rot.y += B.vel.length() * .05 * dt;
      const BL = probeLand(B.pos.x, B.pos.z, 1.6); if (BL.d < 1) { const L = BL; B.pos.x += L.nx * .2; B.pos.z += L.nz * .2; B.vel.x = L.nx * 2; B.vel.z = L.nz * 2; }
      if (B.t > 9 && (!B.sup || B.sup.every(o => o.state === 'home'))) { B.state = 'return'; B.t = 0; B.from = B.pos.clone(); B.fromRot = B.rot.clone(); }
    } else if (B.state === 'rest') {
      B.t += dt; if (B.t > 6 && (!B.sup || B.sup.every(o => o.state === 'home'))) { B.state = 'return'; B.t = 0; B.from = B.pos.clone(); B.fromRot = B.rot.clone(); }
    } else if (B.state === 'return') {
      any = B.dirty = true; B.t += dt / 1.5; const e = ease(clamp(B.t, 0, 1));
      B.pos.lerpVectors(B.from, B.home, e); B.pos.y += Math.sin(Math.PI * e) * 6;
      B.rot.set(lerp(B.fromRot.x, 0, e), B.fromRot.y, lerp(B.fromRot.z, 0, e));
      if (B.t >= 1) { B.state = 'home'; B.pos.copy(B.home); B.rot.x = B.rot.z = 0; barrelSound(B, .3); }
    }
  }
  if (any) writeBarrels(false);
}
const BUOYS = [];
const SHARDS = { mesh: null, items: [], t: -1 };
function breakWall(P) {
  const th = Math.atan2(P.pos.z, P.pos.x), hx = Math.cos(th) * R_EDGE, hz = Math.sin(th) * R_EDGE, hy = clamp(P.pos.y + .6, 1.5, 40);
  const u = edgeWall.material.uniforms; u.uHit.value.set(hx, hy, hz); u.uHitT.value = 0; wallHitAt = simTime;
  const nx = Math.cos(th), nz = Math.sin(th), tx = -Math.sin(th), tz = Math.cos(th);
  SHARDS.items.length = 0; SHARDS.t = 0;
  for (let i = 0; i < 90; i++) {
    const a = rand() * Math.PI * 2, r = Math.pow(rand(), .7) * 8, ox = Math.cos(a) * r, oy = Math.sin(a) * r * .8, out = (1.2 - r / 9) * (16 + rand() * 24);
    SHARDS.items.push({ p: new V3(hx + tx * ox, hy + oy, hz + tz * ox), v: new V3(nx * out + tx * ox * 1.6 + P.vel.x * .3, oy * 1.4 + rand() * 7 + 2, nz * out + tz * ox * 1.6 + P.vel.z * .3), r: new THREE.Euler(rand() * 6, rand() * 6, rand() * 6), w: new V3((rand() - .5) * 14, (rand() - .5) * 14, (rand() - .5) * 14), s: .5 + rand() * 1.9 });
  }
  SHARDS.mesh.count = 90;
  for (let i = 0; i < 140; i++) { const a = rand() * Math.PI * 2, b = rand() * Math.PI - Math.PI / 2, sp = 8 + rand() * 26; FXP.emit(hx, hy, hz, nx * sp * Math.cos(b) * (.6 + rand() * .4) + tx * Math.cos(a) * sp * .5, Math.sin(b) * sp * .6 + 3, nz * sp * Math.cos(b) * (.6 + rand() * .4) + tz * Math.cos(a) * sp * .5, new C3(1.1, 1.4, 2), .35 + rand() * .45, .6 + rand() * .9, 1.2, 9); }
  clearTimeout(boatCineT); flash(.35, 450); glitch = .8; shake = 1; sfx.shatter();
  cine([['You can ', ''], ['break', 'em'], [' bounds', '']]);
}
let wallHitAt = -1;
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new V3();
function updateShards(dt) {
  if (SHARDS.t < 0) return; SHARDS.t += dt;
  const life = 3;
  if (SHARDS.t > life) { SHARDS.t = -1; SHARDS.mesh.count = 0; return; }
  SHARDS.mesh.material.opacity = 1 - smooth(life * .45, life, SHARDS.t);
  SHARDS.items.forEach((it, i) => {
    it.v.y -= 11 * dt; it.v.multiplyScalar(Math.exp(-.5 * dt)); it.p.addScaledVector(it.v, dt);
    it.r.x += it.w.x * dt; it.r.y += it.w.y * dt; it.r.z += it.w.z * dt;
    _q.setFromEuler(it.r); _s.setScalar(it.p.y < -.5 ? 0 : it.s); _m.compose(it.p, _q, _s); SHARDS.mesh.setMatrixAt(i, _m);
  });
  SHARDS.mesh.instanceMatrix.needsUpdate = true;
}
// ---- land: main track, plaza, side roads and island platforms ----
function probeLand(x, z, maxH = Infinity, y = Infinity) {
  // d < 0 means on land; h = height of the highest surface under the point that is within reach (bridges over ground, ground over tunnels)
  const q = nearest(x, z), s0 = Math.sign(q.lat) || 1, reach = y - ROAD_Y + 1.6;
  let best = { d: 1e9, nx: T.NX[q.i] * s0, nz: T.NZ[q.i] * s0, kind: 'none', q, margin: 2, h: 0 }, top = -Infinity;
  const add = (d, nx, nz, kind, margin, h) => { if (h > maxH || h > reach) return; if (d < 0 && h > top) top = h; if (d < best.d) best = { d, nx, nz, kind, q, margin, h }; };
  const th = hAtTrack(q.s);
  add(Math.abs(q.lat) - (th < -.05 ? HW + .6 : HW), T.NX[q.i] * s0, T.NZ[q.i] * s0, 'track', 2.2, th);
  if (TP) { const mq = pathNearest(TP, x, z, 60); if (mq) { const dd = tunD(mq.s), W = tunW(dd), ms = Math.sign(mq.lat) || 1; if (W > 0) { const al = Math.abs(mq.lat), out = Math.max(al - (HW + .3 + W), Math.abs(dd) - TP.TUN.Ls * .96), inn = Math.abs(dd) < TP.TUN.roof ? -1e9 : HW + .3 - al; add(Math.max(out, inn), TP.NX[mq.i] * ms, TP.NZ[mq.i] * ms, 'tland', 2.4, 0); } } }
  { const dx = x - PLAZA.c.x, dz = z - PLAZA.c.z, a = dx * PLAZA.tx + dz * PLAZA.tz, b = dx * PLAZA.bx + dz * PLAZA.bz, ea = Math.abs(a) - PLAZA.len / 2, eb = Math.abs(b) - PLAZA.dep / 2, A = ea > eb;
    add(Math.max(ea, eb), A ? PLAZA.tx * Math.sign(a) : PLAZA.bx * Math.sign(b), A ? PLAZA.tz * Math.sign(a) : PLAZA.bz * Math.sign(b), 'plaza', 2.5, 0); }
  for (const b of LANDBOX) {
    const dx = x - b.cx, dz = z - b.cz, a = dx * b.tx + dz * b.tz, c = dx * b.bx + dz * b.bz, ea = Math.abs(a) - b.hl, eb = Math.abs(c) - b.hd, A = ea > eb;
    add(Math.max(ea, eb), A ? b.tx * Math.sign(a) : b.bx * Math.sign(c), A ? b.tz * Math.sign(a) : b.bz * Math.sign(c), b.stadium ? 'stadium' : 'block', 2.4, 0);
  }
  for (const r of ROADS) {
    if (x < r.x0 - 12 || x > r.x1 + 12 || z < r.z0 - 12 || z > r.z1 + 12) continue;
    let bd = 1e18, bi = 0; for (let i = 0; i < r.N; i++) { const dx = x - r.X[i], dz = z - r.Z[i], dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; bi = i; } }
    const dist = Math.sqrt(bd), rh = r.H ? r.H[bi] : 0, before = best;
    add(dist - r.w - (rh < -.05 ? .6 : 0), dist > 1e-3 ? (x - r.X[bi]) / dist : r.NX[bi], dist > 1e-3 ? (z - r.Z[bi]) / dist : r.NZ[bi], 'road', 1.6, rh);
    if (best !== before) { best.road = r; best.bi = bi; }
  }
  for (const is of islands) { const dx = x - is.x, dz = z - is.z, dist = Math.hypot(dx, dz) || 1; add(dist - is.r, dx / dist, dz / dist, 'island', 2.6, 0); }
  { const dx = x - CAVE.x, dz = z - CAVE.z, dc = Math.hypot(dx, dz) || 1; if (dc < CAVE.r + 30) add(dc - CAVE.r, dx / dc, dz / dc, 'cave', 2, CAVE.h); }
  if (top > -Infinity) best.h = top;
  return best;
}
function collideStatic(P, list = colliders) {
  const R = list === WCOL ? 1.6 : 1.25;
  for (const c of list) {
    if (Math.abs(P.pos.x - c.cx) > c.e + 3 || Math.abs(P.pos.z - c.cz) > c.e + 3) continue;
    if (c.y0 !== undefined && (P.pos.y < c.y0 || P.pos.y > c.y1)) continue;
    let nx, nz, pen;
    if (c.seg) { const [ax, az, bx, bz] = c.seg, vx = bx - ax, vz = bz - az, t = clamp(((P.pos.x - ax) * vx + (P.pos.z - az) * vz) / (vx * vx + vz * vz), 0, 1), dx = P.pos.x - ax - vx * t, dz = P.pos.z - az - vz * t, d = Math.hypot(dx, dz); if (d >= .2 + R) continue; nx = dx / (d || 1); nz = dz / (d || 1); pen = .2 + R - d; }
    else if (c.t === 'c') { const dx = P.pos.x - c.cx, dz = P.pos.z - c.cz, d = Math.hypot(dx, dz); if (d >= c.r + R) continue; nx = dx / (d || 1); nz = dz / (d || 1); pen = c.r + R - d; }
    else if (c.t === 'o') {
      const dx = P.pos.x - c.cx, dz = P.pos.z - c.cz, a = dx * c.ux + dz * c.uz, b = -dx * c.uz + dz * c.ux;
      const la = a - clamp(a, -c.hl, c.hl), lb = b - clamp(b, -c.hd, c.hd), d = Math.hypot(la, lb); if (d >= R) continue;
      let na, nb; if (d < 1e-4) { const ea = c.hl - Math.abs(a), eb = c.hd - Math.abs(b); if (ea < eb) { na = Math.sign(a) || 1; nb = 0; pen = ea + R; } else { na = 0; nb = Math.sign(b) || 1; pen = eb + R; } } else { na = la / d; nb = lb / d; pen = R - d; }
      nx = na * c.ux - nb * c.uz; nz = na * c.uz + nb * c.ux;
    }
    else {
      const px = clamp(P.pos.x, c.x0, c.x1), pz = clamp(P.pos.z, c.z0, c.z1), dx = P.pos.x - px, dz = P.pos.z - pz, d = Math.hypot(dx, dz);
      if (d >= R) continue;
      if (d < 1e-4) { const l = P.pos.x - c.x0, r = c.x1 - P.pos.x, b = P.pos.z - c.z0, t = c.z1 - P.pos.z, m = Math.min(l, r, b, t); nx = m === l ? -1 : m === r ? 1 : 0; nz = m === b ? -1 : m === t ? 1 : 0; pen = m + R; }
      else { nx = dx / d; nz = dz / d; pen = R - d; }
    }
    P.pos.x += nx * pen; P.pos.z += nz * pen;
    const vn = P.vel.x * nx + P.vel.z * nz;
    if (vn < 0) { P.vel.x -= nx * vn * 1.35; P.vel.z -= nz * vn * 1.35; if (vn < -2.5 && simTime - (P.hitSnd || -9) > .12) { P.hitSnd = simTime; const a = sndAt(P.pos.x, 1, P.pos.z); vn < -6 ? sfx.crash(-vn / 26, a.pan) : sfx.scrape(-vn / 8, a.pan); } if (vn < -6) { shake = Math.min(1, shake + .35); burst(P.pos.x - nx * R, ROAD_Y + .8, P.pos.z - nz * R, new C3(1.2, 1.25, 1.4), 14, 6); } }
  }
}

// ---------------- vehicles ----------------
function loft(o) {
  const { z0, z1, top, bot, hw, n = 3, nTop = n, nBot = n, tumble = 0, st = 48, ar = 28 } = o;
  const pos = [], idx = [];
  const ring = u => {
    const T_ = top(u), B = bot(u), W = hw(u), yc = (T_ + B) / 2, hy = Math.max((T_ - B) / 2, 1e-3), z = z0 + (z1 - z0) * u, out = [];
    for (let j = 0; j < ar; j++) {
      const a = j / ar * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = s >= 0 ? nTop : nBot;
      const px = Math.sign(c) * Math.pow(Math.abs(c), 2 / e), py = Math.sign(s) * Math.pow(Math.abs(s), 2 / e);
      out.push(W * px * (1 - tumble * Math.pow(Math.max(0, py), 1.5)), yc + hy * py, z);
    }
    return { out, yc, z };
  };
  for (let i = 0; i <= st; i++) pos.push(...ring(i / st).out);
  for (let i = 0; i < st; i++) for (let j = 0; j < ar; j++) { const a = i * ar + j, b = i * ar + (j + 1) % ar, c = (i + 1) * ar + j, d = (i + 1) * ar + (j + 1) % ar; idx.push(a, b, c, b, d, c); }
  const cap = (u, front) => { const r = ring(u), base = pos.length / 3; pos.push(...r.out); const ci = pos.length / 3; pos.push(0, r.yc, r.z); for (let j = 0; j < ar; j++) { const a = base + j, b = base + (j + 1) % ar; front ? idx.push(ci, a, b) : idx.push(ci, b, a); } };
  cap(0, false); cap(1, true);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function sidePoint(o, u, f, side, out = .014) {
  const { z0, z1, top, bot, hw, n = 3, nTop = n, nBot = n, tumble = 0 } = o;
  const T_ = top(u), B = bot(u), W = hw(u), yc = (T_ + B) / 2, hy = (T_ - B) / 2, y = B + f * (T_ - B), py = (y - yc) / hy, e = py >= 0 ? nTop : nBot;
  const s = Math.pow(Math.abs(py), e / 2), c = Math.sqrt(Math.max(0, 1 - s * s)), px = Math.pow(c, 2 / e);
  return new V3(side * (W * px * (1 - tumble * Math.pow(Math.max(0, py), 1.5)) + out), y, z0 + (z1 - z0) * u);
}
function stripeTube(o, f, side, uA, uB, r, mat) {
  const pts = []; for (let k = 0; k <= 40; k++) pts.push(sidePoint(o, lerp(uA, uB, k / 40), f, side));
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 140, r, 14), mat);
}
function neonTubeHook(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTN;varying vec3 vTV;').replace('#include <project_vertex>', '#include <project_vertex>\nvTN=normalize(normalMatrix*normal);vTV=-mvPosition.xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTN;varying vec3 vTV;').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'float tf=abs(dot(normalize(vTN),normalize(vTV)));vec4 diffuseColor=vec4(diffuse*pow(tf,1.8),opacity);');
}
function neonTube(m) { m.onBeforeCompile = neonTubeHook; return m; }
function makeMats(color) {
  const plane = new THREE.Plane(UP.clone(), 1e5), ghostPlane = new THREE.Plane(UP.clone(), 1e5), cp = [plane];
  return {
    plane, ghostPlane,
    paint: new THREE.MeshPhysicalMaterial({ color: '#060609', metalness: .55, roughness: .22, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 2.4, clippingPlanes: cp, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#020204', metalness: .95, roughness: .03, envMapIntensity: 2.3, clippingPlanes: cp, side: THREE.DoubleSide }),
    trim: new THREE.MeshStandardMaterial({ color: '#0c0c10', metalness: .45, roughness: .5, clippingPlanes: cp }),
    tire: new THREE.MeshStandardMaterial({ color: '#080808', roughness: .92, clippingPlanes: cp }),
    rim: new THREE.MeshStandardMaterial({ color: '#1c1c24', metalness: .95, roughness: .2, envMapIntensity: 1.7, clippingPlanes: cp }),
    stripe: neonTube(new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(4), clippingPlanes: cp, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })),
    light: new THREE.MeshBasicMaterial({ color: new C3(2.4, 2.5, 2.9), clippingPlanes: cp }),
    tail: new THREE.MeshBasicMaterial({ color: hdr('#ff1424', 2.4), clippingPlanes: cp }),
    ghost: new THREE.LineBasicMaterial({ color: color.clone().multiplyScalar(2.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, clippingPlanes: [ghostPlane] })
  };
}
function buildCar(M) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const o = {
    z0: -2.35, z1: 2.35, n: 3.4, nTop: 2.6, nBot: 4, tumble: .24,
    top: prof([[0, .8], [.05, .87], [.17, .93], [.3, .91], [.45, .82], [.62, .76], [.8, .67], [.93, .55], [1, .42]]),
    bot: prof([[0, .33], [.06, .23], [.16, .18], [.84, .18], [.95, .25], [1, .31]]),
    hw: prof([[0, .84], [.07, .95], [.21, 1.0], [.36, .96], [.5, .9], [.66, .94], [.8, .96], [.92, .88], [1, .7]])
  };
  const shell = new THREE.Mesh(loft(o), M.paint); shell.userData.wire = true; body.add(shell);
  const c = { z0: -1.0, z1: 1.3, n: 2.6, nTop: 2.2, nBot: 3, tumble: .42, st: 32, ar: 24, top: prof([[0, .78], [.14, .99], [.36, 1.16], [.55, 1.15], [.8, .99], [1, .74]]), bot: () => .7, hw: prof([[0, .6], [.4, .73], [.72, .69], [1, .5]]) };
  const cab = new THREE.Mesh(loft(c), M.glass); cab.userData.wire = true; body.add(cab);
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(1.15 - i * .05, .03, .1), M.trim); s.position.set(0, o.top(.1 + i * .035) + .015, -1.95 + i * .2); body.add(s); }
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.95, .045, .38), M.paint); wing.position.set(0, 1.1, -2.04); wing.rotation.x = -.08; body.add(wing);
  for (const s of [-1, 1]) {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(.035, .22, .46), M.paint); ep.position.set(s * .97, 1.07, -2.04); body.add(ep);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(.05, .26, .14), M.trim); strut.position.set(s * .45, .95, -2.0); body.add(strut);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(.44, .055, .07), M.light); hl.position.set(s * .5, .52, 2.18); hl.rotation.y = s * .42; hl.rotation.z = s * -.05; body.add(hl);
    const hl2 = new THREE.Mesh(new THREE.BoxGeometry(.22, .05, .07), M.light); hl2.position.set(s * .62, .45, 2.14); hl2.rotation.set(0, s * .6, s * .9); body.add(hl2);
    const tv = new THREE.Mesh(new THREE.BoxGeometry(.05, .18, .05), M.tail); tv.position.set(s * .8, .7, -2.33); body.add(tv);
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .2, 6), M.trim); ex.rotation.x = Math.PI / 2; ex.position.set(s * .16, .36, -2.32); body.add(ex);
    for (const f of [.86, .73]) body.add(stripeTube(o, f, s, .05, .97, f > .8 ? .062 : .055, M.stripe));
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.55, .06, .05), M.tail); tail.position.set(0, .76, -2.36); body.add(tail);
  for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(.03, .16, .42), M.trim); f.position.set((i - 2) * .26, .26, -2.18); body.add(f); }
  // wheels
  const wheels = [];
  for (const [x, z] of [[-.83, -1.45], [.83, -1.45], [-.83, 1.42], [.83, 1.42]]) {
    const mount = new THREE.Group(); mount.position.set(x, .36, z);
    const steer = new THREE.Group(), fold = new THREE.Group(), spin = new THREE.Group(); mount.add(steer); steer.add(fold); fold.add(spin);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, .3, 28), M.tire); tire.rotation.z = Math.PI / 2; spin.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(.25, .25, .31, 20), M.rim); rim.rotation.z = Math.PI / 2; spin.add(rim);
    for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(.33, .05, .045), M.trim); sp.position.x = Math.sign(x) * .16; const pv = new THREE.Group(); pv.rotation.x = k / 5 * Math.PI * 2; pv.add(sp); sp.rotation.z = Math.PI / 2; sp.position.set(Math.sign(x) * .16, .12, 0); spin.add(pv); }
    g.add(mount); wheels.push({ mount, steer, fold, spin, front: z > 0, side: Math.sign(x) });
  }
  // underglow + headlight pool
  const halo = (x, y, z, col, sc) => { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: col, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, clippingPlanes: [M.plane] })); h.renderOrder = 6; h.position.set(x, y, z); h.scale.setScalar(sc); h.userData.noGhost = true; body.add(h); };
  for (const s of [-1, 1]) { halo(s * .56, .5, 2.42, new C3(.42, .46, .58), 1.9); halo(s * .74, .72, -2.5, new C3(.5, .04, .06), 1.3); }
  halo(0, .76, -2.5, new C3(.3, .02, .03), 1.8);
  const rev = []; for (const s of [-1, 1]) { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: new C3(.75, .8, .9), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false })); h.position.set(s * .45, .62, -2.55); h.scale.setScalar(1.25); h.visible = false; h.renderOrder = 6; h.userData.noGhost = true; body.add(h); rev.push(h); }
  const ug = new THREE.Mesh(new THREE.PlaneGeometry(4, 7), new THREE.MeshBasicMaterial({ map: softTex, color: M.stripe.color.clone().multiplyScalar(.065), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  ug.rotation.x = -Math.PI / 2; ug.position.y = .03; ug.userData.noGhost = true; g.add(ug);
  const poolTex = canvasTex(64, 256, (gg, w, h) => { const r = gg.createLinearGradient(0, h, 0, 0); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); gg.fillStyle = r; gg.beginPath(); gg.moveTo(w * .35, h); gg.lineTo(w * .65, h); gg.lineTo(w, 0); gg.lineTo(0, 0); gg.fill(); });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 11), new THREE.MeshBasicMaterial({ map: poolTex, color: new C3(.028, .032, .04), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(0, .04, 7.6); pool.userData.noGhost = true; pool.visible = false; g.add(pool);
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 13), new THREE.MeshBasicMaterial({ map: softTex, color: new C3(.06, .065, .08), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  spill.rotation.x = -Math.PI / 2; spill.position.set(0, .035, 6.4); spill.userData.noGhost = true; g.add(spill);
  const emit = [];
  for (const s of [-1, 1]) for (const f of [.86, .73]) { const p = sidePoint(o, .05, f, s, .03); emit.push({ a: p.clone().add(new V3(.01, .1, -.05)), b: p.clone().add(new V3(.01, -.1, -.05)) }); }
  return { group: g, body, wheels, emit, glow: ug, pool, rev };
}
function buildBoat(M) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const o = {
    z0: -2.7, z1: 3.2, n: 3, nTop: 6, nBot: 1.45, tumble: -.05, st: 48, ar: 28,
    top: prof([[0, .62], [.5, .66], [.8, .76], [1, .9]]),
    bot: prof([[0, -.32], [.5, -.36], [.78, -.18], [.94, .38], [1, .84]]),
    hw: prof([[0, 1.04], [.3, 1.12], [.6, 1.06], [.8, .84], [.93, .46], [1, .05]])
  };
  const hull = new THREE.Mesh(loft(o), M.paint); hull.userData.wire = true; body.add(hull);
  const deck = new THREE.Mesh(loft({ ...o, z0: -2.55, z1: 1.2, top: () => .7, bot: () => .5, hw: prof([[0, .9], [.6, .9], [1, .75]]), nTop: 8, nBot: 8, tumble: 0, st: 12, ar: 20 }), M.trim); body.add(deck);
  const ws = { z0: -.3, z1: 1.45, n: 2.4, nTop: 2.2, nBot: 3, tumble: .5, st: 24, ar: 22, top: prof([[0, .78], [.25, 1.22], [.6, 1.2], [1, .72]]), bot: () => .66, hw: prof([[0, .74], [.5, .82], [1, .5]]) };
  const shield = new THREE.Mesh(loft(ws), M.glass); shield.userData.wire = true; body.add(shield);
  for (const s of [-1, 1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(.5, .45, .4), M.trim); seat.position.set(s * .4, .95, -.8); body.add(seat);
    const eng = new THREE.Mesh(new THREE.BoxGeometry(.38, .95, .55), M.paint); eng.position.set(s * .45, .62, -2.95); body.add(eng);
    const el = new THREE.Mesh(new THREE.BoxGeometry(.39, .03, .56), M.tail); el.position.set(s * .45, 1.1, -2.95); body.add(el);
    body.add(stripeTube(o, .62, s, .04, .975, .068, M.stripe));
    body.add(stripeTube(o, .4, s, .04, .82, .052, M.stripe));
    const nav = new THREE.Mesh(new THREE.BoxGeometry(.18, .03, .05), M.light); nav.position.set(s * .3, .86, 2.9); nav.rotation.y = s * .5; body.add(nav);
  }
  const emit = [];
  for (const s of [-1, 1]) for (const f of [.62, .4]) { const p = sidePoint(o, .04, f, s, .04); emit.push({ a: p.clone().add(new V3(.03, .07, -.05)), b: p.clone().add(new V3(-.01, -.07, -.05)) }); }
  return { group: g, body, emit };
}
function flatShape(pts, depth) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: .02, bevelSize: .03, bevelSegments: 1 });
}
let flameMat;
function buildJet(M) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const o = {
    z0: -4.3, z1: 4.6, n: 1.7, nTop: 2.1, nBot: 1.8, tumble: .1, st: 56, ar: 28,
    top: prof([[0, .66], [.25, .76], [.55, .78], [.8, .66], [.95, .5], [1, .44]]),
    bot: prof([[0, .2], [.3, .12], [.7, .16], [.92, .32], [1, .42]]),
    hw: prof([[0, .52], [.14, .84], [.42, .96], [.62, .72], [.8, .42], [.95, .14], [1, .02]])
  };
  const fus = new THREE.Mesh(loft(o), M.paint); fus.userData.wire = true; body.add(fus);
  const cp = { z0: 1.2, z1: 3.5, n: 2.4, nTop: 2.2, nBot: 3, tumble: .3, st: 24, ar: 20, top: prof([[0, .72], [.35, 1.12], [.7, 1.02], [1, .66]]), bot: () => .6, hw: prof([[0, .26], [.4, .37], [1, .1]]) };
  body.add(new THREE.Mesh(loft(cp), M.glass));
  for (const s of [-1, 1]) {
    const wingP = [[.6, 1.6], [4.25, -1.75], [4.25, -2.45], [.6, -2.9]].map(([x, z]) => [s * x, z]);
    const wg = flatShape(wingP, .08); wg.rotateX(Math.PI / 2); const wing = new THREE.Mesh(wg, M.paint); wing.position.y = .5; body.add(wing);
    const stab = flatShape([[.5, -2.95], [2.35, -4.05], [2.35, -4.55], [.5, -4.45]].map(([x, z]) => [s * x, z]), .06); stab.rotateX(Math.PI / 2); const sm = new THREE.Mesh(stab, M.paint); sm.position.y = .5; body.add(sm);
    const fin = flatShape([[-2.6, 0], [-3.95, 1.8], [-4.45, 1.8], [-4.35, 0]], .06); fin.rotateY(-Math.PI / 2); const fm = new THREE.Mesh(fin, M.paint); fm.position.set(s * .55, .62, 0); fm.rotation.z = s * -.42; body.add(fm);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(.42, .5, 1.6), M.trim); intake.position.set(s * .9, .42, .9); intake.rotation.y = s * -.08; body.add(intake);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(.33, .38, .7, 16, 1, true), M.rim); noz.rotation.x = Math.PI / 2; noz.position.set(s * .36, .42, -4.45); body.add(noz);
    const lead = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new V3(s * .7, .55, 1.5), new V3(s * 4.2, .55, -1.72)), 8, .07, 12), M.stripe); body.add(lead);
    body.add(stripeTube(o, .62, s, .06, .9, .062, M.stripe));
    const tip = new THREE.Mesh(new THREE.BoxGeometry(.05, .05, .7), M.stripe); tip.position.set(s * 4.25, .55, -2.1); body.add(tip);
  }
  flameMat = flameMat || new THREE.ShaderMaterial({
    uniforms: { uColor: { value: RED.clone().multiplyScalar(3) }, uT: { value: 0 }, uPow: { value: 1 } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform vec3 uColor;uniform float uT,uPow;varying vec2 vUv;void main(){float y=clamp(vUv.y,0.,1.);float a=pow(y,1.6)*uPow*(.8+.2*sin(uT*60.+y*20.));vec3 c=mix(uColor,vec3(4.,3.6,3.8),pow(y,5.));gl_FragColor=vec4(c*a,1.);}`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  const flames = [];
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.ConeGeometry(.3, 3, 16, 1, true), flameMat); f.geometry.rotateX(-Math.PI / 2); f.geometry.translate(0, 0, -1.5); f.position.set(s * .36, .42, -4.75); f.userData.noGhost = true; f.visible = false; body.add(f); flames.push(f); }
  const emit = [];
  for (const s of [-1, 1]) emit.push({ a: new V3(s * 4.22, .55, -2.4), b: new V3(s * 4.28, .55, -2.4) });
  for (const s of [-1, 1]) emit.push({ a: new V3(s * .36, .64, -4.9), b: new V3(s * .36, .2, -4.9) });
  return { group: g, body, emit, flames };
}
function makeModel(kind, color) {
  const M = makeMats(color);
  const m = kind === 'car' ? buildCar(M) : kind === 'boat' ? buildBoat(M) : buildJet(M);
  m.M = M; m.kind = kind;
  const box = new THREE.Box3().setFromObject(m.body);
  m.zMin = box.min.z; m.zMax = box.max.z; m.yMid = (box.min.y + box.max.y) / 2; m.h = box.max.y - box.min.y; m.w = box.max.x - box.min.x;
  m.ghosts = [];
  m.group.traverse(ob => {
    if (ob.isMesh && !ob.userData.noGhost && ob.material !== flameMat) {
      const ls = new THREE.LineSegments(ob.userData.wire ? new THREE.WireframeGeometry(ob.geometry) : new THREE.EdgesGeometry(ob.geometry, 30), M.ghost);
      ls.visible = false; ls.raycast = () => { }; m.ghosts.push([ob, ls]);
    }
  });
  for (const [ob, ls] of m.ghosts) ob.add(ls);
  m.group.traverse(ob => { if (ob.isMesh && (ob.material.isMeshStandardMaterial)) { ob.castShadow = true; ob.material.clipShadows = true; } });
  return m;
}
const frameTex = canvasTex(256, 128, g => { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(10, 10, 236, 108); g.shadowColor = '#fff'; g.shadowBlur = 14; g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(12, 12, 232, 104); g.lineWidth = 2; g.beginPath(); g.moveTo(12, 64); g.lineTo(244, 64); g.stroke(); });

class Vehicle {
  constructor(isPlayer, color, parent) {
    this.isPlayer = isPlayer; this.color = new C3(color);
    this.rig = new THREE.Group(); this.rig.rotation.order = 'YXZ'; parent.add(this.rig);
    this.models = {};
    for (const k of (isPlayer ? ['car', 'boat', 'jet'] : ['car'])) { const m = makeModel(k, this.color); m.group.visible = k === 'car'; this.models[k] = m; this.rig.add(m.group); }
    this.mode = 'car'; this.phys = 'car'; this.trans = null;
    this.pos = new V3(); this.vel = new V3(); this.h = 0; this.pitch = 0; this.roll = 0; this.yawRate = 0; this.vf = 0;
    this.spin = 0; this.steerVis = 0; this.bs = { r: 0, rv: 0, p: 0, pv: 0 };
    this.trails = []; for (let i = 0; i < 4; i++) this.trails.push(new Trail(this.color.clone().multiplyScalar(3.4), 1.15, 200, isPlayer ? scene : world));
    this.prog = { lap: 0, nextCp: 0, f: 0, backed: false, lapStart: 0, last: null, best: null };
    if (isPlayer) {
      this.scan = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: frameTex, color: this.color.clone().multiplyScalar(3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      this.scan.visible = false; this.rig.add(this.scan);
      this.wake = [new Trail(new C3(.09, .14, .18), 1.3, 100, scene, true), new Trail(new C3(.09, .14, .18), 1.3, 100, scene, true)];
      const ch = new THREE.Mesh(new THREE.ConeGeometry(.45, .9, 3), new THREE.MeshBasicMaterial({ color: this.color.clone().multiplyScalar(3) }));
      ch.rotation.x = Math.PI; ch.position.y = 3.2; ch.userData.noGhost = true; this.chev = ch; scene.add(ch);
    }
  }
  setColor(hex) {
    this.color.set(hex);
    for (const k in this.models) { const M = this.models[k].M; M.stripe.color.copy(this.color).multiplyScalar(4); M.ghost.color.copy(this.color).multiplyScalar(2.4); }
    const car = this.models.car; car.glow.material.color.copy(this.color).multiplyScalar(.175);
    for (const t of this.trails) t.mat.uniforms.uColor.value.copy(this.color).multiplyScalar(3.4);
    if (this.scan) { this.scan.material.color.copy(this.color).multiplyScalar(3); this.chev.material.color.copy(this.color).multiplyScalar(3); }
    if (flameMat && this.isPlayer) flameMat.uniforms.uColor.value.copy(this.color).multiplyScalar(3);
  }
  resetTrails() { for (const t of this.trails) t.reset(); if (this.wake) for (const t of this.wake) t.reset(); }
}
let player, ai;
const promptEl = $('#prompt');
// ---------------- harbor (off-road): one small harbour house, a single row of berths, steamboats cruising nearby ----------------
const HARB = { b: null, boats: [], piers: [], keep: null };
function hLoc(a, b, y = ROAD_Y) { return new V3(HARB.cx + HARB.ax * a + HARB.nx * b, y, HARB.cz + HARB.az * a + HARB.nz * b); }
function placeHarbor() {
  const hl = 14, hd = 8, PIER = 34, PA = 7, ux = Math.cos(T.AZ), uz = -Math.sin(T.AZ), vx = -Math.sin(T.AZ), vz = -Math.cos(T.AZ);
  const axes = [[ux, uz, vx, vz], [ux, uz, -vx, -vz], [vx, vz, ux, uz], [vx, vz, -ux, -uz]];
  let best = null;
  for (let k = 0; k < 72; k++) for (let rad = R_EDGE * .5; rad <= R_EDGE - 90; rad += 10) {
    const a = k / 72 * Math.PI * 2, cx = Math.cos(a) * rad, cz = Math.sin(a) * rad;
    if (trackDist(cx, cz) < HW + 30) continue;
    const [axx, axz, nxx, nzz] = axes.reduce((p, c) => (c[2] * Math.cos(a) + c[3] * Math.sin(a) > p[2] * Math.cos(a) + p[3] * Math.sin(a) ? c : p)), P = (u, v) => [cx + axx * u + nxx * v, cz + axz * u + nzz * v];
    let ok = true;
    for (let u = -64; u <= 64 && ok; u += 8) for (let v = -hd - 4; v <= hd + 96 && ok; v += 6) {
      if (v < hd + 16 && Math.abs(u) > hl + 6) continue;
      const [x, z] = P(u, v); if (Math.hypot(x, z) > R_EDGE - 26) ok = false; else if (trackDist(x, z) < HW + (v < hd ? 24 : 28)) ok = false; else if (LANDBOX.some(b => b.block && boxDist(b, x, z) < 20)) ok = false; else if (inTunnelLand(x, z, 14) || inPlaza(x, z, 20)) ok = false; else if (STAD.b && boxDist(STAD.b, x, z) < 28) ok = false;
    }
    if (!ok) continue;
    const [lx, lz] = P(0, -hd), d = nearest(lx, lz).d; if (!best || d < best.d) best = { d, cx, cz, ax: [axx, axz, nxx, nzz] };
  }
  if (!best) return;
  const [ax, az, nx, nz] = best.ax; Object.assign(HARB, { cx: best.cx, cz: best.cz, ax, az, nx, nz, hl, hd, PIER, PA });
  HARB.b = { block: true, harbor: true, cx: best.cx, cz: best.cz, tx: ax, tz: az, bx: nx, bz: nz, hl, hd, entries: [] };
  LANDBOX.push(HARB.b); addBlockShape(HARB.b);
  const c = hLoc(PA, hd + PIER / 2 - .5); const p = { block: true, pier: true, cx: c.x, cz: c.z, tx: ax, tz: az, bx: nx, bz: nz, hl: 2, hd: PIER / 2 + .5, u: PA }; HARB.piers.push(p); LANDBOX.push(p);
  const kc = hLoc(0, hd + 60); HARB.keep = { x: kc.x, z: kc.z, r: 66 };
}
function harborConnector(W2, trackLow) {
  const H = HARB, b = H.b, cand = [];
  for (const uo of [-9, 8, 0]) {
    const nx = -H.nx, nz = -H.nz, m = hLoc(uo, -H.hd), mx = m.x, mz = m.z;
    for (let i = 0; i < T.N; i += 4) {
      if (!trackLow(i)) continue;
      const dx = T.X[i] - mx, dz = T.Z[i] - mz, dist = Math.hypot(dx, dz), cs = (dx * nx + dz * nz) / dist;
      if (cs < .4 || dist > 230) continue; cand.push({ uo, nx, nz, mx, mz, i, score: dist * (1.7 - cs) });
    }
  }
  cand.sort((a, c) => a.score - c.score);
  for (let k = 0, tried = 0; k < cand.length && tried < 30 && !H.entry; k++) {
    const C = cand[k], p = cand[k - 1]; if (p && Math.abs(p.i - C.i) < 12 && p.uo === C.uo) continue; tried++;
    const side = Math.sign((C.mx - T.X[C.i]) * T.NX[C.i] + (C.mz - T.Z[C.i]) * T.NZ[C.i]) || 1, tnx = T.NX[C.i] * side, tnz = T.NZ[C.i] * side;
    const S0 = new V3(T.X[C.i] + tnx * (HW + .3), 0, T.Z[C.i] + tnz * (HW + .3)), E = new V3(C.mx + C.nx * .1, 0, C.mz + C.nz * .1);
    for (const amp of [0, 12, -12, 6]) { const P = connectorPath(S0, new V3(tnx, 0, tnz), E, new V3(C.nx, 0, C.nz), amp); if (roadOk(P, W2, 14, [b])) { P.w = W2; liftRoad(P); ROADS.push(P); H.entry = C; break; } }
  }
}
function buildHarborProps() {
  const H = HARB, yaw = Math.atan2(H.ax, H.az), ny = Math.atan2(H.nx, H.nz);
  // the single pier (one row of berths) on pillars, LED edges, bollards and lamps
  { const c = hLoc(H.PA, H.hd + H.PIER / 2 - .5); CURBS.push(new THREE.BoxGeometry(4, .5, H.PIER + 1).rotateY(ny).translate(c.x, ROAD_Y - .25, c.z)); }
  for (let b = H.hd + 3; b < H.hd + H.PIER; b += 6) for (const s of [-1.6, 1.6]) { const q = hLoc(H.PA + s, b); BLD.push(new THREE.CylinderGeometry(.3, .36, 3.4, 8).translate(q.x, ROAD_Y - 2.1, q.z)); }
  for (let b = H.hd + 1.5; b <= H.hd + H.PIER - .5; b += 4) for (const s of [-1, 1]) { const q = hLoc(H.PA + s * 2.05, b, ROAD_Y - .05); LED.push([q.x, q.y, q.z, ny]); }
  for (let s = -1.5; s <= 1.5; s += 1) { const r = hLoc(H.PA + s, H.hd + H.PIER, ROAD_Y + .03); LED.push([r.x, r.y, r.z, yaw]); }
  for (const b of [H.hd + 6, H.hd + 16, H.hd + 26]) { const q = hLoc(H.PA + 1.65, b); BLD.push(new THREE.CylinderGeometry(.18, .22, .55, 10).translate(q.x, ROAD_Y + .27, q.z)); BLD.push(new THREE.CylinderGeometry(.26, .26, .1, 10).translate(q.x, ROAD_Y + .58, q.z)); }
  for (const b of [H.hd + 11, H.hd + 31]) { const q = hLoc(H.PA - 1.6, b); BLD.push(new THREE.CylinderGeometry(.06, .09, 3.4, 6).translate(q.x, ROAD_Y + 1.7, q.z)); LED.push([q.x, ROAD_Y + 3.4, q.z, yaw]); colliders.push({ t: 'c', cx: q.x, cz: q.z, e: 1.2, r: .2 }); }
  // the harbour house: two storeys, pitched roof, a little lantern tower
  const c = hLoc(-4, -1.5), box = (w, h, d, y, dx = 0) => { const p = hLoc(-4 + dx, -1.5); BLD.push(new THREE.BoxGeometry(w, h, d).rotateY(yaw - Math.PI / 2).translate(p.x, y, p.z)); };
  box(10, 6, 6.5, ROAD_Y + 3); box(10.6, .3, 7.1, ROAD_Y + 6.15);
  { const roof = new THREE.CylinderGeometry(3.6, 3.6, 10.6, 3, 1, false, Math.PI / 2).rotateZ(Math.PI / 2).scale(1, .5, 1).rotateY(yaw - Math.PI / 2).translate(c.x, ROAD_Y + 7.3, c.z); BLD.push(roof); }
  box(2, 3.2, 2, ROAD_Y + 9.2, 2.8); box(2.5, .25, 2.5, ROAD_Y + 10.9, 2.8);
  colliders.push({ t: 'o', cx: c.x, cz: c.z, e: 7, ux: H.ax, uz: H.az, hl: 5, hd: 3.25 });
  H.house = c;
}
// iron steamboat: same size as your boat, riveted two-tone hull, wheelhouse, funnel with steam
function steamboatGeo() {
  const o = { z0: -3, z1: 3.1, n: 4, nTop: 8, nBot: 2.4, tumble: 0, st: 40, ar: 24, top: prof([[0, 1.08], [.5, 1.02], [.85, 1.2], [1, 1.42]]), bot: prof([[0, -.35], [.5, -.48], [.85, -.22], [.97, .45], [1, .75]]), hw: prof([[0, .96], [.25, 1.12], [.6, 1.12], [.85, .78], [1, .06]]) };
  const hull = loft(o).toNonIndexed(), pa = hull.attributes.position, col = [], red = new C3('#7a3226'), dark = new C3('#17191e'), wht = new C3('#9a9488');
  for (let i = 0; i < pa.count; i++) { const y = pa.getY(i), c = y < .5 ? red : y > 1.02 ? wht : dark; col.push(c.r, c.g, c.b); }
  hull.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); hull.deleteAttribute('uv');
  const parts = [hull], vc = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const cc = new C3(c), a = []; for (let i = 0; i < g.attributes.position.count; i++) a.push(cc.r, cc.g, cc.b); g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); parts.push(g); };
  vc(loft({ ...o, z0: -2.85, z1: 2.6, top: () => 1.04, bot: () => .98, hw: prof([[0, .9], [.6, .98], [1, .55]]), nTop: 8, nBot: 8, st: 12, ar: 16 }), '#4b3b2e');
  vc(new THREE.BoxGeometry(1.5, 1.15, 1.7).translate(0, 1.6, .15), '#c8c1b3'); vc(new THREE.BoxGeometry(1.75, .14, 2).translate(0, 2.24, .15), '#202329');
  vc(new THREE.BoxGeometry(1.2, .55, 1.1).translate(0, 1.3, -1.6), '#2a2d33');
  const fun = new THREE.CylinderGeometry(.3, .34, 1.7, 16).translate(0, .85, 0), band = new THREE.CylinderGeometry(.315, .315, .32, 16).translate(0, 1.35, 0), rim = new THREE.CylinderGeometry(.34, .3, .1, 16).translate(0, 1.72, 0);
  for (const [g, c] of [[fun, '#141519'], [band, '#a33328'], [rim, '#141519']]) vc(g.rotateX(-.14).translate(0, 1.45, -.75), c);
  vc(new THREE.CylinderGeometry(.04, .05, 2.4, 6).translate(0, 2.2, 1.55), '#2a2d33');
  for (const s of [-1, 1]) { vc(new THREE.TorusGeometry(.22, .06, 6, 16).rotateY(Math.PI / 2).translate(s * .78, 1.55, .5), '#d8d2c6'); for (const z of [-1.6, -.2, 1.2]) vc(new THREE.TorusGeometry(.2, .09, 6, 14).rotateY(Math.PI / 2).translate(s * 1.13, .75, z), '#111216'); }
  const body = mergeGeometries(parts); body.computeVertexNormals();
  const win = []; for (const s of [-1, 1]) win.push(new THREE.PlaneGeometry(1.1, .36).rotateY(s * Math.PI / 2).translate(s * .76, 1.82, .15)); win.push(new THREE.PlaneGeometry(1.1, .34).translate(0, 1.82, 1.01));
  const lamp = new THREE.SphereGeometry(.09, 8, 6).translate(0, 3.45, 1.55);
  return { body, win: mergeGeometries(win), lamp };
}
let steam = null;
function buildSteam(N = 260) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(N * 3).fill(-999), size = new Float32Array(N), al = new Float32Array(N);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
  const m = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 400 }, uCol: { value: new C3(.62, .67, .74) }, uFog: { value: FOG_D } }, transparent: true, depthWrite: false,
    vertexShader: `attribute float aSize;attribute float aAlpha;varying float vA;uniform float uScale,uFog;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);float d=-mv.z;vA=aAlpha*exp(-uFog*uFog*d*d);gl_PointSize=aSize*uScale/max(d,1.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying float vA;uniform vec3 uCol;void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);if(d>1.)discard;float a=(1.-d);a*=a;gl_FragColor=vec4(uCol,a*vA*.55);}` });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; world.add(pts);
  steam = { pts, g, pos, size, al, N, life: new Float32Array(N), age: new Float32Array(N), vel: new Float32Array(N * 3), next: 0 };
}
function puff(x, y, z, k = 1) { const S = steam, i = S.next; S.next = (i + 1) % S.N; S.pos[i * 3] = x; S.pos[i * 3 + 1] = y; S.pos[i * 3 + 2] = z; S.vel[i * 3] = (rand() - .5) * .5 + .9; S.vel[i * 3 + 1] = 1.6 + rand() * .8; S.vel[i * 3 + 2] = (rand() - .5) * .5 + .4; S.age[i] = 0; S.life[i] = 3.5 + rand() * 1.5; S.size[i] = .9 * k; }
function updateSteam(dt) {
  const S = steam; if (!S) return;
  for (let i = 0; i < S.N; i++) { if (S.age[i] >= S.life[i]) { S.al[i] = 0; continue; } S.age[i] += dt; const t = S.age[i] / S.life[i]; S.pos[i * 3] += S.vel[i * 3] * dt; S.pos[i * 3 + 1] += S.vel[i * 3 + 1] * dt * (1 - t * .6); S.pos[i * 3 + 2] += S.vel[i * 3 + 2] * dt; S.size[i] += dt * 1.5; S.al[i] = Math.min(1, t * 6) * (1 - t); }
  S.g.attributes.position.needsUpdate = S.g.attributes.aSize.needsUpdate = S.g.attributes.aAlpha.needsUpdate = true;
  S.pts.material.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
}
function buildHarborVisuals() {
  const H = HARB; if (!H.b) return;
  buildSteam();
  const G = steamboatGeo(), bodyM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: .35 }), winM = new THREE.MeshBasicMaterial({ color: new C3(2.4, 1.6, .75), side: THREE.DoubleSide }), lampM = new THREE.MeshBasicMaterial({ color: new C3(3, 3, 3) });
  const mk = () => { const g = new THREE.Group(); const b = new THREE.Mesh(G.body, bodyM); b.castShadow = b.receiveShadow = true; g.add(b, new THREE.Mesh(G.win, winM), new THREE.Mesh(G.lamp, lampM)); world.add(g); return g; };
  const ny = Math.atan2(H.nx, H.nz);
  // two boats moored in the single row along the pier
  for (const [b, out] of [[H.hd + 9, true], [H.hd + 21, false]]) {
    const g = mk(), p = hLoc(H.PA + 2 + 1.35, b, 0), h = out ? ny : ny + Math.PI; g.position.copy(p); g.rotation.y = h;
    H.boats.push({ g, x: p.x, z: p.z, h, ph: rand() * 6, puffT: rand() });
    for (const s of [-1.6, 1.6]) WCOL.push({ t: 'c', cx: p.x + Math.sin(h) * s, cz: p.z + Math.cos(h) * s, e: 3, r: 1.25 });
  }
  // the rest sail around in the water off the harbour, each on its own loop
  const routes = [
    { f: t => [-30 + Math.cos(t) * 18, H.hd + 28 + Math.sin(t) * 12], w: .27 },
    { f: t => [33 + Math.cos(-t) * 15, H.hd + 34 + Math.sin(-t) * 12], w: .3 },
    { f: t => [Math.sin(t) * 40, H.hd + 60 + Math.sin(2 * t) * 8], w: .11 },
    { f: t => [Math.cos(t) * 54, H.hd + 82 + Math.sin(t) * 5], w: .085 }
  ];
  for (const R of routes) {
    const cr = { g: mk(), t: rand() * 6, route: R, ph: rand() * 6, puffT: rand(), col: [{ t: 'c', cx: 0, cz: 0, e: 3, r: 1.3 }, { t: 'c', cx: 0, cz: 0, e: 3, r: 1.3 }] };
    cr.wake = [new Trail(new C3(.09, .14, .18), 1.6, 120, world, true), new Trail(new C3(.09, .14, .18), 1.6, 120, world, true)];
    WCOL.push(...cr.col); H.boats.push(cr);
  }
  // harbour house windows, sign and lantern (glow)
  const c = H.house, yaw = Math.atan2(H.ax, H.az), wm = new THREE.MeshBasicMaterial({ color: new C3(2.2, 1.5, .75) }), wins = [];
  for (const y of [1.9, 4.5]) for (const a of [-3, -1, 1, 3]) { const p = hLoc(-4 + a, -1.5 + 3.27, ROAD_Y + y); wins.push(new THREE.PlaneGeometry(1.1, 1.2).rotateY(Math.atan2(H.nx, H.nz)).translate(p.x, p.y, p.z)); }
  { const p = hLoc(-4 + 2.8, -1.5, ROAD_Y + 9.4); for (let k = 0; k < 4; k++) wins.push(new THREE.PlaneGeometry(1.3, 1.4).translate(0, 0, 1.02).rotateY(yaw + k * Math.PI / 2).translate(p.x, p.y, p.z)); }
  world.add(new THREE.Mesh(mergeGeometries(wins), wm));
  const sign = canvasTex(512, 128, g => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffe2b8'; g.shadowColor = '#ffb46a'; g.shadowBlur = 20; g.font = '900 64px PGDisplay, sans-serif'; g.fillText('HARBOR', 256, 66); });
  const sp = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshBasicMaterial({ map: sign, color: new C3(1.6, 1.5, 1.3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sp.position.copy(hLoc(-4, -1.5 + 3.3, ROAD_Y + 6.9)); sp.rotation.y = Math.atan2(H.nx, H.nz); world.add(sp);
  const lg = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: new C3(.9, .65, .35), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); lg.position.copy(hLoc(-1.2, -1.5, ROAD_Y + 9.4)); lg.scale.setScalar(8); world.add(lg);
}
function updateHarbor(dt) {
  const H = HARB; if (!H.b || !steam) return;
  const near = Math.hypot(player.pos.x - H.cx, player.pos.z - H.cz) < 420;
  for (const B of H.boats) {
    if (B.route) {
      B.t += dt * B.route.w; const [a0, b0] = B.route.f(B.t), [a1, b1] = B.route.f(B.t + .01), da = a1 - a0, db = b1 - b0;
      B.x = H.cx + H.ax * a0 + H.nx * b0; B.z = H.cz + H.az * a0 + H.nz * b0; B.h = Math.atan2(H.ax * da + H.nx * db, H.az * da + H.nz * db);
      B.col[0].cx = B.x + Math.sin(B.h) * 1.6; B.col[0].cz = B.z + Math.cos(B.h) * 1.6; B.col[1].cx = B.x - Math.sin(B.h) * 1.6; B.col[1].cz = B.z - Math.cos(B.h) * 1.6;
      B.g.position.set(B.x, 0, B.z); B.g.rotation.y = B.h;
      B.g.updateMatrixWorld(); [-1, 1].forEach((s, i) => { tmpA.set(s * .8, .06, -2.8).applyMatrix4(B.g.matrixWorld); tmpB.set(s * 1.2, .06, -2.8).applyMatrix4(B.g.matrixWorld); tmpA.y = tmpB.y = .06; B.wake[i].update(tmpA, tmpB, simTime, near); });
    }
    B.g.position.y = Math.sin(simTime * 1.3 + B.ph) * .07 - .02; B.g.rotation.z = Math.sin(simTime * .9 + B.ph) * .035 + (B.route ? -.04 : 0); B.g.rotation.x = Math.sin(simTime * 1.1 + B.ph * 2) * .02;
    if (near && (B.puffT -= dt) <= 0) { B.puffT = .32 + rand() * .2; B.g.updateMatrixWorld(); tmpP.set(0, 3.25, -.98).applyMatrix4(B.g.matrixWorld); puff(tmpP.x, tmpP.y, tmpP.z); }
  }
  updateSteam(dt);
  const blink = Math.sin(simTime * 2.2) > .55; for (const l of towerLights) l.visible = blink;
}
// ---------------- stadium: football pitch on its own island ----------------
const STAD = { PL: 100, PW: 62, GW: 22, GH: 8.5, GD: 7, b: null, pad: null, ft: null, entry: null };
function sLoc(u, v, y = ROAD_Y) { return new V3(STAD.cx + STAD.ux * u + STAD.vx * v, y, STAD.cz + STAD.uz * u + STAD.vz * v); }
function sUV(x, z) { const dx = x - STAD.cx, dz = z - STAD.cz; return [dx * STAD.ux + dz * STAD.uz, dx * STAD.vx + dz * STAD.vz]; }
function placeStadium() {
  const ux = Math.cos(T.AZ), uz = -Math.sin(T.AZ), vx = -Math.sin(T.AZ), vz = -Math.cos(T.AZ);
  const cands = []; for (let gx = -280; gx <= 280; gx += 8) for (let gz = -280; gz <= 300; gz += 8) cands.push([gx, gz]);
  cands.sort((a, b) => Math.hypot(a[0] - 20, a[1] - 120) - Math.hypot(b[0] - 20, b[1] - 120));
  for (const [PL, PW, GW] of [[100, 62, 22], [88, 56, 20], [76, 48, 18]]) {
    const hl = PL / 2 + STAD.GD + 6, hd = PW / 2 + 14;
    const ok = (cx, cz) => { for (let su = -1; su <= 1.001; su += .25) for (let sv = -1; sv <= 1.001; sv += .5) { const x = cx + ux * su * (hl + 3) + vx * sv * (hd + 3), z = cz + uz * su * (hl + 3) + vz * sv * (hd + 3); if (trackDist(x, z) < HW + 14 || Math.hypot(x, z) > R_EDGE - 60 || inPlaza(x, z, 14) || inTunnelLand(x, z, 12) || LANDBOX.some(b => b.block && boxDist(b, x, z) < 14)) return false; } return true; };
    for (const [cx, cz] of cands) if (trackDist(cx, cz) > HW + 14 + Math.min(hl, hd) && ok(cx, cz)) {
      Object.assign(STAD, { PL, PW, GW, cx, cz, ux, uz, vx, vz });
      STAD.b = { block: true, stadium: true, cx, cz, tx: ux, tz: uz, bx: vx, bz: vz, hl, hd, entries: [] };
      LANDBOX.push(STAD.b); addBlockShape(STAD.b); return;
    }
  }
}
function stadiumConnector(W2, trackLow) {
  const S = STAD, b = S.b, cand = [];
  for (const sv of [-1, 1]) for (const uo of [-32, -14, 14, 32]) {
    const nx = b.bx * sv, nz = b.bz * sv, mx = b.cx + b.tx * uo + nx * b.hd, mz = b.cz + b.tz * uo + nz * b.hd;
    for (let i = 0; i < T.N; i += 4) {
      if (!trackLow(i) || Math.abs(T.X[i] - T.X[0]) + Math.abs(T.Z[i] - T.Z[0]) < 90) continue;
      const dx = T.X[i] - mx, dz = T.Z[i] - mz, dist = Math.hypot(dx, dz), cs = (dx * nx + dz * nz) / dist;
      if (cs < .45 || dist > 190) continue;
      cand.push({ sv, uo, nx, nz, mx, mz, i, score: dist * (1.7 - cs) + (sv < 0 ? 0 : 30) });
    }
  }
  cand.sort((a, c) => a.score - c.score);
  for (let k = 0, tried = 0; k < cand.length && tried < 30 && !S.entry; k++) {
    const C = cand[k], p = cand[k - 1]; if (p && Math.abs(p.i - C.i) < 12 && p.uo === C.uo && p.sv === C.sv) continue; tried++;
    const side = Math.sign((C.mx - T.X[C.i]) * T.NX[C.i] + (C.mz - T.Z[C.i]) * T.NZ[C.i]) || 1, tnx = T.NX[C.i] * side, tnz = T.NZ[C.i] * side;
    const S0 = new V3(T.X[C.i] + tnx * (HW + .3), 0, T.Z[C.i] + tnz * (HW + .3)), E = new V3(C.mx + C.nx * .1, 0, C.mz + C.nz * .1);
    for (const amp of [0, 10, -10, 5]) { const P = connectorPath(S0, new V3(tnx, 0, tnz), E, new V3(C.nx, 0, C.nz), amp); if (roadOk(P, W2, 14, [b])) { P.w = W2; liftRoad(P); ROADS.push(P); S.entry = C; break; } }
  }
  const e = S.entry || { sv: -1, uo: -14 }, dir = e.uo > 0 ? -1 : 1;
  S.pad = { u: e.uo + dir * 12, v: e.sv * (b.hd - 7) };
  S.ft = { u: e.uo - dir * 11, v: e.sv * (b.hd - 6.5) };
}
let stadG = null, curtainMat = null, padMat = null, padWallMat = null, pad = null; const goalMats = [];
function buildStadiumProps() {
  const S = STAD, b = S.b, hu = S.PL / 2, hw = S.PW / 2, w = S.GW / 2;
  // floodlight towers on the four corners (poles merge into the city mesh)
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const p = sLoc(su * (b.hl - 4), sv * (b.hd - 4)), c = sLoc(0, 0), yaw = Math.atan2(c.x - p.x, c.z - p.z), top = ROAD_Y + 22;
    BLD.push(new THREE.CylinderGeometry(.28, .45, 22, 10).translate(p.x, ROAD_Y + 11, p.z));
    BLD.push(new THREE.BoxGeometry(5.4, 2.6, .7).rotateX(.5).rotateY(yaw).translate(p.x, top + .6, p.z));
    colliders.push({ t: 'c', cx: p.x, cz: p.z, e: 1.6, r: .55 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 2.1), new THREE.MeshBasicMaterial({ color: new C3(3.1, 3.2, 3.5) }));
    face.position.set(p.x + Math.sin(yaw) * .37, top + .6 - .17, p.z + Math.cos(yaw) * .37); face.rotation.order = 'YXZ'; face.rotation.set(.5, yaw, 0); world.add(face);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: new C3(.55, .6, .7), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    halo.position.copy(face.position); halo.scale.setScalar(13); world.add(halo);
  }
  // a couple of barrel stacks on the far corners of the apron
  for (const su of [-1, 1]) { const p = sLoc(su * (b.hl - 9), -STAD.pad.v / Math.abs(STAD.pad.v) * (b.hd - 6)); const rows = []; for (let r = 0; r < 3; r++) { const n = 3 - r, row = []; for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * .9; row.push(addBarrel(p.x + STAD.ux * o, p.z + STAD.uz * o, ROAD_Y + .56 + r * 1.12, r ? [rows[r - 1][k], rows[r - 1][k + 1]] : null)); } rows.push(row); } }
  // car colliders for the goal frames and nets
  for (const s of [-1, 1]) {
    const bk = sLoc(s * (hu + S.GD + .15), 0); colliders.push({ t: 'o', cx: bk.x, cz: bk.z, e: w + 2, ux: S.ux, uz: S.uz, hl: .2, hd: w + .3 });
    for (const t of [-1, 1]) { const sd = sLoc(s * (hu + S.GD / 2), t * (w + .1)); colliders.push({ t: 'o', cx: sd.x, cz: sd.z, e: S.GD / 2 + 2, ux: S.ux, uz: S.uz, hl: S.GD / 2, hd: .2 }); const po = sLoc(s * hu, t * w); colliders.push({ t: 'c', cx: po.x, cz: po.z, e: 1.4, r: .4 }); }
  }
}
function buildStadiumVisuals() {
  const S = STAD; if (!S.b) return;
  const hu = S.PL / 2, hw = S.PW / 2, w = S.GW / 2;
  stadG = new THREE.Group(); stadG.position.set(S.cx, 0, S.cz); stadG.rotation.y = T.AZ; world.add(stadG); // local x = u, local z = -v
  const turfTex = canvasTex(1024, 640, (g, W, H) => {
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#2a5642' : '#305f49'; g.fillRect(i * W / 16, 0, W / 16 + 1, H); }
    for (let i = 0; i < 24000; i++) { g.fillStyle = rand() < .5 ? `rgba(8,26,18,${.06 + rand() * .07})` : `rgba(130,180,150,${.04 + rand() * .05})`; g.fillRect(rand() * W, rand() * H, 1.5, 1.5); }
  });
  const turf = new THREE.Mesh(new THREE.PlaneGeometry(S.PL + 8, S.PW + 8), new THREE.MeshStandardMaterial({ map: turfTex, emissive: '#ffffff', emissiveMap: turfTex, emissiveIntensity: .17, roughness: .96, metalness: 0 }));
  turf.rotation.x = -Math.PI / 2; turf.position.y = ROAD_Y + .012; turf.receiveShadow = true; stadG.add(turf);
  // white markings
  const P = [], I = [], LW = .3;
  const ln = (u0, v0, u1, v1) => { const x0 = u0, z0 = -v0, x1 = u1, z1 = -v1, dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l * LW / 2, nz = dx / l * LW / 2, k = P.length / 3; P.push(x0 + nx, 0, z0 + nz, x0 - nx, 0, z0 - nz, x1 + nx, 0, z1 + nz, x1 - nx, 0, z1 - nz); I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); };
  const arc = (cu, cv, r, a0, a1, n = 40) => { for (let k = 0; k < n; k++) { const a = a0 + (a1 - a0) * k / n, c = a0 + (a1 - a0) * (k + 1) / n; ln(cu + Math.cos(a) * r, cv + Math.sin(a) * r, cu + Math.cos(c) * r, cv + Math.sin(c) * r); } };
  const disk = (cu, cv, r) => { const k = P.length / 3; P.push(cu, 0, -cv); for (let j = 0; j <= 16; j++) { const a = j / 16 * Math.PI * 2; P.push(cu + Math.cos(a) * r, 0, -(cv + Math.sin(a) * r)); if (j) I.push(k, k + j + 1, k + j); } };
  ln(-hu, -hw, hu, -hw); ln(-hu, hw, hu, hw); ln(-hu, -hw, -hu, hw); ln(hu, -hw, hu, hw); ln(0, -hw, 0, hw);
  arc(0, 0, 9, 0, Math.PI * 2, 64); disk(0, 0, .45);
  const pa = Math.min(24, hw - 6), ga = Math.min(15, w + 4), ang = Math.acos(5 / 9);
  for (const s of [-1, 1]) {
    const e = s * hu;
    ln(e, -pa, e - s * 16, -pa); ln(e - s * 16, -pa, e - s * 16, pa); ln(e - s * 16, pa, e, pa);
    ln(e, -ga, e - s * 6, -ga); ln(e - s * 6, -ga, e - s * 6, ga); ln(e - s * 6, ga, e, ga);
    disk(e - s * 11, 0, .35);
    if (s > 0) arc(e - 11, 0, 9, Math.PI - ang, Math.PI + ang, 20); else arc(e + 11, 0, 9, -ang, ang, 20);
    for (const t of [-1, 1]) { const a0 = s > 0 ? Math.PI : 0, a1 = t > 0 ? -Math.PI / 2 : Math.PI / 2; arc(e, t * hw, 1.6, a0, a0 + wrapA(a1 - a0), 8); }
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); lg.setIndex(I); lg.translate(0, ROAD_Y + .03, 0);
  { const lm = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: new C3(1.3, 1.34, 1.42), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); lm.renderOrder = 1; stadG.add(lm); }
  // goals: neon frames in team colours, glowing nets
  const netTex = canvasTex(64, 64, g => { g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 32); g.lineTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.closePath(); g.stroke(); }, { repeat: true });
  const tube = (a, c, r, arr) => { const d = new V3().subVectors(c, a), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, 12, 1); g.translate(0, l / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate(a.x, a.y, a.z); arr.push(g); };
  for (const s of [-1, 1]) {
    const col = new C3(s < 0 ? '#4cc9ff' : '#ff8a2a'), e = s * hu, d = s * (hu + S.GD), y0 = ROAD_Y, y1 = ROAD_Y + S.GH, L3 = (u, y, v) => new V3(u, y, -v), F = [], B = [];
    tube(L3(e, y0, -w), L3(e, y1, -w), .32, F); tube(L3(e, y0, w), L3(e, y1, w), .32, F); tube(L3(e, y1, -w - .3), L3(e, y1, w + .3), .32, F);
    for (const t of [-w, w]) { tube(L3(d, y0, t), L3(d, y1, t), .14, B); tube(L3(e, y1, t), L3(d, y1, t), .14, B); tube(L3(e, y0 + .12, t), L3(d, y0 + .12, t), .12, B); }
    tube(L3(d, y1, -w), L3(d, y1, w), .14, B); tube(L3(d, y0 + .12, -w), L3(d, y0 + .12, w), .12, B);
    const fm = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(3.2) });
    stadG.add(new THREE.Mesh(mergeGeometries(F), fm), new THREE.Mesh(mergeGeometries(B), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.5) })));
    goalMats.push({ fm, base: col.clone().multiplyScalar(3.2), s });
    const nm = new THREE.MeshBasicMaterial({ map: netTex, color: col.clone().multiplyScalar(.75), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const panel = (wd, ht, setup) => { const g = new THREE.PlaneGeometry(wd, ht), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wd / 1.1, uv.getY(i) * ht / 1.1); setup(g); stadG.add(new THREE.Mesh(g, nm)); };
    panel(2 * w, S.GH, g => g.rotateY(Math.PI / 2).translate(d, y0 + S.GH / 2, 0));
    for (const t of [-w, w]) panel(S.GD, S.GH, g => g.translate(e + s * S.GD / 2, y0 + S.GH / 2, -t));
    panel(S.GD, 2 * w, g => g.rotateX(-Math.PI / 2).translate(e + s * S.GD / 2, y1, 0));
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(S.GD, 2 * w), new THREE.MeshBasicMaterial({ map: softTex, color: col.clone().multiplyScalar(.35), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    fl.rotation.x = -Math.PI / 2; fl.position.set(e + s * S.GD / 2, y0 + .04, 0); stadG.add(fl);
  }
  // force field around the pitch: invisible to cars, the ball bounces off it with a ripple
  curtainMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHit: { value: new THREE.Vector4(0, -99, 0, -1) }, uCol: { value: new C3(.55, .8, 1) } },
    vertexShader: `varying vec3 vW;varying vec2 vUv;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float uTime;uniform vec4 uHit;uniform vec3 uCol;varying vec3 vW;varying vec2 vUv;
    void main(){float h=vUv.y;float a=.06*pow(1.-h,2.2)+.02*(1.-h);a+=smoothstep(.965,1.,fract(h*4.-uTime*.25))*.05*(1.-h);
    float t=uHit.w;if(t>=0.){float d=length(vW-uHit.xyz);a+=(exp(-pow(d-t*16.,2.)*.25)*exp(-t*2.)*1.3+exp(-d*d*.06)*exp(-t*5.)*1.6)*(1.-h*.6);}
    gl_FragColor=vec4(uCol*a,1.);}`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  const CH = 7, cur = [];
  const wall = (u0, v0, u1, v1) => { const g = new THREE.PlaneGeometry(Math.hypot(u1 - u0, v1 - v0), CH); g.translate(0, CH / 2 + ROAD_Y, 0); g.rotateY(Math.atan2(v1 - v0, u1 - u0)); g.translate((u0 + u1) / 2, 0, -(v0 + v1) / 2); cur.push(g); };
  wall(-hu, -hw, hu, -hw); wall(-hu, hw, hu, hw); for (const s of [-1, 1]) { wall(s * hu, -hw, s * hu, -w); wall(s * hu, w, s * hu, hw); }
  const cm = new THREE.Mesh(mergeGeometries(cur), curtainMat); cm.renderOrder = 3; stadG.add(cm);
  buildBall(); buildPad(); buildBeacon();
}
// ---------------- the ball ----------------
const BALL = { r: 2.6, pos: new V3(), vel: new V3(), mesh: null, shadow: null, hidden: 0, spawnT: 1, lastHit: -9, scored: false, bounceSnd: -9 };
function buildBall() {
  // truncated icosahedron (classic football), puffed onto a sphere
  const ico = new THREE.IcosahedronGeometry(1, 0), pa = ico.attributes.position, verts = [], vid = new Map(), faces = [];
  for (let f = 0; f < pa.count / 3; f++) { const tri = []; for (let k = 0; k < 3; k++) { const v = new V3().fromBufferAttribute(pa, f * 3 + k), key = v.toArray().map(a => a.toFixed(3)).join(); if (!vid.has(key)) { vid.set(key, verts.length); verts.push(v); } tri.push(vid.get(key)); } faces.push(tri); }
  const T3 = (a, b) => verts[a].clone().lerp(verts[b], 1 / 3), nb = verts.map(() => new Set());
  faces.forEach(([a, b, c]) => { nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); });
  const polys = [];
  verts.forEach((v, i) => { const n = v.clone().normalize(), t1 = new V3().crossVectors(n, Math.abs(n.y) < .9 ? UP : new V3(1, 0, 0)).normalize(), t2 = new V3().crossVectors(n, t1); polys.push({ pts: [...nb[i]].map(j => T3(i, j)).sort((a, b) => Math.atan2(a.dot(t2), a.dot(t1)) - Math.atan2(b.dot(t2), b.dot(t1))), pent: true }); });
  faces.forEach(([a, b, c]) => polys.push({ pts: [T3(a, b), T3(b, a), T3(b, c), T3(c, b), T3(c, a), T3(a, c)], pent: false }));
  const pos = [], col = [], r = BALL.r, n = 4, cP = new C3('#101318'), cH = new C3('#dfe4ec'), cS = new C3('#2c323d');
  for (const pl of polys) {
    const cen = pl.pts.reduce((s, p) => s.add(p), new V3()).multiplyScalar(1 / pl.pts.length);
    for (let k = 0; k < pl.pts.length; k++) {
      const A = cen, B = pl.pts[k], C = pl.pts[(k + 1) % pl.pts.length], P = (i, j) => A.clone().addScaledVector(new V3().subVectors(B, A), i / n).addScaledVector(new V3().subVectors(C, A), j / n).normalize().multiplyScalar(r);
      for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
        const tris = [[P(i, j), P(i + 1, j), P(i, j + 1)]]; if (i + j < n - 1) tris.push([P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]);
        for (const t of tris) for (const p of t) { pos.push(p.x, p.y, p.z); const cc = pl.pent ? cP : cH; col.push(cc.r, cc.g, cc.b); }
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const nrm = pos.slice(); for (let i = 0; i < nrm.length; i += 3) { const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]); nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l; } g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  BALL.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .05, emissive: '#30363f' }));
  // seams: thin dark grooves along every polygon edge
  const seams = [], seen = new Set();
  for (const pl of polys) for (let k = 0; k < pl.pts.length; k++) {
    const a = pl.pts[k], b = pl.pts[(k + 1) % pl.pts.length], key = [a, b].map(p => p.toArray().map(x => x.toFixed(2)).join()).sort().join('|'); if (seen.has(key)) continue; seen.add(key);
    const pts = []; for (let t = 0; t <= 6; t++) pts.push(a.clone().lerp(b, t / 6).normalize().multiplyScalar(r * 1.004));
    seams.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 6, .045, 4, false));
  }
  BALL.mesh.add(new THREE.Mesh(mergeGeometries(seams), new THREE.MeshBasicMaterial({ color: cS })));
  BALL.mesh.castShadow = true; world.add(BALL.mesh);
  BALL.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: softTex, color: 0x000000, transparent: true, opacity: .6, depthWrite: false }));
  BALL.shadow.rotation.x = -Math.PI / 2; BALL.shadow.renderOrder = 1; world.add(BALL.shadow);
  resetBall(true);
}
function resetBall(instant) { const B = BALL; B.pos.copy(sLoc(0, 0, ROAD_Y + B.r + (instant ? 0 : 7))); B.vel.set(0, 0, 0); B.hidden = 0; B.spawnT = instant ? 1 : 0; B.scored = false; B.mesh.visible = true; }
function fieldHit(x, y, z, k) { if (!curtainMat) return; curtainMat.uniforms.uHit.value.set(x, y, z, 0); const a = sndAt(x, y, z); sfx.zap(k * a.g, a.pan); }
function ballStep(dt) {
  const B = BALL, S = STAD; if (!S.b) return;
  if (B.hidden > 0) { B.mesh.visible = false; B.shadow.visible = false; return; }
  B.spawnT = Math.min(1, B.spawnT + dt / .5); B.mesh.visible = B.shadow.visible = true;
  const r = B.r, hu = S.PL / 2, hw = S.PW / 2, w = S.GW / 2, gh = ROAD_Y + S.GH, back = hu + S.GD, fy = ROAD_Y + r;
  B.vel.y -= 21 * dt; B.pos.addScaledVector(B.vel, dt);
  let [u, v] = sUV(B.pos.x, B.pos.z), y = B.pos.y, vy = B.vel.y, vu = B.vel.x * S.ux + B.vel.z * S.uz, vv = B.vel.x * S.vx + B.vel.z * S.vz;
  if (y < fy) { y = fy; if (vy < -2.4) { if (simTime - B.bounceSnd > .1) { B.bounceSnd = simTime; const a = sndAt(B.pos.x, y, B.pos.z); sfx.bounce(Math.min(1, -vy / 14) * a.g, a.pan); } vy = -vy * .6; vu *= .88; vv *= .88; } else vy = 0; }
  const fr = Math.exp(-(y <= fy + .05 ? .62 : .05) * dt); vu *= fr; vv *= fr;
  if (Math.abs(u) <= hu) {
    if (Math.abs(v) > hw - r) { const sg = Math.sign(v); v = sg * (hw - r); if (vv * sg > 0) { if (vv * sg > 3) fieldHit(B.pos.x + S.vx * sg * r, y, B.pos.z + S.vz * sg * r, Math.min(1, vv * sg / 25)); vv = -vv * .78; } }
    if (Math.abs(u) > hu - r && !(Math.abs(v) < w && y < gh)) { const sg = Math.sign(u); u = sg * (hu - r); if (vu * sg > 0) { if (vu * sg > 3) fieldHit(B.pos.x + S.ux * sg * r, y, B.pos.z + S.uz * sg * r, Math.min(1, vu * sg / 25)); vu = -vu * .78; } }
  } else {
    const sg = Math.sign(u);
    if (Math.abs(u) > back - r) { u = sg * (back - r); if (vu * sg > 0) vu = -vu * .22; }
    if (Math.abs(v) > w - r) { v = Math.sign(v) * (w - r); if (vv * Math.sign(v) > 0) vv = -vv * .3; }
    if (y > gh - r) { y = gh - r; if (vy > 0) vy = -vy * .3; }
  }
  // posts and crossbars
  for (const sg of [-1, 1]) {
    const pu = sg * hu;
    for (const t of [-1, 1]) { const du = u - pu, dv = v - t * w, dy = y - clamp(y, ROAD_Y, gh), d = Math.hypot(du, dv, dy), m = r + .32; if (d < m && d > 1e-4) { const nu = du / d, nv = dv / d, ny = dy / d, vn = vu * nu + vv * nv + vy * ny; u += nu * (m - d); v += nv * (m - d); y += ny * (m - d); if (vn < 0) { vu -= nu * vn * 1.75; vv -= nv * vn * 1.75; vy -= ny * vn * 1.75; postHit(sg, -vn); } } }
    { const du = u - pu, dv = v - clamp(v, -w, w), dy = y - gh, d = Math.hypot(du, dv, dy), m = r + .32; if (d < m && d > 1e-4) { const nu = du / d, nv = dv / d, ny = dy / d, vn = vu * nu + vv * nv + vy * ny; u += nu * (m - d); v += nv * (m - d); y += ny * (m - d); if (vn < 0) { vu -= nu * vn * 1.75; vv -= nv * vn * 1.75; vy -= ny * vn * 1.75; postHit(sg, -vn); } } }
  }
  B.pos.set(STAD.cx + S.ux * u + S.vx * v, y, STAD.cz + S.uz * u + S.vz * v);
  B.vel.set(S.ux * vu + S.vx * vv, vy, S.uz * vu + S.vz * vv);
  if (!B.scored && Math.abs(u) > hu + r * .95 && Math.abs(v) < w && y < gh) { B.scored = true; onGoal(u > 0 ? 0 : 1); }
  // rolling
  const hv = Math.hypot(B.vel.x, B.vel.z); if (hv > .01) { _bq.setFromAxisAngle(tmpN.set(B.vel.z / hv, 0, -B.vel.x / hv), hv * dt / r); B.mesh.quaternion.premultiply(_bq); }
  const sc = B.spawnT < 1 ? easeOut(B.spawnT) : 1; B.mesh.scale.setScalar(Math.max(.001, sc)); B.mesh.position.copy(B.pos);
  const hgt = y - fy; B.shadow.position.set(B.pos.x, ROAD_Y + .03, B.pos.z); B.shadow.scale.setScalar(r * 2.6 * (1 + hgt * .04) * sc); B.shadow.material.opacity = .62 / (1 + hgt * .12);
}
function postHit(sg, k) { if (simTime - BALL.bounceSnd < .08 || k < 2) return; BALL.bounceSnd = simTime; const a = sndAt(BALL.pos.x, BALL.pos.y, BALL.pos.z); sfx.post(Math.min(1, k / 20) * a.g, a.pan); const gm = goalMats.find(g => g.s === sg); if (gm) gm.flash = 1; }
function ballHit(V) {
  const B = BALL; if (!STAD.b || B.hidden > 0 || V.phys !== 'car' || !V.rig.visible) return;
  const dx = B.pos.x - V.pos.x, dz = B.pos.z - V.pos.z; if (dx * dx + dz * dz > 64) return;
  const fx = Math.sin(V.h), fz = Math.cos(V.h), rx = fz, rz = -fx, dy = B.pos.y - (V.pos.y + .68);
  const lf = dx * fx + dz * fz, ls = dx * rx + dz * rz, ef = lf - clamp(lf, -2.35, 2.35), es = ls - clamp(ls, -1.05, 1.05), ey = dy - clamp(dy, -.62, .62), dist = Math.hypot(ef, es, ey);
  if (dist >= B.r) return;
  let nx, ny, nz; if (dist > 1e-3) { nx = (ef * fx + es * rx) / dist; nz = (ef * fz + es * rz) / dist; ny = ey / dist; } else { const l = Math.hypot(dx, dz) || 1; nx = dx / l; nz = dz / l; ny = 0; }
  const pen = B.r - dist; B.pos.x += nx * pen; B.pos.y += ny * pen; B.pos.z += nz * pen;
  const vn = (B.vel.x - V.vel.x) * nx + B.vel.y * ny + (B.vel.z - V.vel.z) * nz;
  if (vn < 0) {
    const J = -vn * 1.45; B.vel.x += nx * J; B.vel.y += ny * J * .4; B.vel.z += nz * J;
    B.vel.y += clamp(-vn * .1, 0, 5) + (ny > -.3 ? 1 : 0);
    V.vel.x -= nx * J * .1; V.vel.z -= nz * J * .1;
    const l = B.vel.length(); if (l > 74) B.vel.multiplyScalar(74 / l);
    if (simTime - B.lastHit > .09 && -vn > 1.5) { B.lastHit = simTime; const a = sndAt(B.pos.x, B.pos.y, B.pos.z); sfx.kick(clamp(-vn / 30, .15, 1) * a.g, a.pan); burst(B.pos.x - nx * B.r, B.pos.y - ny * B.r, B.pos.z - nz * B.r, V.color.clone().multiplyScalar(1.2), 8 + Math.min(20, -vn), 6); if (V === player) shake = Math.min(1, shake - vn / 140); }
  }
}
// ---------------- play pad + fast-travel beacon ----------------
const PAD_S = 8;
function buildPad() {
  const S = STAD, c = sLoc(S.pad.u, S.pad.v), g = new THREE.Group(); g.position.set(c.x, ROAD_Y, c.z); g.rotation.y = T.AZ; world.add(g);
  const vs = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
  padMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uAct: { value: 0 }, uOff: { value: 0 } }, vertexShader: vs, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    fragmentShader: `uniform float uTime,uAct,uOff;varying vec2 vUv;void main(){vec2 p=vUv*2.-1.;float e=max(abs(p.x),abs(p.y));float pulse=.5+.5*sin(uTime*2.6);
    float border=smoothstep(.88,.92,e)*(1.-smoothstep(.97,1.,e));float inner=smoothstep(.74,.755,e)*(1.-smoothstep(.765,.78,e));
    float grid=max(step(.955,fract(p.x*3.+.5)),step(.955,fract(p.y*3.+.5)))*(1.-step(.86,e));
    float ring=fract(uTime*.42);float sweep=exp(-pow((e-ring)*22.,2.))*(1.-ring);
    float corner=step(.8,abs(p.x))*step(.8,abs(p.y))*(1.-step(.97,e));
    float a=border*(1.3+pulse*.8)+inner*(.45+pulse*.35)+grid*(.1+uAct*.25)+sweep*(.7+uAct*.8)+corner*.55+(1.-smoothstep(.86,.9,e))*(.05+uAct*.12);
    a*=1.-uOff*.75;gl_FragColor=vec4(vec3(1.,1.,1.03)*a*(1.+uAct*.45),1.);}` });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(PAD_S, PAD_S), padMat); floor.rotation.x = -Math.PI / 2; floor.position.y = .035; floor.renderOrder = 4; g.add(floor);
  padWallMat = new THREE.ShaderMaterial({ uniforms: padMat.uniforms, vertexShader: vs, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    fragmentShader: `uniform float uTime,uAct,uOff;varying vec2 vUv;void main(){float h=vUv.y;float a=pow(1.-h,2.4)*(.22+uAct*.18);a+=smoothstep(.9,1.,fract(h*2.-uTime*.6))*(1.-h)*.26*(.5+uAct*.6);
    float ed=1.-min(smoothstep(0.,.03,vUv.x),1.-smoothstep(.97,1.,vUv.x));a*=1.+ed*1.4;a*=1.-uOff*.8;gl_FragColor=vec4(vec3(a),1.);}` });
  const WH = 3.2, walls = [];
  for (let k = 0; k < 4; k++) { const wg = new THREE.PlaneGeometry(PAD_S, WH); wg.translate(0, WH / 2, PAD_S / 2); wg.rotateY(k * Math.PI / 2); walls.push(wg); }
  const wm = new THREE.Mesh(mergeGeometries(walls), padWallMat); wm.renderOrder = 4; g.add(wm);
  const holo = new THREE.Group(); holo.position.y = 3.6; g.add(holo);
  holo.add(new THREE.Mesh(new THREE.IcosahedronGeometry(.9, 1), new THREE.MeshBasicMaterial({ color: new C3(2.2, 2.3, 2.5), wireframe: true })));
  holo.add(new THREE.Mesh(new THREE.IcosahedronGeometry(.42, 0), new THREE.MeshBasicMaterial({ color: new C3(1.6, 1.7, 1.9) })));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, .035, 6, 64), new THREE.MeshBasicMaterial({ color: new C3(1.8, 1.9, 2.1) })); ring.rotation.x = Math.PI / 2; holo.add(ring);
  pad = { g, holo, ring, c: new V3(c.x, ROAD_Y, c.z), act: 0, inside: false };
}
const FTP = [];
const ftBeacons = [];
function makeBeacon(x, z) {
  const g = new THREE.Group(); g.position.set(x, ROAD_Y, z); world.add(g);
  const cyan = new C3('#9fe9ff');
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.25, 64), new THREE.MeshBasicMaterial({ color: cyan.clone().multiplyScalar(2.6), side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = .05; g.add(ring);
  const r2 = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.28, 6), new THREE.MeshBasicMaterial({ color: cyan.clone().multiplyScalar(1.8), side: THREE.DoubleSide })); r2.rotation.x = -Math.PI / 2; r2.position.y = .05; g.add(r2);
  const beamMat = ftBeacons[0] ? ftBeacons[0].beamMat : new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uCol: { value: cyan.clone() } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float uTime;uniform vec3 uCol;varying vec2 vUv;void main(){float h=vUv.y;float a=pow(1.-h,1.7)*.42+smoothstep(.93,1.,fract(h*5.-uTime*.8))*(1.-h)*.25;gl_FragColor=vec4(uCol*a,1.);}` });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 44, 32, 1, true).translate(0, 22, 0), beamMat); beam.renderOrder = 4; g.add(beam);
  const dia = new THREE.Mesh(new THREE.OctahedronGeometry(.7), new THREE.MeshBasicMaterial({ color: cyan.clone().multiplyScalar(2.4) })); dia.position.y = 3; g.add(dia);
  if (!makeBeacon.lbl) makeBeacon.lbl = canvasTex(512, 128, gx => { gx.textAlign = 'center'; gx.textBaseline = 'middle'; gx.fillStyle = '#d9f6ff'; gx.shadowColor = '#7fe3ff'; gx.shadowBlur = 16; gx.font = '900 46px PGDisplay, sans-serif'; gx.fillText('FAST TRAVEL', 256, 64); });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeBeacon.lbl, color: new C3(1.2, 1.25, 1.3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); sp.scale.set(7, 1.75, 1); sp.position.y = 5.2; g.add(sp);
  const b = { g, dia, beamMat, ring }; ftBeacons.push(b); return b;
}
function addFT(name, sub, x, z, h, y = 0, extra = {}) { makeBeacon(x, z); FTP.push({ name, sub, x, z, y, h, ...extra }); }
function buildBeacon() { const c = sLoc(STAD.ft.u, STAD.ft.v), cc = sLoc(0, 0); addFT('STADIUM', 'football pitch', c.x, c.z, Math.atan2(cc.x - c.x, cc.z - c.z)); }
function addWorldFT() {
  if (HARB.b) { const p = hLoc(-11.5, 4); addFT('HARBOR', 'steamboats', p.x, p.z, Math.atan2(HARB.nx, HARB.nz)); }
  if (CAFE.ft) { const p = CAFE.ft, c = CAFE.cp(0, 15); addFT('CAFÉ', 'on the water', p.x, p.z, Math.atan2(c.x - p.x, c.z - p.z)); }
  if (TP) { const p = pathPoint(TP, TP.TUN.c - 104, -(HW + 7)); addFT('CAVE', 'middle route · underground', p.x, p.z, pathPoint(TP, TP.TUN.c - 104, 0).h); }
}
function addStartFT() { const p = trackPoint(26, 0); FTP.push({ name: 'START', sub: 'start / finish line', x: p.x, z: p.z, y: p.y, h: p.h, start: true }); }
function fastTravel(i) {
  const f = FTP[i], P = player; if (!f) return false;
  if (state !== 'race' || !(P.phys === 'car' || P.phys === 'boat')) { closeMap(); floatText(state === 'race' ? 'NOT IN FLIGHT' : 'START THE RACE', 'fast travel works on land or water', '#9fe9ff', P, 2.6); return false; }
  closeMap(); flash(.85, 700); glitch = 1; sfx.warp();
  burst(P.pos.x, P.pos.y + 1, P.pos.z, P.color, 40, 10);
  P.trans && finishTrans(P); for (const k in P.models) P.models[k].group.visible = k === 'car';
  P.mode = P.phys = 'car'; P.lift = P.fall = null; P.air = false; P.vy = 0;
  P.pos.set(f.x, ROAD_Y + (f.y || 0), f.z); P.h = f.h; P.vel.set(0, 0, 0); P.pitch = P.roll = P.yawRate = 0; P.resetTrails();
  cam.target.copy(P.pos); const q = nearest(P.pos.x, P.pos.z); P.prog.f = q.s / T.L; P.prog.nextCp = 0; P.prog.backed = false; if (f.start) P.prog.lapStart = raceTime;
  burst(P.pos.x, P.pos.y + 1, P.pos.z, new C3(.6, .9, 1.2), 60, 12); shake = .5;
  floatText(f.name, 'fast travel', '#9fe9ff', P, 2.4); return true;
}
// ---------------- the match: rival car, kickoff, goals, 5:00 clock ----------------
let rival = null;
const MATCH = { phase: 'off', t: 0, time: 300, score: [0, 0], lock: false, kick: null, spawnT: 0, despawnT: -1 };
function buildRival() { rival = new Vehicle(false, '#ff8a2a', world); rival.noWater = true; rival.rig.visible = false; rival.active = false; }
function placeCar(V, p, h) {
  if (V.trans) finishTrans(V); for (const k in V.models) V.models[k].group.visible = k === 'car';
  V.mode = V.phys = 'car'; V.pos.set(p.x, ROAD_Y, p.z); V.h = h; V.vel.set(0, 0, 0); V.yawRate = V.pitch = V.roll = 0; V.vf = 0; V.lift = V.fall = null; V.air = false; V.vy = 0; V.resetTrails();
}
function kickoff() {
  const S = STAD, hu = S.PL / 2, pp = sLoc(-hu * .5, 0), rp = sLoc(hu * .5, 0);
  MATCH.kick = { p: pp, ph: Math.atan2(S.ux, S.uz), r: rp, rh: Math.atan2(-S.ux, -S.uz) };
  if (player.pos.distanceTo(pp) > 2) { burst(player.pos.x, player.pos.y + 1, player.pos.z, player.color, 30, 9); flash(.35, 500); }
  placeCar(player, pp, MATCH.kick.ph); placeCar(rival, rp, MATCH.kick.rh); cam.target.copy(player.pos);
  resetBall(false); MATCH.phase = 'count'; MATCH.t = 0; MATCH.lock = true; MATCH.lastBeep = -1;
}
function startMatch() {
  if (MATCH.phase !== 'off' || state !== 'race' || player.phys !== 'car' || !STAD.b) return;
  MATCH.time = 300; MATCH.score = [0, 0]; MATCH.over = null;
  rival.active = true; rival.rig.visible = true; rival.rig.scale.setScalar(.01); MATCH.spawnT = 0; VEH.includes(rival) || VEH.push(rival);
  kickoff(); SB.target = 1; SB.key = '';
  const rp = MATCH.kick.r; for (let i = 0; i < 3; i++) burst(rp.x, ROAD_Y + 1 + i, rp.z, rival.color.clone().multiplyScalar(1.4), 40, 8);
  sfx.warp(); sfx.whistle(1);
}
function onGoal(idx) {
  const B = BALL, S = STAD, col = idx === 0 ? player.color : rival.color, sideU = idx === 0 ? 1 : -1;
  for (let i = 0; i < 4; i++) burst(B.pos.x, B.pos.y, B.pos.z, (idx === 0 ? new C3('#4cc9ff') : new C3('#ff8a2a')).multiplyScalar(1.6), 60, 16 + i * 6);
  B.hidden = 1; flash(.45, 700); shake = 1; glitch = .5; sfx.horn(MATCH.phase === 'play' ? 1 : .6);
  const gm = goalMats.find(g => g.s === sideU); if (gm) gm.flash = 2.5;
  const gp = sLoc(sideU * (S.PL / 2 + 2), 0, ROAD_Y); const tgt = { pos: gp };
  if (MATCH.phase === 'play') {
    MATCH.score[idx]++; MATCH.lastScorer = idx; MATCH.phase = 'goal'; MATCH.t = 0; MATCH.lock = false; SB.flash = 1;
    floatText('GOAL', `YOU ${MATCH.score[0]}  –  ${MATCH.score[1]} RIVAL`, idx === 0 ? '#5fd2ff' : '#ffa040', tgt, 2.8);
  } else if (MATCH.phase === 'off') { floatText('GOAL', null, idx === 0 ? '#5fd2ff' : '#ffa040', tgt, 2.2); MATCH.freeReset = simTime + 1.8; }
}
function endMatch(silent) {
  const [a, b] = MATCH.score;
  MATCH.phase = 'end'; MATCH.t = 0; MATCH.lock = false; MATCH.over = silent ? 'ABANDONED' : a > b ? 'YOU WIN' : a < b ? 'YOU LOSE' : 'DRAW';
  if (!silent) { sfx.whistle(3); floatText(MATCH.over, `${a}  –  ${b}`, a > b ? '#5fd2ff' : a < b ? '#ffa040' : '#e9f1ff', player, 3.6); }
  MATCH.despawnT = silent ? 0 : 1.8;
}
function despawnRival() {
  if (!rival.active) return; const p = rival.pos; for (let i = 0; i < 3; i++) burst(p.x, p.y + 1 + i * .6, p.z, rival.color.clone().multiplyScalar(1.5), 50, 9);
  rival.active = false; MATCH.spawnT = -1; MATCH.despawnAnim = 0; sfx.warp(true);
}
function botControl(V, dt) {
  const S = STAD, B = BALL, I = { thr: 0, brk: 0, steer: 0, boost: false, hb: false };
  if (MATCH.lock || B.hidden > 0 || MATCH.phase !== 'play') return I;
  const hu = S.PL / 2, hw = S.PW / 2, [bu, bv] = sUV(B.pos.x, B.pos.z), [cu, cv] = sUV(V.pos.x, V.pos.z);
  const bvu = B.vel.x * S.ux + B.vel.z * S.uz, bvv = B.vel.x * S.vx + B.vel.z * S.vz, dist = Math.hypot(bu - cu, bv - cv), tp = clamp(dist / 34, 0, 1);
  const pu = clamp(bu + bvu * tp, -hu + 3, hu - 3), pv = clamp(bv + bvv * tp, -hw + 3, hw - 3);
  let dU = -hu - 4 - pu, dV = -pv * .85; const dl = Math.hypot(dU, dV) || 1; dU /= dl; dV /= dl;   // shot line: ball -> your goal
  const behind = -((cu - pu) * dU + (cv - pv) * dV), pd = Math.hypot(pu - cu, pv - cv);
  const around = (gu, gv) => {
    const sx = gu - cu, sy = gv - cv, sl2 = sx * sx + sy * sy || 1, tt = clamp(((bu - cu) * sx + (bv - cv) * sy) / sl2, 0, 1), ex = cu + sx * tt - bu, ey = cv + sy * tt - bv, e = Math.hypot(ex, ey);
    if (e > B.r + 3.4 || tt < .03 || tt > .97) return [gu, gv];
    const nx = e > .5 ? ex / e : 0, ny = e > .5 ? ey / e : (bv > 0 ? -1 : 1); return [bu + nx * (B.r + 6.5), bv + ny * (B.r + 6.5)];
  };
  let tu, tv, mode;
  if (Math.abs(cu) > hu - (V.botMode === 'exit' ? 4 : .5) && Math.abs(cv) < S.GW / 2 + 1) { tu = Math.sign(cu) * (hu - 8); tv = clamp(cv * .5, -S.GW / 2 + 3, S.GW / 2 - 3); mode = 'exit'; }
  else if (cu < bu - 1.5 && bvu > 3 && bu > -hu * .25) { [tu, tv] = around(hu - 3, clamp(bv * .5, -S.GW / 2 + 2, S.GW / 2 - 2)); mode = 'defend'; }
  else if (behind > 1) { const k = clamp(pd * .5, 0, 14); tu = pu - dU * k; tv = pv - dV * k; if (pd < B.r + 6) { tu = pu + dU * 2; tv = pv + dV * 2; } mode = 'attack'; }
  else { const R = B.r + 6; [tu, tv] = around(pu - dU * R, pv - dV * R); mode = 'position'; }
  tu = clamp(tu, -hu + 1.5, hu + 1); tv = clamp(tv, -hw + 2, hw - 2); V.botMode = mode;
  const tw = sLoc(tu, tv), ang = wrapA(Math.atan2(tw.x - V.pos.x, tw.z - V.pos.z) - V.h), td = Math.hypot(tw.x - V.pos.x, tw.z - V.pos.z), vf = V.vf || 0, aa = Math.abs(ang);
  const nearWall = Math.abs(cu) > hu - 10 || Math.abs(cv) > hw - 8;
  V.fwdT = Math.max(0, (V.fwdT || 0) - dt);
  if (!(V.revT > 0) && V.fwdT <= 0 && aa > 2 && (td < 22 || nearWall) && vf < 12) V.revT = .75;
  if (V.revT > 0) { V.revT -= dt; if (V.revT <= 0) V.fwdT = .6; I.brk = 1; I.steer = clamp(-wrapA(ang - Math.PI) * 2.4, -1, 1); return I; }
  {
    I.steer = clamp(ang * 2.6, -1, 1);
    const vT = (mode === 'attack' || mode === 'defend' ? 54 : clamp(td * 1.5, 12, 50)) * (aa > .45 ? clamp(1.35 - aa, .3, 1) : 1);
    if (vf < vT) I.thr = 1; else if (vf > vT + 6) I.brk = 1;
    I.hb = aa > 1.4 && vf > 22;
  }
  if (I.thr && Math.abs(vf) < 3) { V.stuckT = (V.stuckT || 0) + dt; if (V.stuckT > .9) { V.revT = 1.1; V.stuckT = 0; } } else V.stuckT = 0;
  return I;
}
function carBump(A, B2) {
  if (A.phys !== 'car' || B2.phys !== 'car' || Math.abs(A.pos.y - B2.pos.y) > 2) return;
  for (const a of [-1.25, 1.25]) for (const b of [-1.25, 1.25]) {
    const ax = A.pos.x + Math.sin(A.h) * a, az = A.pos.z + Math.cos(A.h) * a, bx = B2.pos.x + Math.sin(B2.h) * b, bz = B2.pos.z + Math.cos(B2.h) * b, dx = ax - bx, dz = az - bz, d = Math.hypot(dx, dz);
    if (d < 2.3 && d > 1e-3) {
      const nx = dx / d, nz = dz / d, push = (2.3 - d) / 2; A.pos.x += nx * push; A.pos.z += nz * push; B2.pos.x -= nx * push; B2.pos.z -= nz * push;
      const vr = (A.vel.x - B2.vel.x) * nx + (A.vel.z - B2.vel.z) * nz;
      if (vr < 0) { const j = -vr * .85; A.vel.x += nx * j; A.vel.z += nz * j; B2.vel.x -= nx * j; B2.vel.z -= nz * j; if (simTime - (A.carSnd || -9) > .15 && vr < -1.5) { A.carSnd = simTime; const s = sndAt((ax + bx) / 2, 1, (az + bz) / 2); vr < -5 ? sfx.crash(-vr / 24, s.pan) : sfx.scrape(.5 - vr / 6, s.pan); } if (vr < -5) { shake = Math.min(1, shake + .25); burst((ax + bx) / 2, ROAD_Y + .7, (az + bz) / 2, new C3(1.4, 1.2, 1), 16, 7); } }
    }
  }
}
function soccerUpdate(dt) {
  if (!STAD.b) return;
  const P = player, M = MATCH;
  // pad: prompt when you stand inside it
  if (pad) {
    const [du, dv] = sUV(P.pos.x, P.pos.z), [pu0, pv0] = [STAD.pad.u, STAD.pad.v];
    pad.inside = state === 'race' && P.phys === 'car' && Math.abs(du - pu0) < PAD_S / 2 && Math.abs(dv - pv0) < PAD_S / 2 && M.phase === 'off';
    pad.act = damp(pad.act, pad.inside ? 1 : 0, 6, dt); padMat.uniforms.uAct.value = pad.act; padMat.uniforms.uTime.value = simTime; padMat.uniforms.uOff.value = damp(padMat.uniforms.uOff.value, M.phase === 'off' ? 0 : 1, 3, dt);
    pad.holo.rotation.y += dt * (1 + pad.act * 2); pad.holo.position.y = 3.6 + Math.sin(simTime * 1.6) * .2; pad.ring.rotation.z += dt * .8;
    if (pad.inside !== pad.was) { pad.was = pad.inside; promptEl.classList.toggle('on', pad.inside); if (pad.inside) sfx.tone(660, .12, 'triangle', .05, 990); }
    if (pad.inside) { tmpP.set(pad.c.x, pad.c.y + 5.6, pad.c.z).project(camera); promptEl.style.transform = `translate(${(tmpP.x * .5 + .5) * innerWidth}px,${(-tmpP.y * .5 + .5) * innerHeight}px) translate(-50%,-100%)`; }
  }
  for (const b of ftBeacons) { b.dia.rotation.y += dt * 1.6; b.dia.position.y = 3 + Math.sin(simTime * 2) * .25; b.beamMat.uniforms.uTime.value = simTime; b.ring.rotation.z -= dt * .4; }
  if (curtainMat) { curtainMat.uniforms.uTime.value = simTime; const h = curtainMat.uniforms.uHit.value; if (h.w >= 0) { h.w += dt; if (h.w > 3) h.w = -1; } }
  for (const g of goalMats) { g.flash = Math.max(0, (g.flash || 0) - dt * 1.6); g.fm.color.copy(g.base).multiplyScalar(1 + g.flash * (.6 + .4 * Math.sin(simTime * 30))); }
  // rival: materialise / dematerialise, drive
  if (rival) {
    if (rival.active) {
      if (MATCH.spawnT >= 0 && MATCH.spawnT < 1) { MATCH.spawnT = Math.min(1, MATCH.spawnT + dt / .6); const k = MATCH.spawnT, e = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2); rival.rig.scale.setScalar(Math.max(.01, e)); }
      const I = M.lock ? { thr: 0, brk: 0, steer: 0 } : botControl(rival, dt);
      if (state === 'race') carPhys(rival, I, dt);
      rival.rig.position.copy(rival.pos); rival.rig.rotation.set(-rival.pitch, rival.h, rival.roll);
      carBump(P, rival);
    } else if (rival.rig.visible) {
      M.despawnAnim = (M.despawnAnim || 0) + dt / .45; const k = M.despawnAnim; rival.rig.scale.set(Math.max(.01, 1 - k), 1 + k * 3, Math.max(.01, 1 - k));
      if (k >= 1) { rival.rig.visible = false; rival.rig.scale.setScalar(1); rival.resetTrails(); }
    }
  }
  // ball (2 substeps) and car contacts
  const near = Math.hypot(P.pos.x - STAD.cx, P.pos.z - STAD.cz) < 260 || M.phase !== 'off';
  if (near && state !== 'loading') for (let k = 0; k < 2; k++) { ballStep(dt / 2); ballHit(P); if (rival.active) ballHit(rival); }
  else if (BALL.mesh) { BALL.mesh.position.copy(BALL.pos); }
  if (M.phase === 'off' && M.freeReset && simTime > M.freeReset) { M.freeReset = 0; resetBall(false); }
  // match flow
  if (M.phase === 'off') return;
  M.t += dt;
  if (M.phase !== 'end' && (P.phys === 'launch' || P.phys === 'space' || Math.hypot(P.pos.x - STAD.cx, P.pos.z - STAD.cz) > 300)) { endMatch(true); floatText('MATCH ABANDONED', null, '#ffa040', P, 2.4); }
  if (M.phase === 'count') {
    const k = M.kick; P.pos.set(k.p.x, ROAD_Y, k.p.z); P.vel.set(0, 0, 0); P.h = k.ph; rival.pos.set(k.r.x, ROAD_Y, k.r.z); rival.vel.set(0, 0, 0); rival.h = k.rh;
    const n = Math.floor(M.t); if (n !== M.lastBeep && n < 3) { M.lastBeep = n; sfx.tone(520, .14, 'square', .07); floatText(String(3 - n), M.score[0] + M.score[1] === 0 && n === 0 ? 'FIRST TO 3 GOALS' : null, '#e9f1ff', P, .95); }
    if (M.t >= 3) { M.phase = 'play'; M.lock = false; sfx.whistle(1); floatText('GO', null, '#38ff8a', P, 1.2); }
  } else if (M.phase === 'play') {
    M.time -= dt; if (M.time <= 0) { M.time = 0; endMatch(false); }
  } else if (M.phase === 'goal') {
    if (M.t > 2.8) { if (M.score[0] >= 3 || M.score[1] >= 3) endMatch(false); else kickoff(); }
  } else if (M.phase === 'end') {
    if (M.despawnT >= 0 && M.t > M.despawnT) { M.despawnT = -1; despawnRival(); }
    if (M.t > (M.over === 'ABANDONED' ? 1.2 : 6.5)) { M.phase = 'off'; SB.target = 0; resetBall(false); }
  }
}
// ---------------- floating LED scoreboard ----------------
const FONT5 = { '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [31, 2, 4, 2, 1, 17, 14], '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8], '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12],
  A: [14, 17, 17, 17, 31, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [28, 18, 17, 17, 17, 18, 28], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], Y: [17, 17, 17, 10, 4, 4, 4], X: [17, 17, 10, 4, 10, 17, 17],
  ':': [0, 12, 12, 0, 12, 12, 0], '-': [0, 0, 0, 31, 0, 0, 0], '!': [4, 4, 4, 4, 4, 0, 4], ' ': [0, 0, 0, 0, 0, 0, 0], "'": [4, 4, 8, 0, 0, 0, 0] };
const SB = { grp: null, W: 168, H: 72, D: 5, show: 0, target: 0, key: '', flash: 0 };
function buildScoreboard() {
  const W = SB.W, H = SB.H, D = SB.D;
  SB.c = document.createElement('canvas'); SB.c.width = W * D; SB.c.height = H * D; SB.g = SB.c.getContext('2d');
  SB.bg = document.createElement('canvas'); SB.bg.width = W * D; SB.bg.height = H * D; const bg = SB.bg.getContext('2d');
  bg.fillStyle = '#040609'; bg.fillRect(0, 0, W * D, H * D); bg.fillStyle = '#121721'; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { bg.beginPath(); bg.arc(x * D + 2.5, y * D + 2.5, 1.7, 0, 6.283); bg.fill(); }
  SB.tex = new THREE.CanvasTexture(SB.c); SB.tex.colorSpace = THREE.SRGBColorSpace; SB.tex.anisotropy = 8;
  const grp = new THREE.Group(), bw = 8, bh = bw * H / W;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: SB.tex, color: new C3(1.75, 1.75, 1.8), fog: false }));
  const frame = new THREE.Mesh(new THREE.BoxGeometry(bw + .55, bh + .55, .7), new THREE.MeshStandardMaterial({ color: '#141821', roughness: .45, metalness: .7, fog: false })); frame.position.z = -.37;
  const ledM = new THREE.MeshBasicMaterial({ color: new C3(1.6, 2.3, 2.9), fog: false }), led = [];
  for (const s of [-1, 1]) { led.push(new THREE.BoxGeometry(bw + .55, .06, .06).translate(0, s * (bh / 2 + .28), .02)); led.push(new THREE.BoxGeometry(.06, bh + .55, .06).translate(s * (bw / 2 + .28), 0, .02)); }
  const rings = []; for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.55, .06, 8, 40), new THREE.MeshBasicMaterial({ color: new C3(1.4, 2.1, 2.7), fog: false })); r.position.set(s * (bw / 2 - .4), -bh / 2 - .75, -.3); r.rotation.x = Math.PI / 2; rings.push(r); grp.add(r); const st = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .5, 6), frame.material); st.position.set(s * (bw / 2 - .4), -bh / 2 - .45, -.3); grp.add(st); }
  grp.add(screen, frame, new THREE.Mesh(mergeGeometries(led), ledM));
  grp.traverse(o => { o.renderOrder = 30; if (o.material) o.material.depthTest = true; });
  grp.visible = false; scene.add(grp); SB.grp = grp; SB.rings = rings; SB.bw = bw; SB.bh = bh;
}
function sbText(dots, str, x, y, s, col) { for (const ch of str) { const gl = FONT5[ch] || FONT5[' ']; for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (gl[r] >> (4 - c) & 1) for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) dots.push([x + c * s + a, y + r * s + b, col]); x += 6 * s; } }
const sbW = (str, s) => str.length * 6 * s - s;
function drawSB() {
  const M = MATCH, W = SB.W, blink = Math.floor(simTime * 3) % 2 === 0;
  const tm = Math.ceil(M.time), clock = `${String(Math.floor(tm / 60)).padStart(2, '0')}:${String(tm % 60).padStart(2, '0')}`;
  const key = [M.phase, M.score.join(), clock, M.phase === 'goal' || M.phase === 'end' || (M.phase === 'play' && tm <= 30) ? blink : 0, M.over, M.phase === 'count' ? Math.floor(M.t) : 0].join('|');
  if (key === SB.key) return; SB.key = key;
  const dots = [], BLU = '#5fd2ff', ORA = '#ffa040', WHT = '#eef3ff', RED = '#ff4a5a', DIM = '#8792a6';
  const ctr = (str, y, s, col) => sbText(dots, str, Math.round((W - sbW(str, s)) / 2), y, s, col);
  sbText(dots, 'YOU', 5, 4, 1, BLU); sbText(dots, 'RIVAL', W - 5 - sbW('RIVAL', 1), 4, 1, ORA); ctr('FIRST TO 3', 4, 1, DIM);
  if (M.phase === 'end') {
    ctr(M.over === 'ABANDONED' ? 'ABANDONED' : M.over, 19, 2, M.over === 'YOU WIN' ? BLU : M.over === 'YOU LOSE' ? ORA : WHT);
    ctr(`${M.score[0]} - ${M.score[1]}`, 43, 3, WHT);
  } else if (M.phase === 'goal' && blink) {
    ctr('GOAL!', 17, 3, M.lastScorer === 1 ? ORA : BLU);
  } else {
    const s0 = String(M.score[0]), s1 = String(M.score[1]);
    sbText(dots, s0, 42 - Math.round(sbW(s0, 3) / 2), 15, 3, BLU); ctr('-', 15, 3, DIM); sbText(dots, s1, 126 - Math.round(sbW(s1, 3) / 2), 15, 3, ORA);
  }
  if (M.phase !== 'end') {
    if (M.phase === 'count') ctr(`KICKOFF ${3 - Math.floor(M.t)}`, 47, 2, WHT);
    else ctr(clock, 46, 3, M.phase === 'play' && tm <= 30 && blink ? RED : WHT);
  }
  const g = SB.g, D = SB.D; g.drawImage(SB.bg, 0, 0);
  for (const [x, y, col] of dots) { g.fillStyle = col; g.beginPath(); g.arc(x * D + 2.5, y * D + 2.5, 2.05, 0, 6.283); g.fill(); }
  SB.tex.needsUpdate = true;
}
function updateScoreboard(dt) {
  if (!SB.grp) return;
  SB.show = damp(SB.show, SB.target, SB.target ? 5 : 7, dt);
  const vis = SB.show > .01; SB.grp.visible = vis; if (!vis) return;
  drawSB();
  camera.updateMatrixWorld();
  const dist = 22, vH = 2 * Math.tan(camera.fov * Math.PI / 360) * dist, vW = vH * camera.aspect, bw = Math.min(8.4, vW * .5), sc = bw / SB.bw, bh = SB.bh * sc;
  const x = -vW / 2 + bw / 2 + Math.min(vW * .035, 1.2) + .3 * sc, y = vH / 2 - bh / 2 - vH * .06 - .5 * sc;
  const k = SB.show, pop = k < .999 ? 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2) : 1;
  tmpP.set(x + Math.sin(simTime * .9) * .04 * sc, y + Math.sin(simTime * 1.4) * .07 * sc + (1 - k) * 2 * sc, -dist).applyMatrix4(camera.matrixWorld);
  SB.grp.position.copy(tmpP); SB.grp.quaternion.copy(camera.quaternion); SB.grp.rotateY(.22 + Math.sin(simTime * .7) * .03); SB.grp.rotateX(Math.sin(simTime * .9) * .02);
  SB.grp.scale.set(sc, sc * Math.max(.02, pop), sc);
  for (const r of SB.rings) r.rotation.z += dt * 3;
}
// ---------------- map: corner button + full map with fast travel ----------------
const MAPV = { open: false, stat: null, mini: null, hover: -1, miniT: 0, D: 0 };
function mapProj(x, z, cx, cy, sc) { const a = x * Math.cos(T.AZ) - z * Math.sin(T.AZ), b = -x * Math.sin(T.AZ) - z * Math.cos(T.AZ); return [cx + a * sc, cy - b * sc]; }
function drawMapStatic(D, detail = true) {
  const c = document.createElement('canvas'); c.width = c.height = D; const g = c.getContext('2d'), cx = D / 2, cy = D / 2, sc = D / 2 / (R_EDGE + 22), M = (x, z) => mapProj(x, z, cx, cy, sc), k = D / 900;
  const rg = g.createRadialGradient(cx, cy, 0, cx, cy, R_EDGE * sc); rg.addColorStop(0, '#14294a'); rg.addColorStop(1, '#0a172f');
  g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, R_EDGE * sc, 0, 7); g.fill();
  if (detail) { g.save(); g.beginPath(); g.arc(cx, cy, R_EDGE * sc, 0, 7); g.clip(); g.strokeStyle = 'rgba(140,175,230,.06)'; g.lineWidth = 1; for (let i = -12; i <= 12; i++) { const o = i * 40 * sc; g.beginPath(); g.moveTo(cx + o, 0); g.lineTo(cx + o, D); g.stroke(); g.beginPath(); g.moveTo(0, cy + o); g.lineTo(D, cy + o); g.stroke(); } g.restore(); }
  g.setLineDash([6 * k, 6 * k]); g.strokeStyle = 'rgba(160,195,245,.5)'; g.lineWidth = 1.6 * k; g.beginPath(); g.arc(cx, cy, R_EDGE * sc, 0, 7); g.stroke(); g.setLineDash([]);
  const land = '#273041', shore = 'rgba(210,225,255,.55)';
  const path = pts => { g.beginPath(); pts.forEach(([x, z], i) => { const [px, py] = M(x, z); i ? g.lineTo(px, py) : g.moveTo(px, py); }); };
  for (const is of islands) { const [px, py] = M(is.x, is.z); g.beginPath(); g.arc(px, py, is.r * sc, 0, 7); g.fillStyle = land; g.fill(); g.strokeStyle = shore; g.lineWidth = 1.2 * k; g.stroke(); }
  if (TP) { const TU = TP.TUN; for (const sd of [1, -1]) { const pts = []; for (let d = -TU.Ls * .96; d <= TU.Ls * .96; d += 3) { const p = pathPoint(TP, TU.c + d, sd * (HW + .3 + Math.max(0, tunW(d)))); pts.push([p.x, p.z]); } const outer = pts.slice(); for (let d = TU.Ls * .96; d >= -TU.Ls * .96; d -= 3) { const p = pathPoint(TP, TU.c + d, sd * (HW + .3)); pts.push([p.x, p.z]); } path(pts); g.closePath(); g.fillStyle = land; g.fill(); path(outer); g.strokeStyle = shore; g.lineWidth = 1.2 * k; g.stroke(); } }
  { const C = PLAZA.c, hl = PLAZA.len / 2, hd = PLAZA.dep / 2; path([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [C.x + PLAZA.tx * a * hl + PLAZA.bx * b * hd, C.z + PLAZA.tz * a * hl + PLAZA.bz * b * hd])); g.closePath(); g.fillStyle = '#2d3546'; g.fill(); g.strokeStyle = shore; g.lineWidth = 1.2 * k; g.stroke(); }
  if (STAD.b) {
    const b = STAD.b, S = STAD, rect = (hu, hv) => { path([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => { const p = sLoc(a * hu, c * hv); return [p.x, p.z]; })); g.closePath(); };
    rect(b.hl, b.hd); g.fillStyle = land; g.fill(); g.strokeStyle = shore; g.lineWidth = 1.2 * k; g.stroke();
    rect(S.PL / 2, S.PW / 2); g.fillStyle = '#2b5a44'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1 * k; g.stroke();
    const L = (u0, v0, u1, v1) => { const a = sLoc(u0, v0), c = sLoc(u1, v1); path([[a.x, a.z], [c.x, c.z]]); g.stroke(); };
    L(0, -S.PW / 2, 0, S.PW / 2); { const [px, py] = M(S.cx, S.cz); g.beginPath(); g.arc(px, py, 9 * sc, 0, 7); g.stroke(); }
    for (const s of [-1, 1]) { const e = s * S.PL / 2; L(e, -24, e - s * 16, -24); L(e - s * 16, -24, e - s * 16, 24); L(e - s * 16, 24, e, 24); g.strokeStyle = s < 0 ? '#5fd2ff' : '#ffa040'; g.lineWidth = 2.4 * k; L(e + s * S.GD, -S.GW / 2, e + s * S.GD, S.GW / 2); L(e, -S.GW / 2, e + s * S.GD, -S.GW / 2); L(e, S.GW / 2, e + s * S.GD, S.GW / 2); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1 * k; }
  }
  for (const b of LANDBOX) { if (b.stadium) continue; path([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => [b.cx + b.tx * a * b.hl + b.bx * c * b.hd, b.cz + b.tz * a * b.hl + b.bz * c * b.hd])); g.closePath(); g.fillStyle = b.pier ? '#323a4b' : land; g.fill(); g.strokeStyle = shore; g.lineWidth = 1.1 * k; g.stroke(); }
  if (HARB.b) {
    const H = HARB, ic = (a, f) => { const p = hLoc(a, -H.hd + 7.5), [px, py] = M(p.x, p.z); g.save(); g.translate(px, py); g.rotate(-Math.atan2(H.ax * Math.cos(T.AZ) - H.az * Math.sin(T.AZ), 0) * 0); g.fillStyle = '#9fb3d4'; g.shadowColor = '#ffd9a0'; g.shadowBlur = 8 * k; g.beginPath(); f(5.6 * sc); g.fill(); g.restore(); };
    for (const B of H.boats) if (!B.route) { const [px, py] = M(B.x, B.z); g.fillStyle = '#c9b8a0'; g.beginPath(); g.arc(px, py, 2.2 * k, 0, 7); g.fill(); }
  }
  for (const t of TOWERS.list) { const [px, py] = M(t.x, t.z), r = Math.max(2.4 * k, 2.6 * sc); g.fillStyle = '#a9bcdc'; g.shadowColor = '#ffd9a0'; g.shadowBlur = 6 * k; g.beginPath(); if (t.kind === 'ci') g.arc(px, py, r, 0, 7); else if (t.kind === 'sq') g.rect(px - r, py - r, 2 * r, 2 * r); else { g.moveTo(px, py - r * 1.2); g.lineTo(px + r * 1.1, py + r * .75); g.lineTo(px - r * 1.1, py + r * .75); g.closePath(); } g.fill(); g.shadowBlur = 0; }
  { const [px, py] = M(CAVE.x, CAVE.z); g.setLineDash([4 * k, 4 * k]); g.strokeStyle = 'rgba(140,230,255,.85)'; g.lineWidth = 1.4 * k; g.beginPath(); g.arc(px, py, CAVE.r * sc, 0, 7); g.stroke(); g.setLineDash([]); }
  if (CAFE.cp) for (const [a, b] of [[-8, 10.4], [-1.5, 10.4], [5, 10.4], [-8, 16], [-1.5, 16], [5, 16], [11.5, 16]]) { const p = CAFE.cp(a, b), [px, py] = M(p.x, p.z); g.fillStyle = '#e0a868'; g.beginPath(); g.arc(px, py, 1.7 * sc + .8 * k, 0, 7); g.fill(); }
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const r of ROADS) { if (r.branch) continue; path(Array.from({ length: r.N }, (_, i) => [r.X[i], r.Z[i]])); g.strokeStyle = '#535c6f'; g.lineWidth = Math.max(2, r.w * 2 * sc); g.stroke(); if (r.H) { const pts = []; for (let i = 0; i < r.N; i++) if (r.H[i] > 2) pts.push([r.X[i], r.Z[i]]); if (pts.length > 1) { path(pts); g.strokeStyle = '#7b859a'; g.lineWidth = Math.max(1.5, r.w * 1.4 * sc); g.stroke(); } } }
  const trk = Array.from({ length: T.N + 1 }, (_, i) => [T.X[i % T.N], T.Z[i % T.N]]);
  path(trk); g.strokeStyle = 'rgba(235,242,255,.6)'; g.lineWidth = (ROAD_W + 1.4) * sc; g.stroke(); path(trk); g.strokeStyle = '#4b5468'; g.lineWidth = ROAD_W * sc; g.stroke();
  const runs = (pred, fn) => { let cur = []; for (let i = 0; i <= T.N; i++) { const j = i % T.N; if (pred(j)) cur.push([T.X[j], T.Z[j]]); else { if (cur.length > 1) fn(cur); cur = []; } } if (cur.length > 1) fn(cur); };
  for (const B of BRANCHES) { const P2 = B.P, bp = Array.from({ length: P2.N }, (_, i) => [P2.X[i], P2.Z[i]]); path(bp); g.strokeStyle = 'rgba(235,242,255,.6)'; g.lineWidth = (ROAD_W + 1.4) * sc; g.stroke(); path(bp); g.strokeStyle = '#4b5468'; g.lineWidth = ROAD_W * sc; g.stroke();
    const sub = (pred, fn) => { let cur = []; for (let i = 0; i < P2.N; i++) { if (pred(i)) cur.push([P2.X[i], P2.Z[i]]); else { if (cur.length > 1) fn(cur); cur = []; } } if (cur.length > 1) fn(cur); };
    if (P2 === TP) { sub(i => TP.H[i] < -.5, pts => { path(pts); g.strokeStyle = '#1b2130'; g.lineWidth = ROAD_W * sc; g.stroke(); }); sub(i => Math.abs(tunD(i * TP.DS)) < TP.TUN.roof, pts => { path(pts); g.strokeStyle = land; g.lineWidth = (ROAD_W + 1.6) * sc; g.stroke(); g.setLineDash([5 * k, 4 * k]); path(pts); g.strokeStyle = 'rgba(160,200,255,.85)'; g.lineWidth = 1.4 * k; g.stroke(); g.setLineDash([]); }); } }
  runs(i => T.H[i] > 1.5, pts => { g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 8 * k; g.shadowOffsetY = 3 * k; path(pts); g.strokeStyle = '#8a94aa'; g.lineWidth = ROAD_W * sc; g.stroke(); g.restore(); });
  runs(i => T.H[i] < -.5, pts => { path(pts); g.strokeStyle = '#1b2130'; g.lineWidth = ROAD_W * sc; g.stroke(); });
  { const [ax, ay] = M(T.X[0] + T.NX[0] * HW, T.Z[0] + T.NZ[0] * HW), [bx, by] = M(T.X[0] - T.NX[0] * HW, T.Z[0] - T.NZ[0] * HW); g.strokeStyle = '#ffffff'; g.lineWidth = 2.6 * k; g.setLineDash([2 * k, 2 * k]); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.setLineDash([]); }
  if (detail) {
    const tk = Math.max(k, .8 * mapDPR()), label = (txt, x, z, dy = 0) => { const [px, py] = M(x, z); if (FTP.some(f => { const [fx, fy] = M(f.x, f.z); return px + 40 * tk > fx - 14 * tk && px - 40 * tk < fx + 130 * tk && Math.abs(py - fy) < 26 * tk; })) return; g.font = `700 ${Math.round(12 * tk)}px PGDisplay, sans-serif`; g.textAlign = 'center'; g.fillStyle = 'rgba(225,235,255,.85)'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 6 * k; g.fillText(txt, px, py + dy * k); g.shadowBlur = 0; };
    const outside = (s, off) => { const a = trackPoint(s, off), b = trackPoint(s, -off); return Math.hypot(a.x, a.z) > Math.hypot(b.x, b.z) ? a : b; };
    if (TP) { const mp = pathPoint(TP, TP.TUN.c + 40, -(HW + TP.TUN.W + 10)); label('MIDDLE ROUTE', mp.x, mp.z, 4); }
    if (WR) { const wp = pathPoint(WR, WR.len * .3, -(HW + 22) * (CAFE.sd || 1)); label('WATERFRONT', wp.x, wp.z, 4); }
    for (const c of T.BR) { const bp = outside(c, HW + 20); label('BRIDGE', bp.x, bp.z, 4); }
  }
  return { c, cx, cy, sc, D };
}
function mapDPR() { return Math.min(2, devicePixelRatio || 1); }
function openMap() {
  if (MAPV.open || state === 'loading' || player.phys === 'space' || player.phys === 'launch') return;
  const el = $('#map'), cv = $('#mapc'), dpr = mapDPR(), css = Math.floor(Math.min(innerWidth * .96, innerHeight * .86, 1000));
  if (!MAPV.stat || MAPV.D !== css * dpr) { MAPV.D = css * dpr; MAPV.stat = drawMapStatic(css * dpr); }
  cv.width = cv.height = css * dpr; cv.style.width = cv.style.height = css + 'px';
  MAPV.open = true; paused = true; el.classList.add('on'); sfx.tone(520, .08, 'triangle', .05, 780); drawMapDyn();
}
function closeMap() { if (!MAPV.open) return; MAPV.open = false; paused = false; $('#map').classList.remove('on'); MAPV.hover = -1; }
function drawMapDyn() {
  if (!MAPV.open) return;
  const cv = $('#mapc'), g = cv.getContext('2d'), S = MAPV.stat, k = S.D / 900, M = (x, z) => mapProj(x, z, S.cx, S.cy, S.sc), t = performance.now() / 1000;
  g.clearRect(0, 0, S.D, S.D); g.drawImage(S.c, 0, 0);
  const dot = (x, z, r, col, glow) => { const [px, py] = M(x, z); g.save(); g.shadowColor = glow || col; g.shadowBlur = 10 * k; g.fillStyle = col; g.beginPath(); g.arc(px, py, r * k, 0, 7); g.fill(); g.restore(); };
  FTP.forEach((f, i) => {
    const [px, py] = M(f.x, f.z), hov = MAPV.hover === i, s = (hov ? 1.35 : 1) * k, pulse = (t * .9 + i * .4) % 1;
    g.save(); g.strokeStyle = `rgba(159,233,255,${.6 * (1 - pulse)})`; g.lineWidth = 2 * k; g.beginPath(); g.arc(px, py, (10 + pulse * 22) * k, 0, 7); g.stroke();
    g.translate(px, py); g.rotate(Math.PI / 4); g.shadowColor = '#7fe3ff'; g.shadowBlur = 16 * k; g.fillStyle = hov ? '#ffffff' : '#9fe9ff'; g.fillRect(-7 * s, -7 * s, 14 * s, 14 * s); g.fillStyle = '#0b1a2e'; g.fillRect(-3 * s, -3 * s, 6 * s, 6 * s); g.restore();
    const tk = Math.max(k, .8 * mapDPR()) * (hov ? 1.12 : 1); g.font = `900 ${Math.round(15 * tk)}px PGDisplay, sans-serif`; g.textAlign = 'left'; g.fillStyle = hov ? '#ffffff' : '#d9f6ff'; g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 6 * k; g.fillText(f.name, px + 16 * k, py - 2 * k);
    g.font = `600 ${Math.round(13 * tk)}px PGText, sans-serif`; g.fillStyle = 'rgba(200,225,245,.8)'; g.fillText(hov ? (TOUCH ? 'tap to travel' : 'click to travel') : f.sub, px + 16 * k, py + 15 * tk); g.shadowBlur = 0;
  });
  if (STAD.b && !BALL.hidden) dot(BALL.pos.x, BALL.pos.z, 3.2, '#f4f6fa');
  if (rival && rival.active) dot(rival.pos.x, rival.pos.z, 4.5, '#ffa040');
  if (player.phys !== 'space') dot(ai.pos.x, ai.pos.z, 4.5, '#ff4a5a');
  { const P = player, [px, py] = M(P.pos.x, P.pos.z), a = P.h - T.AZ; g.save(); g.translate(px, py); g.rotate(-(a) + Math.PI); g.shadowColor = '#4cc9ff'; g.shadowBlur = 14 * k; g.fillStyle = '#5fd2ff'; g.beginPath(); g.moveTo(0, -11 * k); g.lineTo(7 * k, 8 * k); g.lineTo(0, 4 * k); g.lineTo(-7 * k, 8 * k); g.closePath(); g.fill(); g.restore(); }
}
function mapHit(e) { const cv = $('#mapc'), r = cv.getBoundingClientRect(), S = MAPV.stat, sx = (e.clientX - r.left) / r.width * S.D, sy = (e.clientY - r.top) / r.height * S.D; let best = -1, bd = (TOUCH ? 34 : 24) * S.D / 900; FTP.forEach((f, i) => { const [px, py] = mapProj(f.x, f.z, S.cx, S.cy, S.sc), d = Math.hypot(px - sx, py - sy); if (d < bd) { bd = d; best = i; } }); return best; }
function drawMini() {
  const cv = $('#mapbtn canvas'); if (!cv) return; const D = cv.width;
  if (!MAPV.mini) MAPV.mini = drawMapStatic(D, false);
  const g = cv.getContext('2d'), S = MAPV.mini, M = (x, z) => mapProj(x, z, S.cx, S.cy, S.sc);
  g.clearRect(0, 0, D, D); g.save(); g.beginPath(); g.arc(D / 2, D / 2, D / 2, 0, 7); g.clip(); g.fillStyle = '#07101f'; g.fillRect(0, 0, D, D); g.drawImage(S.c, 0, 0); g.restore();
  const [px, py] = M(player.pos.x, player.pos.z); g.fillStyle = '#5fd2ff'; g.shadowColor = '#4cc9ff'; g.shadowBlur = 8; g.beginPath(); g.arc(px, py, D * .045, 0, 7); g.fill(); g.shadowBlur = 0;
}
function setupMapUI() {
  const btn = $('#mapbtn'), el = $('#map'), cv = $('#mapc');
  btn.classList.toggle('touch', TOUCH);
  btn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); sfx.init(); MAPV.open ? closeMap() : openMap(); });
  $('#mapclose').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); closeMap(); });
  el.addEventListener('pointerdown', e => { if (e.target === el) { e.preventDefault(); closeMap(); } });
  cv.addEventListener('pointermove', e => { const h = mapHit(e); if (h !== MAPV.hover) { MAPV.hover = h; cv.style.cursor = h >= 0 ? 'pointer' : 'default'; } });
  cv.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); const h = mapHit(e); if (h >= 0) fastTravel(h); });
  $('#maphint').textContent = TOUCH ? 'TAP A ◆ TO FAST TRAVEL  ·  TAP OUTSIDE TO CLOSE' : 'CLICK A ◆ TO FAST TRAVEL  ·  M / ESC TO CLOSE';
  promptEl.innerHTML = TOUCH ? '<b>TAP TO PLAY</b><small>FIRST TO 3 GOALS · 5:00</small>' : '<b>PRESS <kbd>E</kbd> TO PLAY</b><small>FIRST TO 3 GOALS · 5:00</small>';
  promptEl.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); sfx.init(); if (pad && pad.inside) startMatch(); });
  addEventListener('resize', () => { if (MAPV.open) { closeMap(); openMap(); } });
}

// ---------------- plaza, letters, keycaps ----------------
const PLAZA = { c: { x: 0, z: 0 } };
const letters = []; const keycaps = {};
function inPlaza(x, z, m = 0) {
  const dx = x - PLAZA.c.x, dz = z - PLAZA.c.z, a = dx * PLAZA.tx + dz * PLAZA.tz, b = dx * PLAZA.bx + dz * PLAZA.bz;
  return Math.abs(a) < PLAZA.len / 2 + m && Math.abs(b) < PLAZA.dep / 2 + m;
}
function setupPlazaFrame() {
  const s0 = 8, p = trackPoint(s0, 0), k = p.i;
  PLAZA.len = 74; PLAZA.dep = 30;
  PLAZA.tx = T.TX[k]; PLAZA.tz = T.TZ[k]; PLAZA.bx = T.NX[k] * T.FAR; PLAZA.bz = T.NZ[k] * T.FAR;
  const off = HW - .4 + PLAZA.dep / 2;
  PLAZA.c = { x: p.x + PLAZA.bx * off, z: p.z + PLAZA.bz * off };
}
function buildPlaza() {
  const floor = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#e9ebef'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = 195 + rand() * 60 | 0; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(rand() * w, rand() * h, 1.6, 1.6); }
    g.strokeStyle = 'rgba(40,46,56,.35)'; g.lineWidth = 3; for (let x = 0; x <= w; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.beginPath(); g.moveTo(0, x); g.lineTo(w, x); g.stroke(); }
  }, { repeat: true });
  floor.repeat.set(PLAZA.len / 16, PLAZA.dep / 16);
  const top = new THREE.MeshStandardMaterial({ color: '#3a3e47', map: floor, roughness: .82, metalness: .04 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(PLAZA.len, 3.8, PLAZA.dep), [MAT.curb, MAT.curb, top, MAT.curb, MAT.curb, MAT.curb]);
  slab.position.set(PLAZA.c.x, ROAD_Y - 1.9, PLAZA.c.z); slab.rotation.y = Math.atan2(PLAZA.tx, PLAZA.tz) - Math.PI / 2; slab.receiveShadow = true; world.add(slab);
  // LED markers + foam along the three water edges
  const edge = (ax, az, bx, bz, ox, oz) => {
    const n = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) / 2)), xs = [], zs = [];
    for (let i = 0; i <= n; i++) { xs.push(lerp(ax, bx, i / n)); zs.push(lerp(az, bz, i / n)); }
    const P = makePath(xs, zs, false), sg = Math.sign(P.NX[0] * ox + P.NZ[0] * oz) || 1;
    FOAM.push(sweepGeo(P, sg > 0 ? [[.05, .04], [1.7, .04]] : [[-.05, .04], [-1.7, .04]], 6));
    ledsAlong(P, .06, ROAD_Y - .05, 9, [sg]);
  };
  const C = PLAZA.c, hl = PLAZA.len / 2, hd = PLAZA.dep / 2, t = [PLAZA.tx, PLAZA.tz], b = [PLAZA.bx, PLAZA.bz];
  const pt = (a, bb) => [C.x + t[0] * a + b[0] * bb, C.z + t[1] * a + b[1] * bb];
  { const [ax, az] = pt(-hl, hd), [bx, bz] = pt(hl, hd); edge(ax, az, bx, bz, b[0], b[1]); }
  for (const sgn of [-1, 1]) { const [ax, az] = pt(sgn * hl, -hd + HW * 0 + .8), [bx, bz] = pt(sgn * hl, hd); edge(ax, az, bx, bz, t[0] * sgn, t[1] * sgn); }

  // letters facing the camera
  const font = new Font(FONT_DATA), word = 'PORTFOLIO GAME V1', size = 3.5, depth = 1.15;
  const capMat = new THREE.MeshStandardMaterial({ color: '#4a505b', metalness: .1, roughness: .55 });
  const Rx = Math.cos(T.AZ), Rz = -Math.sin(T.AZ), Fx = -Math.sin(T.AZ), Fz = -Math.cos(T.AZ);
  const advs = [...word].map(ch => FONT_DATA.glyphs[ch].ha * size / 1000 + (ch === ' ' ? 0 : .45)), total = advs.reduce((a, b) => a + b, 0);
  const cx = PLAZA.c.x + PLAZA.bx * 6.5, cz = PLAZA.c.z + PLAZA.bz * 6.5;
  let cur = -total / 2;
  [...word].forEach((ch, i) => {
    if (ch === ' ') { cur += advs[i]; return; } // a gap between words, no block
    const geo = new TextGeometry(ch, { font, size, depth, curveSegments: 6, bevelEnabled: true, bevelThickness: .07, bevelSize: .05, bevelSegments: 2 });
    geo.computeBoundingBox(); const bb = geo.boundingBox;
    geo.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -(bb.min.z + bb.max.z) / 2);
    const hgt = bb.max.y - bb.min.y, wid = bb.max.x - bb.min.x;
    const side = new THREE.MeshStandardMaterial({ color: '#2b3038', emissive: '#cfe0ff', emissiveIntensity: 0, roughness: .6 });
    const mesh = new THREE.Mesh(geo, [capMat, side]);
    const off = cur + advs[i] / 2; cur += advs[i];
    const home = new V3(cx + Rx * off, ROAD_Y + hgt / 2 + .02, cz + Rz * off);
    mesh.position.copy(home); mesh.rotation.y = T.AZ; mesh.castShadow = mesh.receiveShadow = true; world.add(mesh);
    letters.push({ mesh, side, home, homeRot: T.AZ, pos: home.clone(), vel: new V3(), rot: new V3(0, T.AZ, 0), av: new V3(), state: 'home', t: 0, r: Math.max(wid, depth) / 2 + .3, hgt, depth, hover: 0, from: null, fromRot: null });
  });
  // keycaps WASD in front of the letters
  const kx = PLAZA.c.x - PLAZA.bx * 3.5 - Rx * 9, kz = PLAZA.c.z - PLAZA.bz * 3.5 - Rz * 9;
  const capGeo = new THREE.BoxGeometry(1.9, .5, 1.9);
  const lay = { KeyW: [0, 1], KeyA: [-1, 0], KeyS: [0, 0], KeyD: [1, 0] };
  for (const code in lay) {
    const [a, b] = lay[code], ch = code.slice(3);
    const tex = canvasTex(128, 128, g => { g.strokeStyle = 'rgba(230,238,250,.5)'; g.lineWidth = 3; g.strokeRect(12, 12, 104, 104); g.font = '900 62px PGDisplay, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#eef3fb'; g.fillText(ch, 64, 68); });
    const grp = new THREE.Group(); grp.position.set(kx + Rx * a * 2.3 + Fx * b * 2.3, ROAD_Y + .25, kz + Rz * a * 2.3 + Fz * b * 2.3); grp.rotation.y = T.AZ;
    const box = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({ color: '#383d46', metalness: .1, roughness: .5 })); box.castShadow = box.receiveShadow = true; grp.add(box);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ map: tex, color: new C3(1.2, 1.2, 1.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    face.rotation.x = -Math.PI / 2; face.position.y = .26; face.material.color.setScalar(.7); grp.add(face); world.add(grp);
    keycaps[code] = { grp, face, y: 0 };
  }
  const lbl = canvasTex(1024, 512, g => {
    g.textBaseline = 'middle';
    const rows = TOUCH ? [['DRAG', 'DRIVE'], ['+1 FINGER', 'BOOST'], ['2× TAP', 'RESPAWN']] : [['SHIFT', 'BOOST'], ['SPACE', 'DRIFT'], ['R', 'RESPAWN'], ['C', 'CAMERA'], ['M', 'MAP']];
    rows.forEach(([k, v], i) => { const y = 56 + i * 98; g.strokeStyle = 'rgba(230,238,250,.55)'; g.lineWidth = 3; g.strokeRect(20, y - 36, 250, 72); g.font = `900 ${k.length > 6 ? 32 : 44}px PGDisplay, sans-serif`; g.fillStyle = '#eef3fb'; g.textAlign = 'center'; g.fillText(k, 145, y + 2); g.textAlign = 'left'; g.font = '700 54px PGDisplay, sans-serif'; g.fillStyle = '#e8e6f0'; g.fillText(v, 310, y + 2); });
  });
  const lp = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), new THREE.MeshBasicMaterial({ map: lbl, color: new C3(.75, .78, .85), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  lp.rotation.order = 'YXZ'; lp.rotation.set(-Math.PI / 2, T.AZ, 0); lp.position.set(kx + Rx * 9 + Fx * .4, ROAD_Y + .03, kz + Rz * 9 + Fz * .4); world.add(lp);
}
function updateLetters(dt) {
  for (const L of letters) {
    // impacts from cars
    for (const car of [player, ai]) {
      if (car.phys !== 'car' || (L.state !== 'home' && L.state !== 'rest')) continue;
      const dx = L.pos.x - car.pos.x, dz = L.pos.z - car.pos.z, d = Math.hypot(dx, dz), sp = Math.hypot(car.vel.x, car.vel.z);
      if (d < L.r + 1.5 && sp > 2) {
        L.state = 'fly'; const k = .9 + rand() * .4;
        L.vel.set(car.vel.x * k + dx / d * 4, 5 + sp * .22 + rand() * 4, car.vel.z * k + dz / d * 4);
        L.av.set((rand() - .5) * sp * .3, (rand() - .5) * sp * .2, (rand() - .5) * sp * .3);
        burst(L.pos.x, L.pos.y, L.pos.z, new C3(.8, .88, 1), 26, 9); { const a = sndAt(L.pos.x, L.pos.y, L.pos.z); sfx.brickHit((.45 + sp / 45) * a.g, a.pan); } if (car === player) shake = Math.min(1, shake + .35);
      }
    }
    if (L.state === 'fly') {
      L.vel.y -= 26 * dt; L.pos.addScaledVector(L.vel, dt); L.rot.addScaledVector(L.av, dt);
      const pl = probeLand(L.pos.x, L.pos.z), land = pl.d < 0;
      const gy = ROAD_Y + (land ? pl.h : 0) + L.depth / 2 + .05;
      if (land && L.pos.y < gy && L.vel.y < 0) {
        letterSound(L, Math.abs(L.vel.y) / 13);
        if (Math.abs(L.vel.y) < 4 && Math.hypot(L.vel.x, L.vel.z) < 5) { L.state = 'settle'; L.t = 0; L.from = L.pos.clone(); L.fromRot = L.rot.clone(); L.toRot = new V3(Math.sign(Math.cos(L.rot.x)) * Math.PI / 2 * (rand() < .5 ? 1 : -1), L.rot.y, 0); }
        else { L.pos.y = gy; L.vel.y *= -.38; L.vel.x *= .6; L.vel.z *= .6; L.av.multiplyScalar(.55); }
      } else if (!land && L.pos.y < -.2) { L.vel.multiplyScalar(Math.exp(-4 * dt)); L.vel.y = -1.2; L.av.multiplyScalar(Math.exp(-3 * dt)); if (L.pos.y < -4) { L.state = 'rest'; L.t = 0; } if (L.t === 0 && L.pos.y > -.6) { burst(L.pos.x, .1, L.pos.z, new C3(.5, .8, 1), 14, 5); if (!L.plopped) { L.plopped = true; const a = sndAt(L.pos.x, 0, L.pos.z); sfx.wsplash(1 * a.g, a.pan, 1); } } }
      if (L.pos.y < -.2) L.t += dt;
      if (L.state !== 'fly') L.plopped = false;
    } else if (L.state === 'settle') {
      L.t += dt / .35; const e = easeOut(clamp(L.t, 0, 1));
      L.pos.y = lerp(L.from.y, ROAD_Y + L.depth / 2 + .05, e); L.rot.set(lerp(L.fromRot.x, L.toRot.x, e), L.fromRot.y, lerp(L.fromRot.z, 0, e));
      if (L.t >= 1) { L.state = 'rest'; L.t = 0; }
    } else if (L.state === 'rest') {
      L.t += dt; if (L.t > 4.5) { L.state = 'return'; L.t = 0; L.from = L.pos.clone(); L.fromRot = L.rot.clone(); }
    } else if (L.state === 'return') {
      L.t += dt / 1.5; const e = ease(clamp(L.t, 0, 1));
      L.pos.lerpVectors(L.from, L.home, e); L.pos.y += Math.sin(Math.PI * e) * 6;
      L.rot.set(lerp(L.fromRot.x, 0, e), L.fromRot.y + wrapA(L.homeRot - L.fromRot.y) * e, lerp(L.fromRot.z, 0, e));
      if (L.t >= 1) { L.state = 'home'; L.plopped = false; letterSound(L, .3); L.pos.copy(L.home); L.rot.set(0, L.homeRot, 0); burst(L.pos.x, L.pos.y, L.pos.z, new C3(.8, .88, 1), 18, 5); }
    }
    L.hover = damp(L.hover, L === hovered && L.state === 'home' ? 1 : 0, 10, dt);
    L.mesh.position.copy(L.pos); if (L.state === 'home') L.mesh.position.y += L.hover * .5 + (L.jig || 0);
    L.mesh.rotation.set(L.rot.x, L.rot.y, L.rot.z);
    L.side.emissiveIntensity = L.hover * 1.1 + (L.state === 'return' ? 1.4 * Math.sin(Math.PI * clamp(L.t, 0, 1)) : 0);
  }
}
function letterSound(L, k) {
  if (simTime - (L.snd || -9) < .07 || k < .05) return; L.snd = simTime;
  const a = sndAt(L.pos.x, L.pos.y, L.pos.z); sfx.brick(k * a.g, a.pan);
}
function burst(x, y, z, col, n, sp) {
  for (let i = 0; i < n; i++) { const a = rand() * Math.PI * 2, u = rand() * 2 - 1, r = Math.sqrt(1 - u * u), s = sp * (.3 + rand()); FXP.emit(x, y, z, Math.cos(a) * r * s, Math.abs(u) * s + 2, Math.sin(a) * r * s, col.clone().multiplyScalar(2.5), .35 + rand() * .3, .5 + rand() * .7, 1.5, 12); }
}

// ---------------- space ----------------
let spaceG, planet, dust, dustPos;
function buildSpace() {
  spaceG = new THREE.Group(); spaceG.visible = false; scene.add(spaceG);
  planet = new THREE.Group(); spaceG.add(planet);
  const pm = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: new V3(-.6, .35, .7).normalize() }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vN,vW,vO;void main(){vO=normalize(position);vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform vec3 uSun;uniform float uTime;varying vec3 vN,vW,vO;${NOISE}
    void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vW);float lat=vO.y;
    float b=fbm(vec3(lat*9.,vO.x*.8+uTime*.01,vO.z*.8))+.5*sin(lat*22.+fbm(vO*3.)*4.);
    vec3 c=mix(vec3(.05,.03,.16),vec3(.55,.08,.32),smoothstep(.2,.9,b));c=mix(c,vec3(.1,.55,.7),smoothstep(.75,1.2,b)*.6);
    float d=max(dot(n,uSun),0.);float rim=pow(1.-max(dot(n,v),0.),3.);
    vec3 col=c*(.05+d*1.3)+vec3(.9,.3,.8)*rim*(.15+d*1.2);gl_FragColor=vec4(col,1.);}`
  });
  planet.add(new THREE.Mesh(new THREE.SphereGeometry(380, 96, 64), pm));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new C3(.9, .25, .75), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  halo.scale.set(1150, 1150, 1); planet.add(halo);
  const ring = new THREE.Mesh(new THREE.RingGeometry(520, 860, 160, 4), new THREE.ShaderMaterial({
    vertexShader: `varying float vR;void main(){vR=length(position.xy);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying float vR;float h(float x){return fract(sin(x*12.9898)*43758.5453);}void main(){float t=(vR-520.)/340.;float b=.5+.5*sin(t*90.)*sin(t*31.+1.);b*=smoothstep(0.,.08,t)*(1.-smoothstep(.85,1.,t))*(.6+.4*h(floor(t*60.)));
    gl_FragColor=vec4(vec3(.85,.55,.9)*b*.75,1.);}`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  }));
  ring.rotation.set(-1.15, .3, .2); planet.add(ring); planet.userData.mat = pm;
  const moonM = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 32), new THREE.MeshStandardMaterial({ color: '#3a3550', roughness: .9, emissive: '#120a20' }));
  moonM.position.set(-900, 260, 300); planet.add(moonM);
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new C3(3, 2.2, 2.6), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  sun.scale.set(500, 500, 1); sun.position.set(-2400, 1400, 2800); planet.add(sun);
  const sl = new THREE.PointLight('#ffd6f0', 3, 0, 0); sl.position.copy(sun.position); planet.add(sl);
  // star points (follow camera)
  const sp = [], sc = [];
  for (let i = 0; i < 3000; i++) { const u = rand() * 2 - 1, a = rand() * Math.PI * 2, r = Math.sqrt(1 - u * u), d = 1500 + rand() * 400; sp.push(Math.cos(a) * r * d, u * d, Math.sin(a) * r * d); const c = new C3().setHSL(.55 + rand() * .45, .5, .7 + rand() * .3).multiplyScalar(1 + rand() * 2); sc.push(c.r, c.g, c.b); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  stars.frustumCulled = false; spaceG.userData.stars = stars; spaceG.add(stars);
  dustPos = new Float32Array(900 * 3); for (let i = 0; i < dustPos.length; i++) dustPos[i] = (rand() - .5) * 400;
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: .9, color: new C3(1.4, 1.2, 1.8), map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  dust.frustumCulled = false; spaceG.add(dust);
}

// ---------------- audio ----------------
const sfx = {
  ctx: null, muted: false,
  init() {
    if (this.ctx) { this.ctx.resume && this.ctx.resume(); return; }
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      const c = this.ctx = new A(), m = this.master = c.createGain(); m.gain.value = this.muted ? 0 : .5;
      const comp = c.createDynamicsCompressor(); m.connect(comp); comp.connect(c.destination);
      const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.nb = b;
      this.eg = c.createGain(); this.eg.gain.value = 0; this.ef = c.createBiquadFilter(); this.ef.type = 'lowpass'; this.ef.Q.value = 5;
      this.o1 = c.createOscillator(); this.o1.type = 'sawtooth'; this.o2 = c.createOscillator(); this.o2.type = 'square'; const g2 = c.createGain(); g2.gain.value = .45;
      this.o1.connect(this.ef); this.o2.connect(g2); g2.connect(this.ef); this.ef.connect(this.eg); this.eg.connect(m); this.o1.start(); this.o2.start();
      const loop = (type, f) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(m); s.start(0, Math.random()); return [fl, g]; };
      [this.wf, this.wg] = loop('bandpass', 600); [this.jf, this.jg] = loop('lowpass', 900);
      const pad = c.createGain(); pad.gain.value = 0; const pf = c.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 420;
      [55, 82.41, 110, 164.81].forEach((f, i) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = i % 2 ? 8 : -8; o.connect(pf); o.start(); });
      const lfo = c.createOscillator(); lfo.frequency.value = .06; const lg = c.createGain(); lg.gain.value = 240; lfo.connect(lg); lg.connect(pf.frequency); lfo.start();
      pf.connect(pad); pad.connect(m); pad.gain.setTargetAtTime(.032, c.currentTime, 2.5);
    } catch (e) { this.ctx = null; }
  },
  set(mode, speed, thr, dt = 1 / 60) {
    if (!this.ctx) return; const s = Math.abs(speed) || 0, car = mode === 'car', boat = mode === 'boat', jet = mode === 'jet';
    const T_ = { f: 36 + s * 2.4 + (thr ? 10 : 0), ef: 350 + s * 22 + (thr ? 500 : 0), eg: car ? .045 + (thr ? .045 : 0) + s * .001 : 0, wg: boat ? .07 + s * .004 : 0, wf: 380 + s * 16, jg: jet ? .2 : 0, jf: 700 + s * 5 };
    const C = this._c || (this._c = { ...T_, eg: 0, wg: 0, jg: 0 }), k = 1 - Math.exp(-dt * 12), kg = 1 - Math.exp(-dt * 16);
    for (const key in T_) C[key] += (T_[key] - C[key]) * (key === 'wg' && T_.wg > C.wg ? 1 - Math.exp(-dt * 10) : key.length === 2 && key[1] === 'g' ? kg : k);
    this.o1.frequency.value = C.f; this.o2.frequency.value = C.f * .5; this.ef.frequency.value = C.ef; this.eg.gain.value = C.eg;
    this.wg.gain.value = C.wg; this.wf.frequency.value = C.wf; this.jg.gain.value = C.jg; this.jf.frequency.value = C.jf;
  },
  mute(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : .5, this.ctx.currentTime, .05); },
  tone(f, d = .15, type = 'square', v = .1, f2) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + d + .05);
  },
  noise(d, f0, f1, v, type = 'lowpass') {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.nb; fl.type = type; fl.Q.value = 1.2; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .04); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    s.connect(fl); fl.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + d + .05);
  },
  whoosh() { this.noise(1.1, 250, 4200, .3, 'bandpass'); this.tone(120, .9, 'sawtooth', .06, 480); },
  splash() { this.noise(.8, 3000, 250, .4); },
  thud() { this.noise(.2, 700, 90, .35); this.tone(75, .18, 'sine', .25, 40); },
  chime() { this.tone(880, .14, 'triangle', .1); setTimeout(() => this.tone(1320, .25, 'triangle', .1), 110); },
  // --- building blocks, scheduled on the audio clock ---
  out(pan = 0) { const c = this.ctx; if (c.createStereoPanner && pan) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(this.master); return p; } return this.master; },
  grain(t, dur, f, q, vol, type = 'bandpass', dest) {
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.nb; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(vol, .0002), t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dest || this.master); s.start(t, Math.random() * Math.max(0, 1.9 - dur), dur + .05);
  },
  ping(t, f, dur, vol, dest, type = 'sine') {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(vol, .0002), t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(dest || this.master); o.start(t); o.stop(t + dur + .05);
  },
  thump(t, f0, f1, dur, vol, dest) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(vol, .0002), t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(dest || this.master); o.start(t); o.stop(t + dur + .05);
  },
  // the wall breaking: a heavy digital boom (saturated sub drop, bit-crushed crunch, glitch stutter, rumble tail)
  curve(kind) {
    this._cv = this._cv || {}; if (this._cv[kind]) return this._cv[kind];
    const n = 2048, a = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; a[i] = kind === 'sat' ? Math.tanh(2.6 * x) / Math.tanh(2.6) : Math.round(x * 3) / 3; }
    return (this._cv[kind] = a);
  },
  shatter() {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + .01, R = Math.random;
    const bus = c.createGain(), sat = c.createWaveShaper(); sat.curve = this.curve('sat'); sat.oversample = '2x'; bus.connect(sat); sat.connect(this.master);
    // sub boom
    const o = c.createOscillator(), g = c.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + .22); o.frequency.exponentialRampToValueAtTime(26, t + 1.7);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.95, t + .008); g.gain.setValueAtTime(.95, t + .14); g.gain.exponentialRampToValueAtTime(.0001, t + 2.1);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 2.2);
    // punch
    this.thump(t, 420, 55, .07, .55, bus); this.grain(t, .03, 3800, .7, .55, 'highpass', bus);
    // bit-crushed crunch falling in pitch
    const sq = c.createOscillator(), cr = c.createWaveShaper(), lp = c.createBiquadFilter(), g2 = c.createGain();
    sq.type = 'square'; sq.frequency.setValueAtTime(330, t); sq.frequency.exponentialRampToValueAtTime(36, t + .6);
    cr.curve = this.curve('crush'); lp.type = 'lowpass'; lp.Q.value = 7; lp.frequency.setValueAtTime(6500, t); lp.frequency.exponentialRampToValueAtTime(170, t + .75);
    g2.gain.setValueAtTime(.0001, t); g2.gain.exponentialRampToValueAtTime(.32, t + .005); g2.gain.exponentialRampToValueAtTime(.0001, t + .85);
    sq.connect(cr); cr.connect(lp); lp.connect(g2); g2.connect(bus); sq.start(t); sq.stop(t + .95);
    // glitch stutter (gated, stepping down, ping-ponging)
    for (let i = 0; i < 8; i++) {
      const tt = t + .1 + i * .052 + R() * .008, f = 1500 / (1 + i * .55), v = .15 * (1 - i / 9);
      const s2 = c.createOscillator(), c2 = c.createWaveShaper(), gg = c.createGain(); s2.type = 'sawtooth'; c2.curve = this.curve('crush');
      s2.frequency.setValueAtTime(f, tt); s2.frequency.exponentialRampToValueAtTime(f * .45, tt + .04);
      gg.gain.setValueAtTime(.0001, tt); gg.gain.exponentialRampToValueAtTime(v, tt + .003); gg.gain.setValueAtTime(v, tt + .028); gg.gain.exponentialRampToValueAtTime(.0001, tt + .038);
      s2.connect(c2); c2.connect(gg); gg.connect(this.out(i % 2 ? .65 : -.65)); s2.start(tt); s2.stop(tt + .06);
    }
    // downward sweep + wide air burst + long rumble
    this.thump(t, 1700, 55, .95, .07, bus);
    this.grain(t, .4, 1100, .5, .32, 'bandpass', this.out(-.7)); this.grain(t + .014, .4, 1400, .5, .32, 'bandpass', this.out(.7));
    this.grain(t + .02, 1.8, 240, .7, .55, 'lowpass', bus);
    this.glass(t + .012, 1);
  },
  // heavy glass break layered under the boom: crack, crash body, shards and falling debris
  glass(t, k = 1) {
    const R = Math.random;
    this.grain(t, .16, 5800, .8, .5 * k, 'highpass'); this.grain(t + .004, .06, 9000, 1, .32 * k, 'highpass');
    this.grain(t, .55, 3000, .5, .36 * k, 'bandpass', this.out(-.35)); this.grain(t + .012, .55, 4600, .6, .3 * k, 'bandpass', this.out(.35));
    for (let i = 0; i < 28; i++) {
      const dt = Math.pow(R(), 1.6) * 1.35, tt = t + .03 + dt, f = 1200 + R() * 3900, v = .055 * k * (1 - dt / 1.5) * (.4 + R() * .6), d = .04 + R() * .2, dest = this.out((R() - .5) * 1.6);
      this.ping(tt, f, d, v, dest); this.ping(tt, f * 2.76, d * .5, v * .4, dest); this.grain(tt, .025 + R() * .035, f * 1.1, 4, v * 1.7, 'bandpass', dest);
    }
    for (let i = 0; i < 80; i++) { const dt = R() * 1.45, tt = t + .05 + dt; this.grain(tt, .006 + R() * .026, 1800 + R() * 5200, 2.5, .065 * k * (1 - dt / 1.55), 'bandpass', this.out((R() - .5) * 1.4)); }
  },
  // a brick / stone block hitting the ground: dull body, gritty crack, a second clack and a few crumbs
  brick(k = 1, pan = 0) {
    if (!this.ctx || k < .03) return; const t = this.ctx.currentTime + .004, d = this.out(pan), v = Math.min(1, k), R = Math.random;
    this.thump(t, 190 + R() * 90, 95, .13, .42 * v, d);
    this.grain(t, .1, 800 + R() * 600, 1.1, .5 * v, 'bandpass', d);
    this.grain(t, .03, 3200 + R() * 1500, 1.5, .25 * v, 'bandpass', d);
    this.grain(t + .025 + R() * .035, .07, 1300 + R() * 900, 1.3, .22 * v, 'bandpass', d);
    for (let i = 0; i < 4; i++) this.grain(t + .03 + R() * .16, .012 + R() * .015, 2600 + R() * 3500, 2, .08 * v, 'bandpass', d);
  },
  // the car slamming into a letter block
  brickHit(k = 1, pan = 0) {
    if (!this.ctx || k < .03) return; const t = this.ctx.currentTime + .004, d = this.out(pan), v = Math.min(1, k);
    this.thump(t, 110, 42, .28, .55 * v, d); this.grain(t, .22, 1300, .7, .55 * v, 'lowpass', d);
    this.brick(v * .9, pan);
  },
  // hitting buildings, trees, posts or the other car: thud, crunch and a short metallic ring
  crash(k = 1, pan = 0) {
    if (!this.ctx || k < .04) return; const t = this.ctx.currentTime + .004, d = this.out(pan), v = Math.min(1, k), R = Math.random;
    this.thump(t, 85, 34, .32, .6 * v, d);
    this.grain(t, .28, 1700, .7, .55 * v, 'lowpass', d); this.grain(t, .16, 3400, 1.4, .28 * v, 'bandpass', d);
    for (const f of [420, 611, 893, 1237, 1710]) this.ping(t + R() * .01, f * (.92 + R() * .16), .22 + R() * .35, .045 * v, d, 'triangle');
    for (let i = 0; i < 5; i++) this.grain(t + .02 + R() * .2, .02, 3000 + R() * 4000, 3, .06 * v, 'bandpass', d);
  },
  scrape(k = 1, pan = 0) {
    if (!this.ctx || k < .04) return; const t = this.ctx.currentTime + .004, d = this.out(pan), v = Math.min(1, k);
    this.grain(t, .18, 2600 + Math.random() * 800, 1.8, .42 * v, 'bandpass', d); this.grain(t, .1, 900, 1, .18 * v, 'bandpass', d); for (let i = 0; i < 5; i++) this.grain(t + i * .028, .02, 4500, 3, .14 * v, 'bandpass', d);
  },
  // water entry for knocked objects: a close cousin of the boat's landing splash (one swept water-noise burst),
  // slightly shorter and a touch more resonant, sized by the object and varied a little every time
  wsplash(k = 1, pan = 0, size = 1) {
    if (!this.ctx || k < .03) return; const c = this.ctx, t = c.currentTime + .004, d = this.out(pan), R = Math.random;
    let v = Math.min(1, k); if (t - (this.wsT || 0) < .07) v *= .6; this.wsT = t;
    const dur = (.58 + .17 * size) * (.9 + .2 * R()), f0 = (2500 + 600 * size) * (.92 + .16 * R()), f1 = 280 * (.9 + .2 * R());
    const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.nb; fl.type = 'lowpass'; fl.Q.value = 1.6; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.4 * v * (.7 + .3 * size), t + .03); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(d); s.start(t, R() * 1.1); s.stop(t + dur + .05);
    // the water settling afterwards: the boat's sailing wash (band-passed water noise), slowing down and lapping out
    const ts = t + dur * .42, len = .7 + .35 * size, w = c.createBufferSource(), wf = c.createBiquadFilter(), wg = c.createGain();
    w.buffer = this.nb; wf.type = 'bandpass'; wf.Q.value = 1; wf.frequency.setValueAtTime(760 + 120 * size, ts); wf.frequency.exponentialRampToValueAtTime(400, ts + len);
    const peak = .16 * v * (.7 + .3 * size), N = 96, curve = new Float32Array(N), ph = R() * 6.28;
    for (let i = 0; i < N; i++) { const u = i / (N - 1), env = Math.min(1, u / .22) * Math.pow(1 - u, 1.6); curve[i] = Math.max(.0001, peak * env * (1 + .3 * Math.sin(ph + u * len * 2 * Math.PI * 3.2))); }
    wg.gain.setValueAtTime(.0001, ts); wg.gain.setValueCurveAtTime(curve, ts, len);
    w.connect(wf); wf.connect(wg); wg.connect(d); w.start(ts, R() * 1.1); w.stop(ts + len + .05);
  },
  // hollow steel drum: dull body, inharmonic metal ring and a short rattle
  barrel(k = 1, pan = 0) {
    if (!this.ctx || k < .03) return; const t = this.ctx.currentTime + .004, d = this.out(pan), v = Math.min(1, k), R = Math.random, f0 = 140 + R() * 45;
    this.thump(t, f0 * 1.7, f0 * .75, .18, .38 * v, d);
    for (const [m, a, dd] of [[1, .13, .55], [2.32, .075, .42], [3.86, .05, .32], [5.41, .032, .24], [7.12, .02, .16]]) this.ping(t + R() * .004, f0 * m * (.97 + R() * .06), dd * (.55 + .5 * v), a * v, d, 'sine');
    this.grain(t, .035, 2600 + R() * 900, 1.3, .32 * v, 'bandpass', d);
    this.grain(t + .008, .12, 700, .9, .18 * v, 'bandpass', d);
    for (let i = 0; i < 3; i++) this.grain(t + .04 + R() * .12, .015, 3200 + R() * 2500, 3, .05 * v, 'bandpass', d);
  },
  // football: hit, bounce, post, force field, horn, whistle, warp
  kick(k = 1, pan = 0) {
    if (!this.ctx || k < .03) return; const t = this.ctx.currentTime + .004, d = this.out(pan), v = Math.min(1, k), R = Math.random;
    this.thump(t, 170 + R() * 30, 52, .24, .75 * v, d); this.grain(t, .07, 1000, .8, .55 * v, 'lowpass', d); this.grain(t, .025, 4200, 1.4, .22 * v, 'bandpass', d); this.ping(t, 310 + R() * 50, .14, .05 * v, d, 'triangle');
  },
  bounce(k = 1, pan = 0) { if (!this.ctx || k < .03) return; const t = this.ctx.currentTime + .004, d = this.out(pan), v = Math.min(1, k); this.thump(t, 125, 58, .18, .45 * v, d); this.grain(t, .06, 700, .8, .25 * v, 'lowpass', d); },
  post(k = 1, pan = 0) { if (!this.ctx || k < .03) return; const t = this.ctx.currentTime + .004, d = this.out(pan), v = Math.min(1, k), R = Math.random; for (const f of [520, 1310, 2140, 3120]) this.ping(t, f * (.98 + R() * .04), .5 + R() * .4, .05 * v, d); this.thump(t, 200, 90, .12, .3 * v, d); this.grain(t, .03, 3000, 2, .2 * v, 'bandpass', d); },
  zap(k = 1, pan = 0) {
    if (!this.ctx || k < .03) return; const c = this.ctx, t = c.currentTime + .004, d = this.out(pan), v = Math.min(1, k), o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(2400, t); o.frequency.exponentialRampToValueAtTime(520, t + .25); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.05 * v, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + .28); o.connect(g); g.connect(d); o.start(t); o.stop(t + .3);
    this.grain(t, .16, 5200, 4, .2 * v, 'bandpass', d); this.ping(t, 1700, .35, .03 * v, d);
  },
  horn(v = 1) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + .01, d = this.out(0), lp = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 1500; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.13 * v, t + .06); g.gain.setValueAtTime(.13 * v, t + 1.25); g.gain.exponentialRampToValueAtTime(.0001, t + 1.9); lp.connect(g); g.connect(d);
    for (const f of [110, 138.6, 164.8, 220]) { const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; lfo.frequency.value = 5.5; lg.gain.value = f * .006; lfo.connect(lg); lg.connect(o.frequency); o.connect(lp); o.start(t); o.stop(t + 2); lfo.start(t); lfo.stop(t + 2); }
    this.grain(t + .05, 1.8, 900, .5, .2 * v, 'bandpass', d); this.grain(t + .2, 1.6, 2300, .7, .09 * v, 'bandpass', d); this.chime();
  },
  whistle(n = 1) {
    if (!this.ctx) return; const c = this.ctx, d = this.out(0);
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + .02 + i * .38, len = i === n - 1 ? (n > 1 ? .75 : .42) : .24, o = c.createOscillator(), o2 = c.createOscillator(), am = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain();
      o.frequency.value = 2900; o2.frequency.value = 2985; lfo.frequency.value = 34; lg.gain.value = .5; am.gain.value = .5; lfo.connect(lg); lg.connect(am.gain); o.connect(am); o2.connect(am); am.connect(g); g.connect(d);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.06, t + .03); g.gain.setValueAtTime(.06, t + len - .05); g.gain.exponentialRampToValueAtTime(.0001, t + len);
      for (const x of [o, o2, lfo]) { x.start(t); x.stop(t + len + .05); }
    }
  },
  warp(rev) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + .01, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(rev ? 1600 : 160, t); o.frequency.exponentialRampToValueAtTime(rev ? 140 : 1900, t + .55); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.08, t + .05); g.gain.exponentialRampToValueAtTime(.0001, t + .6); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + .65);
    this.noise(.6, rev ? 5000 : 400, rev ? 400 : 5000, .15, 'bandpass'); for (let i = 0; i < 10; i++) this.grain(t + Math.random() * .5, .02, 2000 + Math.random() * 5000, 3, .05, 'bandpass', this.master);
  },
  honk() { this.tone(340, .38, 'square', .07); this.tone(428, .38, 'square', .06); }
};

const _sp = new V3(), _sr = new V3();
function sndAt(x, y, z) {
  const near = Math.hypot(x - player.pos.x, z - player.pos.z), g = clamp(1 - near / 150, 0, 1);
  _sp.set(x - camera.position.x, y - camera.position.y, z - camera.position.z).normalize(); _sr.set(1, 0, 0).applyQuaternion(camera.quaternion);
  return { g: g * g, pan: clamp(_sp.dot(_sr) * 1.3, -.85, .85) };
}
// ---------------- in-world text (no screen UI) ----------------
const fmt = t => t == null ? '—' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const floaters = [];
function floatText(title, sub, col = '#e9f1ff', target = null, life = 2.8) {
  if (TEST) (window.__ft || (window.__ft = [])).push(title + ' | ' + (sub || '') + ' @' + simTime.toFixed(1));
  const tex = canvasTex(1024, 256, g => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = col; g.shadowBlur = 22; g.fillStyle = col;
    const fit = (txt, w, px) => { g.font = `${w} ${px}px PGDisplay, sans-serif`; const m = g.measureText(txt).width; if (m > 940) g.font = `${w} ${Math.floor(px * 940 / m)}px PGDisplay, sans-serif`; };
    fit(title, 900, 96); g.fillText(title, 512, sub ? 92 : 128);
    if (sub) { fit(sub, 700, 54); g.fillStyle = '#eceaf6'; g.shadowColor = col; g.fillText(sub, 512, 192); }
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new C3(1.5, 1.5, 1.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
  sp.scale.set(17, 4.25, 1); sp.renderOrder = 20; scene.add(sp);
  floaters.push({ sp, t: 0, life, target: target || player });
}
function updateFloaters(dt) {
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i]; f.t += dt; const p = f.target.pos;
    f.sp.position.set(p.x, p.y + 6.5 + f.t * 1.6, p.z);
    f.sp.material.opacity = Math.min(1, f.t / .2) * Math.min(1, (f.life - f.t) / .6);
    if (f.t >= f.life) { scene.remove(f.sp); f.sp.material.map.dispose(); f.sp.material.dispose(); floaters.splice(i, 1); }
  }
}
// scoreboard above the start / finish line
let board, boardG, boardKey = '', boardT = 0;
function buildBoard() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 400; boardG = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  board = new THREE.Mesh(new THREE.PlaneGeometry(15, 5.86), new THREE.MeshBasicMaterial({ map: tex, color: new C3(.8, .83, .9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  const b = trackPoint(31, T.FAR * (HW + 5.2));
  board.position.set(b.x, ROAD_Y + .04, b.z); board.rotation.order = 'YXZ'; board.rotation.set(-Math.PI / 2, T.AZ, 0); world.add(board);
  drawBoard(true);
}
function drawBoard(force) {
  const pr = player.prog, cur = state === 'race' ? raceTime - pr.lapStart : 0;
  const me = progT(pr), them = progT(ai.prog);
  const pos = me >= them ? 'P1' : 'P2', key = [pr.lap, pos, pr.last, pr.best, Math.floor(cur * 10), state].join('|');
  if (!force && key === boardKey) return; boardKey = key;
  const g = boardG; g.clearRect(0, 0, 1024, 400);
  g.strokeStyle = 'rgba(230,238,250,.45)'; g.lineWidth = 4; g.strokeRect(10, 10, 1004, 380);
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#eef3fb'; g.font = '900 118px PGDisplay, sans-serif';
  g.fillText(state === 'race' ? `LAP ${pr.lap + 1}` : 'READY', 44, 112);
  g.textAlign = 'right'; g.fillText(state === 'race' ? pos : '', 980, 112);
  g.font = '700 52px PGDisplay, sans-serif'; g.textAlign = 'left';
  [['TIME', fmt(cur)], ['LAST', fmt(pr.last)], ['BEST', fmt(pr.best)]].forEach(([k, v], i) => { const y = 228 + i * 58; g.fillStyle = '#8f8d9e'; g.fillText(k, 44, y); g.fillStyle = '#eceaf6'; g.textAlign = 'right'; g.fillText(v, 980, y); g.textAlign = 'left'; });
  board.material.map.needsUpdate = true;
}
let cineTimers = [];
function cine(parts) {
  const el = $('#cine'); cineTimers.forEach(clearTimeout); cineTimers = [];
  el.className = ''; el.innerHTML = '';
  let n = 0;
  for (const [txt, cls] of parts) {
    const part = document.createElement('span'); if (cls) part.className = cls;
    txt.split(/( )/).forEach(tok => {
      if (tok === ' ') { part.appendChild(document.createTextNode(' ')); return; } if (!tok) return;
      const w = document.createElement('span'); w.className = 'w';
      for (const ch of tok) { const c = document.createElement('span'); c.className = 'ch'; c.textContent = ch; c.style.animationDelay = (n++ * 42) + 'ms'; w.appendChild(c); }
      part.appendChild(w);
    });
    el.appendChild(part);
  }
  const ln = document.createElement('i'); ln.className = 'ln'; el.appendChild(ln);
  void el.offsetWidth; el.classList.add('on');
  cineTimers.push(setTimeout(() => el.classList.add('out'), 4400), setTimeout(() => { el.innerHTML = ''; el.className = ''; }, 6200));
}
function flash(v = .9, dur = 600) { const f = $('#flash'); f.style.transition = 'none'; f.style.opacity = v; requestAnimationFrame(() => { f.style.transition = `opacity ${dur}ms ease`; f.style.opacity = 0; }); }
// ---------------- input ----------------
const keys = {};
const DRIVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Space'];
const down = c => !!keys[c];
const joy = { id: null, x0: 0, y0: 0, dx: 0, dy: 0, R: 62 }, boostTouches = new Set();
let lastTap = 0;
function inp() {
  const I = {
    thr: down('KeyW') || down('ArrowUp') ? 1 : 0, brk: down('KeyS') || down('ArrowDown') ? 1 : 0,
    steer: (down('KeyA') || down('ArrowLeft') ? 1 : 0) - (down('KeyD') || down('ArrowRight') ? 1 : 0),
    boost: down('ShiftLeft') || down('ShiftRight'), hb: down('Space')
  };
  if (joy.id !== null) {
    const jx = joy.dx / joy.R, jy = -joy.dy / joy.R, m = Math.hypot(jx, jy);
    if (player.phys === 'space') { I.steer = clamp(-jx * 1.3, -1, 1); I.thr = jy > .3 ? 1 : 0; I.brk = jy < -.3 ? 1 : 0; }
    else if (m > .22) {
      // screen-relative: push the stick where you want to go
      const az = T.AZ + cam.drag, wx = Math.cos(az) * jx - Math.sin(az) * jy, wz = -Math.sin(az) * jx - Math.cos(az) * jy;
      const d = wrapA(Math.atan2(wx, wz) - player.h);
      if (Math.abs(d) > 2.35 && Math.abs(player.vf || 0) < 14) { I.steer = clamp(-wrapA(d + Math.PI) * 2.4, -1, 1); I.brk = 1; I.thr = 0; }
      else { I.steer = clamp(d * 2.4, -1, 1); I.thr = 1; }
    }
  }
  if (boostTouches.size) I.boost = true;
  return I;
}
addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true; sfx.init();
  if (MAPV.open && e.code !== 'KeyM' && e.code !== 'Escape') return;
  if ((state === 'intro' || state === 'ready') && DRIVE.includes(e.code)) startRace();
  else if (e.code === 'KeyM') { MAPV.open ? closeMap() : openMap(); }
  else if (e.code === 'Escape') closeMap();
  else if (e.code === 'KeyK') sfx.mute(!sfx.muted);
  else if (e.code === 'KeyE' && pad && pad.inside) startMatch();
  else if (e.code === 'KeyR' && state === 'race') { if (player.phys === 'space') returnToTrack(); else if (player.phys !== 'launch') respawn(); }
  else if (e.code === 'KeyC') cam.chase = !cam.chase;
  else if (e.code === 'KeyH') { sfx.honk(); honkT = .4; }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let hovered = null, dragging = false, lastX = 0;
const joyEl = document.createElement('div'), knobEl = document.createElement('div');
joyEl.style.cssText = 'position:fixed;width:124px;height:124px;margin:-62px 0 0 -62px;border-radius:50%;border:1px solid rgba(255,255,255,.22);background:radial-gradient(circle,rgba(76,201,255,.08),rgba(0,0,0,0) 70%);pointer-events:none;z-index:8;display:none';
knobEl.style.cssText = 'position:fixed;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(76,201,255,.35);box-shadow:0 0 18px rgba(76,201,255,.7);pointer-events:none;z-index:8;display:none';
document.body.append(joyEl, knobEl);
function pickLetter(x, y) {
  mouse.set(x / innerWidth * 2 - 1, -y / innerHeight * 2 + 1); ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects(letters.map(l => l.mesh), false)[0]; return hit ? letters.find(l => l.mesh === hit.object) : null;
}
function poke(L) { if (!L || L.state !== 'home') return false; L.state = 'fly'; L.vel.set((rand() - .5) * 4, 11, (rand() - .5) * 4); L.av.set((rand() - .5) * 8, (rand() - .5) * 6, (rand() - .5) * 8); burst(L.pos.x, L.pos.y, L.pos.z, new C3(.8, .88, 1), 20, 6); { const a = sndAt(L.pos.x, L.pos.y, L.pos.z); sfx.brick(.7, a.pan); } return true; }
canvas.addEventListener('pointerdown', e => {
  sfx.init(); try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
  if (e.pointerType === 'touch') {
    e.preventDefault();
    if (poke(pickLetter(e.clientX, e.clientY))) return;
    if (state === 'intro' || state === 'ready') startRace();
    const now = performance.now();
    if (now - lastTap < 320 && state === 'race') { if (player.phys === 'space') returnToTrack(); else if (player.phys !== 'launch') respawn(); lastTap = 0; } else lastTap = now;
    if (joy.id === null) {
      joy.id = e.pointerId; joy.x0 = e.clientX; joy.y0 = e.clientY; joy.dx = joy.dy = 0;
      joyEl.style.left = knobEl.style.left = e.clientX + 'px'; joyEl.style.top = knobEl.style.top = e.clientY + 'px'; joyEl.style.display = knobEl.style.display = 'block';
    } else boostTouches.add(e.pointerId);
    return;
  }
  dragging = true; lastX = e.clientX; poke(hovered);
});
const endTouch = e => {
  if (e.pointerId === joy.id) { joy.id = null; joy.dx = joy.dy = 0; joyEl.style.display = knobEl.style.display = 'none'; }
  boostTouches.delete(e.pointerId); if (e.pointerType !== 'touch') dragging = false;
};
canvas.addEventListener('pointerup', endTouch); canvas.addEventListener('pointercancel', endTouch);
canvas.addEventListener('pointermove', e => {
  if (e.pointerId === joy.id) {
    let dx = e.clientX - joy.x0, dy = e.clientY - joy.y0; const m = Math.hypot(dx, dy);
    if (m > joy.R) { dx *= joy.R / m; dy *= joy.R / m; }
    joy.dx = dx; joy.dy = dy; knobEl.style.left = (joy.x0 + dx) + 'px'; knobEl.style.top = (joy.y0 + dy) + 'px'; return;
  }
  if (e.pointerType === 'touch') return;
  if (dragging) { cam.drag -= (e.clientX - lastX) * .005; lastX = e.clientX; }
  hovered = pickLetter(e.clientX, e.clientY); canvas.style.cursor = hovered ? 'pointer' : dragging ? 'grabbing' : 'grab';
});
canvas.addEventListener('wheel', e => { cam.zoom = clamp(cam.zoom * (1 + Math.sign(e.deltaY) * .08), .55, 1.8); e.preventDefault(); }, { passive: false });

// ---------------- game state ----------------
let state = 'loading', paused = false, introT = 0, simTime = 0, raceTime = 0, countT = 0, boost = 100, shake = 0, glitch = 0, honkT = 0;
let boatCineT = 0, lastCine = -99, everWater = false, hintFlags = {}, wrongT = 0;
const cam = { drag: 0, zoom: 1, dist: 36, target: new V3(), look: new V3(), introA: .6, blend: 0, chase: false, mode: 'intro', fov: 38, launchAnchor: new V3() };

const GRID_S = -9; // car centres sit 9 m behind the start / finish line
function placeGrid() {
  const S0 = T.L + GRID_S, ps = trackPoint(S0, T.FAR * 3.6), as = trackPoint(S0, -T.FAR * 3.6);
  player.pos.set(ps.x, ROAD_Y, ps.z); player.h = ps.h; player.vel.set(0, 0, 0); player.yawRate = 0;
  ai.pos.set(as.x, ROAD_Y, as.z); ai.h = as.h; ai.s = S0; ai.br = null; ai.v = 0; ai.latOff = -T.FAR * 3.6 - T.LINE[as.i]; ai.latVel = 0; ai.rb = 1;
  for (const v of [player, ai]) { v.prog = { lap: 0, nextCp: 0, f: S0 / T.L, backed: false, lapStart: 0, last: null, best: null }; v.rig.position.copy(v.pos); v.rig.rotation.set(0, v.h, 0); }
}
function startRace() {
  if (state !== 'intro' && state !== 'ready') return; sfx.init();
  state = 'countdown'; countT = 0; canvas.focus();
}

function respawn() {
  const P = player; let q = nearest(P.pos.x, P.pos.z), p = trackPoint(q.s, clamp(q.lat, -(HW - 3), HW - 3)), fs = q.s;
  for (const B of BRANCHES) { const bq = pathNearest(B.P, P.pos.x, P.pos.z, q.d); if (bq && bq.d < q.d) { q = bq; p = pathPoint(B.P, bq.s, clamp(bq.lat, -(HW - 3), HW - 3)); fs = branchS(B, bq.s); } }
  P.trans && finishTrans(P);
  for (const k in P.models) P.models[k].group.visible = k === 'car';
  P.mode = P.phys = 'car'; P.pos.set(p.x, ROAD_Y + p.y, p.z); P.h = p.h; P.vel.set(0, 0, 0); P.pitch = P.roll = 0; P.yawRate = 0; P.lift = null; P.fall = null; P.air = false; P.vy = 0;
  P.resetTrails(); P.prog.f = fs / T.L; burst(p.x, ROAD_Y + 1, p.z, P.color, 40, 8); glitch = .6; sfx.whoosh();
}

// ---- transformations ----
const tmpN = new V3(), tmpP = new V3(), tmpA = new V3(), tmpB = new V3();
function beginTrans(P, from, to, dur) {
  if (P.trans) { const back = P.trans.from === to && P.trans.to === from, tt = P.trans.t; finishTrans(P); if (back && tt < .5) { P.models[to].group.visible = true; P.models[from].group.visible = false; P.mode = to; return; } }
  P.trans = { from, to, t: 0, dur };
  const B = P.models[to]; B.group.visible = true; for (const [, ls] of B.ghosts) ls.visible = true;
  P.scan.visible = true; glitch = .75; shake = Math.min(1, shake + .5); sfx.whoosh();
}
function finishTrans(P) {
  const tr = P.trans; if (!tr) return; const A = P.models[tr.from], B = P.models[tr.to];
  A.group.visible = false; A.M.plane.set(UP, 1e5); B.M.plane.set(UP, 1e5); B.M.ghostPlane.set(UP, 1e5); B.M.ghost.opacity = 0;
  for (const [, ls] of B.ghosts) ls.visible = false;
  if (P.models.car) for (const w of P.models.car.wheels) { w.fold.rotation.z = 0; w.fold.scale.setScalar(1); }
  P.scan.visible = false; P.mode = tr.to; P.trans = null;
}
function stepTrans(P, dt) {
  const tr = P.trans; tr.t += dt / tr.dur; const t = clamp(tr.t, 0, 1), e = ease(t);
  const A = P.models[tr.from], B = P.models[tr.to];
  const zF = Math.max(A.zMax, B.zMax) + .3, zR = Math.min(A.zMin, B.zMin) - .3, c = lerp(zF, zR, e);
  P.rig.updateMatrixWorld(true);
  tmpN.set(0, 0, 1).transformDirection(P.rig.matrixWorld); tmpP.set(0, 0, c).applyMatrix4(P.rig.matrixWorld);
  B.M.plane.setFromNormalAndCoplanarPoint(tmpN, tmpP);
  A.M.plane.setFromNormalAndCoplanarPoint(tmpA.copy(tmpN).negate(), tmpP);
  B.M.ghostPlane.copy(A.M.plane); B.M.ghost.opacity = Math.sin(Math.PI * t) * .9;
  const w = Math.max(A.w, B.w) * 1.25, h = Math.max(A.h, B.h) * 1.35, pulse = 1 + .08 * Math.sin(simTime * 40);
  P.scan.position.set(0, (A.yMid + B.yMid) / 2, c); P.scan.scale.set(w * pulse, h * pulse, 1); P.scan.material.opacity = Math.sin(Math.PI * t);
  for (let i = 0; i < 5; i++) { tmpB.set((rand() - .5) * w, (A.yMid + B.yMid) / 2 + (rand() - .5) * h, c).applyMatrix4(P.rig.matrixWorld); FXP.emit(tmpB.x, tmpB.y, tmpB.z, (rand() - .5) * 3 + P.vel.x * .6, rand() * 3 + P.vel.y * .6, (rand() - .5) * 3 + P.vel.z * .6, P.color.clone().multiplyScalar(3), .22, .45, 2, 2); }
  const car = P.models.car;
  if (car && (tr.from === 'car' || tr.to === 'car')) {
    const f = tr.from === 'car' ? clamp(t * 2.2, 0, 1) : 1 - clamp((t - .35) / .5, 0, 1), fe = ease(f);
    for (const wh of car.wheels) { wh.fold.rotation.z = -wh.side * fe * Math.PI / 2; wh.fold.scale.setScalar(1 - .45 * fe); }
  }
  if (tr.t >= 1) finishTrans(P);
}
function startToBoat(P, L) {
  P.phys = 'boat'; P.inWater = 0; everWater = true; P.lift = null; P.boatSndAt = Infinity;
  const kick = 5 * clamp(1 - Math.hypot(P.vel.x, P.vel.z) / 18, 0, 1); P.vel.x += L.nx * kick; P.vel.z += L.nz * kick;
  P.fall = { t: 0, y0: P.pos.y, splashed: false, dur: Math.max(.42, Math.sqrt(2 * Math.max(0, P.pos.y - .6) / 22) + .2) };
  beginTrans(P, 'car', 'boat', 1.15);
  if (simTime - lastCine > 14) { lastCine = simTime; clearTimeout(boatCineT); boatCineT = setTimeout(() => cine([['But with a bit of creativity....', '']]), 320); }
  if (!hintFlags.boat) { hintFlags.boat = true; setTimeout(() => { if (player.phys === 'boat') floatText('THE EDGE IS CALLING', 'or touch the track to drive again', '#5ef2ff', player, 4); }, 4300); }
}
function startToCar(P, L) {
  P.phys = 'car'; P.fall = null;
  P.lift = { t: 0, y0: P.pos.y };
  beginTrans(P, 'boat', 'car', .9);
  burst(P.pos.x, .4, P.pos.z, new C3(.5, .85, 1), 40, 9);
}
function startLaunch(P) {
  P.phys = 'launch'; P.preLaunch = P.pos.clone();
  P.launch = { t: 0, hT: Math.atan2(P.pos.x, P.pos.z), v0: Math.max(28, Math.hypot(P.vel.x, P.vel.z)), done: false, broke: true, tb: 0 };
  cam.mode = 'launch'; cam.launchAnchor.copy(camera.position); cam.look.copy(P.pos);
  beginTrans(P, 'boat', 'jet', .85);
  breakWall(P);
  for (const f of P.models.jet.flames) f.visible = true;
}
function enterSpace() {
  const P = player; state = 'race'; world.visible = false; spaceG.visible = true; scene.fog.density = 0; sky.material.uniforms.uSpace.value = 1;
  P.phys = 'space'; P.spd = 120;
  const fx = Math.sin(P.h), fz = Math.cos(P.h);
  planet.position.set(P.pos.x + fx * 2300 + fz * 900, P.pos.y + 150, P.pos.z + fz * 2300 - fx * 900);
  flash(.85, 900); glitch = 1; cam.mode = 'space';
  setTimeout(() => { if (P.phys === 'space') floatText(TOUCH ? 'DOUBLE TAP' : 'PRESS R', 'to return to the track', '#5ef2ff', player, 5); }, 3200);
}
function returnToTrack() {
  const P = player; if (P.phys !== 'space') return;
  flash(.9, 800); glitch = 1; world.visible = true; spaceG.visible = false; scene.fog.density = FOG_D; sky.material.uniforms.uSpace.value = 0;
  cineTimers.forEach(clearTimeout); $('#cine').innerHTML = ''; $('#cine').className = '';
  for (const f of P.models.jet.flames) f.visible = false;
  wallHitAt = -1; edgeWall.material.uniforms.uHitT.value = -1; SHARDS.t = -1; SHARDS.mesh.count = 0;
  P.pos.copy(P.preLaunch || P.pos); cam.mode = 'follow'; respawn();
  cam.target.copy(P.pos); floatText('WELCOME BACK', 'the race went on without you', '#5ef2ff', P, 3.2);
}

// ---- physics ----
function carPhys(P, I, dt) {
  const boosting = I.boost && boost > 2 && I.thr > 0;
  // heading first, then re-express velocity in the new frame (creates slip)
  let vf = P.vel.x * Math.sin(P.h) + P.vel.z * Math.cos(P.h);
  const sf = clamp(Math.abs(vf) / 7, 0, 1) * (1 - .46 * clamp(Math.abs(vf) / 75, 0, 1));
  P.yawRate = damp(P.yawRate, I.steer * 2.3 * sf * (vf < -.5 ? -1 : 1) * (I.hb ? 1.4 : 1), 10, dt);
  P.h += P.yawRate * dt;
  const fx = Math.sin(P.h), fz = Math.cos(P.h), sx = fz, sz = -fx;
  vf = P.vel.x * fx + P.vel.z * fz; let vs = P.vel.x * sx + P.vel.z * sz;
  const vmax = boosting ? 76 : 58, prevVf = vf;
  if (I.thr) vf += (boosting ? 36 : 24) * (1 - clamp(vf / vmax, 0, 1) ** 2) * dt;
  if (I.brk) { if (vf > .5) vf -= 46 * dt; else vf = Math.max(vf - 22 * dt * (1 - clamp(-vf / 24, 0, 1) ** 2) - .2 * dt, -24); }
  if (!I.thr && !I.brk) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (2.6 + .005 * vf * vf) * dt);
  if (vf > vmax) vf = damp(vf, vmax, 1.4, dt);
  vs *= Math.exp(-(I.hb ? 1.5 : 8.5) * dt);
  if (I.hb) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 5 * dt);
  P.vel.set(fx * vf + sx * vs, 0, fz * vf + sz * vs);
  P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; P.vf = vf;
  if (P.lift) {
    // landing from the water: keep all momentum, glide sideways onto the road, small hop
    const L = P.lift; L.t += dt / .42; const t = clamp(L.t, 0, 1);
    const pl = probeLand(P.pos.x, P.pos.z), k = 1 - Math.exp(-9 * dt), out = P.vel.x * pl.nx + P.vel.z * pl.nz;
    if (pl.d > -1 && out < 4) { const push = (pl.d + 1) * k; P.pos.x -= pl.nx * push; P.pos.z -= pl.nz * push; }
    collideStatic(P);
    P.pos.y = lerp(L.y0, ROAD_Y + pl.h, easeOut(t)) + Math.sin(Math.PI * t) * .7;
    if (t >= 1) { P.lift = null; P.pos.y = ROAD_Y + pl.h; burst(P.pos.x, ROAD_Y + .3, P.pos.z, P.color, 24, 6); shake = Math.min(1, shake + .25); }
    P.pitch = damp(P.pitch, 0, 6, dt); P.roll = damp(P.roll, 0, 6, dt); P.q = pl.q; P.onTrack = pl.kind === 'track';
    return;
  }
  if (boosting) { boost = Math.max(0, boost - 28 * dt); if (rand() < .9) for (const s of [-1, 1]) { tmpB.set(s * .16, .36, -2.5).applyMatrix4(P.rig.matrixWorld); FXP.emit(tmpB.x, tmpB.y, tmpB.z, -fx * 8 + (rand() - .5) * 2, rand(), -fz * 8 + (rand() - .5) * 2, P.color.clone().multiplyScalar(3), .35, .3, 3); } }
  // drift sparks
  if (Math.abs(vs) > 6) for (const s of [-1, 1]) { tmpB.set(s * .85, .1, -1.45).applyMatrix4(P.rig.matrixWorld); FXP.emit(tmpB.x, tmpB.y, tmpB.z, (rand() - .5) * 3, rand() * 2, (rand() - .5) * 3, new C3(1.4, 1.3, 1.5), .5, .5, 2); }
  // suspension
  const B = P.bs; B.rv += ((clamp(P.yawRate * vf * .0032, -.08, .08)) - B.r) * 140 * dt - B.rv * 11 * dt; B.r += B.rv * dt;
  B.pv += (clamp(-(vf - prevVf) / dt * .0028, -.05, .05) - B.p) * 120 * dt - B.pv * 10 * dt; B.p += B.pv * dt;
  P.roll = damp(P.roll, 0, 6, dt);
  // the sunken road: trench and tunnel walls keep the car inside
  { const tq = P.pos.y < ROAD_Y - 1 && TP ? pathNearest(TP, P.pos.x, P.pos.z, 40) : null, th = tq ? hAtPath(TP, tq.s) : 0, lim = HW - 1.15, al = tq ? Math.abs(tq.lat) : 0, cx = P.pos.x - CAVE.x, cz = P.pos.z - CAVE.z, dc = Math.hypot(cx, cz) || 1;
    let nx = 0, nz = 0, pen = 0;
    if (tq && th < -1.2 && P.pos.y < ROAD_Y + th + 1.3) {
      if (dc < CAVE.r - .3) { if (dc > CAVE.r - 1.3 && al > lim) { nx = -cx / dc; nz = -cz / dc; pen = dc - (CAVE.r - 1.3); } }
      else if (al > lim && al < HW + 2) { const sd = Math.sign(tq.lat); nx = -TP.NX[tq.i] * sd; nz = -TP.NZ[tq.i] * sd; pen = al - lim; }
    }
    if (pen > 0) {
      const vn = P.vel.x * nx + P.vel.z * nz; P.pos.x += nx * pen; P.pos.z += nz * pen;
      if (vn < 0) { P.vel.x -= nx * vn * 1.3; P.vel.z -= nz * vn * 1.3; if (vn < -2.5 && simTime - (P.hitSnd || -9) > .12) { P.hitSnd = simTime; const a = sndAt(P.pos.x, P.pos.y, P.pos.z); vn < -6 ? sfx.crash(-vn / 26, a.pan) : sfx.scrape(-vn / 8, a.pan); } }
    } }
  // leaving the road?
  collideStatic(P);
  const L = probeLand(P.pos.x, P.pos.z, Infinity, P.pos.y); P.q = L.q; P.onTrack = Math.abs(L.q.lat) < HW + .5 && Math.abs(hAtTrack(L.q.s) - L.h) < 1;
  P.onBranch = L.kind === 'road' && L.road && L.road.branch && L.d < .3 ? L.road.br : null; if (P.onBranch) P.brS = L.bi * L.road.DS;
  if (L.d > .15) {
    if (P.noWater) { const k = L.d + .25, vn = P.vel.x * L.nx + P.vel.z * L.nz; P.pos.x -= L.nx * k; P.pos.z -= L.nz * k; if (vn > 0) { P.vel.x -= L.nx * vn * 1.4; P.vel.z -= L.nz * vn * 1.4; } return; }
    P.pitch = damp(P.pitch, 0, 6, dt); P.air = false; P.vy = 0; return startToBoat(P, L);
  }
  // follow the surface (ramps, bridges, trench); drop off ledges with gravity
  const py = P.pos.y, gy = ROAD_Y + L.h;
  if (P.air || gy < py - 1) {
    if (!P.air) { P.air = true; P.vy = 0; }
    P.vy -= 30 * dt; P.pos.y = py + P.vy * dt;
    if (P.pos.y <= gy) { P.pos.y = gy; P.air = false; if (P.vy < -7) { shake = Math.min(1, shake + .3); burst(P.pos.x, P.pos.y + .2, P.pos.z, P.color, 20, 6); const a = sndAt(P.pos.x, P.pos.y, P.pos.z); sfx.crash(-P.vy / 30, a.pan); } P.vy = 0; }
    P.pitch = damp(P.pitch, -.12, 3, dt); return;
  }
  P.pos.y = gy > py + .35 ? damp(py, gy, 16, dt) : gy;
  const slope = Math.abs(vf) > 2 && dt > 0 ? Math.atan(clamp((P.pos.y - py) / (vf * dt), -.6, .6)) : 0;
  P.slope = damp(P.slope || 0, slope, 12, dt);
  P.pitch = damp(P.pitch, P.slope, 10, dt);
}
function boatPhys(P, I, dt) {
  const boosting = I.boost && boost > 2 && I.thr > 0;
  let vf = P.vel.x * Math.sin(P.h) + P.vel.z * Math.cos(P.h);
  const sf = clamp(Math.abs(vf) / 5, 0, 1);
  P.yawRate = damp(P.yawRate, I.steer * 1.75 * sf * (vf < -.5 ? -1 : 1) * (I.hb ? 1.4 : 1), 5, dt);
  P.h += P.yawRate * dt;
  const fx = Math.sin(P.h), fz = Math.cos(P.h), sx = fz, sz = -fx;
  vf = P.vel.x * fx + P.vel.z * fz; let vs = P.vel.x * sx + P.vel.z * sz;
  const vmax = boosting ? 64 : 50;
  if (I.thr) vf += (boosting ? 30 : 20) * (1 - clamp(vf / vmax, 0, 1) ** 2) * dt;
  if (I.brk) { if (vf > .5) vf -= 22 * dt; else vf = Math.max(vf - 12 * dt, -14); }
  if (!I.thr && !I.brk) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (1.8 + .004 * vf * vf) * dt);
  if (vf > vmax) vf = damp(vf, vmax, 1.2, dt);
  vs *= Math.exp(-(I.hb ? .8 : 2.6) * dt);
  P.vel.set(fx * vf + sx * vs, 0, fz * vf + sz * vs);
  P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; P.vf = vf;
  if (boosting) boost = Math.max(0, boost - 28 * dt);
  const t = simTime;
  if (P.fall) {
    P.fall.t += dt / P.fall.dur; const f = clamp(P.fall.t, 0, 1);
    P.pos.y = lerp(P.fall.y0, .05, f * f) + Math.sin(Math.PI * f) * .9;
    if (f > .85 && !P.fall.splashed) { P.fall.splashed = true; splash(P.pos.x, P.pos.z, P.fall.y0 > 3 ? 1.6 : 1); P.boatSndAt = simTime; if (P.fall.y0 > 3) shake = Math.min(1, shake + .4); }
    if (f >= 1) P.fall = null;
  } else P.pos.y = damp(P.pos.y, .05 + Math.sin(t * 2.1) * .07 + Math.sin(t * 1.3) * .04, 6, dt);
  P.pitch = damp(P.pitch, clamp(vf * .0026, 0, .13) + Math.sin(t * 1.7) * .02, 4, dt);
  P.roll = damp(P.roll, -P.yawRate * .14 + Math.sin(t * 1.9) * .03, 4, dt);
  // spray + wake
  const sp = Math.abs(vf);
  if (sp > 8 && rand() < .8) for (const s of [-1, 1]) { tmpB.set(s * 1.1, .2, 1.6).applyMatrix4(P.rig.matrixWorld); FXP.emit(tmpB.x, .2, tmpB.z, s * fz * 4 + (rand() - .5) * 2, 2 + rand() * 3, -s * fx * 4 + (rand() - .5) * 2, new C3(.35, .55, .7), .32, .55, 1.5, 9); }
  collideStatic(P, WCOL);
  P.inWater += dt; const L = probeLand(P.pos.x, P.pos.z, 1.6); P.q = L.q;
  const approach = -(P.vel.x * L.nx + P.vel.z * L.nz);
  if (P.inWater > .1 && L.d < 1.4 && (approach > 1 || L.d < -.2)) return startToCar(P, L);
  if (!P.trans && Math.hypot(P.pos.x, P.pos.z) > R_EDGE - 3) return startLaunch(P);
}
function launchPhys(P, dt) {
  const L = P.launch; L.t += dt; const t = L.t;
  P.h += wrapA(L.hT - P.h) * (1 - Math.exp(-2.4 * dt));
  // no slowdown: punch through the wall at full speed while transforming, then climb away
  const sp = Math.min(L.v0 + t * (24 + t * 48), 300);
  P.pitch = .62 * easeOut(clamp((t - .45) / 1.3, 0, 1));
  P.roll = Math.sin(t * 2.2) * .05;
  const fx = Math.sin(P.h), fz = Math.cos(P.h), cp = Math.cos(P.pitch);
  P.vel.set(fx * cp * sp, Math.sin(P.pitch) * sp, fz * cp * sp);
  P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
  P.pos.y = Math.max(P.pos.y + P.vel.y * dt, lerp(.1, 3.2, easeOut(clamp(t / .8, 0, 1))));
  if (t < .7 && rand() < .6) for (let i = 0; i < 4; i++) { const a = rand() * Math.PI * 2, s = 2 + rand() * 4; FXP.emit(P.pos.x + Math.cos(a) * 2, .2, P.pos.z + Math.sin(a) * 2, Math.cos(a) * s, 3 + rand() * 5, Math.sin(a) * s, new C3(.3, .5, .65), .28, .7, 1, 14); }
  flameMat.uniforms.uPow.value = clamp((t - .35) * 1.8, 0, 1.4);
  const tb = L.broke ? t - L.tb : 0, u = smooth(.9, 3.6, tb); sky.material.uniforms.uSpace.value = u; scene.fog.density = FOG_D * (1 - u * .85);
  if (L.broke && tb > 4.3 && !L.done) { L.done = true; enterSpace(); }
}
function spacePhys(P, I, dt) {
  P.spd = damp(P.spd, I.boost ? 200 : 115, 1.2, dt);
  P.h += I.steer * .85 * dt;
  P.pitch = damp(P.pitch, ((I.thr ? 1 : 0) - (I.brk ? 1 : 0)) * .5, 2, dt);
  P.roll = damp(P.roll, -I.steer * .75, 3, dt);
  const cp = Math.cos(P.pitch);
  P.vel.set(Math.sin(P.h) * cp * P.spd, Math.sin(P.pitch) * P.spd, Math.cos(P.h) * cp * P.spd);
  P.pos.addScaledVector(P.vel, dt);
  flameMat.uniforms.uPow.value = damp(flameMat.uniforms.uPow.value, I.boost ? 1.6 : .9, 4, dt);
  // dust wrap around the jet
  for (let i = 0; i < dustPos.length; i += 3) for (let k = 0; k < 3; k++) { const c = [P.pos.x, P.pos.y, P.pos.z][k], d = dustPos[i + k] - c; if (d > 200) dustPos[i + k] -= 400; else if (d < -200) dustPos[i + k] += 400; }
  dust.geometry.attributes.position.needsUpdate = true;
}
function splash(x, z, k) {
  for (let i = 0; i < 46 * k; i++) { const a = rand() * Math.PI * 2, s = 3 + rand() * 8; FXP.emit(x + Math.cos(a), .2, z + Math.sin(a), Math.cos(a) * s, 5 + rand() * 9 * k, Math.sin(a) * s, new C3(.55, .85, 1.1), .5 + rand() * .4, .8 + rand() * .5, 1, 18); }
  if (k >= 1) { sfx.splash(); shake = Math.min(1, shake + .4); }
}

// ---- AI ----
function aiS(A) { return A.br ? branchS(A.br, A.bd) : A.s; }
function aiStep(A, dt) {
  const B = A.br, PP = B ? B.P : null, i = B ? clamp(Math.floor(A.bd / PP.DS), 0, PP.N - 1) : Math.floor(A.s / T.DS) % T.N;
  const gap = (progT(A.prog) - progT(player.prog)) * T.L;
  const rb = gap > 40 ? clamp(1 - (gap - 40) / 700, .86, 1) : gap < -40 ? clamp(1 + (-gap - 40) / 600, 1, 1.07) : 1;
  A.rb = damp(A.rb, rb, .8, dt);
  const target = (B ? PP.VP[i] : T.VP[i]) * .975 * A.rb, acc = target > A.v ? 12 : 26;
  A.v += clamp(target - A.v, -acc * dt, acc * dt);
  A.latVel = damp(A.latVel, 0, 3, dt); A.latOff += A.latVel * dt; A.latOff = damp(A.latOff, 0, .35, dt);
  const lim = HW - 1.3; let p;
  if (B) {
    A.bd += A.v * dt;
    if (A.bd >= PP.len) { A.s = (B.sB + A.bd - PP.len) % T.L; A.br = null; const k = Math.floor(A.s / T.DS) % T.N; p = trackPoint(A.s, clamp(T.LINE[k] + A.latOff, -lim, lim)); }
    else p = pathPoint(PP, A.bd, clamp(PP.LINE[i] + A.latOff, -lim, lim));
  } else {
    const prev = A.s; A.s = (A.s + A.v * dt) % T.L;
    for (const Bn of BRANCHES) { const a = ((prev - Bn.sA) % T.L + T.L) % T.L, b = ((A.s - Bn.sA) % T.L + T.L) % T.L; if (a > T.L / 2 && b < T.L / 2) { if (rand() < Bn.ai) { A.br = Bn; A.bd = b; } break; } }
    p = A.br ? pathPoint(A.br.P, A.bd, clamp(A.latOff, -lim, lim)) : trackPoint(A.s, clamp(T.LINE[i] + A.latOff, -lim, lim));
  }
  const dx = p.x - A.pos.x, dz = p.z - A.pos.z;
  if (dt > 0) A.vel.set(dx / dt, 0, dz / dt);
  const nh = Math.hypot(dx, dz) > 1e-4 ? Math.atan2(dx, dz) : A.h, dh = wrapA(nh - A.h);
  A.yawRate = dt > 0 ? dh / dt : 0; A.h += dh; A.vf = A.v;
  A.pos.set(p.x, ROAD_Y + p.y, p.z);
  const sl = A.br ? (hAtPath(A.br.P, A.bd + 2.5) - hAtPath(A.br.P, A.bd - 2.5)) / 5 : (hAtTrack(A.s + 2.5) - hAtTrack(A.s - 2.5)) / 5;
  A.pitch = damp(A.pitch, Math.atan(sl), 12, dt);
  const S = A.bs; S.rv += (clamp(A.yawRate * A.v * .0032, -.08, .08) - S.r) * 140 * dt - S.rv * 11 * dt; S.r += S.rv * dt;
}
function carCollide() {
  if (player.phys !== 'car' || player.lift) return;
  const P = player, A = ai, R = 1.15;
  for (const a of [-1.25, 1.25]) for (const b of [-1.25, 1.25]) {
    const px = P.pos.x + Math.sin(P.h) * a, pz = P.pos.z + Math.cos(P.h) * a, ax = A.pos.x + Math.sin(A.h) * b, az = A.pos.z + Math.cos(A.h) * b;
    const dx = px - ax, dz = pz - az, d = Math.hypot(dx, dz);
    if (d < R * 2 && d > 1e-3) {
      const nx = dx / d, nz = dz / d, push = R * 2 - d;
      P.pos.x += nx * push * .8; P.pos.z += nz * push * .8;
      const vr = (P.vel.x - A.vel.x) * nx + (P.vel.z - A.vel.z) * nz;
      if (vr < 0) { P.vel.x -= nx * vr * 1.25; P.vel.z -= nz * vr * 1.25; A.v *= .985; if (simTime - (P.carSnd || -9) > .15 && vr < -1.2) { P.carSnd = simTime; const a = sndAt((px + ax) / 2, 1, (pz + az) / 2); vr < -4 ? sfx.crash(-vr / 24, a.pan) : sfx.scrape(.5 + -vr / 6, a.pan); } if (vr < -4) { shake = Math.min(1, shake + .25); burst((px + ax) / 2, ROAD_Y + .6, (pz + az) / 2, new C3(1.4, 1.2, 1), 16, 7); } }
      const NP = A.br ? A.br.P : T, ai_i = A.br ? clamp(Math.floor(A.bd / NP.DS), 0, NP.N - 1) : Math.floor(A.s / T.DS) % T.N; A.latVel -= (nx * NP.NX[ai_i] + nz * NP.NZ[ai_i]) * push * 4;
    }
  }
}

// ---- race progress ----
const CPS = [.25, .5, .75];
const progT = pr => pr.lap + pr.f + (pr.nextCp === 0 && pr.f > .9 ? -1 : 0);
function progress(V, s) {
  const pr = V.prog, f = s / T.L, prev = pr.f;
  if (pr.nextCp < 3) { if (prev < CPS[pr.nextCp] && f >= CPS[pr.nextCp] && f - prev < .1) pr.nextCp++; }
  if (prev > .9 && f < .1) {
    if (pr.backed) pr.backed = false;
    else if (pr.nextCp === 3) {
      pr.lap++; pr.nextCp = 0; const lt = raceTime - pr.lapStart; pr.lapStart = raceTime; pr.last = lt;
      const nb = pr.best == null || lt < pr.best; if (nb) pr.best = lt;
      if (V === player) { sfx.chime(); floatText(`LAP ${pr.lap + 1}`, `${fmt(lt)}${nb && pr.lap > 1 ? '  ·  NEW BEST' : ''}`); }
    }
  } else if (prev < .1 && f > .9) pr.backed = true;
  pr.f = f;
}

// ---------------- main update ----------------
function update(dt) {
  if (paused) { if (MAPV.open) drawMapDyn(); sfx.set('none', 0, 0, dt); return; }
  simTime += dt;
  const I = (state === 'race') ? inp() : { thr: 0, brk: 0, steer: 0, boost: false, hb: false };
  if (MATCH.lock) { I.thr = I.brk = I.steer = 0; I.boost = I.hb = false; }
  if (state === 'countdown') {
    countT += dt;
    const lit = Math.min(5, Math.floor(countT / .62));
    startLights.forEach((m, i) => m.color.copy(i < lit ? hdr('#ff1e3c', 4) : new C3('#1a1d24')));
    if (lit !== (update._lit || 0)) { update._lit = lit; if (lit > 0) sfx.tone(440, .16, 'square', .08); }
    if (countT > 3.6) {
      state = 'race'; raceTime = 0; update._lit = 0; sfx.tone(880, .4, 'square', .1); floatText('GO', null, '#38ff8a', player, 1.4);
      // opening line of the story (race → creativity → break bounds), a moment after the launch
      if (!update._opened) { update._opened = true; setTimeout(() => { if (state === 'race' && player.phys === 'car') cine([['Life can feel like a race', '']]); }, 1900); }
      startLights.forEach(m => m.color.copy(hdr('#38ff8a', 3)));
      setTimeout(() => startLights.forEach(m => m.color.set('#1a1d24')), 1200);
    }
  }
  if (state === 'race') raceTime += dt;
  const P = player;
  // player physics
  if (state === 'race') {
    if (P.phys === 'car') carPhys(P, I, dt); else if (P.phys === 'boat') boatPhys(P, I, dt); else if (P.phys === 'launch') launchPhys(P, dt); else if (P.phys === 'space') spacePhys(P, I, dt);
    if (!(I.boost && I.thr) || P.phys === 'space') boost = Math.min(100, boost + 13 * dt);
    if (P.phys === 'car' && !P.lift && P.onBranch) progress(P, branchS(P.onBranch, P.brS)); else if (P.phys === 'car' && !P.lift && P.onTrack) progress(P, P.q.s);
  }
  P.rig.position.copy(P.pos); P.rig.rotation.set(-P.pitch, P.h, P.roll);
  if (P.trans) stepTrans(P, dt);
  // AI
  if (state === 'race') { aiStep(ai, dt); progress(ai, aiS(ai)); carCollide(); }
  ai.rig.position.copy(ai.pos); ai.rig.rotation.set(0, ai.h, 0);
  // cosmetics: wheels, body, trails
  for (const V of (rival && rival.rig.visible ? [P, ai, rival] : [P, ai])) {
    const car = V.models.car;
    V.spin += (V.vf || 0) * dt / .36; V.steerVis = damp(V.steerVis, V === P ? I.steer : clamp(V.yawRate * .5, -1, 1), 12, dt);
    for (const r of car.rev) r.visible = (V.vf || 0) < -.6 && V.phys === 'car';
    for (const w of car.wheels) { w.spin.rotation.x = V.spin; w.steer.rotation.y = w.front ? V.steerVis * .42 : 0; }
    car.body.rotation.z = V.bs.r; car.body.rotation.x = V.bs.p;
    V.rig.updateMatrixWorld(true);
    const from = V.trans ? V.models[V.trans.from] : V.models[V.mode], to = V.trans ? V.models[V.trans.to] : from, k = V.trans ? ease(clamp(V.trans.t, 0, 1)) : 0;
    const sp = Math.hypot(V.vel.x, V.vel.y, V.vel.z), emitting = sp > 3 && state === 'race';
    V.trails.forEach((tr, i) => { tmpA.lerpVectors(from.emit[i].a, to.emit[i].a, k).applyMatrix4(V.rig.matrixWorld); tmpB.lerpVectors(from.emit[i].b, to.emit[i].b, k).applyMatrix4(V.rig.matrixWorld); tr.update(tmpA, tmpB, simTime, emitting); });
  }
  if (P.wake) { const on = P.phys === 'boat' && !P.fall && Math.abs(P.vf) > 4; [-1, 1].forEach((s, i) => { tmpA.set(s * .7, .06, -2.6).applyMatrix4(P.rig.matrixWorld); tmpB.set(s * 1.15, .06, -2.6).applyMatrix4(P.rig.matrixWorld); tmpA.y = tmpB.y = .06; P.wake[i].update(tmpA, tmpB, simTime, on); }); }
  P.chev.visible = (state === 'race' || state === 'countdown' || state === 'ready') && (P.phys === 'car' || P.phys === 'boat') && !cam.chase;
  P.chev.position.set(P.pos.x, P.pos.y + 3.6 + Math.sin(simTime * 4) * .25, P.pos.z); P.chev.rotation.y += dt * 2;
  P.models.car.pool.visible = honkT > 0; P.models.car.pool.material.color.setScalar(.06); honkT -= dt;
  updateLetters(dt); updateBarrels(dt); updateProps(dt); soccerUpdate(dt); updateFloaters(dt);
  { const under = P.phys === 'car' && P.pos.y < ROAD_Y - 1.4, k = damp(update.fadeK ?? 1, under ? .14 : 1, 6, dt); update.fadeK = k; for (const m of fadeMats) { if (m.userData.dw === undefined) m.userData.dw = m.depthWrite; m.opacity = k; m.depthWrite = m.userData.dw && k > .9; } }
  updateHarbor(dt);
  if (state === 'intro' || state === 'ready') { const k = keycaps.KeyW; k.face.material.color.setScalar(.8 + 1.8 * (.5 + .5 * Math.sin(simTime * 5))); }
  for (const code in keycaps) { const k = keycaps[code], d = down(code) || (code === 'KeyW' && down('ArrowUp')) || (code === 'KeyS' && down('ArrowDown')) || (code === 'KeyA' && down('ArrowLeft')) || (code === 'KeyD' && down('ArrowRight')); k.y = damp(k.y, d ? 1 : 0, 18, dt); k.grp.position.y = ROAD_Y + .25 - k.y * .2; k.face.material.color.setScalar(.7 + k.y * 2.2); }
  FXP.update(dt);
  // world anim
  water.material.uniforms.time.value += dt * .6;
  sky.material.uniforms.uTime.value = simTime; edgeWall.material.uniforms.uTime.value = simTime; if (wallHitAt >= 0) edgeWall.material.uniforms.uHitT.value = simTime - wallHitAt; updateShards(dt);
  edgeWall.material.uniforms.uNear.value = damp(edgeWall.material.uniforms.uNear.value, P.phys === 'boat' || P.phys === 'launch' ? smooth(R_EDGE - 140, R_EDGE, Math.hypot(P.pos.x, P.pos.z)) : 0, 3, dt);
  gateRings.forEach((r, i) => r.rotation.z += dt * (i % 2 ? -.35 : .5));
  foamTex.offset.y -= dt * .035; holoSign.rotation.y = Math.atan2(camera.position.x - holoSign.position.x, camera.position.z - holoSign.position.z);   if (planet && spaceG.visible) { planet.userData.mat.uniforms.uTime.value = simTime; planet.rotation.y += dt * .01; }
  updateCamera(dt);
  moon.target.position.copy(cam.target); moon.position.copy(cam.target).addScaledVector(MOON_DIR, 220); moon.target.updateMatrixWorld();
  updateScoreboard(dt);
  { const on = state !== 'loading' && P.phys !== 'space' && P.phys !== 'launch'; if (on !== MAPV.btnOn) { MAPV.btnOn = on; $('#mapbtn').classList.toggle('on', on); } if (on && (MAPV.miniT += dt) > .2) { MAPV.miniT = 0; drawMini(); } }
  // fx
  glitch = damp(glitch, 0, 3.4, dt); shake = damp(shake, 0, 5, dt);
  FX.uniforms.uTime.value = simTime; FX.uniforms.uGlitch.value = glitch;
  sfx.set(P.phys === 'space' || P.phys === 'launch' ? 'jet' : P.phys === 'boat' ? (simTime >= (P.boatSndAt ?? 0) ? 'boat' : 'car') : state === 'race' || state === 'countdown' ? 'car' : 'none', P.phys === 'space' ? P.spd : P.vf || 0, I.thr, dt);
  hud(dt);
}
function updateCamera(dt) {
  const P = player;
  sky.position.copy(camera.position);
  if (cam.mode === 'launch') {
    const t = P.launch ? P.launch.t : 0;
    camera.position.lerpVectors(cam.launchAnchor, tmpA.copy(cam.launchAnchor).add(tmpB.set(-Math.sin(P.launch.hT) * 10, 16, -Math.cos(P.launch.hT) * 10)), smooth(0, 5, t));
    cam.look.x = damp(cam.look.x, P.pos.x, 3, dt); cam.look.y = damp(cam.look.y, P.pos.y, 3, dt); cam.look.z = damp(cam.look.z, P.pos.z, 3, dt);
    camera.lookAt(cam.look); sky.position.copy(camera.position); return;
  }
  if (cam.mode === 'space') {
    const fx = Math.sin(P.h), fz = Math.cos(P.h);
    tmpA.set(P.pos.x - fx * 17, P.pos.y + 4.8 - Math.sin(P.pitch) * 10, P.pos.z - fz * 17);
    camera.position.x = damp(camera.position.x, tmpA.x, 4, dt); camera.position.y = damp(camera.position.y, tmpA.y, 4, dt); camera.position.z = damp(camera.position.z, tmpA.z, 4, dt);
    if (camera.position.distanceTo(P.pos) > 80) camera.position.copy(tmpA);
    tmpB.set(P.pos.x + fx * 30, P.pos.y + Math.sin(P.pitch) * 30 + 2, P.pos.z + fz * 30); camera.lookAt(tmpB);
    spaceG.userData.stars.position.copy(camera.position); sky.position.copy(camera.position); setFov(52, dt); return;
  }
  // follow / chase / intro
  const sp = Math.hypot(P.vel.x, P.vel.z);
  cam.target.x = damp(cam.target.x, P.pos.x + P.vel.x * .42, 4.5, dt); cam.target.z = damp(cam.target.z, P.pos.z + P.vel.z * .42, 4.5, dt); cam.target.y = damp(cam.target.y, P.pos.y, 4, dt);
  cam.dist = damp(cam.dist, (36 + sp * .2) * cam.zoom * clamp(1.15 / camera.aspect, 1, 1.75), 2, dt);
  const az = T.AZ + cam.drag, el = .76;
  const fp = tmpA.set(cam.target.x + Math.sin(az) * Math.cos(el) * cam.dist, cam.target.y + Math.sin(el) * cam.dist, cam.target.z + Math.cos(az) * Math.cos(el) * cam.dist);
  const fl = tmpB.copy(cam.target);
  if (cam.chase && state === 'race') { const fx = Math.sin(P.h), fz = Math.cos(P.h); cam.cp = cam.cp || new V3(); cam.cp.x = damp(cam.cp.x, P.pos.x - fx * 12, 6, dt); cam.cp.z = damp(cam.cp.z, P.pos.z - fz * 12, 6, dt); cam.cp.y = P.pos.y + 4.6; fp.copy(cam.cp); fl.set(P.pos.x + fx * 9, P.pos.y + 1, P.pos.z + fz * 9); }
  else if (cam.cp) cam.cp.copy(camera.position);
  if (cam.mode === 'intro') {
    cam.introA += dt * .14; introT += dt;
    const ip = new V3(P.pos.x + Math.sin(cam.introA) * 10, P.pos.y + 2.4 + Math.sin(cam.introA * .7) * .6, P.pos.z + Math.cos(cam.introA) * 10), il = new V3(P.pos.x, P.pos.y + .7, P.pos.z);
    if (state === 'countdown' || introT > 3.4) cam.blend = Math.min(1, cam.blend + dt / (state === 'countdown' ? 1.5 : 2.6));
    const b = ease(cam.blend);
    camera.position.lerpVectors(ip, fp, b); camera.lookAt(tmpA.lerpVectors(il, fl, b));
    if (cam.blend >= 1) { cam.mode = 'follow'; if (state === 'intro') state = 'ready'; }
  } else {
    camera.position.copy(fp); camera.lookAt(fl);
  }
  if (shake > .01) { camera.position.x += (rand() - .5) * shake * .9; camera.position.y += (rand() - .5) * shake * .9; }
  setFov(38 + clamp((sp - 50) / 26, 0, 1) * 7, dt);
  sky.position.copy(camera.position);
}
function setFov(f, dt) { const nf = damp(camera.fov, f, 3, dt); if (Math.abs(nf - camera.fov) > .01) { camera.fov = nf; camera.updateProjectionMatrix(); } }
function hud(dt) {
  boardT += dt; if (boardT < .1 || !board) return; boardT = 0;
  if (state !== 'loading' && camera.position.distanceTo(board.position) < 320) drawBoard(false);
}

// ---------------- render loop ----------------
function render() { composer.render(); }
let last = performance.now(), slowT = 0, frames = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 20); last = now;
  update(dt); render();
  // adaptive resolution
  frames++; if (dt > 1 / 38) slowT += dt; else slowT = Math.max(0, slowT - dt * .5);
  if (slowT > 2.5 && PR > .75 && frames > 120) { PR = Math.max(.75, PR - .25); applySize(); slowT = 0; }
  requestAnimationFrame(frame);
}
function applySize() {
  renderer.setPixelRatio(PR); renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(PR); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  FXP.mat.uniforms.uScale.value = innerHeight * PR / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  FX.uniforms.uRes.value.set(innerWidth * PR, innerHeight * PR);
}
addEventListener('resize', applySize);

// ---------------- boot ----------------
async function stepLoad() { await new Promise(r => setTimeout(r, 20)); }
async function boot() {
  await stepLoad(4, 'BOOTING SIMULATION');
  try { await Promise.race([Promise.all([...['500', '700', '900'].map(w => document.fonts.load(w + ' 40px PGDisplay')), ...['500', '700'].map(w => document.fonts.load(w + ' 20px PGText'))]), sleep(2500)]); } catch (e) { }
  await stepLoad(14, 'GENERATING CIRCUIT'); buildTrackData(); setupPlazaFrame(); buildTrack();
  await stepLoad(30, 'FLOODING THE GRID'); buildWater(); buildSky();
  await stepLoad(46, 'RAISING THE CITY'); buildCity();
  await stepLoad(60, 'FORGING THE MACHINES');
  player = new Vehicle(true, '#4cc9ff', scene); player.setColor('#4cc9ff'); ai = new Vehicle(false, STRIPES.RED, world); VEH.push(player, ai); buildRival();
  await stepLoad(72, 'WRITING THE LETTERS'); buildPlaza(); finishWorldGeometry(); placeGrid();
  await stepLoad(82, 'MAPPING THE STARS'); buildSpace();
  await stepLoad(92, 'COMPILING SHADERS');
  applySize();
  // warm up every program once (all forms visible)
  for (const k in player.models) { player.models[k].group.visible = true; for (const [, ls] of player.models[k].ghosts) ls.visible = true; } for (const f of player.models.jet.flames) f.visible = true; player.scan.visible = true; spaceG.visible = true; SHARDS.mesh.count = 1; floatText('·', null); for (const w of player.wake) w.mesh.visible = true;
  camera.position.set(player.pos.x + 10, 6, player.pos.z + 10); camera.lookAt(player.pos);
  rival.rig.visible = true; rival.rig.position.copy(player.pos); buildScoreboard(); SB.grp.visible = true; SB.grp.position.copy(player.pos);
  renderer.compile(scene, camera); render();
  rival.rig.visible = false; SB.grp.visible = false;
  for (const k in player.models) { player.models[k].group.visible = k === 'car'; for (const [, ls] of player.models[k].ghosts) ls.visible = false; } for (const f of player.models.jet.flames) f.visible = false; player.scan.visible = false; spaceG.visible = false; SHARDS.mesh.count = 0;
  // swatches
  buildBoard(); addStartFT(); setupMapUI();
  await stepLoad(100, 'READY');
  state = 'intro'; $('#fade').style.opacity = 0; window.pgReady = true;
  if (!TEST) requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
}
boot().catch(e => { console.error(e); $('#fade').style.opacity = 0; if (window.pgFail) pgFail(e && (e.message || e)); });

// test hooks
window.G = {
  get player() { return player; }, get ai() { return ai; }, T, keys,
  start() { startRace(); },
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) update(dt); },
  render, cam, nearest, trackPoint,
  state: () => ({ state, phys: player.phys, mode: player.mode, pos: player.pos.toArray().map(v => +v.toFixed(1)), lap: player.prog, ai: ai.prog, aiS: ai.s, boost, raceTime }),
  launch: () => startLaunch(player), toBoat: () => startToBoat(player, probeLand(player.pos.x, player.pos.z)),
  set(st) { state = st; },
  match: () => MATCH, ball: BALL, stad: STAD, startMatch, openMap, closeMap, fastTravel, FTP, get rival() { return rival; }, get pad() { return pad; }, SB,
  harb: HARB, cave: CAVE, cafe: CAFE, towers: TOWERS, get TP() { return TP; }, get WR() { return WR; }, BRANCHES, pathPoint, pathNearest, aiS, trackDist, PROPS,
  dbg: () => ({ G_DBG, BARRELS, LANDBOX, WCOL, hAtTrack, sfx, nIslands: islands.length, nRoads: ROADS.length, ROADS, islands, probeLand, renderer, scene, camera, composer, bloom, world, spaceG, sky, FXP, flameMat, player, letters, cine })
};
