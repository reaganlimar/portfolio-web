import { esc, pad2 } from './util.js';

// Phones in portrait: every menu page stacked into one scrolling page, with a bottom bar that
// jumps straight to a page. Project details still open on their own page; Back returns here.
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

const svg = (d) =>
  `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const NAV_ICONS = {
  profile: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.2-4 4.2-6 8-6s6.8 2 8 6"/>'),
  projects: svg('<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>'),
  timeline: svg('<path d="M6 21V4M6 4h11l-2 3.5L17 11H6"/>'),
  contact: svg('<rect x="3" y="5.5" width="18" height="13" rx="1.6"/><path d="M3.8 6.6 12 13l8.2-6.4"/>'),
  gallery: svg('<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/>'),
};

export function scrollScreen(ctx) {
  const st = ctx.menuState();
  const items = ctx.menu;
  let root;
  let scroller;
  let sections = [];
  let tabs = [];
  let screens = [];
  let active = -1;
  let raf = 0;
  let jumping = 0;
  let ro;

  const indexOf = (id) => items.findIndex((m) => m.id === id);
  // Sections only report to the frame through the page, so their own info lines are dropped.
  const quiet = { info: () => {}, setHints: () => {}, setHeading: () => {} };

  function setActive(i, { fromScroll = false } = {}) {
    if (i === active || i < 0) return;
    active = i;
    st.index = i;
    tabs.forEach((t, j) => {
      t.classList.toggle('is-active', j === i);
      if (j === i) t.setAttribute('aria-current', 'true');
      else t.removeAttribute('aria-current');
    });
    ctx.setHeading(items[i].heading);
    document.title = document.title.replace(/^(.*? · )?/, `${items[i].heading} · `);
    ctx.info(items[i].info);
    ctx.bg.setScene(items[i].scene);
    if (fromScroll) ctx.replace([items[i].id]);
  }

  // The section whose top has passed a line 35% down the page is the current one.
  function track() {
    raf = 0;
    st.scroll = scroller.scrollTop;
    if (performance.now() < jumping) return;
    const line = scroller.scrollTop + scroller.clientHeight * 0.35;
    const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
    let i = 0;
    sections.forEach((s, j) => {
      if (s.offsetTop <= line) i = j;
    });
    setActive(atEnd ? sections.length - 1 : i, { fromScroll: true });
  }

  function jump(i, { smooth = true } = {}) {
    const top = sections[i].offsetTop;
    const behavior = smooth && !reduced.matches ? 'smooth' : 'instant';
    // Hold the tracker while the page glides, so the bar does not flick through the pages between.
    jumping = behavior === 'smooth' ? performance.now() + 700 : 0;
    scroller.scrollTo({ top, behavior });
    setActive(i);
    ctx.replace([items[i].id]);
  }

  return {
    scrollPage: true,
    mode: 'scroll',
    heading: items[Math.max(0, indexOf(ctx.route[0]))]?.heading ?? items[0].heading,
    hints: [],
    scene: items[Math.max(0, indexOf(ctx.route[0]))]?.scene,
    mount(stage) {
      stage.innerHTML = `
        <div class="sp">
          <div class="sp-scroll" data-scroll tabindex="-1">
            ${items
              .map(
                (m, i) => `
              <section class="sp-section sp-section--${esc(m.type)}" data-id="${esc(m.id)}" aria-label="${esc(m.label)}">
                <header class="sp-head"><b>${pad2(i + 1)}</b><span>${esc(m.label)}</span></header>
                <div class="sp-body"></div>
              </section>`,
              )
              .join('')}
          </div>
          <nav class="sp-nav" aria-label="Pages">
            ${items
              .map(
                (m) =>
                  `<button class="sp-tab" type="button" data-id="${esc(m.id)}">${NAV_ICONS[m.type] || NAV_ICONS.profile}<span>${esc(m.label.replace(/ Me$/, ''))}</span></button>`,
              )
              .join('')}
          </nav>
        </div>`;
      root = stage.firstElementChild;
      scroller = root.querySelector('.sp-scroll');
      sections = [...root.querySelectorAll('.sp-section')];
      tabs = [...root.querySelectorAll('.sp-tab')];

      screens = items.map((m, i) => {
        const screen = ctx.section([m.id], quiet);
        if (screen) screen.mount(sections[i].querySelector('.sp-body'));
        return screen;
      });

      tabs.forEach((t, i) =>
        t.addEventListener('click', () => {
          ctx.sfx.move();
          jump(i);
        }),
      );
      scroller.addEventListener(
        'scroll',
        () => {
          if (!raf) raf = requestAnimationFrame(track);
        },
        { passive: true },
      );

      // Coming back from a project returns to the same spot; a page link goes to that page.
      const want = indexOf(ctx.route[0]);
      const back = want >= 0 && want === st.index && st.scroll != null;
      requestAnimationFrame(() => {
        if (back) {
          scroller.scrollTop = st.scroll;
          setActive(want);
        } else if (want > 0) jump(want, { smooth: false });
        else setActive(0);
      });
      ro = new ResizeObserver(() => root.style.setProperty('--sp-h', `${scroller.clientHeight}px`));
      ro.observe(scroller);
    },
    // A page link while the page is up just scrolls to it.
    route(r) {
      const i = indexOf(r[0]);
      if (r[0] === 'menu') {
        jump(0);
        return true;
      }
      if (i < 0 || r.length > 1) return false;
      jump(i);
      return true;
    },
    handle(action) {
      if (action === 'up' || action === 'down') {
        scroller.scrollBy({ top: (action === 'down' ? 1 : -1) * scroller.clientHeight * 0.35, behavior: 'smooth' });
        return true;
      }
      if (action === 'pageUp' || action === 'pageDown' || action === 'next' || action === 'prev') {
        const step = action === 'pageDown' || action === 'next' ? 1 : -1;
        jump(Math.min(Math.max(active + step, 0), items.length - 1));
        return true;
      }
      // Back has nowhere to go from the top-level page.
      return action === 'back';
    },
    unmount() {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      screens.forEach((s) => s?.unmount?.());
    },
  };
}
