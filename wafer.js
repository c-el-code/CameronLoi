import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const keys = Object.keys(WAFERS);
const root = document.documentElement;
const listMode = () => root.dataset.view === 'list';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(hover: none) and (pointer: coarse)').matches;
const stage = document.getElementById('stage3d');
const view = document.getElementById('view');
const layer = document.getElementById('chips');
const tabs = [...document.querySelectorAll('#tabs button[data-k]')];
const lenses = [...document.querySelectorAll('.scope-btn')];

/* per-wafer colours, baked into each texture */
const THEME = {
  projects:   { rim: '#bcd5f1', lane: '#d8e9fb', die: '#a9caee', edge: '#86aedc', film: 0.3, glint: 0.015 },
  experience: { rim: '#7fbf9d', lane: '#a3d2b6', die: '#45a070', edge: '#2d7f56', film: 0.42, glint: 0.06 },
  skills:     { rim: '#a592e3', lane: '#c2b3ee', die: '#876ad4', edge: '#6c50bb', film: 0.42, glint: 0.06 }
};

let key = current; /* the wafer the page has selected */
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c3d'), antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
camera.position.set(0, 0, 4.2);
function setupEnvironment() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.03).texture;
  room.dispose();
  pmrem.dispose();
}
/* a painted frame between heavy steps, so the page animations keep moving */
const nextFrame = () => new Promise((r) => (document.hidden ? setTimeout(r, 50) : requestAnimationFrame(() => setTimeout(r, 0))));

/* wafer outline: unit circle with a V notch at the bottom */
const pts = [];
for (let i = 0; i < 360; i++) {
  const a = (i / 360) * Math.PI * 2;
  const d = Math.abs(((a - Math.PI * 1.5 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  const n = d < 0.035 ? (0.035 - d) * 1.1 : 0;
  pts.push(new THREE.Vector2(Math.cos(a) * (1 - n), Math.sin(a) * (1 - n)));
}
const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
  depth: 0.028, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3, curveSegments: 1
});
geo.translate(0, 0, -0.014);

/* one canvas texture per wafer. Each is created and painted on demand: the selected wafer first, the others while idle. */
const S = Math.min(renderer.capabilities.maxTextureSize, 4096, Math.max(2048, Math.ceil(((stage.clientWidth || 640) * Math.min(devicePixelRatio, 2) / 0.33 * 0.9) / 256) * 256)), K = S / 2048;
const U = 1024, DW = 121, DH = 107, PX = 127, PY = 113;
const store = {};
let g;
function ensure(k) {
  if (store[k]) return store[k];
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.repeat.set(0.5, 0.5);
  tex.offset.set(0.5, 0.5);
  const mc = document.createElement('canvas');
  mc.width = mc.height = 1024;
  const m = mc.getContext('2d');
  m.fillStyle = '#fff'; m.fillRect(0, 0, 1024, 1024);
  m.fillStyle = '#404040';
  WAFERS[k].dies.forEach((d) => m.fillRect(512 + (d.col - 8) * PX / 2 - DW / 4, 512 + (d.row - 8) * PY / 2 - DH / 4, DW / 2, DH / 2));
  return (store[k] = { cv, tex, mask: new THREE.CanvasTexture(mc), drawn: false, ready: false, prep: null });
}

/* images load per wafer. Late arrivals repaint that wafer once, after a short pause so a burst costs one upload. */
const loaded = new Map();
const dirty = new Set();
let dirtyTimer = 0;
function queueRedraw(k) {
  dirty.add(k);
  clearTimeout(dirtyTimer);
  dirtyTimer = setTimeout(() => {
    dirty.forEach((d) => { if (store[d] && store[d].drawn) drawKey(d); });
    dirty.clear();
  }, 140);
}
function loadKey(k) {
  return Promise.all(WAFERS[k].dies.map((die) => {
    const src = dieSource(k, die);
    return fetchImage(src).then((im) => {
      if (im && im.naturalWidth && !loaded.has(src)) { loaded.set(src, im); queueRedraw(k); }
    });
  }));
}
function loadImg(src) { return (src && loaded.get(src)) || null; }
function cover(im, x, y, w, h) {
  const s = Math.max(w / im.naturalWidth, h / im.naturalHeight), sw = w / s, sh = h / s;
  g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}
function contain(im, x, y, w, h) {
  const s = Math.min(w / im.naturalWidth, h / im.naturalHeight), w2 = im.naturalWidth * s, h2 = im.naturalHeight * s;
  g.drawImage(im, x + (w - w2) / 2, y + (h - h2) / 2, w2, h2);
}
function label(text, x, y, color) {
  let size = 16;
  const f = () => `600 ${size}px "Instrument Sans", system-ui, sans-serif`;
  g.font = f();
  while (g.measureText(text).width > DW - 12 && size > 7) { size -= 0.5; g.font = f(); }
  g.fillStyle = color;
  g.textBaseline = 'alphabetic';
  g.fillText(text, x + 6, y + DH - 9);
}

function drawKey(k) {
  const th = THEME[k], live = new Map(WAFERS[k].dies.map((d) => [d.row + ',' + d.col, d]));
  g = ensure(k).cv.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.setTransform(K, 0, 0, K, 0, 0);
  const R = 1024 * 0.955;
  g.fillStyle = th.rim; /* only the ring outside the wafer face is painted (overlapping the face by 1.5px, no seam) */
  g.beginPath(); g.rect(0, 0, 2048, 2048); g.arc(1024, 1024, R - 1.5, 0, Math.PI * 2); g.fill('evenodd');
  const  pos = (r, q) => [1024 + (q - 8) * PX - DW / 2, 1024 + (r - 8) * PY - DH / 2];
  g.save();
  g.beginPath(); g.arc(1024, 1024, R, 0, Math.PI * 2); g.clip();
  g.fillStyle = th.lane; g.fillRect(0, 0, 2048, 2048);
  g.fillStyle = th.die;
  for (let r = -1; r < 18; r++) for (let q = 0; q < 17; q++) if (!live.has(r + ',' + q)) { const [x, y] = pos(r, q); g.fillRect(x, y, DW, DH); }
  const sh = g.createLinearGradient(300, 200, 1750, 1850);
  sh.addColorStop(0, 'rgba(255,255,255,.18)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(10,20,60,.14)');
  g.fillStyle = sh; g.fillRect(0, 0, 2048, 2048);
  const vg = g.createRadialGradient(1024, 1024, R * 0.55, 1024, 1024, R);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,10,40,.14)');
  g.fillStyle = vg; g.fillRect(0, 0, 2048, 2048);
  live.forEach((die, id) => {
    const [r, q] = id.split(',').map(Number), [x, y] = pos(r, q);
    g.save(); g.beginPath(); g.rect(x, y, DW, DH); g.clip();
    if (k === 'skills') {
      g.fillStyle = '#20242c'; g.fillRect(x, y, DW, DH);
      g.fillStyle = th.rim; g.fillRect(x, y, DW, 2);
      g.font = '500 10px "Instrument Sans", system-ui, sans-serif';
      g.fillStyle = 'rgba(255,255,255,.5)';
      g.textBaseline = 'alphabetic';
      g.fillText(pad2(WAFERS.skills.dies.indexOf(die) + 1), x + 8, y + 19);
      g.font = '600 46px "Instrument Sans", system-ui, sans-serif';
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.fillText(skillSymbol(die), x + DW / 2, y + 68);
      g.textAlign = 'left';
      label(die.title, x, y, '#ffffff');
    } else if (k === 'experience') {
      g.fillStyle = '#ffffff'; g.fillRect(x, y, DW, DH);
      const im = loadImg(die.logo);
      if (im) contain(im, x + 12, y + 10, DW - 24, DH - 40);
      label(die.title, x, y, '#14171e');
    } else {
      g.fillStyle = '#e9ebef'; g.fillRect(x, y, DW, DH);
      const im = loadImg(die.image);
      if (im) {
        cover(im, x, y, DW, DH);
        const gr = g.createLinearGradient(0, y + DH * 0.5, 0, y + DH);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.7)');
        g.fillStyle = gr; g.fillRect(x, y, DW, DH);
        label(die.title, x, y, '#ffffff');
      } else label(die.title, x, y, '#14171e');
    }
    g.restore();
    g.strokeStyle = 'rgba(20,23,30,.3)'; g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, DW - 1, DH - 1);
  });
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 3;
  g.beginPath(); g.arc(1024, 1024, R, 0, Math.PI * 2); g.stroke();
  store[k].tex.needsUpdate = true;
  store[k].drawn = true;
}

/* shimmer: faint thin-film colour drift and a highlight band that follows tilt.
   The mask keeps it mostly on bare silicon and off the printed dies. */
const uni = { uMask: { value: null }, uShift: { value: 0 }, uBand: { value: -0.28 }, uFilm: { value: 0.3 }, uGlint: { value: 0 }, uFade: { value: 1 } };
const face = new THREE.MeshPhysicalMaterial({ map: ensure(key).tex, metalness: 0.1, roughness: 0.42, clearcoat: 0.1, clearcoatRoughness: 0.35, envMapIntensity: 0.72 });
face.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, uni);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
uniform sampler2D uMask; uniform float uShift; uniform float uBand; uniform float uFilm; uniform float uGlint; uniform float uFade;
vec3 film(float t){ return 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67))); }`)
    .replace('#include <opaque_fragment>', `
float m = texture2D(uMask, vMapUv).r;
float ndv = abs(dot(normalize(vViewPosition), normal));
float t = (1.0 - ndv) * 8.0 + vMapUv.x * 0.9 - vMapUv.y * 0.6 + uShift;
outgoingLight = mix(outgoingLight, outgoingLight * (0.7 + 0.6 * film(t)), uFilm * m * uFade);
outgoingLight += (film(t) - 0.5) * uGlint * m * uFade;
float d = dot(vMapUv - 0.5, normalize(vec2(0.8, 0.6)));
outgoingLight += vec3(0.09 * m * exp(-pow((d - uBand) / 0.16, 2.0)));
#include <opaque_fragment>`);
};
const side = new THREE.MeshStandardMaterial({ color: THEME[key].edge, metalness: 0.7, roughness: 0.28, envMapIntensity: 0.9 });
const holder = new THREE.Group();
holder.add(new THREE.Mesh(geo, [face, side]));
scene.add(holder);

/* invisible buttons over each die */
const Z0 = 4.2;
let Z1 = 1.3, zoomed = false, zNow = Z0, zk = 1, flip = null, pending = false;
function buildHits(k) {
  layer.innerHTML = '';
  WAFERS[k].dies.forEach((die) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hit';
    b.setAttribute('aria-label', `Open ${die.title}`);
    b.addEventListener('click', () => { if (!drag.moved) zoomed ? openProject(die, b) : setZoom(true); });
    b._die = die;
    layer.appendChild(b);
  });
}
function swap(k) {
  key = k;
  setCurrent(k);
  const s = ensure(k);
  if (!s.drawn) drawKey(k);
  face.map = s.tex;
  uni.uMask.value = s.mask;
  uni.uFilm.value = THEME[k].film;
  uni.uGlint.value = THEME[k].glint;
  side.color.set(THEME[k].edge);
  buildHits(k);
}

/* a wafer is ready once it is painted and uploaded to the GPU, so swapping to it costs almost nothing */
const isReady = (k) => !!(store[k] && store[k].ready);
function prepare(k) {
  const s = ensure(k);
  if (!s.prep) {
    s.prep = (async () => {
      try {
        await Promise.race([loadKey(k), sleep(2500)]);
        await nextFrame();
        if (!s.drawn) drawKey(k);
        await nextFrame();
        renderer.initTexture(s.tex);
        renderer.initTexture(s.mask);
      } finally { s.ready = true; }
    })();
  }
  return s.prep;
}

function start(k) {
  prepare(k);
  if (reduce) { prepare(k).then(() => swap(k)); return; }
  layer.classList.add('hide');
  flip = { t0: performance.now(), dir: keys.indexOf(k) > keys.indexOf(key) ? 1 : -1, to: k, swapped: false };
}
function go(k) {
  if (k === key || flip || pending) return;
  tabs.forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === k));
  if (!zoomed) return start(k);
  setZoom(false);
  pending = true;
  setTimeout(() => { pending = false; start(k); }, reduce ? 0 : 700);
}
function setZoom(on) {
  if (on === zoomed) return;
  zoomed = on;
  Z1 = 0.66 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  stage.classList.toggle('zoomed', on);
  lenses.forEach((b) => {
    const a = (b.dataset.zoom === '1') === on;
    b.classList.toggle('on', a);
    b.setAttribute('aria-pressed', a);
  });
  if (on && !coarse) {
    const r = stage.getBoundingClientRect();
    if (r.top < 70 || r.bottom > innerHeight - 10) stage.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  }
}
lenses.forEach((b) => b.addEventListener('click', () => setZoom(b.dataset.zoom === '1')));
tabs.forEach((b) => b.addEventListener('click', () => { if (!listMode()) go(b.dataset.k); }));
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && zoomed && !document.querySelector('.overlay.open')) setZoom(false);
}, true);
addEventListener('keydown', (e) => {
  if (listMode() || document.querySelector('.overlay.open')) return;
  const i = keys.indexOf(key);
  if (e.key === 'ArrowRight') go(keys[(i + 1) % keys.length]);
  if (e.key === 'ArrowLeft') go(keys[(i + keys.length - 1) % keys.length]);
});

const aim = { x: 0, y: 0 }, cur = { x: 0, y: 0 };

/* mouse: the wafer follows the cursor.
   touch: a horizontal drag spins it (touch-action keeps vertical swipes scrolling the page);
   otherwise it sways on its own and tilts a little as the page scrolls. */
const clamp1 = (v) => Math.max(-1, Math.min(1, v));
const DRAG_RANGE = 130; /* px of finger travel for full spin */
const drag = { id: null, x0: 0, a0: 0, moved: false };
let scrollRel = 0;
let rw = 0, rh = 0, stageTop = 0;
function measure() { stageTop = stage.getBoundingClientRect().top + scrollY; }
function readScroll() { scrollRel = (stageTop + rh / 2 - scrollY - innerHeight / 2) / innerHeight; }
stage.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  drag.id = e.pointerId; drag.x0 = e.clientX; drag.a0 = aim.x; drag.moved = false;
});
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    aim.x = (e.clientX / innerWidth - 0.5) * 2;
    aim.y = (e.clientY / innerHeight - 0.5) * 2;
  } else if (e.pointerId === drag.id) {
    const dx = e.clientX - drag.x0;
    if (Math.abs(dx) > 8) drag.moved = true;
    aim.x = clamp1(drag.a0 + dx / DRAG_RANGE);
  }
});
const endDrag = (e) => { if (e.pointerId === drag.id) { drag.id = null; setTimeout(() => { drag.moved = false; }, 60); } };
addEventListener('pointerup', endDrag);
addEventListener('pointercancel', endDrag);
const onResize = () => {
  if (!stage.clientWidth) return;
  measure();
  if (stage.clientWidth === rw && stage.clientHeight === rh) return;
  rw = stage.clientWidth; rh = stage.clientHeight;
  renderer.setSize(rw, rh, false);
  camera.aspect = rw / rh;
  camera.updateProjectionMatrix();
};
/* the page column is observed too, so a late font or image above the wafer re-measures its position */
const ro = new ResizeObserver(onResize);
ro.observe(stage);
ro.observe(document.querySelector('.main'));

const v = new THREE.Vector3();
function place() {
  const W = rw, H = rh;
  const ppu = H / (2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  const sx = Math.max(Math.cos(holder.rotation.y), 0.2), sy = Math.max(Math.cos(holder.rotation.x), 0.2);
  const s = ((DW / U) * ppu) / 100;
  for (const el of layer.children) {
    const d = el._die;
    v.set(((d.col - 8) * PX) / U, (-(d.row - 8) * PY) / U, 0.02).applyMatrix4(holder.matrixWorld).project(camera);
    el.style.transform = `translate(${(v.x * 0.5 + 0.5) * W - 50}px, ${(-v.y * 0.5 + 0.5) * H - 44}px) scale(${s * sx}, ${s * sy})`;
  }
}

const DUR = 1000;
const ENV_BASE = 0.8;      /* env reflection strength at rest */
const ENV_ZOOM_LIFT = 0.16; /* extra strength at 5x */
const ENV_TILT_DIM = 0.8;  /* strength removed per radian of upward tilt, raise if it still blows out */
let last = 0;
function frame(t) {
  const dt = Math.min((t - (last || t)) / 1000, 0.05);
  last = t;
  let spin = 0;
  if (flip) {
    const now = performance.now();
    let p = Math.min((now - flip.t0) / DUR, 1);
    if (p >= 0.5 && !flip.swapped) {
      if (isReady(flip.to)) { flip.swapped = true; swap(flip.to); }
      else { flip.t0 = now - DUR * 0.4999; p = 0.4999; } /* hold edge-on until the next wafer is uploaded */
    }
    if (p < 0.5) { const q = p * 2; spin = flip.dir * (Math.PI / 2) * q * q; }
    else {
      const r = (p - 0.5) * 2;
      spin = flip.dir * (-Math.PI / 2 + (Math.PI / 2) * (1 - (1 - r) * (1 - r)));
    }
    if (p >= 1) { flip = null; spin = 0; layer.classList.remove('hide'); }
  }
  const flipFade = Math.cos(Math.min(Math.abs(spin), Math.PI / 2)) ** 4;
  const ease = (n) => (reduce ? 1 : 1 - Math.exp(-dt * n));
  if (coarse && !reduce) {
    readScroll();
    if (drag.id === null) aim.x += (0 - aim.x) * ease(1.2);
    aim.y = clamp1(scrollRel * 1.2);
  }
  const follow = drag.id === null ? 5 : 10;
  cur.x += (aim.x - cur.x) * ease(follow);
  cur.y += (aim.y - cur.y) * ease(follow);
  zk += ((zoomed ? 0 : 1) - zk) * ease(8);
  zNow += ((zoomed ? Z1 : Z0) - zNow) * ease(7);
  camera.position.z = zNow;
  holder.rotation.y = (cur.x * 0.3 + (reduce ? 0 : Math.sin(t / 2600) * 0.05)) * zk + spin;
  holder.rotation.x = (-0.06 + cur.y * 0.14) * zk;
  face.envMapIntensity = ENV_BASE + (1 - zk) * ENV_ZOOM_LIFT - Math.max(0, -holder.rotation.x) * ENV_TILT_DIM + (1 - flipFade) * 0.3;
  uni.uFade.value = flipFade;
  uni.uShift.value = holder.rotation.y * 1.8 + holder.rotation.x * 1.4;
  uni.uBand.value = -0.28 + holder.rotation.y * 1.4 - holder.rotation.x * 0.6;
  renderer.render(scene, camera);
  place();
}

/* render only while the wafer can be seen: not in list view, not scrolled away, not in a background tab */
let inView = true, booted = false, running = false;
function sync() {
  const run = booted && inView && !document.hidden && !listMode() && !root.classList.contains('lock');
  if (run === running) return;
  running = run;
  if (run) { last = 0; renderer.setAnimationLoop(frame); } else renderer.setAnimationLoop(null);
}
new IntersectionObserver(([e]) => { inView = e.isIntersecting; sync(); }, { rootMargin: '120px 0px' }).observe(stage);
document.addEventListener('visibilitychange', sync);
new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class'] });
root.addEventListener('viewchange', () => {
  sync();
  if (!listMode() && current !== key) go(current);
});

const whenIdle = () => new Promise((r) => ('requestIdleCallback' in window ? requestIdleCallback(r, { timeout: 400 }) : setTimeout(r, 250)));
/* after the reveal, prepare the other wafers one at a time while the browser is idle, so a flip never waits */
async function warm() {
  await sleep(coarse ? 1500 : 600);
  for (const k of keys) {
    await whenIdle();
    await prepare(k);
  }
}

/* boot runs as separate steps with a painted frame between them, so no single task blocks the page animations */
(async () => {
  const FONT = '600 16px "Instrument Sans"';
  let fontOk = false;
  try { await Promise.race([document.fonts.load(FONT).then(() => (fontOk = true)), sleep(1500)]); } catch (e) {}
  if (!fontOk) document.fonts.load(FONT).then(() => keys.forEach(queueRedraw)).catch(() => {});
  ensure(key);
  await Promise.race([loadKey(key), sleep(1800)]);
  await nextFrame();
  setupEnvironment();
  await prepare(key);
  await nextFrame();
  try { await renderer.compileAsync(scene, camera); } catch (e) {}
  swap(key);
  booted = true;
  sync();
  await introWafer;
  onResize();
  readScroll();
  view.classList.add('ready');
  stage.classList.add('live');
  warm();
})();
