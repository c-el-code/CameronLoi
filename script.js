const $ = (id) => document.getElementById(id);
const noMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const keys = Object.keys(WAFERS);
let current = keys[0];
let lastFocus = null;


const CATEGORY_ICONS = {
  'Languages': '<path d="M8 6l-5 6 5 6M16 6l5 6-5 6"/>',
  'Software & Tools': '<path d="M4 20V4l16 16z"/><path d="M4 12h4M4 16h6"/>',
  'Circuits': '<path d="M3 6h6v6h6v6h6"/><circle cx="3" cy="6" r="1.2"/><circle cx="21" cy="18" r="1.2"/>',
  'Semiconductor': '<path d="M3 20h18v-4H3z"/><path d="M6 16v-3h4v3M14 16v-3h4v3M9 13V9h6v4"/>',
  'Microfabrication': '<path d="M3 20h18M3 16h18M3 12h18"/><path d="M6 12V8h12v4M9 8V4h6v4"/>',
  'Characterization': '<path d="M2 20h20"/><path d="M2 18h6l2-1 1.5-12L13 17l3 1 1-5 1 5h4"/>',
  'Materials': '<path d="M3 3v18h18"/><path d="M3 21l6-12c2-3 5-3 7-2l4 5"/>',
  'Machining': '<path d="M4 4h16v4H4v4h16v4H4v4h16"/>'
};
const DEFAULT_ICON = '<rect x="5" y="5" width="14" height="14"/>';
const normKey = (s) => String(s || '').toLowerCase().replace(/[^a-z&]+/g, ' ').trim();

function categoryPath(die) {
  const names = Object.keys(CATEGORY_ICONS);
  const wants = [die.icon, die.title, die.heading, die.subtitle].map(normKey).filter(Boolean);
  let key = names.find((k) => wants.includes(normKey(k)));
  if (!key) key = names.find((k) => wants.some((w) => w.includes(normKey(k))));
  return key ? CATEGORY_ICONS[key] : DEFAULT_ICON;
}

function iconSrc(die) {
  const inner = categoryPath(die);
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.1">${inner}</svg>`);
}

/* what each wafer paints on its dies */
function dieSource(k, die) {
  if (k === 'projects') return die.image;
  if (k === 'experience') return die.logo;
  return iconSrc(die);
}

/* one shared image cache: starts fetching early, decodes off the main thread, resolves null on failure */
const imageCache = new Map();
function fetchImage(src) {
  if (!src) return Promise.resolve(null);
  if (!imageCache.has(src)) {
    imageCache.set(src, new Promise((resolve) => {
      const im = new Image();
      im.onload = () => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(() => resolve(im));
      im.onerror = () => resolve(null);
      im.src = src;
    }));
  }
  return imageCache.get(src);
}

const FAB_STEPS = [
  ['Substrate', 400], ['Deposition', 650], ['Spin coat', 600], ['Mask align', 550], ['Exposure', 850],
  ['Bake', 450], ['Develop', 600], ['Etch', 700], ['Strip', 650],
];
const FAB_SLOW = 0.9;
const FAB_REST_MS = 15000;
const FAB_LEAD_MS = 1800;
const FAB_REPEAT_LEAD_MS = 300;
const INTRO_WAFER_MS = 650;
const FAB_TAIL_MS = 1500;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let heroInView = true;
let fabFirstDone;
const fabFirst = new Promise((r) => (fabFirstDone = r));

/* page intro: html.intro is set in the head; startIntro adds html.go once fonts are ready */
const introOn = document.documentElement.classList.contains('intro');
let goIntro;
const introGo = introOn ? new Promise((r) => (goIntro = r)) : Promise.resolve();
const introWafer = introGo.then(() => (introOn ? sleep(INTRO_WAFER_MS) : 0));

async function startIntro() {
  if (!introOn) return;
  await Promise.race([Promise.all([document.fonts.load('600 16px "Instrument Sans"'), document.fonts.ready]), sleep(1200)]);
  document.documentElement.classList.add('go');
  goIntro();
}

function buildHero() {
  const hero = $('hero-name');
  hero.textContent = '';
  const text = document.createElement('span');
  text.className = 'fab-text';
  const glyphs = document.createElement('span');
  glyphs.className = 'fab-glyphs';
  glyphs.textContent = `Hi, I'm ${SITE.name}`;
  text.appendChild(glyphs);
  hero.appendChild(text);
  if (!document.documentElement.classList.contains('fab-run')) return;
  const scan = document.createElement('i');
  scan.className = 'fab-scan';
  text.appendChild(scan);
  const layers = document.createElement('span');
  layers.className = 'fab-layers';
  layers.setAttribute('aria-hidden', 'true');
  layers.innerHTML = '<span class="fab-film"></span><span class="fab-resist"></span><span class="fab-mask"></span>';
  hero.appendChild(layers);
  $('fab-track').innerHTML = FAB_STEPS.map(() => '<i><b></b></i>').join('');
}

function showStep(i) {
  const done = i >= FAB_STEPS.length;
  [...$('fab-track').children].forEach((seg, j) => {
    seg.classList.toggle('done', j < i);
    seg.classList.toggle('on', j === i);
    if (j === i) seg.style.setProperty('--d', `${FAB_STEPS[i][1] * FAB_SLOW}ms`);
  });
  $('fab-num').textContent = `${String(Math.min(i + 1, FAB_STEPS.length)).padStart(2, '0')}/${String(FAB_STEPS.length).padStart(2, '0')}`;
  const label = $('fab-label');
  label.textContent = done ? 'Patterned' : FAB_STEPS[i][0];
  label.classList.remove('swap');
  void label.offsetWidth;
  label.classList.add('swap');
}

async function playFab(hero, canSkip) {
  let skipped = false;
  let wake = null;
  const skip = () => {
    skipped = true;
    if (wake) wake();
  };
  if (canSkip) ['pointerdown', 'keydown'].forEach((type) => addEventListener(type, skip, { once: true }));
  const pause = (ms) => new Promise((resolve) => {
    wake = resolve;
    setTimeout(resolve, ms);
  });
  for (let i = 0; i < FAB_STEPS.length && !skipped; i++) {
    hero.dataset.stage = i;
    showStep(i);
    await pause(FAB_STEPS[i][1] * FAB_SLOW);
  }
  if (canSkip) ['pointerdown', 'keydown'].forEach((type) => removeEventListener(type, skip));
  hero.dataset.stage = 'done';
  hero.classList.add('fab-done');
  showStep(FAB_STEPS.length);
}

function standby() {
  showStep(0);
  [...$('fab-track').children].forEach((seg) => seg.classList.remove('on'));
}

async function resetFab(hero) {
  hero.classList.add('fab-out');
  await sleep(450);
  hero.classList.add('fab-still');
  hero.classList.remove('fab-done');
  delete hero.dataset.stage;
  standby();
  void hero.offsetWidth;
  hero.classList.remove('fab-still', 'fab-out');
}

async function runFab() {
  const hero = $('hero-name');
  if (!hero.querySelector('.fab-layers')) { fabFirstDone(); return; }
  await Promise.race([document.fonts.ready, sleep(1500)]);
  await introGo;
  const steps = $('fab-steps');
  let busy = false;
  let wakeIdle = null;
  const run = async (lead, canSkip) => {
    busy = true;
    standby();
    steps.classList.add('show');
    await sleep(lead);
    await playFab(hero, canSkip);
    await sleep(FAB_TAIL_MS);
    steps.classList.remove('show');
    busy = false;
  };
  const idle = (ms) => new Promise((resolve) => {
    wakeIdle = resolve;
    setTimeout(resolve, ms);
  });
  const sleepers = [];
  const wakeView = () => { if (!document.hidden && heroInView) sleepers.splice(0).forEach((f) => f()); };
  new IntersectionObserver(([e]) => { heroInView = e.isIntersecting; wakeView(); }).observe(hero);
  document.addEventListener('visibilitychange', wakeView);
  const whenHeroVisible = async () => { while (document.hidden || !heroInView) await new Promise((r) => sleepers.push(r)); };
  hero.style.cursor = 'pointer';
  hero.addEventListener('click', () => {
    if (!busy && wakeIdle) wakeIdle();
  });
  /* after a reveal finishes the name rests for FAB_REST_MS, then fades out and plays again; a click replays now */
  for (let first = true; ; first = false) {
    if (!first) await resetFab(hero);
    await run(first ? FAB_LEAD_MS : FAB_REPEAT_LEAD_MS, first);
    fabFirstDone();
    await idle(FAB_REST_MS - FAB_TAIL_MS);
    await whenHeroVisible();
  }
}

function setText() {
  document.title = `${SITE.name} | ${SITE.role}`;
  $('brand-name').textContent = SITE.brand;
  buildHero();
  $('hero-headline').textContent = SITE.headline;
  $('hero-summary').textContent = SITE.summary;
  const photo = $('hero-photo');
  if (photo.getAttribute('src') !== SITE.photo) photo.src = SITE.photo;
  $('email-value').textContent = SITE.email;
  $('linkedin-value').textContent = SITE.linkedin.replace(/^https?:\/\//, '');
  $('linkedin-row').href = SITE.linkedin;
}

function placeholderDie(seed) {
  let s = seed * 97 + 13;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  let svg = '<svg viewBox="0 0 720 405" preserveAspectRatio="xMidYMid slice"><rect width="720" height="405" fill="#d3d6da"/><rect x="14" y="26" width="692" height="354" rx="46" fill="#e4e6e9" stroke="#2c2f33" stroke-width="3"/>';
  for (let i = 0; i < 10; i++) svg += `<rect x="${70 + i * 62}" y="36" width="20" height="26" rx="2" fill="#d9a85c"/><rect x="${70 + i * 62}" y="344" width="20" height="26" rx="2" fill="#d9a85c"/>`;
  for (let i = 0; i < 7; i++) svg += `<rect x="26" y="${80 + i * 38}" width="26" height="20" rx="2" fill="#d9a85c"/><rect x="668" y="${80 + i * 38}" width="26" height="20" rx="2" fill="#d9a85c"/>`;
  for (let b = 0; b < 2; b++) for (let r = 0; r < 9; r++) for (let c = 0; c < 26; c++) svg += `<rect x="${96 + c * 19}" y="${90 + b * 130 + r * 12}" width="14" height="8" fill="${rand() > .25 ? '#7a7d82' : '#9a9da2'}"/>`;
  for (let i = 0; i < 24; i++) svg += `<path d="M${90 + rand() * 500} ${80 + rand() * 240}h${30 + rand() * 80}v${10 + rand() * 30}" fill="none" stroke="#3a3d42" stroke-width="1.5"/>`;
  for (let i = 0; i < 60; i++) svg += `<rect x="${560 + rand() * 100}" y="${100 + rand() * 200}" width="${4 + rand() * 10}" height="${4 + rand() * 8}" fill="#5a5d62"/>`;
  return svg + '</svg>';
}

const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* the text shown for a die: description, or what + how + why joined */
function bodyText(die) {
  const parts = [die.what, die.how, die.why].filter(Boolean);
  const joiner = parts.some((t) => t.includes('\n')) ? '\n' : ' ';
  return die.description || parts.join(joiner);
}

function richText(text) {
  const out = [];
  let list = null;
  String(text || '').split('\n').forEach((raw) => {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)/);
    if (bullet) {
      if (!list) out.push((list = ['<ul>']));
      list.push(`<li>${esc(bullet[1])}</li>`);
    } else {
      list = null;
      if (line) out.push(`<p>${esc(line)}</p>`);
    }
  });
  return out.map((x) => (Array.isArray(x) ? x.join('') + '</ul>' : x)).join('');
}

let projectOrigin = null;
let projectIndex = 0;
let stepping = false;
const pad2 = (n) => String(n).padStart(2, '0');
const hitFor = (die) => [...document.querySelectorAll('#chips .hit')].find((b) => b._die === die) || null;

function replaySwap(dir) {
  const grid = $('p-grid');
  grid.style.setProperty('--dir', dir || 0);
  grid.classList.remove('swap');
  void grid.offsetWidth;
  grid.classList.add('swap');
}

async function fillProject(die) {
  const isSkill = current === 'skills';
  const dies = WAFERS[current].dies;
  projectIndex = dies.indexOf(die);
  $('project').dataset.k = current;
  $('p-count').innerHTML = `<span class="plabel">${esc(WAFERS[current].label)}</span><b>${pad2(projectIndex + 1)}</b> / ${pad2(dies.length)}`;
  $('p-title').textContent = die.heading || die.title;
  $('p-meta').textContent = isSkill ? '' : die.period || '';
  $('p-meta').hidden = !$('p-meta').textContent;
  const role = die.role || die.subtitle || '';
  $('p-role').textContent = role;
  $('p-role').hidden = !role;
  const sections = current === 'projects';
  const parts = [die.what, die.how, die.why].filter(Boolean);
  const text = bodyText(die);
  $('p-desc').hidden = sections || !text;
  $('p-fields').hidden = !sections || !parts.length;
  $('p-desc').innerHTML = richText(text);
  ['what', 'how', 'why'].forEach((k) => {
    $(`p-${k}`).innerHTML = richText(die[k]);
    $(`p-${k}`).parentElement.hidden = !die[k];
  });
  $('p-tags-title').textContent = 'Skills used';
  $('p-tags-title').hidden = isSkill;
  $('p-tags-wrap').hidden = !(die.tags || []).length;
  $('p-tags').innerHTML = (die.tags || []).map((t) => `<span>${esc(t)}</span>`).join('');
  $('project').querySelector('.card-body').scrollTop = 0;

  const photo = $('p-photo');
  photo.className = 'photo';
  photo.innerHTML = '';
  let hasMedia = true;
  if (die.image) {
    const img = new Image();
    img.alt = die.title;
    img.decoding = 'async';
    img.onerror = () => {
      photo.classList.add('generated');
      photo.innerHTML = placeholderDie(die.row * 9 + die.col);
    };
    img.src = die.image;
    photo.appendChild(img);
    if (die.logo && die.logo !== die.image) {
      const logo = new Image();
      logo.className = 'plogo';
      logo.alt = '';
      logo.onerror = () => logo.remove();
      logo.src = die.logo;
      photo.appendChild(logo);
    }
    await Promise.race([img.decode().catch(() => {}), sleep(1500)]);
  } else if (isSkill) {
    photo.classList.add('glyph');
    photo.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${categoryPath(die)}</svg>`;
  } else {
    hasMedia = false;
  }
  $('p-media').hidden = !hasMedia;
  $('p-grid').classList.toggle('solo', !hasMedia);
}

async function openProject(die, originEl) {
  await fillProject(die);
  projectOrigin = originEl || null;
  openOverlay('project');
  replaySwap(0);
  if (projectOrigin && !noMotion()) morph($('project').querySelector('.card'), projectOrigin.getBoundingClientRect(), true);
}

/* prev/next inside the open card; content slides in from the direction of travel */
async function stepProject(delta) {
  if (stepping || !$('project').classList.contains('open')) return;
  const dies = WAFERS[current].dies;
  if (dies.length < 2) return;
  stepping = true;
  const next = dies[(projectIndex + delta + dies.length) % dies.length];
  await fillProject(next);
  projectOrigin = hitFor(next);
  replaySwap(delta);
  stepping = false;
}

/* detail card animates from the clicked die's rect and back on close */
function morph(card, rect, opening) {
  const r = card.getBoundingClientRect();
  const from = `translate(${rect.left - r.left}px, ${rect.top - r.top}px) scale(${rect.width / r.width}, ${rect.height / r.height})`;
  const frames = opening
    ? [{ transform: from, opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1 }]
    : [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: from, opacity: 0 }];
  return card.animate(frames, { duration: opening ? 480 : 340, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
}

function openOverlay(id) {
  lastFocus = document.activeElement;
  const el = $(id);
  el.classList.add('open');
  document.documentElement.classList.add('lock');
  el.querySelector('.close, .btn').focus({ preventScroll: true });
}

function closeOverlays() {
  const proj = $('project');
  const origin = projectOrigin;
  projectOrigin = null;
  const shrink = proj.classList.contains('open') && origin && origin.isConnected && !noMotion();
  let anim = null;
  if (shrink) anim = morph(proj.querySelector('.card'), origin.getBoundingClientRect(), false);
  document.querySelectorAll('.overlay.open').forEach((el) => {
    if (shrink && el === proj) el.style.transitionDuration = '.34s';
    el.classList.remove('open');
  });
  if (anim) anim.finished.finally(() => { anim.cancel(); proj.style.transitionDuration = ''; });
  document.documentElement.classList.remove('lock');
  if (lastFocus) lastFocus.focus({ preventScroll: true });
}

async function copyEmail() {
  const label = $('email-label');
  try {
    await navigator.clipboard.writeText(SITE.email);
    label.textContent = 'Copied to clipboard';
  } catch {
    location.href = `mailto:${SITE.email}`;
  }
  setTimeout(() => (label.textContent = 'Email'), 1800);
}

function bind() {
  document.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => openOverlay(el.dataset.open)));
  document.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeOverlays));
  document.querySelectorAll('.overlay').forEach((el) => el.addEventListener('click', (e) => e.target === el && closeOverlays()));
  $('email-row').addEventListener('click', copyEmail);
  $('p-prev').addEventListener('click', () => stepProject(-1));
  $('p-next').addEventListener('click', () => stepProject(1));
  let sx = 0;
  let sy = 0;
  const card = $('project').querySelector('.card');
  card.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  card.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) stepProject(dx < 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      const open = document.querySelector('.overlay.open');
      if (open) {
        const items = [...open.querySelectorAll('button, a[href]')].filter((el) => el.offsetParent !== null);
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    if (e.key === 'Escape') closeOverlays();
    if (document.querySelector('#project.open') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      stepProject(e.key === 'ArrowRight' ? 1 : -1);
    }
  });
}

function setCurrent(k) { current = k; }

/* ---------- list view ---------- */
function glanceHTML() {
  const rows = (SITE.glance || []).map((r) => `<div class="grow"><dt>${esc(r.label)}</dt><dd>${richText(r.value)}</dd></div>`);
  return `<section class="lsec" aria-labelledby="l-glance"><h2 id="l-glance">At a glance</h2><dl class="grid-dl">${rows.join('')}</dl></section>`;
}

function thumbHTML(k, die) {
  const photo = k === 'projects' ? die.image : die.image && die.image !== die.logo ? die.image : '';
  const logo = !photo && k === 'experience' ? die.logo : '';
  const src = photo || logo;
  if (!src) return '';
  return `<div class="entry-thumb${logo ? ' logo' : ''}"><img data-src="${esc(src)}" alt="" width="120" height="90" decoding="async"></div>`;
}

function entryHTML(k, die) {
  const sub = (k === 'projects' ? die.subtitle : die.role || die.subtitle) || '';
  const award = /\b(1st|2nd|3rd) place\b/i.test(sub);
  const kind = k === 'experience' && die.subtitle ? `<span>${esc(die.subtitle)}</span>` : '';
  const tags = (die.tags || []).length ? `<p class="entry-tags">${esc(die.tags.join(', '))}</p>` : '';
  return `<article class="entry"><p class="entry-when">${esc(die.period || '')}${kind}</p><div class="entry-main"><h3>${esc(die.heading || die.title)}</h3>${sub ? `<p class="entry-sub${award ? ' award' : ''}">${esc(sub)}</p>` : ''}<div class="entry-text rich">${richText(bodyText(die))}</div>${tags}</div>${thumbHTML(k, die)}</article>`;
}

function sectionHTML(k) {
  const w = WAFERS[k];
  const inner = k === 'skills'
    ? `<dl class="grid-dl">${w.dies.map((d) => `<div class="grow"><dt>${esc(d.heading || d.title)}</dt><dd>${esc((d.tags || []).join(', '))}</dd></div>`).join('')}</dl>`
    : `<div class="entries">${w.dies.map((d) => entryHTML(k, d)).join('')}</div>`;
  return `<section class="lsec" id="list-${k}" data-k="${k}" aria-labelledby="l-${k}"><h2 id="l-${k}">${esc(w.label)}</h2>${inner}</section>`;
}

let listBuilt = false;
function ensureList() {
  if (listBuilt) return;
  listBuilt = true;
  $('listview').innerHTML = glanceHTML() + keys.map(sectionHTML).join('');
}

/* list thumbnails only start loading once the list is wanted (or after the intro, when it opens first) */
function hydrateThumbs() {
  document.querySelectorAll('#listview img[data-src]').forEach((img) => {
    img.loading = 'lazy';
    img.onerror = () => img.parentNode.remove();
    img.src = img.dataset.src;
    img.removeAttribute('data-src');
  });
}

/* ---------- view toggle: wafer explorer or list ---------- */
const root = document.documentElement;
const tabButtons = [...document.querySelectorAll('#tabs button[data-k]')];
let view = root.dataset.view === 'list' ? 'list' : 'wafer';
let waferLoaded = false;
let spyLock = false;
let spyTimer = 0;
const headerBottom = () => document.querySelector('.header').getBoundingClientRect().bottom;

/* wafer.js (and three.js) only load once the wafer is actually wanted */
function loadWafer() {
  if (waferLoaded) return;
  waferLoaded = true;
  import('./wafer.js?v=29').catch((err) => { waferLoaded = false; console.error('wafer failed to load', err); });
}

function syncTabs() {
  tabButtons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === current));
}

function setView(next, init) {
  if (next !== 'list' && next !== 'wafer') return;
  const changed = next !== view;
  view = next;
  root.dataset.view = next;
  document.querySelectorAll('#vtoggle [data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === next));
  if (!init) {
    try { localStorage.setItem('view', next); } catch (e) {}
    try { history.replaceState(null, '', next === 'list' ? '#list' : location.pathname + location.search); } catch (e) {}
  }
  if (next === 'wafer') loadWafer();
  if (next === 'list') { ensureList(); if (!init) hydrateThumbs(); } /* on a list-first load the thumbnails wait for the intro */
  if (changed) {
    root.dispatchEvent(new CustomEvent('viewchange', { detail: next }));
    /* the page height changes with the view: keep the toolbar where the reader expects it */
    const top = $('toolbar').getBoundingClientRect().top;
    if (top < headerBottom()) scrollTo({ top: scrollY + top - headerBottom(), behavior: 'auto' });
  }
  if (next === 'list') spy();
  syncTabs();
}

function jump(k) {
  const el = $(`list-${k}`);
  if (!el) return;
  setCurrent(k);
  syncTabs();
  spyLock = true;
  clearTimeout(spyTimer);
  spyTimer = setTimeout(() => { spyLock = false; }, 900);
  el.scrollIntoView({ behavior: noMotion() ? 'auto' : 'smooth', block: 'start' });
}

/* highlight the tab for the section being read */
function spy() {
  if (view !== 'list' || spyLock) return;
  const line = headerBottom() + (innerWidth >= 700 ? 56 : 0) + 48;
  let k = keys[0];
  keys.forEach((key) => { if ($(`list-${key}`).getBoundingClientRect().top <= line) k = key; });
  /* the last section can never reach the top line, so the bottom of the page counts as reading it */
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) k = keys[keys.length - 1];
  if (k !== current) {
    setCurrent(k);
    syncTabs();
  }
}

function bindView() {
  $('vtoggle').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) setView(b.dataset.view);
  });
  tabButtons.forEach((b) => b.addEventListener('click', () => { if (view === 'list') jump(b.dataset.k); }));
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking || view !== 'list') return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; spy(); });
  }, { passive: true });
  addEventListener('hashchange', () => setView(location.hash === '#list' ? 'list' : 'wafer'));
}

setText();
bind();
bindView();
startIntro();
runFab();
/* start fetching every wafer's images now (selected wafer first), in parallel with three.js */
if (view === 'wafer') [current, ...keys.filter((k) => k !== current)].forEach((k) => WAFERS[k].dies.forEach((d) => fetchImage(dieSource(k, d))));
setView(view, true);
/* the list is built right away when it is the first view, otherwise once the name has played */
if (view === 'wafer') fabFirst.then(() => (window.requestIdleCallback ? requestIdleCallback(ensureList, { timeout: 3000 }) : setTimeout(ensureList, 500)));
else fabFirst.then(hydrateThumbs);
addEventListener('beforeprint', () => { ensureList(); hydrateThumbs(); });
