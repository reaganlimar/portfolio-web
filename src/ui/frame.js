import { logoSVG } from './logo.js';
import { pad } from './icons.js';
import { esc } from '../screens/util.js';

const HINTS = {
  change: { glyph: pad.dpad, label: 'Change', action: 'down' },
  select: { glyph: pad.cross, label: 'Select', action: 'select' },
  back: { glyph: pad.circle, label: 'Back', action: 'back' },
  tabs: { glyph: pad.shoulder('L1') + pad.shoulder('R1'), label: 'Category', action: 'next' },
};

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

export function createFrame(ui, { onAction }) {
  ui.innerHTML = `
    <svg class="arc" viewBox="0 0 100 75" aria-hidden="true">
      <path class="arc-glow" d="M-3 39 C 4 20, 24 3, 60 -3"/>
      <path class="arc-line" d="M-3 39 C 4 20, 24 3, 60 -3"/>
      <path class="arc-thin" d="M-3 43.5 C 5 23, 27 5, 66 -3"/>
    </svg>
    <header class="topbar">
      <div class="topbar-band"></div>
      <h1 class="heading"><span></span></h1>
    </header>
    <div class="frame-logo">${logoSVG('frame')}</div>
    <main class="stage" id="stage"></main>
    <div class="infobar">
      <div class="ticker" aria-hidden="true"><div class="ticker-track"></div></div>
      <p class="sr-only" aria-live="polite"></p>
    </div>
    <nav class="hints" aria-label="Controls"></nav>
    <div class="toast" role="status"></div>
    <div class="fade" aria-hidden="true"></div>`;

  const $ = (s) => ui.querySelector(s);
  const stage = $('.stage');
  const heading = $('.heading');
  const track = $('.ticker-track');
  const ticker = $('.ticker');
  const live = $('.infobar .sr-only');
  const hints = $('.hints');
  const toastEl = $('.toast');
  const fade = $('.fade');
  const logo = $('.frame-logo');
  let tickerAnim = null;
  let infoText = '';
  let toastTimer = 0;

  hints.addEventListener('mousedown', (e) => e.preventDefault());
  hints.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (b) onAction(b.dataset.action);
  });

  function info(text = '') {
    if (text === infoText) return;
    infoText = text;
    live.textContent = text;
    tickerAnim?.cancel();
    if (!text) {
      track.innerHTML = '';
      return;
    }
    const unit = `<span class="ticker-item">${esc(text)}</span><span class="ticker-sep">◆</span>`;
    track.innerHTML = unit;
    const reps = Math.max(1, Math.ceil(ticker.clientWidth / Math.max(1, track.scrollWidth)));
    const half = unit.repeat(reps);
    track.innerHTML = half + half;
    if (reduced.matches) return;
    const dist = track.scrollWidth / 2;
    const pxPerSec = Math.max(40, ticker.clientWidth / 11);
    tickerAnim = track.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-dist}px)` }], {
      duration: (dist / pxPerSec) * 1000,
      iterations: Infinity,
      delay: 900,
    });
    track.animate([{ opacity: 0.2 }, { opacity: 1 }, { opacity: 0.6 }, { opacity: 1 }], { duration: 200, easing: 'steps(4, end)' });
  }

  function setHeading(text = '') {
    const span = heading.firstElementChild;
    if (span.textContent === text) return;
    span.textContent = text;
    if (reduced.matches || !text) return;
    span.animate(
      [
        { opacity: 0, transform: 'translateX(18%)' },
        { opacity: 1, transform: 'translateX(-1%)', offset: 0.6 },
        { opacity: 0.5, offset: 0.75 },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 340, easing: 'cubic-bezier(.15,.85,.25,1)' },
    );
  }

  function setHints(list = []) {
    hints.innerHTML = list
      .map((h) => {
        const d = typeof h === 'string' ? { key: h } : h;
        const def = HINTS[d.key];
        return `<button type="button" class="hint hint--${d.key}" data-action="${d.action || def.action}">${def.glyph}<span>${esc(d.label || def.label)}</span></button>`;
      })
      .join('');
  }

  function toast(text, tone = '') {
    clearTimeout(toastTimer);
    toastEl.className = `toast is-on ${tone}`;
    toastEl.textContent = text;
    if (!reduced.matches)
      toastEl.animate([{ transform: 'translate(-50%, 40%) scaleY(0.1)', opacity: 0 }, { transform: 'translate(-50%, 0) scaleY(1)', opacity: 1 }], {
        duration: 180,
        easing: 'steps(4, end)',
      });
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 2400);
  }

  const panels = () => [...stage.querySelectorAll('[data-anim]')];

  async function out(dir) {
    fade.getAnimations().forEach((a) => a.cancel());
    if (reduced.matches) {
      await fade.animate([{ opacity: 0 }, { opacity: 0.6 }], { duration: 120, fill: 'forwards' }).finished;
      return;
    }
    fade.animate([{ opacity: 0 }, { opacity: 0.55 }], { duration: 170, fill: 'forwards' });
    const x = dir === 'back' ? 7 : -7;
    await Promise.all(
      panels().map(
        (p) =>
          p.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${p.dataset.anim === 'left' ? -x : x}%)` }], {
            duration: 160,
            easing: 'steps(4, end)',
            fill: 'forwards',
          }).finished,
      ),
    );
  }

  async function enter(dir, { logoFrom } = {}) {
    fade.getAnimations().forEach((a) => a.cancel());
    fade.animate([{ opacity: 0.55 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
    if (logoFrom && !reduced.matches) {
      const to = logo.getBoundingClientRect();
      if (to.width) {
        const s = logoFrom.width / to.width;
        logo.animate(
          [
            { transform: `translate(${logoFrom.left - to.left}px, ${logoFrom.top - to.top}px) scale(${s})` },
            { transform: 'none' },
          ],
          { duration: 520, easing: 'cubic-bezier(.6,0,.2,1)' },
        );
      }
    }
    if (reduced.matches) return;
    const x = dir === 'back' ? -9 : 9;
    await Promise.all(
      panels().map(
        (p, i) =>
          p.animate(
            [
              { opacity: 0, transform: `translateX(${p.dataset.anim === 'left' ? -Math.abs(x) * 2 : x}%)` },
              { opacity: 1, transform: 'translateX(-0.6%)', offset: 0.55 },
              { opacity: 0.55, offset: 0.7 },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 320, delay: 60 + i * 45, easing: 'cubic-bezier(.15,.85,.25,1)', fill: 'backwards' },
          ).finished,
      ),
    );
  }

  return {
    stage,
    info,
    setHeading,
    setHints,
    toast,
    out,
    enter,
    setMode(mode) {
      ui.dataset.mode = mode;
    },
  };
}
