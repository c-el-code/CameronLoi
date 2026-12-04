import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const keys = Object.keys(WAFERS);
const COLORS = { projects: 0x8cc4f5, experience: 0x8fdcae, skills: 0xb59cf0 };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = document.getElementById('stage3d');
const view = document.getElementById('view');
const layer = document.getElementById('chips');
const tabs = [...document.querySelectorAll('#tabs button[data-k]')];
const lenses = [...document.querySelectorAll('.scope-btn')];

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c3d'), antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
camera.position.set(0, 0, 4.7);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;

/* unit circle with a V notch at the bottom */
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

/* the wafer face is one 4096 canvas (2048 logical units). Die (8,8) is the centre.
   Chip content is printed into the dies, so it is part of the wafer, not a layer on top. */
const U = 1024, DW = 118, DH = 104, PX = 127, PY = 113;
const cv = document.createElement('canvas');
cv.width = cv.height = 4096;
const g = cv.getContext('2d');
const tex = new THREE.CanvasTexture(cv);
tex.colorSpace = THREE.SRGBColorSpace;
tex.anisotropy = 8;
tex.repeat.set(0.5, 0.5);
tex.offset.set(0.5, 0.5);

const imgs = {};
function img(src) {
  if (!src) return null;
  if (!imgs[src]) {
    const im = new Image();
    im.onload = () => draw();
    im.onerror = () => { im.bad = true; };
    im.src = src;
    imgs[src] = im;
  }
  return imgs[src].complete && !imgs[src].bad && imgs[src].naturalWidth ? imgs[src] : null;
}
function iconImg(die) {
  const inner = (categoryHtml(die).match(/<svg viewBox="0 0 24 24">(.*)<\/svg>/) || [])[1] || '';
  const src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.1">${inner}</svg>`);
  return img(src);
}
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
  g.font = `600 ${size}px "Instrument Sans", system-ui, sans-serif`;
  while (g.measureText(text).width > DW - 12 && size > 7) g.font = `600 ${--size}px "Instrument Sans", system-ui, sans-serif`;
  g.fillStyle = color;
  g.textBaseline = 'alphabetic';
  g.fillText(text, x + 6, y + DH - 8);
}

function draw() {
  const k = key, live = new Map(WAFERS[k].dies.map((d) => [d.row + ',' + d.col, d]));
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.fillStyle = '#c4c9d1';
  g.fillRect(0, 0, 2048, 2048);
  g.save();
  g.beginPath(); g.arc(1024, 1024, 1024 * 0.955, 0, Math.PI * 2); g.clip();
  for (let r = 0; r < 17; r++) {
    for (let q = 0; q < 17; q++) {
      const x = 1024 + (q - 8) * PX - DW / 2, y = 1024 + (r - 8) * PY - DH / 2, die = live.get(r + ',' + q);
      g.fillStyle = '#737a87';
      g.fillRect(x, y, DW, DH);
      if (!die) {
        g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 1;
        for (let l = 8; l < DH; l += 8) { g.beginPath(); g.moveTo(x + 8, y + l); g.lineTo(x + DW - 8, y + l); g.stroke(); }
        g.fillStyle = 'rgba(255,255,255,.14)';
        g.fillRect(x + 6, y + 6, 14, 14); g.fillRect(x + DW - 20, y + DH - 20, 14, 14);
        continue;
      }
      g.save(); g.beginPath(); g.rect(x, y, DW, DH); g.clip();
      if (k === 'skills') {
        g.fillStyle = '#2b303a'; g.fillRect(x, y, DW, DH);
        const ic = iconImg(die);
        if (ic) g.drawImage(ic, x + DW / 2 - 21, y + 14, 42, 42);
        label(die.title, x, y, '#fff');
      } else if (k === 'experience' && die.logo) {
        g.fillStyle = '#f2f3f5'; g.fillRect(x, y, DW, DH);
        const im = img(die.logo);
        if (im) contain(im, x + 10, y + 8, DW - 20, DH - 38);
        label(die.title, x, y, '#14171e');
      } else {
        const im = img(die.image);
        if (im) {
          cover(im, x, y, DW, DH);
          const gr = g.createLinearGradient(0, y + DH * 0.55, 0, y + DH);
          gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.65)');
          g.fillStyle = gr; g.fillRect(x, y, DW, DH);
          label(die.title, x, y, '#fff');
        } else {
          g.fillStyle = '#e9ebef'; g.fillRect(x, y, DW, DH);
          label(die.title, x, y, '#14171e');
        }
      }
      g.restore();
    }
  }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 3;
  g.beginPath(); g.arc(1024, 1024, 1024 * 0.955, 0, Math.PI * 2); g.stroke();
  tex.needsUpdate = true;
}

const mat = new THREE.MeshStandardMaterial({ map: tex, color: COLORS.projects, metalness: 0.3, roughness: 0.45, envMapIntensity: 1 });
const holder = new THREE.Group();
holder.add(new THREE.Mesh(geo, mat));
scene.add(holder);

/* transparent hit areas, one per die, pinned to the wafer face */
const Z0 = 4.7, Z1 = Z0 / 4;
let zoomed = false, zNow = Z0, key = keys[0], flip = null, pending = false;
function buildHits(k) {
  layer.innerHTML = '';
  WAFERS[k].dies.forEach((die) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hit';
    b.setAttribute('aria-label', `Open ${die.title}`);
    b.addEventListener('click', () => (zoomed ? openProject(die) : setZoom(true)));
    b._die = die;
    layer.appendChild(b);
  });
}
const target = new THREE.Color(COLORS.projects);
function swap(k) {
  key = k;
  setCurrent(k);
  target.set(COLORS[k]);
  buildHits(k);
  draw();
}
swap(key);
document.fonts.ready.then(draw);

function start(k) {
  if (reduce) return swap(k);
  layer.classList.add('hide');
  flip = { t0: performance.now(), dir: keys.indexOf(k) > keys.indexOf(key) ? 1 : -1, to: k, swapped: false };
}
function go(k) {
  if (k === key || flip || pending) return;
  tabs.forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === k));
  if (!zoomed) return start(k);
  setZoom(false);
  pending = true;
  setTimeout(() => { pending = false; start(k); }, reduce ? 0 : 650);
}
function setZoom(on) {
  if (on === zoomed) return;
  zoomed = on;
  stage.classList.toggle('zoomed', on);
  lenses.forEach((b) => {
    const a = (b.dataset.zoom === '1') === on;
    b.classList.toggle('on', a);
    b.setAttribute('aria-pressed', a);
  });
  stage.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  if (!reduce) view.animate([{ filter: 'blur(2px)' }, { filter: 'blur(0)' }], { duration: 800, easing: 'ease-out' });
}
lenses.forEach((b) => b.addEventListener('click', () => setZoom(b.dataset.zoom === '1')));
tabs.forEach((b) => b.addEventListener('click', () => go(b.dataset.k)));
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && zoomed && !document.querySelector('.overlay.open')) setZoom(false);
}, true);
addEventListener('keydown', (e) => {
  if (document.querySelector('.overlay.open')) return;
  const i = keys.indexOf(key);
  if (e.key === 'ArrowRight') go(keys[(i + 1) % keys.length]);
  if (e.key === 'ArrowLeft') go(keys[(i + keys.length - 1) % keys.length]);
});

const aim = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
addEventListener('pointermove', (e) => { aim.x = (e.clientX / innerWidth - 0.5) * 2; aim.y = (e.clientY / innerHeight - 0.5) * 2; });
new ResizeObserver(() => {
  renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  camera.aspect = stage.clientWidth / stage.clientHeight;
  camera.updateProjectionMatrix();
}).observe(stage);

const v = new THREE.Vector3();
function place() {
  const W = stage.clientWidth, H = stage.clientHeight;
  const ppu = H / (2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  const sx = Math.max(Math.cos(holder.rotation.y), 0.2), sy = Math.max(Math.cos(holder.rotation.x), 0.2);
  const s = ((DW / U) * ppu) / 100;
  for (const el of layer.children) {
    const d = el._die;
    v.set(((d.col - 8) * PX) / U, (-(d.row - 8) * PY) / U, 0.02).applyMatrix4(holder.matrixWorld).project(camera);
    el.style.transform = `translate(${(v.x * 0.5 + 0.5) * W - 50}px, ${(-v.y * 0.5 + 0.5) * H - 44}px) scale(${s * sx}, ${s * sy})`;
  }
}

const DUR = 950;
renderer.setAnimationLoop((t) => {
  let spin = 0;
  if (flip) {
    const p = Math.min((performance.now() - flip.t0) / DUR, 1);
    const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    spin = flip.dir * Math.PI * e;
    if (p >= 0.5 && !flip.swapped) { flip.swapped = true; swap(flip.to); }
    if (p >= 1) { flip = null; spin = 0; layer.classList.remove('hide'); }
  }
  const k = zoomed ? 0.12 : 1;
  cur.x += (aim.x - cur.x) * 0.06;
  cur.y += (aim.y - cur.y) * 0.06;
  zNow += ((zoomed ? Z1 : Z0) - zNow) * (reduce ? 1 : 0.1);
  camera.position.z = zNow;
  holder.rotation.y = (cur.x * 0.3 + (reduce ? 0 : Math.sin(t / 2600) * 0.05)) * k + spin;
  holder.rotation.x = (-0.12 + cur.y * 0.2) * k;
  mat.color.lerp(target, 0.1);
  renderer.render(scene, camera);
  place();
});
