const $ = (id) => document.getElementById(id);
const keys = Object.keys(WAFERS);
const CENTER = 8;

let current = keys[0];
let currentView = 'wafer';
let activeDieIndex = -1;
let switching = false;
let lastFocus = null;
let zoomed = false;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sleep = wait;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* Minimalist etched silicon MEMS / IC test-structure motifs for Skills dies */
const DIE_PATTERNS = [
  '<rect x="6" y="6" width="52" height="36" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M14 14h14v20H14zM36 14h14v20H36zM28 24h8" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  '<path d="M8 10h48M8 18h48M8 26h48M8 34h48" stroke="currentColor" stroke-width="1.2"/><rect x="16" y="14" width="10" height="16" fill="#fff" stroke="currentColor" stroke-width="1.3"/><rect x="38" y="14" width="10" height="16" fill="#fff" stroke="currentColor" stroke-width="1.3"/>',
  '<path d="M8 24h10l4-10 6 20 6-20 6 20 4-10h12" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="18" cy="24" r="2.2" fill="currentColor"/><circle cx="46" cy="24" r="2.2" fill="currentColor"/>',
  '<rect x="18" y="10" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="25" y="17" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M24 4v6M32 4v6M40 4v6M24 38v6M32 38v6M40 38v6M12 18h6M12 24h6M12 30h6M46 18h6M46 24h6M46 30h6" stroke="currentColor" stroke-width="1.2"/>',
  '<path d="M10 34h44M14 26h36M18 18h28M22 10h20" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10 34v5h44v-5" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  '<circle cx="32" cy="24" r="16" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="32" cy="24" r="9" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M10 24h44M32 4v40" stroke="currentColor" stroke-width="1" stroke-dasharray="2 2"/>',
  '<path d="M10 12h12v24h10V12h10v24h12" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="10" cy="12" r="2.3" fill="currentColor"/><circle cx="54" cy="36" r="2.3" fill="currentColor"/>',
  '<rect x="8" y="8" width="48" height="32" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M16 8v32M24 8v32M32 8v32M40 8v32M48 8v32" stroke="currentColor" stroke-width="1" opacity=".6"/><circle cx="32" cy="24" r="6" fill="#fff" stroke="currentColor" stroke-width="1.4"/>'
];

function patternSvg(index) {
  const path = DIE_PATTERNS[index % DIE_PATTERNS.length];
  return `<svg class="die-pattern" viewBox="0 0 64 48" aria-hidden="true">${path}</svg>`;
}

function imgHtml(src, cls) {
  return `<img class="${cls}" src="${src}" alt="" loading="lazy" onerror="this.remove()">`;
}

function dieMarks(die, wafer, index) {
  if (wafer === 'skills') {
    return { kind: 'pattern', html: patternSvg(index), thumb: patternSvg(index) };
  }
  if (die.logo) {
    return { kind: 'logo', html: imgHtml(die.logo, 'die-logo'), thumb: imgHtml(die.logo, 'is-logo') };
  }
  if (die.image) {
    return { kind: 'photo', html: imgHtml(die.image, 'die-photo'), thumb: imgHtml(die.image, '') };
  }
  return { kind: 'pattern', html: patternSvg(index), thumb: patternSvg(index) };
}

/* Original photolithography hero animation */
const FAB_STEPS = [
  ['Substrate', 400], ['Deposition', 650], ['Spin coat', 600], ['Mask align', 550], ['Exposure', 850],
  ['Bake', 450], ['Develop', 600], ['Etch', 700], ['Strip', 650]
];
const FAB_SLOW = 0.9;
const FAB_REPLAY_MS = 9000;
const FAB_LEAD_MS = 1500;
const FAB_TAIL_MS = 1500;
let heroInView = true;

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

async function playFab(hero) {
  let skipped = false;
  let wake = null;
  const skip = () => {
    skipped = true;
    if (wake) wake();
  };
  ['pointerdown', 'keydown'].forEach((type) => addEventListener(type, skip, { once: true }));
  const pause = (ms) => new Promise((resolve) => {
    wake = resolve;
    setTimeout(resolve, ms);
  });
  for (let i = 0; i < FAB_STEPS.length && !skipped; i++) {
    hero.dataset.stage = i;
    showStep(i);
    await pause(FAB_STEPS[i][1] * FAB_SLOW);
  }
  ['pointerdown', 'keydown'].forEach((type) => removeEventListener(type, skip));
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
  if (!hero.querySelector('.fab-layers')) return;
  new IntersectionObserver(([entry]) => (heroInView = entry.isIntersecting), { threshold: 0.6 }).observe(hero);
  await Promise.race([document.fonts.ready, sleep(1500)]);
  const idle = () => !document.hidden && heroInView && !document.querySelector('.overlay.open');
  const steps = $('fab-steps');
  for (;;) {
    while (!idle()) await sleep(400);
    standby();
    steps.classList.add('show');
    await sleep(FAB_LEAD_MS);
    await playFab(hero);
    await sleep(FAB_TAIL_MS);
    steps.classList.remove('show');
    await sleep(FAB_REPLAY_MS - FAB_TAIL_MS);
    while (!idle()) await sleep(400);
    await resetFab(hero);
  }
}

/* 3D interactive tilt + live optical thin-film diffraction canvas */
const WAFER_PALETTES = {
  projects: [
    'rgba(129, 140, 248, 0.36)',
    'rgba(56, 189, 248, 0.34)',
    'rgba(192, 132, 252, 0.28)',
    'rgba(165, 243, 252, 0.32)'
  ],
  experience: [
    'rgba(52, 211, 153, 0.36)',
    'rgba(45, 212, 191, 0.34)',
    'rgba(56, 189, 248, 0.28)',
    'rgba(167, 243, 208, 0.32)'
  ],
  skills: [
    'rgba(250, 204, 21, 0.32)',
    'rgba(251, 146, 60, 0.28)',
    'rgba(244, 114, 182, 0.22)',
    'rgba(253, 230, 138, 0.30)'
  ]
};

const tilt = { curX: 2.5, curY: -2, targetX: 2.5, targetY: -2, hover: false, lx: 36, ly: 26, curLx: 36, curLy: 26 };
let fxCtx = null;
let fxSize = 480;

function initWaferFx() {
  const canvas = $('wafer-fx');
  if (!canvas) return;
  canvas.width = fxSize;
  canvas.height = fxSize;
  fxCtx = canvas.getContext('2d');
}

function drawWaferFx() {
  if (!fxCtx) return;
  const ctx = fxCtx;
  const s = fxSize;
  const cx = s / 2;
  const cy = s / 2;
  const pal = WAFER_PALETTES[current] || WAFER_PALETTES.projects;

  ctx.clearRect(0, 0, s, s);

  const lx = (tilt.curLx / 100) * s;
  const ly = (tilt.curLy / 100) * s;
  const angle = Math.atan2(ly - cy, lx - cx);

  // 1. Broad, soft thin-film oxide interference gradient across silicon (no harsh rays or spotlight)
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.72;
  const bandGrad = ctx.createLinearGradient(
    cx - Math.cos(angle) * cx,
    cy - Math.sin(angle) * cy,
    cx + Math.cos(angle) * cx,
    cy + Math.sin(angle) * cy
  );
  const shift = tilt.curY * 0.01;
  bandGrad.addColorStop(0, 'rgba(15, 23, 42, 0)');
  bandGrad.addColorStop(Math.max(0.08, 0.24 + shift), pal[0]);
  bandGrad.addColorStop(Math.max(0.18, 0.50 + shift), pal[1]);
  bandGrad.addColorStop(Math.min(0.90, 0.76 + shift), pal[2]);
  bandGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(0, 0, s, s);
  ctx.restore();

  // 2. Subtle concentric wafer spin-polish micro-rings
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  for (let r = 36; r < cx; r += 26) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function tick3D() {
  const stage = $('stage');
  if (stage && !stage.hidden) {
    const canTilt = !zoomed && !switching && !reduceMotion();
    if (!canTilt) {
      tilt.targetX = 0;
      tilt.targetY = 0;
      tilt.lx = 36;
      tilt.ly = 26;
    } else if (!tilt.hover) {
      // Calm resting 3D angle and steady overhead light
      tilt.targetX = 2.5;
      tilt.targetY = -2;
      tilt.lx = 36;
      tilt.ly = 26;
    }

    tilt.curX += (tilt.targetX - tilt.curX) * 0.08;
    tilt.curY += (tilt.targetY - tilt.curY) * 0.08;
    tilt.curLx += (tilt.lx - tilt.curLx) * 0.08;
    tilt.curLy += (tilt.ly - tilt.curLy) * 0.08;

    stage.style.setProperty('--rx', `${tilt.curX.toFixed(2)}deg`);
    stage.style.setProperty('--ry', `${tilt.curY.toFixed(2)}deg`);
    stage.style.setProperty('--sx', `${(-tilt.curY * 1.4).toFixed(1)}px`);
    stage.style.setProperty('--sy', `${(14 + tilt.curX * 1.2).toFixed(1)}px`);

    const spec = $('wafer-specular');
    if (spec) {
      spec.style.setProperty('--lx', `${tilt.curLx.toFixed(1)}%`);
      spec.style.setProperty('--ly', `${tilt.curLy.toFixed(1)}%`);
    }

    drawWaferFx();
  }
  requestAnimationFrame(tick3D);
}

/* Site & wafer setup */
function setText() {
  document.title = `${SITE.name} | ${SITE.role}`;
  $('brand-name').textContent = SITE.brand;
  buildHero();
  $('hero-headline').textContent = SITE.headline;
  $('hero-summary').textContent = SITE.summary;
  $('hero-photo').src = SITE.photo;
  $('email-value').textContent = SITE.email;
  $('linkedin-value').textContent = SITE.linkedin.replace(/^https?:\/\//, '');
  $('linkedin-row').href = SITE.linkedin;
}

function getGridBounds() {
  const dies = keys.flatMap((k) => WAFERS[k].dies);
  const maxOffset = dies.reduce(
    (acc, d) => Math.max(acc, Math.abs(d.row - CENTER), Math.abs(d.col - CENTER)),
    5
  );
  return { min: CENTER - maxOffset, max: CENTER + maxOffset, size: maxOffset * 2 + 1 };
}

function buildWafer() {
  const { min, max, size } = getGridBounds();
  const grid = $('grid');
  grid.style.setProperty('--cols', size);
  let html = '';
  for (let r = min; r <= max; r++) {
    for (let c = min; c <= max; c++) {
      html += `<div class="cell" id="cell-${r}-${c}" data-pos="${r},${c}"></div>`;
    }
  }
  grid.innerHTML = html;
  $('layers').innerHTML = keys
    .map((k) => `<div class="sheen sheen-${k}" data-wafer="${k}"></div>`)
    .join('');
}

function buildDock() {
  $('tabs').innerHTML = '<span class="thumb" id="tab-pill"></span>' + keys
    .map((k) => `
      <button class="tab" type="button" data-wafer="${k}" aria-pressed="false">
        <span class="mini mini-${k}"><span class="mini-sheen"></span><span class="mini-cells">${'<i></i>'.repeat(9)}</span></span>
        <span class="tab-label">${WAFERS[k].label}</span>
      </button>`)
    .join('');
}

function movePill() {
  const tab = document.querySelector('.tab.on');
  const pill = $('tab-pill');
  if (!tab || !pill) return;
  pill.style.setProperty('--x', `${tab.offsetLeft}px`);
  pill.style.setProperty('--w', `${tab.offsetWidth}px`);
}

function applyTabs(key) {
  document.querySelectorAll('.tab').forEach((el) => {
    const active = el.dataset.wafer === key;
    el.classList.toggle('on', active);
    el.setAttribute('aria-pressed', active);
  });
  $('controls').dataset.wafer = key;
  movePill();
}

function applyTheme(key) {
  document.querySelectorAll('#layers [data-wafer]').forEach((el) => {
    el.classList.toggle('on', el.dataset.wafer === key);
  });
  $('stage').dataset.aura = key;
}

function defaultReadout() {
  const noun = WAFERS[current].label.toLowerCase();
  const count = WAFERS[current].dies.length;
  return zoomed
    ? `${count} ${noun} · Click any die to inspect`
    : `${count} ${noun} · Click a die to inspect, or switch to 5×`;
}

function updateHint(text) {
  $('scope-hint').textContent = text || defaultReadout();
}

function showTooltip(btn, die) {
  if (zoomed || currentView !== 'wafer') return;
  const tip = $('die-tooltip');
  const stageRect = $('stage').getBoundingClientRect();
  const btnRect = btn.getBoundingClientRect();
  const sub = current === 'skills'
    ? (die.tags || []).slice(0, 2).join(', ')
    : (die.role || die.subtitle || '');
  tip.innerHTML = `${esc(die.heading || die.title)}${sub ? `<span>${esc(sub)}</span>` : ''}`;
  tip.style.left = `${btnRect.left - stageRect.left + btnRect.width / 2}px`;
  tip.style.top = `${btnRect.top - stageRect.top}px`;
  tip.classList.add('show');
}

function hideTooltip() {
  $('die-tooltip').classList.remove('show');
}

function fillDies(key) {
  hideTooltip();
  document.querySelectorAll('.cell').forEach((cell) => {
    cell.innerHTML = '';
    cell.classList.remove('has-die');
  });

  WAFERS[key].dies.forEach((die, i) => {
    const cell = $(`cell-${die.row}-${die.col}`);
    if (!cell) return;
    cell.classList.add('has-die');
    const marks = dieMarks(die, key, i);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'die' + (key === 'skills' ? ' is-skill' : '');
    btn.title = die.heading || die.title;
    btn.setAttribute('aria-label', `Inspect ${die.heading || die.title}`);

    const titleStr = String(die.title || '');
    const longestWord = Math.max(...titleStr.split(/\s+/).map((w) => w.length));
    const titleCls = longestWord > 11 || titleStr.length > 15 ? 'die-title is-long' : 'die-title';
    const subText = key === 'skills'
      ? (die.tags || []).slice(0, 2).join(' · ')
      : (die.subtitle || die.period || '');
    const subHtml = subText ? `<span class="die-sub">${esc(subText)}</span>` : '';

    btn.innerHTML = `
      <span class="die-inner"><span class="die-body">
        <span class="die-mark">${marks.html}</span>
        <span class="die-text">
          <span class="${titleCls}">${esc(die.title)}</span>
          ${subHtml}
        </span>
      </span></span>`;

    const hoverLabel = [die.heading || die.title, die.role || die.subtitle, die.period].filter(Boolean).join(' · ');
    btn.addEventListener('mouseenter', () => {
      updateHint(hoverLabel);
      showTooltip(btn, die);
    });
    btn.addEventListener('focus', () => {
      updateHint(hoverLabel);
      showTooltip(btn, die);
    });
    btn.addEventListener('mouseleave', () => {
      updateHint();
      hideTooltip();
    });
    btn.addEventListener('blur', () => {
      updateHint();
      hideTooltip();
    });
    btn.addEventListener('click', () => openProject(die, i));
    cell.appendChild(btn);
  });
}

function fillIndex(key) {
  const container = $('index-view');
  const dies = WAFERS[key].dies;
  container.innerHTML = dies.map((die, i) => {
    const marks = dieMarks(die, key, i);
    const title = die.heading || die.title;
    const sub = key === 'skills'
      ? (die.tags || []).join(' · ')
      : [die.role || die.subtitle, die.tags && die.tags.length ? die.tags.slice(0, 3).join(' · ') : ''].filter(Boolean).join(' — ');
    const right = key === 'skills' ? `(${die.row},${die.col})` : (die.period || '');
    return `
      <button class="index-row" type="button" data-index="${i}">
        <span class="index-thumb">${marks.thumb}</span>
        <span class="index-main">
          <div class="index-title">${esc(title)}</div>
          ${sub ? `<div class="index-sub">${esc(sub)}</div>` : ''}
        </span>
        <span class="index-period">${esc(right)}</span>
      </button>`;
  }).join('');

  container.querySelectorAll('.index-row').forEach((row) => {
    row.addEventListener('click', () => {
      const idx = Number(row.dataset.index);
      openProject(dies[idx], idx);
    });
  });
}

function setView(view) {
  currentView = view;
  const isWafer = view === 'wafer';
  $('controls').dataset.view = view;
  $('stage').hidden = !isWafer;
  $('index-view').hidden = isWafer;
  document.querySelectorAll('.view-btn').forEach((btn) => {
    const active = btn.dataset.view === view;
    btn.classList.toggle('on', active);
    btn.setAttribute('aria-pressed', active);
  });
  updateHint();
}

function setZoom(on) {
  if (currentView !== 'wafer') setView('wafer');
  zoomed = on;
  hideTooltip();
  $('stage').classList.toggle('zoomed', on);
  document.querySelectorAll('.scope-btn').forEach((btn) => {
    const active = (btn.dataset.zoom === '1') === on;
    btn.classList.toggle('on', active);
    btn.setAttribute('aria-pressed', active);
  });
  updateHint();
}

async function switchWafer(key, step) {
  if (key === current || switching) return;
  switching = true;
  hideTooltip();
  const dir = step || (keys.indexOf(key) > keys.indexOf(current) ? 1 : -1);
  const quick = reduceMotion() || currentView !== 'wafer';
  applyTabs(key);

  if (zoomed && currentView === 'wafer') {
    setZoom(false);
    await wait(quick ? 0 : 620);
  }

  const flipper = $('flipper');
  const halo = document.querySelector('.halo');
  const stage = $('stage');
  const AXIS = 'rotate3d(1, -1, 0,';
  stage.classList.add('flipping');

  if (!quick) {
    halo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' });
    await flipper.animate(
      [{ transform: `${AXIS} 0deg)` }, { transform: `${AXIS} ${90 * dir}deg)` }],
      { duration: 220, easing: 'cubic-bezier(.5, 0, .9, .6)', fill: 'forwards' }
    ).finished;
  }

  current = key;
  applyTheme(key);
  fillDies(key);
  fillIndex(key);
  updateHint();

  if (!quick) {
    halo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    await flipper.animate(
      [{ transform: `${AXIS} ${-90 * dir}deg)` }, { transform: `${AXIS} 0deg)` }],
      { duration: 300, easing: 'cubic-bezier(.1, .5, .25, 1)' }
    ).finished;
  }

  flipper.getAnimations().forEach((a) => a.cancel());
  halo.getAnimations().forEach((a) => a.cancel());
  stage.classList.remove('flipping');
  switching = false;
}

function cycle(step) {
  switchWafer(keys[(keys.indexOf(current) + step + keys.length) % keys.length], step);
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

function populateProject(die, index) {
  activeDieIndex = index;
  const isSkill = current === 'skills';
  $('p-title').textContent = die.heading || die.title;
  const metaParts = isSkill
    ? [`Die (${die.row}, ${die.col})`]
    : [die.role || die.subtitle, die.period, `Die (${die.row}, ${die.col})`].filter(Boolean);
  $('p-meta').textContent = metaParts.join(' · ');

  const parts = [die.what, die.how, die.why].filter(Boolean);
  const text = die.description || parts.join('\n');
  $('p-desc').hidden = !text;
  $('p-desc').innerHTML = richText(text);

  const tags = die.tags || [];
  $('p-tags-title').textContent = isSkill ? 'Capabilities & tools' : 'Tools & methods';
  $('p-tags-wrap').hidden = !tags.length;
  $('p-tags').innerHTML = tags.map((t) => `<span>${esc(t)}</span>`).join('');

  const photo = $('p-photo');
  photo.hidden = !die.image;
  photo.innerHTML = '';
  if (die.image) {
    const img = new Image();
    img.alt = die.heading || die.title;
    img.decoding = 'async';
    img.src = die.image;
    img.onerror = () => { photo.hidden = true; };
    photo.appendChild(img);
  }
  $('project').querySelector('.card-body').scrollTop = 0;
}

function openProject(die, index) {
  populateProject(die, index);
  openOverlay('project');
}

function stepProject(delta) {
  const dies = WAFERS[current].dies;
  if (!dies.length) return;
  const nextIdx = (activeDieIndex + delta + dies.length) % dies.length;
  populateProject(dies[nextIdx], nextIdx);
}

function openOverlay(id) {
  lastFocus = document.activeElement;
  const el = $(id);
  el.classList.add('open');
  document.documentElement.classList.add('lock');
  const target = el.querySelector('.close-btn');
  if (target) target.focus({ preventScroll: true });
}

function closeOverlays() {
  document.querySelectorAll('.overlay.open').forEach((el) => el.classList.remove('open'));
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
  $('tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) switchWafer(tab.dataset.wafer);
  });
  document.querySelectorAll('.scope-btn').forEach((btn) => {
    btn.addEventListener('click', () => setZoom(btn.dataset.zoom === '1'));
  });
  document.querySelectorAll('.view-btn').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });
  $('p-prev').addEventListener('click', () => stepProject(-1));
  $('p-next').addEventListener('click', () => stepProject(1));
  document.querySelectorAll('[data-open]').forEach((el) => {
    el.addEventListener('click', () => openOverlay(el.dataset.open));
  });
  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', closeOverlays);
  });
  document.querySelectorAll('.overlay').forEach((el) => {
    el.addEventListener('click', (e) => e.target === el && closeOverlays());
  });
  $('email-row').addEventListener('click', copyEmail);

  const stage = $('stage');
  stage.addEventListener('pointermove', (e) => {
    if (zoomed || e.pointerType === 'touch') return;
    const rect = stage.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    tilt.hover = true;
    tilt.targetX = -ny * 5.5;
    tilt.targetY = nx * 5.5;
    tilt.lx = 42 + nx * 12;
    tilt.ly = 34 + ny * 12;
  });
  stage.addEventListener('pointerleave', () => {
    tilt.hover = false;
  });

  document.addEventListener('keydown', (e) => {
    const open = document.querySelector('.overlay.open');
    if (e.key === 'Tab' && open) {
      const items = [...open.querySelectorAll('button, a[href]')].filter((el) => el.offsetParent !== null);
      if (items.length) {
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
    if (open) {
      if (open.id === 'project' && e.key === 'ArrowLeft') stepProject(-1);
      if (open.id === 'project' && e.key === 'ArrowRight') stepProject(1);
      return;
    }
    if (e.key === 'ArrowLeft') cycle(-1);
    if (e.key === 'ArrowRight') cycle(1);
  });
}

setText();
buildWafer();
buildDock();
applyTabs(current);
applyTheme(current);
fillDies(current);
fillIndex(current);
setView('wafer');
updateHint();
initWaferFx();
bind();

document.fonts.ready.then(() => {
  movePill();
});
requestAnimationFrame(() => {
  document.querySelectorAll('.thumb').forEach((t) => t.classList.add('ready'));
  requestAnimationFrame(tick3D);
});
window.addEventListener('resize', movePill);
if (new URLSearchParams(location.search).has('grid')) $('grid').classList.add('grid-debug');
runFab();
