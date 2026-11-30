import { createNav } from '../core/nav.js';
import { icons } from '../ui/icons.js';
import { esc, openLink } from './util.js';

export function contactScreen(ctx) {
  const c = ctx.data;
  const st = ctx.state;
  let nav;

  const connect = async (i) => {
    const ch = c.channels[i];
    if (ch.copy) {
      try {
        await navigator.clipboard.writeText(ch.value);
        ctx.toast(`${ch.label} copied to clipboard`);
      } catch {}
    }
    ctx.sfx.confirm();
    openLink(ch.url);
  };

  return {
    heading: ctx.item.heading,
    scene: ctx.item.scene,
    hints: ['change', { key: 'select', label: 'Connect' }, 'back'],
    mount(stage) {
      stage.innerHTML = `
        <div class="layout layout--split layout--contact">
          <section class="panel panel--list" data-anim>
            <header class="panel-head"><span>Channels</span><span class="status"><i></i>${esc(c.status)}</span></header>
            <div class="list" data-scroll role="listbox" aria-label="Contact channels">
              ${c.channels
                .map(
                  (ch) =>
                    `<a class="row row--channel" href="${esc(ch.url)}" role="option" target="_blank" rel="noopener"><span class="row-icon">${icons[ch.icon] || icons.external}</span><span class="row-main">${esc(ch.label)}<small>${esc(ch.value)}</small></span><span class="row-arrow">${ch.copy ? icons.copy : icons.external}</span></a>`,
                )
                .join('')}
            </div>
          </section>
          <section class="panel detail" data-anim>
            <div class="detail-body" data-scroll>
              <p class="kicker">Player lobby</p>
              <h2 class="detail-title">${esc(c.headline)}</h2>
              <p class="lede">${esc(c.message)}</p>
              <h3 class="sub">Available for</h3>
              <ul class="checks">${c.availability.map((a) => `<li>${icons.check}<span>${esc(a)}</span></li>`).join('')}</ul>
              <div class="signal" aria-hidden="true"><span></span><span></span><span></span><span></span><b>Connection strong</b></div>
            </div>
          </section>
        </div>`;
      nav = createNav([...stage.querySelectorAll('.row')], {
        start: st.index ?? 0,
        onFocus: (el, i) => {
          st.index = i;
          const ch = c.channels[i];
          ctx.info(`${ch.label} · ${ch.value}${ch.copy ? ' · Select to copy and open your mail app' : ''}`);
        },
        onSelect: (el, i) => connect(i),
      });
    },
    handle(action) {
      return nav.handle(action);
    },
  };
}
