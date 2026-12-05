import './styles/base.css';
import './styles/crt.css';
import './styles/stage.css';
import './styles/frame.css';
import './styles/screens.css';
import './styles/career.css';
import './styles/boot.css';
import './styles/scroll.css';

import { menu } from './config/menu.js';
import { defaultScene } from './config/scenes.js';
import * as content from './content/portfolio.js';
import { isMuted, onMuteChange, setMuted, sfx, unlockAudio } from './core/audio.js';
import { createBackdrop } from './core/backdrop.js';
import { createBoot } from './core/boot.js';
import { createCRT } from './core/crt.js';
import { initInput } from './core/input.js';
import { initLens } from './core/lens.js';
import { createFrame } from './ui/frame.js';
import { icons } from './ui/icons.js';
import { hubScreen, menuScreen, screenTypes, scrollScreen, titleScreen } from './screens/index.js';

const $ = (s) => document.querySelector(s);
const hubQuery = window.matchMedia('(min-aspect-ratio: 8/5) and (min-height: 600px)');
// Phones in portrait get every page on one scrolling page, with a bottom bar to jump between them.
const phoneQuery = window.matchMedia('(orientation: portrait) and (max-width: 900px)');
const settle = (promise, ms) => Promise.race([promise, new Promise((r) => setTimeout(r, ms))]);

// The "Reagan Limar Production" boot logo is switched off for now; set to true to bring it back.
const SHOW_BOOT_LOGO = false;
const intro = SHOW_BOOT_LOGO ? createBoot($('#boot')) : ($('#boot').remove(), null);
const bg = createBackdrop({ flatCanvas: $('#bg-canvas'), mediaHost: $('#bg-media'), stageCanvas: $('#bg-stage'), statusHost: $('.sys-controls') });
const crt = createCRT({ screen: $('#screen'), crt: $('#crt'), noise: $('#fx-noise'), dip: $('#fx-dip') });
const frame = createFrame($('#ui'), { onAction: (a) => dispatch(a) });
initLens($('#warp'));

const states = new Map();
const trail = [];
let histIndex = 0;
let current = null;
let busy = false;
let pending = null;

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
  if (phoneQuery.matches && route.length === 1 && isHubRoute(route)) return scrollScreen(makeCtx(route));
  if (route[0] === 'menu') return menuScreen(makeCtx(route));
  return sectionScreen(route);
}

function replaceRoute(route) {
  trail[histIndex] = keyOf(route);
  history.replaceState({ i: histIndex }, '', urlOf(route));
  if (current) current.route = route;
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
  const inPlace = (current?.screen.hub && hubQuery.matches) || (current?.screen.scrollPage && phoneQuery.matches);
  if (inPlace && route.length && isHubRoute(route) && current.screen.route(route, dir)) {
    current.route = route;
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
  bg.setMode(screen.mode || 'screen');
  bg.setScene(screen.scene || defaultScene);
  frame.stage.replaceChildren();
  current = { route, screen };
  screen.mount(frame.stage);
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

const relayout = () => {
  if (current?.route.length) show(current.route, 'forward', { instant: true });
};
hubQuery.addEventListener('change', relayout);
phoneQuery.addEventListener('change', relayout);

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
  const powered = settle(crt.powerOn(), 1600);
  // The boot logo comes up as the picture finishes opening out, and leaves once the 3D loop plays.
  if (intro) {
    await new Promise((r) => setTimeout(r, 600));
    await intro.run(bg.ready);
  }
  await powered;
  document.documentElement.dataset.booted = '1';
  current?.screen.armAutoStart?.();
}

boot();
