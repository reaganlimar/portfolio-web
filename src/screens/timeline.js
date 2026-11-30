import { createNav } from '../core/nav.js';
import { icons, pad } from '../ui/icons.js';
import { chips, esc, pad2, scrollPanel, swapIn } from './util.js';

const badge = (type) => `<span class="badge badge--${esc(type.toLowerCase())}">${esc(type)}</span>`;

export function timelineScreen(ctx) {
  const list = ctx.data;
  const st = ctx.state;
  let nav;
  let body;

  const hints = (entry) => ['change', ...(entry.action ? [{ key: 'select', label: entry.action.label }] : []), 'back'];

  const act = (i) => {
    const e = list[i];
    if (!e.action) return;
    ctx.sfx.select();
    ctx.bg.boost(0.6);
    ctx.go(e.action.route);
  };

  return {
    heading: ctx.item.heading,
    scene: ctx.item.scene,
    hints: hints(list[st.index ?? 0] || {}),
    mount(stage) {
      stage.innerHTML = `
        <div class="layout layout--split">
          <section class="panel panel--list" data-anim>
            <header class="panel-head"><span>Career Events</span><span>${pad2(list.length)}</span></header>
            <div class="list" data-scroll role="listbox" aria-label="Experience">
              ${list
                .map(
                  (e) =>
                    `<button class="row row--event" type="button" role="option"><span class="row-period">${esc(e.period)}</span><span class="row-main">${esc(e.role)}<small>${esc(e.org)}</small></span></button>`,
                )
                .join('')}
            </div>
          </section>
          <section class="panel detail" data-anim>
            <div class="detail-body" data-scroll tabindex="-1"></div>
          </section>
        </div>`;
      body = stage.querySelector('.detail-body');
      body.addEventListener('click', (e) => {
        if (e.target.closest('[data-act]')) act(nav.index);
      });
      nav = createNav([...stage.querySelectorAll('.row')], {
        start: st.index ?? 0,
        touchFocusFirst: true,
        onFocus: (el, i) => {
          st.index = i;
          const e = list[i];
          ctx.info(e.summary);
          ctx.setHints(hints(e));
          body.innerHTML = `
            <div class="event-head">
              <p class="kicker">${esc(e.period)} · ${esc(e.location)}</p>
              ${badge(e.type)}
            </div>
            <h2 class="detail-title">${esc(e.role)}</h2>
            <p class="detail-role">${esc(e.org)}</p>
            <p>${esc(e.summary)}</p>
            ${e.highlights?.length ? `<h3 class="sub">Objectives complete</h3><ul class="checks">${e.highlights.map((h) => `<li>${icons.check}<span>${esc(h)}</span></li>`).join('')}</ul>` : ''}
            ${e.skills?.length ? `<h3 class="sub">Skills earned</h3>${chips(e.skills)}` : ''}
            ${e.action ? `<button class="btn btn--primary" type="button" data-act>${pad.cross}<span>${esc(e.action.label)}</span></button>` : ''}`;
          body.scrollTop = 0;
          swapIn(body);
        },
        onSelect: (el, i) => act(i),
      });
    },
    handle(action) {
      if (action === 'select' && !list[nav.index]?.action) return true;
      return scrollPanel(body, action) || nav.handle(action);
    },
  };
}
