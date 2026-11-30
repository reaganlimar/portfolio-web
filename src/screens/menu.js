import { menuHeading } from '../config/menu.js';
import { createNav } from '../core/nav.js';
import { esc, offsetWithin, wait } from './util.js';

export function menuScreen(ctx) {
  let nav;
  let root;
  let cursor;
  let locked = false;
  const st = ctx.state;

  const place = (el) => {
    const { x, y } = offsetWithin(el, root);
    cursor.style.setProperty('--cy', `${y + el.offsetHeight / 2}px`);
    cursor.style.setProperty('--cw', `${x}px`);
  };

  const choose = async (i) => {
    if (locked) return;
    locked = true;
    const el = nav.items[i];
    ctx.sfx.select();
    ctx.bg.boost(1);
    el.classList.add('is-chosen');
    await wait(280);
    ctx.go(ctx.menu[i].id);
  };

  return {
    mode: 'menu',
    heading: menuHeading,
    hints: ['change', 'select', 'back'],
    scene: ctx.menu[st.index ?? 0]?.scene,
    mount(stage) {
      stage.innerHTML = `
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
        </div>`;
      root = stage.firstElementChild;
      cursor = root.querySelector('.menu-cursor');
      nav = createNav([...root.querySelectorAll('.menu-item')], {
        start: st.index ?? 0,
        onFocus: (el, i) => {
          st.index = i;
          ctx.info(ctx.menu[i].info);
          ctx.bg.setScene(ctx.menu[i].scene);
          place(el);
        },
        onSelect: (el, i) => choose(i),
      });
      requestAnimationFrame(() => nav.current && place(nav.current));
    },
    handle(action) {
      if (locked) return true;
      return nav.handle(action);
    },
  };
}
