import { createNav } from '../core/nav.js';
import { helmet, icons } from '../ui/icons.js';
import { esc, pad2, scrollPanel, swapIn } from './util.js';

function section(s) {
  let html = `<p class="kicker">${esc(s.label)}</p><h2 class="detail-title">${esc(s.title || s.label)}</h2>`;
  html += (s.body || []).map((t, i) => `<p${i === 0 && s.lede ? ' class="lede"' : ''}>${esc(t)}</p>`).join('');
  if (s.facts) html += `<dl class="facts">${s.facts.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('')}</dl>`;
  if (s.tags) html += `<ul class="tag-grid">${s.tags.map((t, i) => `<li><b>${pad2(i + 1)}</b>${esc(t)}</li>`).join('')}</ul>`;
  if (s.stats)
    html += `<div class="stats">${s.stats
      .map(
        (st) => `<div class="stat">
          <span class="stat-label">${esc(st.label)}</span>
          <span class="stat-bar"><span class="stat-fill" style="--v:${Math.max(0, Math.min(100, st.value))}"></span></span>
          <span class="stat-value">${st.value}</span>
        </div>`,
      )
      .join('')}</div>`;
  return html;
}

export function profileScreen(ctx) {
  const p = ctx.data;
  const st = ctx.state;
  let nav;
  let body;

  return {
    heading: ctx.item.heading,
    scene: ctx.item.scene,
    hints: ['change', 'back'],
    mount(stage) {
      stage.innerHTML = `
        <div class="layout layout--profile">
          <div class="col">
            <section class="panel license" data-anim>
              <div class="license-photo">${p.photo ? `<img src="${esc(p.photo)}" alt="${esc(p.name)}">` : helmet}</div>
              <div class="license-body">
                <p class="kicker">License · Class ${esc(p.licenseClass)}</p>
                <h2 class="license-name">${esc(p.name)}</h2>
                <dl class="license-data">
                  <div><dt>Role</dt><dd>${esc(p.role)}</dd></div>
                  <div><dt>Base</dt><dd>${esc(p.location)}</dd></div>
                  <div><dt>No.</dt><dd>${esc(p.license)}</dd></div>
                </dl>
              </div>
            </section>
            <section class="panel panel--list" data-anim>
              <header class="panel-head"><span>Driver Data</span><span>${pad2(p.sections.length)}</span></header>
              <div class="list" data-scroll role="listbox" aria-label="Profile sections">
                ${p.sections
                  .map(
                    (s, i) =>
                      `<button class="row" type="button" role="option"><span class="row-num">${pad2(i + 1)}</span><span class="row-main">${esc(s.label)}</span><span class="row-arrow">${icons.chevR}</span></button>`,
                  )
                  .join('')}
              </div>
            </section>
          </div>
          <section class="panel detail" data-anim>
            <div class="detail-body" data-scroll tabindex="-1"></div>
          </section>
        </div>`;
      body = stage.querySelector('.detail-body');
      nav = createNav([...stage.querySelectorAll('.row')], {
        start: st.index ?? 0,
        touchFocusFirst: true,
        onFocus: (el, i) => {
          st.index = i;
          const s = p.sections[i];
          ctx.info(s.info);
          body.innerHTML = section(s);
          body.scrollTop = 0;
          swapIn(body);
        },
      });
    },
    handle(action) {
      return scrollPanel(body, action) || nav.handle(action);
    },
  };
}
