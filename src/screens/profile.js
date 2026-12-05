import { STRENGTH } from '../core/lens.js';
import { helmet, icons } from '../ui/icons.js';
import { chips, esc, scrollPanel } from './util.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp01 = (v) => Math.min(1, Math.max(0, v));

function page(p) {
  const photo = p.photo ? `<img src="${esc(p.photo)}" alt="${esc(p.name)}">` : helmet;
  const value = (d) => (d.url ? `<a href="${esc(d.url)}">${esc(d.value)}</a>` : esc(d.value));
  return `
    <figure class="about-photo" data-fade>
      <div class="about-photo-frame">${
        p.photo
          ? `<button class="about-photo-zoom" type="button" aria-label="View full photo">${photo}<span class="zoom-badge" aria-hidden="true">${icons.expand}</span></button>`
          : photo
      }</div>
      <figcaption><b>${esc(p.name)}</b><span>${esc(p.role)}</span></figcaption>
    </figure>
    <header class="about-head" data-fade>
      <p class="kicker">${esc(p.kicker)}</p>
      <h2 class="detail-title">${esc(p.title)}</h2>
    </header>
    <div class="about-cols">
      ${p.columns.map((c) => `<div data-fade><h3 class="about-h">${esc(c.title)}</h3><p>${esc(c.body)}</p></div>`).join('')}
    </div>
    <section class="about-details" data-fade>
      <h3 class="about-h about-h--bar">Personal Details</h3>
      <dl>${p.details.map((d) => `<div><dt>${esc(d.label)}</dt><dd>${value(d)}</dd></div>`).join('')}${
        p.cv ? `<a class="about-cv" href="${esc(p.cv)}" download><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-5-5m5 5 5-5M4 20h16"/></svg>Download CV</a>` : ''
      }</dl>
    </section>
    ${
      p.achievements?.length
        ? `<section class="about-wide" data-fade>
      <h3 class="about-h about-h--bar">Achievements</h3>
      <ul class="awards">${p.achievements
        .map(
          (a) => `<li>
            <span class="award-medal" aria-hidden="true"></span>
            <div><b>${esc(a.medal)} · ${esc(a.subject)}</b><span>${esc(a.event)}</span><small>${esc(a.org)} · ${esc(a.year)}</small></div>
          </li>`,
        )
        .join('')}</ul>
    </section>`
        : ''
    }
    <section class="about-wide" data-fade>
      <h3 class="about-h about-h--bar">Technical Skills</h3>
      <dl class="skills">${p.skills.map((s) => `<div><dt>${esc(s.label)}</dt><dd>${chips(s.items)}</dd></div>`).join('')}</dl>
    </section>`;
}

// Keeps the CRT overlays (scanlines, noise, flicker, vignette, glass) off the
// profile photo by masking a hole in each overlay where the photo is shown.
function photoHole(stage) {
  const screen = document.getElementById('screen');
  const warp = document.getElementById('warp');
  if (!screen || !warp) return () => {};
  const layers = [...screen.querySelectorAll(':scope > .fx')];
  let raf = 0;
  let last = '';

  // Where the lens filter actually draws a point (see core/lens.js).
  const lensed = (x, y, W, H) => {
    const px = (x / W) * 2 - 1;
    const py = (y / H) * 2 - 1;
    const f = -STRENGTH * (1 - px * px) * (1 - py * py);
    return [x - (W / 2) * px * f, y - (H / 2) * py * f];
  };

  const frame = () => {
    raf = requestAnimationFrame(frame);
    const img = stage.querySelector('.about-photo-frame img');
    const scroller = stage.querySelector('.about-scroll');
    if (!img || !scroller) return;
    const s = screen.getBoundingClientRect();
    const r = img.getBoundingClientRect();
    const c = scroller.getBoundingClientRect();
    let x0 = Math.max(r.left, c.left) - s.left;
    let y0 = Math.max(r.top, c.top) - s.top;
    let x1 = Math.min(r.right, c.right) - s.left;
    let y1 = Math.min(r.bottom, c.bottom) - s.top;
    if (x1 <= x0 || y1 <= y0) {
      x0 = y0 = x1 = y1 = 0;
    } else if (warp.classList.contains('has-lens')) {
      const W = warp.clientWidth;
      const H = warp.clientHeight;
      const pts = [lensed(x0, y0, W, H), lensed(x1, y0, W, H), lensed(x0, y1, W, H), lensed(x1, y1, W, H)];
      x0 = Math.min(...pts.map((p) => p[0]));
      x1 = Math.max(...pts.map((p) => p[0]));
      y0 = Math.min(...pts.map((p) => p[1]));
      y1 = Math.max(...pts.map((p) => p[1]));
    }
    const key = layers.map((l) => l.getBoundingClientRect().top).join() + [x0, y0, x1, y1].map(Math.round).join();
    if (key === last) return;
    last = key;
    for (const l of layers) {
      const lr = l.getBoundingClientRect();
      l.style.setProperty('--hole-x', `${x0 - (lr.left - s.left)}px`);
      l.style.setProperty('--hole-y', `${y0 - (lr.top - s.top)}px`);
      l.style.setProperty('--hole-w', `${x1 - x0}px`);
      l.style.setProperty('--hole-h', `${y1 - y0}px`);
    }
  };

  screen.classList.add('has-photo-hole');
  frame();
  return () => {
    cancelAnimationFrame(raf);
    screen.classList.remove('has-photo-hole');
    for (const l of layers) ['--hole-x', '--hole-y', '--hole-w', '--hole-h'].forEach((v) => l.style.removeProperty(v));
  };
}

export function profileScreen(ctx) {
  const p = ctx.data;
  const st = ctx.state;
  let scroller;
  let items = [];
  let raf = 0;
  let ro;
  let stopHole = () => {};
  let box;
  let opener;

  const openBox = () => {
    if (!box.hidden) return;
    box.hidden = false;
    ctx.sfx.select();
    ctx.setHints([{ key: 'back', label: 'Close' }]);
    box.querySelector('.photo-box-close').focus({ preventScroll: true });
    if (!reduced.matches) box.animate([{ opacity: 0, transform: 'scale(1.04, 0.02)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'steps(5, end)' });
  };
  const closeBox = () => {
    if (box.hidden) return;
    box.hidden = true;
    ctx.sfx.back();
    ctx.setHints(hints);
    opener?.focus({ preventScroll: true });
  };
  const hints = [{ key: 'change', label: 'Scroll' }, 'back'];

  const paint = () => {
    raf = 0;
    if (reduced.matches) return;
    const top = scroller.scrollTop;
    const vh = scroller.clientHeight;
    const enter = vh * 0.22;
    const edge = vh * 0.03;
    for (const el of items) {
      const y = el.offsetTop - top;
      const len = Math.min(Math.max(el.offsetHeight * 0.85, vh * 0.25), vh * 0.6);
      const out = clamp01((edge - y) / len);
      const inn = clamp01((y - (vh - enter)) / enter);
      if (!out && !inn) {
        el.style.transform = el.style.opacity = '';
        continue;
      }
      const drift = Math.max(0, edge - y) * 0.25;
      el.style.transform = `translateY(${(inn * vh * 0.05 - drift).toFixed(1)}px) scale(${(1 - out * 0.05).toFixed(3)})`;
      el.style.opacity = Math.min((1 - out) ** 1.4, 1 - inn * 0.65).toFixed(3);
    }
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(paint);
  };

  return {
    heading: ctx.item.heading,
    scene: ctx.item.scene,
    hints,
    mount(stage) {
      stage.innerHTML = `
        <section class="panel about-panel" data-anim>
          <div class="about-scroll" data-scroll tabindex="-1">
            <div class="about-page">${page(p)}</div>
          </div>
        </section>`;
      scroller = stage.querySelector('.about-scroll');
      // The full-size viewer lives outside the CRT screen, so none of its
      // effects (lens warp, blur, scanlines, noise, colour boost) touch the photo.
      if (p.photo) {
        box = document.createElement('div');
        box.className = 'photo-box';
        box.hidden = true;
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', `${p.name} photo`);
        box.innerHTML = `<img src="${esc(p.photo)}" alt="${esc(p.name)}"><button class="photo-box-close" type="button" aria-label="Close photo">✕</button>`;
        document.body.append(box);
      }
      opener = stage.querySelector('.about-photo-zoom');
      opener?.addEventListener('click', openBox);
      box?.addEventListener('click', closeBox);
      items = [...scroller.querySelectorAll('[data-fade]')];
      ctx.info(p.info);
      scroller.scrollTop = st.scroll ?? 0;
      scroller.addEventListener(
        'scroll',
        () => {
          st.scroll = scroller.scrollTop;
          schedule();
        },
        { passive: true },
      );
      ro = new ResizeObserver(schedule);
      ro.observe(scroller);
      schedule();
      stopHole();
      if (p.photo) stopHole = photoHole(stage);
    },
    handle(action) {
      if (box && !box.hidden) {
        if (action === 'back' || action === 'select') closeBox();
        return true;
      }
      if (action === 'up' || action === 'down') {
        scroller.scrollBy({ top: (action === 'down' ? 1 : -1) * scroller.clientHeight * 0.35, behavior: 'smooth' });
        return true;
      }
      return scrollPanel(scroller, action);
    },
    unmount() {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      stopHole();
      box?.remove();
      box = null;
    },
  };
}
