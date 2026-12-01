import './styles/base.css';
import './styles/crt.css';
import './styles/frame.css';
import './styles/screens.css';

import { menu } from './config/menu.js';
import { defaultScene } from './config/scenes.js';
import * as content from './content/portfolio.js';
import { isMuted, onMuteChange, setMuted, sfx, unlockAudio } from './core/audio.js';
import { createBackground } from './core/background.js';
import { createCRT } from './core/crt.js';
import { initInput } from './core/input.js';
import { createFrame } from './ui/frame.js';
import { icons } from './ui/icons.js';
import { hubScreen, menuScreen, screenTypes, titleScreen } from './screens/index.js';

const $ = (s) => document.querySelector(s);
const VISITED_KEY = 'rp-visited';
const hubQuery = window.matchMedia('(min-aspect-ratio: 8/5) and (min-height: 600px)');
const settle = (promise, ms) => Promise.race([promise, new Promise((r) => setTimeout(r, ms))]);

const bg = createBackground($('#bg-canvas'), $('#bg-media'));
const crt = createCRT({ screen: $('#screen'), crt: $('#crt'), noise: $('#fx-noise'), dip: $('#fx-dip') });
const frame = createFrame($('#ui'), { onAction: (a) => dispatch(a) });

const states = new Map();
const trail = [];
let histIndex = 0;
let current = null;
let busy = false;
let pending = null;

const tourIds = menu.filter((m) => m.type !== 'extras').map((m) => m.id);
let visited = new Set();
try {
  visited = new Set(JSON.parse(localStorage.getItem(VISITED_KEY) || '[]'));
} catch {}

const tourProgress = () => tourIds.filter((id) => visited.has(id)).length / Math.max(1, tourIds.length);
const isUnlocked = (key) => key !== 'tour' || tourProgress() >= 1;

function markVisited(id) {
  if (visited.has(id)) return;
  const before = isUnlocked('tour');
  visited.add(id);
  try {
    localStorage.setItem(VISITED_KEY, JSON.stringify([...visited]));
  } catch {}
  if (!before && isUnlocked('tour')) {
    setTimeout(() => {
      sfx.unlock();
      frame.toast('Bonus unlocked · Check Extras', 'toast--gold');
    }, 700);
  }
}

const parse = (hash) =>
  hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent);
const keyOf = (route) => route.join('/');
const urlOf = (route) => (route.length ? `#/${route.join('/')}` : location.pathname + location.search);
const parentOf = (route) => (route.length > 1 ? route.slice(0, -1) : route[0] === 'menu' ? [] : ['menu']);

const isHubRoute = (route) => route[0] === 'menu' || menu.some((m) => m.id === route[0]);

function stateFor(key) {
  if (!states.has(key)) states.set(key, {});
  return states.get(key);
}

function makeCtx(route, overrides = {}) {
  const item = menu.find((m) => m.id === route[0]);
  return {
    route,
    item,
    param: route[1],
    data: item ? content[item.data] : null,
    state: stateFor(keyOf(route)),
    menuState: () => stateFor('menu'),
    menu,
    bg,
    crt,
    sfx,
    go: (path) => navigate(parse(path)),
    back,
    exit: () => back([]),
    replace: replaceRoute,
    section: sectionScreen,
    info: frame.info,
    toast: frame.toast,
    setHints: frame.setHints,
    setHeading: frame.setHeading,
    isUnlocked,
    tourProgress,
    ...overrides,
  };
}

function sectionScreen(route, overrides) {
  const item = menu.find((m) => m.id === route[0]);
  const factory = item && screenTypes[item.type];
  return factory ? factory(makeCtx(route, overrides)) : null;
}

function build(route) {
  if (!route.length) return titleScreen(makeCtx(route));
  if (hubQuery.matches && isHubRoute(route)) return hubScreen(makeCtx(route));
  if (route[0] === 'menu') return menuScreen(makeCtx(route));
  return sectionScreen(route);
}

function replaceRoute(route) {
  trail[histIndex] = keyOf(route);
  history.replaceState({ i: histIndex }, '', urlOf(route));
  if (current) current.route = route;
  if (route[0] && route[0] !== 'menu') markVisited(route[0]);
}

function navigate(route) {
  histIndex += 1;
  trail.length = histIndex;
  trail[histIndex] = keyOf(route);
  history.pushState({ i: histIndex }, '', urlOf(route));
  show(route, 'forward');
}

function back(target) {
  if (!current?.route.length) return;
  const parent = target ?? parentOf(current.route);
  sfx.back();
  if (histIndex > 0 && trail[histIndex - 1] === keyOf(parent)) {
    history.back();
    return;
  }
  trail[histIndex] = keyOf(parent);
  history.replaceState({ i: histIndex }, '', urlOf(parent));
  show(parent, 'back');
}

window.addEventListener('popstate', (e) => {
  const i = e.state?.i ?? 0;
  const dir = i < histIndex ? 'back' : 'forward';
  histIndex = i;
  show(parse(location.hash), dir);
});

async function show(route, dir, { instant = false } = {}) {
  if (busy) {
    pending = { route, dir };
    return;
  }
  if (current?.screen.hub && hubQuery.matches && route.length && isHubRoute(route) && current.screen.route(route, dir)) {
    current.route = route;
    if (route[0] !== 'menu') markVisited(route[0]);
    return;
  }
  const screen = build(route);
  if (!screen) {
    const fallback = route.length > 1 ? route.slice(0, 1) : ['menu'];
    history.replaceState({ i: histIndex }, '', urlOf(fallback));
    trail[histIndex] = keyOf(fallback);
    return show(fallback, dir, { instant });
  }
  busy = true;
  const prev = current;
  const logoFrom = prev?.screen.mode === 'title' ? prev.screen.logoRect?.() : null;
  if (prev && !instant) {
    if (dir === 'forward') crt.glitch(0.6);
    await settle(frame.out(dir), 450);
  }
  prev?.screen.unmount?.();

  frame.setMode(screen.mode || 'screen');
  frame.setHeading(screen.heading);
  frame.setHints(screen.hints);
  frame.info('');
  bg.setScene(screen.scene || defaultScene);
  frame.stage.replaceChildren();
  current = { route, screen };
  screen.mount(frame.stage);
  if (route[0] && route[0] !== 'menu') markVisited(route[0]);
  document.title = screen.heading && screen.mode !== 'menu' ? `${screen.heading} · ${content.owner.short} ${content.owner.tagline}` : `${content.owner.short} ${content.owner.tagline}`;

  if (!instant) await settle(frame.enter(dir, { logoFrom }), 900);
  busy = false;
  if (pending) {
    const p = pending;
    pending = null;
    show(p.route, p.dir);
  }
}

function toggleFullscreen() {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) document.exitFullscreen();
  else $('#tv').requestFullscreen().catch(() => {});
}

function dispatch(action, meta = {}) {
  unlockAudio();
  if (action === 'mute') {
    setMuted(!isMuted());
    return;
  }
  if (action === 'fullscreen') {
    toggleFullscreen();
    return;
  }
  if (busy || !current) return;
  if (current.screen.handle?.(action, meta)) return;
  if (action === 'back') back();
}

hubQuery.addEventListener('change', () => {
  if (current?.route.length) show(current.route, 'forward', { instant: true });
});

initInput(dispatch, {
  onAnyKey: () => {
    if (current?.screen.anyKey) dispatch('select');
  },
});
window.addEventListener('pointerdown', unlockAudio, true);

const soundBtn = $('#sound-toggle');
soundBtn.addEventListener('click', () => {
  unlockAudio();
  setMuted(!isMuted());
});
onMuteChange((m) => {
  soundBtn.innerHTML = `${m ? icons.mute : icons.sound}<span>${m ? 'Sound off' : 'Sound on'}</span>`;
  soundBtn.setAttribute('aria-pressed', String(!m));
});

const fsBtn = $('#fullscreen-toggle');
if (document.fullscreenEnabled) {
  fsBtn.innerHTML = `${icons.expand}<span>Full screen</span>`;
  fsBtn.addEventListener('click', toggleFullscreen);
} else {
  fsBtn.remove();
}

async function boot() {
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]);
  const route = parse(location.hash);
  trail[0] = keyOf(route);
  history.replaceState({ i: 0 }, '', location.href);
  bg.start();
  await show(route, 'forward', { instant: true });
  await new Promise((r) => setTimeout(r, 250));
  await settle(crt.powerOn(), 1600);
}

boot();
