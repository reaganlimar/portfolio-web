import { createNav } from '../core/nav.js';
import { icons } from '../ui/icons.js';
import { esc, paragraphs, swapIn } from './util.js';

export function extrasScreen(ctx) {
  const list = ctx.data.items;
  const st = ctx.state;
  let nav;
  let body;

  const isOpen = (it) => !it.unlock || ctx.isUnlocked(it.unlock);

  return {
    heading: ctx.item.heading,
    scene: ctx.item.scene,
    hints: ['change', 'back'],
    mount(stage) {
      stage.innerHTML = `
        <div class="layout layout--split layout--extras">
          <section class="panel" data-anim>
            <header class="panel-head"><span>Unlockables</span><span>${list.filter(isOpen).length} / ${list.length}</span></header>
            <div class="tiles" data-scroll role="listbox" aria-label="Extras">
              ${list
                .map((it) => {
                  const open = isOpen(it);
                  return `<button class="tile ${open ? '' : 'is-locked'}" type="button" role="option"><span class="tile-icon">${open ? icons[it.icon] || icons.star : icons.lock}</span><span class="tile-label">${open ? esc(it.label) : '???'}</span></button>`;
                })
                .join('')}
            </div>
          </section>
          <section class="panel detail" data-anim>
            <div class="detail-body" data-scroll tabindex="-1"></div>
          </section>
        </div>`;
      body = stage.querySelector('.detail-body');
      nav = createNav([...stage.querySelectorAll('.tile')], {
        axis: 'grid',
        start: st.index ?? 0,
        onFocus: (el, i) => {
          st.index = i;
          const it = list[i];
          if (isOpen(it)) {
            ctx.info(it.label);
            body.innerHTML = `
              <div class="extra-icon">${icons[it.icon] || icons.star}</div>
              <p class="kicker">${it.unlock ? 'Bonus unlocked' : 'Unlocked'}</p>
              <h2 class="detail-title">${esc(it.title)}</h2>
              ${paragraphs(it.body ? [it.body] : [])}
              ${it.list ? `<ul class="checks">${it.list.map((x) => `<li>${icons.check}<span>${esc(x)}</span></li>`).join('')}</ul>` : ''}`;
          } else {
            ctx.info(it.lockedInfo || 'Locked');
            body.innerHTML = `
              <div class="extra-icon is-locked">${icons.lock}</div>
              <p class="kicker">Locked</p>
              <h2 class="detail-title">???</h2>
              <p>${esc(it.lockedInfo || 'Keep exploring to unlock this bonus.')}</p>
              <div class="progress"><span style="--v:${ctx.tourProgress() * 100}"></span></div>
              <p class="progress-label">${Math.round(ctx.tourProgress() * 100)}% of the tour complete</p>`;
          }
          swapIn(body);
        },
        onSelect: (el, i) => {
          if (isOpen(list[i])) return;
          ctx.sfx.error();
          el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6%)' }, { transform: 'translateX(5%)' }, { transform: 'none' }], { duration: 220, easing: 'steps(4, end)' });
        },
      });
    },
    handle(action) {
      if (action === 'select' && isOpen(list[nav.index])) return true;
      return nav.handle(action);
    },
  };
}
