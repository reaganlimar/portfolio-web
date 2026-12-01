import { menuHeading } from '../config/menu.js';
import { createNav } from '../core/nav.js';
import { esc, offsetWithin } from './util.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const MENU_HINTS = ['change', { key: 'select', label: 'Open' }, 'back'];

export function hubScreen(ctx) {
  const st = ctx.menuState();
  let root;
  let pane;
  let cursor;
  let nav;
  let focus = 'menu';
  let mounted = false;
  let paneScreen = null;
  let paneRoute = null;
  let paneInfo = '';
  let paneHints = [];
  let lastIndex = 0;
  let timer = 0;

  const indexOf = (id) => ctx.menu.findIndex((m) => m.id === id);

  const place = (el) => {
    const { x, y } = offsetWithin(el, root.querySelector('.main-menu'));
    cursor.style.setProperty('--cy', `${y + el.offsetHeight / 2}px`);
    cursor.style.setProperty('--cw', `${x}px`);
  };

  const paneCtx = () => ({
    info: (text) => {
      paneInfo = text;
      if (focus === 'content') ctx.info(text);
    },
    setHints: (hints) => {
      paneHints = hints;
      if (focus === 'content') ctx.setHints(hints);
    },
  });

  function animatePane(dir) {
    if (!dir || reduced.matches) return;
    const dx = dir === 'forward' ? 6 : dir === 'back' ? -6 : 0;
    const dy = dir === 'down' ? 5 : dir === 'up' ? -5 : 0;
    pane.querySelectorAll('[data-anim]').forEach((p, i) =>
      p.animate(
        [
          { opacity: 0, transform: `translate(${dx}%, ${dy}%)` },
          { opacity: 1, transform: 'none', offset: 0.6 },
          { opacity: 0.6, offset: 0.75 },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 260, delay: i * 40, easing: 'steps(7, end)', fill: 'backwards' },
      ),
    );
  }

  function showSection(route, dir) {
    clearTimeout(timer);
    let screen = ctx.section(route, paneCtx());
    if (!screen && route.length > 1) {
      route = route.slice(0, 1);
      screen = ctx.section(route, paneCtx());
    }
    if (!screen) return false;
    paneScreen?.unmount?.();
    pane.replaceChildren();
    paneScreen = screen;
    paneRoute = route;
    paneHints = screen.hints || [];
    paneInfo = '';
    screen.mount(pane);
    if (focus === 'content') ctx.setHints(paneHints);
    else nav.current?.focus({ preventScroll: true });
    animatePane(dir);
    return true;
  }

  function setFocus(next) {
    focus = next;
    root.dataset.focus = next;
    const item = ctx.menu[nav.index];
    if (next === 'content') {
      ctx.setHeading(item.heading);
      ctx.setHints(paneHints);
      ctx.info(paneInfo || item.info);
      ctx.replace(paneRoute);
      (pane.querySelector('.is-selected') || pane.querySelector('[data-scroll]'))?.focus?.({ preventScroll: true });
    } else {
      ctx.setHeading(menuHeading);
      ctx.setHints(MENU_HINTS);
      ctx.info(item.info);
      ctx.replace(['menu']);
      nav.current?.focus({ preventScroll: true });
    }
  }

  const enter = (i) => {
    clearTimeout(timer);
    if (paneRoute?.[0] !== ctx.menu[i].id) showSection([ctx.menu[i].id], 'forward');
    ctx.sfx.select();
    ctx.bg.boost(0.5);
    setFocus('content');
  };

  return {
    hub: true,
    mode: 'menu',
    heading: menuHeading,
    hints: MENU_HINTS,
    scene: ctx.menu[st.index ?? 0]?.scene,
    mount(stage) {
      stage.innerHTML = `
        <div class="hub" data-focus="menu">
          <div class="main-menu">
            <div class="menu-cursor" aria-hidden="true"><span class="menu-cursor-line"></span><span class="menu-cursor-tip"></span></div>
            <div class="menu-list" role="listbox" aria-label="Main menu">
              ${ctx.menu
                .map(
                  (m, i) =>
                    `<button class="menu-item" type="button" role="option" data-anim="left" style="--i:${i}"><span class="menu-item-label" data-text="${esc(m.label)}">${esc(m.label)}</span></button>`,
                )
                .join('')}
            </div>
          </div>
          <section class="hub-pane" aria-live="polite"></section>
        </div>`;
      root = stage.firstElementChild;
      pane = root.querySelector('.hub-pane');
      cursor = root.querySelector('.menu-cursor');
      const r = ctx.route;
      const start = r[0] === 'menu' ? st.index ?? 0 : Math.max(0, indexOf(r[0]));
      lastIndex = start;
      nav = createNav([...root.querySelectorAll('.menu-item')], {
        start,
        hover: false,
        onFocus: (el, i) => {
          st.index = i;
          place(el);
          ctx.bg.setScene(ctx.menu[i].scene);
          if (!mounted) return;
          if (focus === 'menu') ctx.info(ctx.menu[i].info);
          const dir = i > lastIndex ? 'down' : 'up';
          lastIndex = i;
          clearTimeout(timer);
          timer = setTimeout(() => showSection([ctx.menu[i].id], dir), 90);
        },
        onSelect: (el, i) => enter(i),
      });
      mounted = true;
      showSection(r[0] === 'menu' ? [ctx.menu[start].id] : r, null);
      setFocus(r[0] === 'menu' ? 'menu' : 'content');
      pane.addEventListener('pointerdown', () => focus === 'menu' && setFocus('content'));
      pane.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && focus === 'menu' && setFocus('content'));
      requestAnimationFrame(() => nav.current && place(nav.current));
    },
    route(r, dir) {
      if (r[0] === 'menu') {
        if (focus !== 'menu') setFocus('menu');
        return true;
      }
      const i = indexOf(r[0]);
      if (i < 0) return false;
      if (nav.index !== i) {
        lastIndex = i;
        nav.focus(i, { silent: true });
      }
      if (!showSection(r, dir === 'back' ? 'back' : 'forward')) return false;
      setFocus('content');
      return true;
    },
    handle(action) {
      if (focus === 'content') {
        if (paneScreen?.handle?.(action)) return true;
        if (action === 'back' || action === 'left') {
          if (paneRoute.length > 1) {
            if (action === 'back') ctx.back();
            return true;
          }
          ctx.sfx.back();
          setFocus('menu');
        }
        return true;
      }
      if (action === 'right') {
        nav.select();
        return true;
      }
      if (action === 'back') {
        ctx.exit();
        return true;
      }
      return nav.handle(action);
    },
    unmount() {
      clearTimeout(timer);
      paneScreen?.unmount?.();
    },
  };
}
