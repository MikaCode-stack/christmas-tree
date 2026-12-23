// Startup and app state: intro -> entering -> tree <-> viewing
import { wait } from './tween.js';
import { createViewer } from './viewer.js';
import { createFallback } from './fallback2d.js';

const MAX_GIFTS = 12;
const FOCUS_VALUES = ['center', 'top', 'bottom', 'left', 'right'];
const LIGHT_VALUES = ['warm', 'multicolor', 'ice'];
const PAPER_PAIRS = [
  ['#b3262e', '#f6e7c1'], ['#2f6f4f', '#e3b04b'], ['#e8d9b5', '#b3262e'],
  ['#3f6c8f', '#f4efe6'], ['#c9973a', '#7a1c22'], ['#8e2a3b', '#e3b04b']
];

const DEFAULTS = {
  intro: { title: '', subtitle: '', gif: './assets/intro.gif', gifAlt: '', button: 'Open' },
  tree: { label: '', hint: 'Tap a present', color: '#1f6137', starColor: '#f2cd6b', lights: 'warm', snow: true, autoRotate: true },
  background: { center: '#edf6fb', edge: '#c6dfef' },
  gifts: [],
  ending: { enabled: true, message: '' }
};

const $ = (id) => document.getElementById(id);

const app = {
  state: 'intro',
  mode: null,       // '3d' or '2d'
  exp: null,        // 3D experience
  fallback: null,   // 2D version
  opened: new Set(),
  viewed: new Set(),
  endingShown: false,
  opening: false,
  cfg: null,
  photos: [],
  reducedMotion: false
};

// ---------- Config ----------

const str = (v, fallback) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
const color = (v, fallback) => (typeof v === 'string' && CSS.supports('color', v.trim()) ? v.trim() : fallback);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

function normalizeConfig(raw) {
  const intro = obj(raw.intro), tree = obj(raw.tree), bg = obj(raw.background), ending = obj(raw.ending);
  let gifts = Array.isArray(raw.gifts) ? raw.gifts.filter((g) => g && typeof g === 'object') : [];
  if (gifts.length > MAX_GIFTS) {
    console.warn(`config.js has ${gifts.length} gifts. Only the first ${MAX_GIFTS} are used.`);
    gifts = gifts.slice(0, MAX_GIFTS);
  }
  const D = DEFAULTS;
  return {
    intro: {
      title: str(intro.title, D.intro.title),
      subtitle: str(intro.subtitle, D.intro.subtitle),
      gif: str(intro.gif, D.intro.gif).trim(),
      gifAlt: str(intro.gifAlt, D.intro.gifAlt),
      button: str(intro.button, D.intro.button).trim() || D.intro.button
    },
    tree: {
      label: str(tree.label, D.tree.label),
      hint: str(tree.hint, D.tree.hint),
      color: color(tree.color, D.tree.color),
      starColor: color(tree.starColor, D.tree.starColor),
      lights: LIGHT_VALUES.includes(tree.lights) ? tree.lights : D.tree.lights,
      snow: bool(tree.snow, D.tree.snow),
      autoRotate: bool(tree.autoRotate, D.tree.autoRotate)
    },
    background: { center: color(bg.center, D.background.center), edge: color(bg.edge, D.background.edge) },
    gifts: gifts.map((g, i) => {
      const [paper, ribbon] = PAPER_PAIRS[i % PAPER_PAIRS.length];
      const focus = str(g.focus, 'center').trim().toLowerCase();
      return {
        photo: str(g.photo, '').trim(),
        alt: str(g.alt, ''),
        caption: str(g.caption, ''),
        paper: color(g.paper, paper),
        ribbon: color(g.ribbon, ribbon),
        focus: FOCUS_VALUES.includes(focus) ? focus : 'center'
      };
    }),
    ending: { enabled: bool(ending.enabled, D.ending.enabled), message: str(ending.message, D.ending.message) }
  };
}

function showConfigError() {
  $('intro').hidden = true;
  $('config-error').hidden = false;
}

// ---------- Boot ----------

function boot() {
  const raw = window.TREE_CONFIG;
  if (!raw || typeof raw !== 'object') {
    showConfigError();
    return;
  }
  let cfg;
  try {
    cfg = app.cfg = normalizeConfig(raw);
  } catch (err) {
    console.warn('config.js could not be read.', err);
    showConfigError();
    return;
  }
  app.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const root = document.documentElement.style;
  root.setProperty('--bg-center', cfg.background.center);
  root.setProperty('--bg-edge', cfg.background.edge);

  buildIntro(cfg);
  buildStageUi(cfg);

  app.photos = cfg.gifts.map((g) => loadPhoto(g.photo));
  app.viewer = createViewer({
    root: $('viewer'),
    reducedMotion: app.reducedMotion,
    onOpened: () => app.exp?.pause(),
    onClosing: () => app.exp?.resume(),
    onClosed: handleViewerClosed
  });

  let readyValue = null;
  const ready = prepare().then((r) => (readyValue = r));
  $('open-button').addEventListener('click', () => onOpen(ready, () => readyValue));

  const ending = $('ending');
  ending.querySelector('.ending__close').addEventListener('click', hideEnding);
  ending.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideEnding(); });
}

function buildIntro(cfg) {
  const title = $('intro-title');
  title.textContent = cfg.intro.title;
  title.hidden = !cfg.intro.title;
  const sub = $('intro-subtitle');
  sub.textContent = cfg.intro.subtitle;
  sub.hidden = !cfg.intro.subtitle;
  $('open-button').querySelector('.btn__label').textContent = cfg.intro.button;

  const gif = $('intro-gif');
  const placeholder = $('intro-gif-placeholder');
  const fail = () => { gif.hidden = true; placeholder.hidden = false; };
  if (!cfg.intro.gif) { fail(); return; }
  gif.alt = cfg.intro.gifAlt;
  gif.addEventListener('load', () => { gif.hidden = false; placeholder.hidden = true; }, { once: true });
  gif.addEventListener('error', fail, { once: true });
  gif.src = cfg.intro.gif;
}

function buildStageUi(cfg) {
  const label = $('tree-label');
  label.textContent = cfg.tree.label;
  label.hidden = !cfg.tree.label;
  label.tabIndex = -1;
  const hint = $('tree-hint');
  hint.textContent = cfg.tree.hint;
  hint.hidden = !cfg.tree.hint || !cfg.gifts.length;

  const list = $('gift-buttons');
  app.giftButtons = cfg.gifts.map((g, i) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `Open present ${i + 1}`;
    btn.addEventListener('click', () => activate(i));
    btn.addEventListener('focus', () => app.exp?.focusGift(i));
    btn.addEventListener('blur', () => app.exp?.focusGift(-1));
    li.append(btn);
    list.append(li);
    return btn;
  });
}

function loadPhoto(src) {
  return new Promise((resolve) => {
    if (!src) { resolve({ ok: false, img: null }); return; }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve({ ok: true, img });
    img.onerror = () => resolve({ ok: false, img: null });
    img.src = src;
  });
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

async function prepare() {
  const forced = new URLSearchParams(location.search).get('fallback') === '1';
  if (forced || !hasWebGL()) return { mode: '2d' };
  try {
    const { createExperience } = await import('./scene.js');
    const exp = await createExperience({
      canvas: $('scene'),
      cfg: app.cfg,
      photos: app.photos,
      reducedMotion: app.reducedMotion,
      hooks: {
        canInteract: () => app.state === 'tree',
        onTap: (i, type) => (type === 'polaroid' ? view(i) : activate(i)),
        onReveal: revealStageUi,
        onFatal: switchTo2d
      }
    });
    if (new URLSearchParams(location.search).get('debug') === '1') window.__tree = exp;
    return { mode: '3d', exp };
  } catch (err) {
    console.warn('The 3D tree could not start, so the 2D version is shown instead.', err);
    return { mode: '2d' };
  }
}

// ---------- Flow ----------

async function onOpen(ready, getReady) {
  if (app.state !== 'intro' || app.opening) return;
  app.opening = true;
  const btn = $('open-button');
  if (!getReady()) {
    btn.classList.add('is-loading');
    btn.setAttribute('aria-busy', 'true');
  }
  const result = await ready;
  btn.classList.remove('is-loading');
  btn.removeAttribute('aria-busy');

  app.state = 'entering';
  const intro = $('intro');
  intro.classList.add('is-leaving');
  await wait(app.reducedMotion ? 0.3 : 0.4);
  intro.hidden = true;
  $('stage-ui').hidden = false;

  if (result.mode === '3d') {
    app.mode = '3d';
    app.exp = result.exp;
    try {
      await app.exp.playEntrance();
    } catch (err) {
      console.warn('The entrance failed, showing the 2D version.', err);
      switchTo2d();
    }
  } else {
    start2d();
    revealStageUi();
  }
  if (app.state === 'entering') app.state = 'tree';
  $('tree-label').focus({ preventScroll: true });
}

function start2d() {
  app.mode = '2d';
  $('gift-buttons').hidden = true;
  app.fallback = createFallback({
    root: $('fallback'),
    cfg: app.cfg,
    photos: app.photos,
    opened: app.opened,
    onActivate: (i) => activate(i)
  });
  app.fallback.show();
}

function switchTo2d() {
  if (app.mode === '2d') return;
  try { app.exp?.dispose(); } catch { /* already gone */ }
  app.exp = null;
  start2d();
  revealStageUi();
  if (app.state === 'entering') app.state = 'tree';
}

function revealStageUi() {
  $('stage-ui').classList.add('is-shown');
}

function surface() {
  return app.mode === '3d' ? app.exp : app.fallback;
}

function activate(i) {
  if (app.state !== 'tree') return;
  if (!app.opened.has(i)) openGift(i);
  else view(i);
}

function openGift(i) {
  app.opened.add(i);
  surface()?.openGift(i);
  app.giftButtons[i].textContent = `View photo ${i + 1}${app.cfg.gifts[i].alt ? `: ${app.cfg.gifts[i].alt}` : ''}`;
  if (app.opened.size === 1 && !app.viewed.size) setHint('Now tap the photo');
}

function setHint(text) {
  const hint = $('tree-hint');
  if (hint.hidden) return;
  hint.textContent = text;
  hint.classList.remove('is-bumped');
  void hint.offsetWidth;
  hint.classList.add('is-bumped');
}

function view(i) {
  if (app.state !== 'tree' || !app.opened.has(i)) {
    if (app.state === 'tree') activate(i);
    return;
  }
  app.state = 'viewing';
  app.viewed.add(i);
  $('tree-hint').classList.add('is-gone');
  const gift = app.cfg.gifts[i];
  const s = surface();
  app.viewer.open({
    src: gift.photo,
    alt: gift.alt,
    text: gift.caption,
    fromRect: s?.getScreenRect(i),
    getReturnRect: () => surface()?.getScreenRect(i)
  }).then((shown) => {
    if (!shown && app.state === 'viewing' && !app.viewer.isOpen) app.state = 'tree';
  });
}

function handleViewerClosed() {
  app.state = 'tree';
  const all = app.cfg.gifts.length > 0 && app.viewed.size === app.cfg.gifts.length;
  if (all && !app.endingShown && app.cfg.ending.enabled && app.cfg.ending.message) {
    app.endingShown = true;
    showEnding();
  }
}

function showEnding() {
  const ending = $('ending');
  $('ending-message').textContent = app.cfg.ending.message;
  ending.hidden = false;
  requestAnimationFrame(() => ending.classList.add('is-open'));
  app.exp?.burst();
  setTimeout(() => ending.querySelector('.ending__close').focus({ preventScroll: true }), 50);
}

function hideEnding() {
  const ending = $('ending');
  ending.classList.remove('is-open');
  setTimeout(() => { ending.hidden = true; }, 450);
  $('tree-label').focus({ preventScroll: true });
}

boot();
