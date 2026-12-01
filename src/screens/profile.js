import { helmet } from '../ui/icons.js';
import { esc, pad2, scrollPanel } from './util.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp01 = (v) => Math.min(1, Math.max(0, v));

function page(p) {
  const photo = p.photo ? `<img src="${esc(p.photo)}" alt="${esc(p.name)}">` : helmet;
  const value = (d) => (d.url ? `<a href="${esc(d.url)}">${esc(d.value)}</a>` : esc(d.value));
  return `
    <figure class="about-photo" data-fade>
      <div class="about-photo-frame">${photo}</div>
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
      <dl>${p.details.map((d) => `<div><dt>${esc(d.label)}</dt><dd>${value(d)}</dd></div>`).join('')}</dl>
    </section>
    <section class="about-wide" data-fade>
      <h3 class="about-h about-h--bar">Interests</h3>
      <ul class="tag-grid">${p.interests.map((t, i) => `<li><b>${pad2(i + 1)}</b>${esc(t)}</li>`).join('')}</ul>
    </section>
    <section class="about-wide" data-fade>
      <h3 class="about-h about-h--bar">Driver Stats</h3>
      <div class="stats">${p.stats
        .map(
          (s) => `<div class="stat">
            <span class="stat-label">${esc(s.label)}</span>
            <span class="stat-bar"><span class="stat-fill" style="--v:${Math.max(0, Math.min(100, s.value))}"></span></span>
            <span class="stat-value">${s.value}</span>
          </div>`,
        )
        .join('')}</div>
    </section>`;
}

export function profileScreen(ctx) {
  const p = ctx.data;
  const st = ctx.state;
  let scroller;
  let items = [];
  let raf = 0;
  let ro;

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
    hints: [{ key: 'change', label: 'Scroll' }, 'back'],
    mount(stage) {
      stage.innerHTML = `
        <section class="panel about-panel" data-anim>
          <div class="about-scroll" data-scroll tabindex="-1">
            <div class="about-page">${page(p)}</div>
          </div>
        </section>`;
      scroller = stage.querySelector('.about-scroll');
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
    },
    handle(action) {
      if (action === 'up' || action === 'down') {
        scroller.scrollBy({ top: (action === 'down' ? 1 : -1) * scroller.clientHeight * 0.35, behavior: 'smooth' });
        return true;
      }
      return scrollPanel(scroller, action);
    },
    unmount() {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    },
  };
}
