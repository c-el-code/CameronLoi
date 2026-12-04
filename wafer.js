import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const keys = Object.keys(WAFERS);
const COLORS = { projects: 0x9fc9f2, experience: 0x9fdcb8, skills: 0xbba6e8 };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = document.getElementById('stage3d');
const layer = document.getElementById('chips');
const tabs = [...document.querySelectorAll('#tabs button')];

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c3d'), antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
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
const mat = new THREE.MeshPhysicalMaterial({
  color: COLORS.projects, metalness: 0.9, roughness: 0.22, envMapIntensity: 1.5,
  iridescence: 0.35, iridescenceIOR: 1.46, iridescenceThicknessRange: [300, 340], clearcoat: 0.25
});
const holder = new THREE.Group();
holder.add(new THREE.Mesh(geo, mat));
scene.add(holder);

const sc = document.createElement('canvas'); sc.width = sc.height = 256;
const sg = sc.getContext('2d'), gr = sg.createRadialGradient(128, 128, 10, 128, 128, 128);
gr.addColorStop(0, 'rgba(0,0,0,.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
sg.fillStyle = gr; sg.fillRect(0, 0, 256, 256);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.5),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
shadow.position.set(0, -1.15, -0.2);
scene.add(shadow);

/* chips are DOM buttons pinned to die positions on the wafer face */
const PITCH = 0.44, SIZE = 0.4;
function buildChips(k) {
  layer.innerHTML = '';
  WAFERS[k].dies.forEach((die) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.setAttribute('aria-label', `Open ${die.title}`);
    const logo = k !== 'skills' && die.logo;
    const src = logo || (k !== 'skills' && die.image);
    const media = k === 'skills' ? categoryHtml(die) : src ? `<img src="${src}" alt="" onerror="this.remove()">` : '';
    b.innerHTML = `<span class="chip-media" data-kind="${logo ? 'logo' : 'photo'}">${media}</span><span class="chip-title">${die.title}</span>`;
    b.addEventListener('click', () => openProject(die));
    b._die = die;
    layer.appendChild(b);
  });
}

const target = new THREE.Color(COLORS.projects);
let key = keys[0], flip = null;
function swap(k) {
  key = k;
  setCurrent(k);
  target.set(COLORS[k]);
  stage.dataset.k = k;
  buildChips(k);
}
swap(key);

function go(k) {
  if (k === key || flip) return;
  tabs.forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === k));
  if (reduce) return swap(k);
  layer.classList.add('hide');
  flip = { t0: performance.now(), dir: keys.indexOf(k) > keys.indexOf(key) ? 1 : -1, to: k, swapped: false };
}
tabs.forEach((b) => b.addEventListener('click', () => go(b.dataset.k)));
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
  const s = (SIZE * ppu) / 100;
  for (const el of layer.children) {
    const d = el._die;
    v.set((d.col - 8) * PITCH, -(d.row - 8) * PITCH, 0.02).applyMatrix4(holder.matrixWorld).project(camera);
    el.style.transform = `translate(${(v.x * 0.5 + 0.5) * W - 50}px, ${(-v.y * 0.5 + 0.5) * H - 50}px) scale(${s * sx}, ${s * sy})`;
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
  cur.x += (aim.x - cur.x) * 0.06;
  cur.y += (aim.y - cur.y) * 0.06;
  holder.rotation.y = cur.x * 0.5 + (reduce ? 0 : Math.sin(t / 2400) * 0.1) + spin;
  holder.rotation.x = -0.26 + cur.y * 0.35;
  mat.color.lerp(target, 0.1);
  shadow.scale.x = 1 - Math.abs(cur.x) * 0.15;
  renderer.render(scene, camera);
  place();
});
