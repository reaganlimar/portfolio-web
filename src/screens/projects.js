import { createNav } from '../core/nav.js';
import { imagesFor } from '../ui/art.js';
import { icons, pad } from '../ui/icons.js';
import { chips, esc, openLink, pad2, paragraphs, scrollPanel, swapIn } from './util.js';

function projectList(ctx) {
  const list = ctx.data;
  const st = ctx.state;
  let nav;
  let preview;

  const open = (i) => {
    ctx.sfx.select();
    ctx.bg.boost(0.6);
    ctx.go(`${ctx.item.id}/${list[i].slug}`);
  };

  return {
    heading: ctx.item.heading,
    scene: ctx.item.scene,
    hints: ['change', { key: 'select', label: 'Details' }, 'back'],
    mount(stage) {
      stage.innerHTML = `
        <div class="layout layout--split">
          <section class="panel panel--list" data-anim>
            <header class="panel-head"><span>Projects</span><span>${pad2(list.length)} Events</span></header>
            <div class="list" data-scroll role="listbox" aria-label="Projects">
              ${list
                .map(
                  (p, i) =>
                    `<a class="row" href="#/${ctx.item.id}/${esc(p.slug)}" role="option"><span class="row-num">${pad2(i + 1)}</span><span class="row-main">${esc(p.title)}<small>${esc(p.type)}</small></span><span class="row-meta">${esc(p.year)}</span></a>`,
                )
                .join('')}
            </div>
          </section>
          <section class="panel preview" data-anim>
            <div class="preview-inner" data-scroll></div>
          </section>
        </div>`;
      preview = stage.querySelector('.preview-inner');
      preview.addEventListener('click', (e) => {
        if (e.target.closest('[data-open]')) open(nav.index);
      });
      nav = createNav([...stage.querySelectorAll('.row')], {
        start: st.index ?? 0,
        touchFocusFirst: true,
        onFocus: (el, i) => {
          st.index = i;
          const p = list[i];
          ctx.info(p.summary);
          preview.innerHTML = `
            <figure class="media media--wide"><img src="${esc(imagesFor(p, 640, 400)[0])}" alt="${esc(p.title)} preview" decoding="async"></figure>
            <p class="kicker">${esc(p.type)} · ${esc(p.year)}</p>
            <h2 class="detail-title">${esc(p.title)}</h2>
            <p class="lede">${esc(p.summary)}</p>
            ${chips(p.tech)}
            <button class="btn btn--primary" type="button" data-open>${pad.cross}<span>View Project</span></button>`;
          swapIn(preview);
        },
        onSelect: (el, i) => open(i),
      });
    },
    handle(action) {
      return nav.handle(action);
    },
  };
}

function projectDetail(ctx) {
  const p = ctx.data.find((x) => x.slug === ctx.param);
  if (!p) return null;
  const images = imagesFor(p, 960, 600);
  let shot = 0;
  let img;
  let count;
  let dots;
  let nav;
  let info;

  const show = (i, dir = 1) => {
    if (images.length < 2) return;
    shot = (i + images.length) % images.length;
    img.src = images[shot];
    count.textContent = `${pad2(shot + 1)} / ${pad2(images.length)}`;
    dots.forEach((d, k) => d.classList.toggle('is-on', k === shot));
    ctx.sfx.tab();
    swapIn(img, dir);
  };

  return {
    heading: 'Project Details',
    scene: ctx.item.scene,
    hints: [
      ...(images.length > 1 ? [{ key: 'change', label: 'Screens', action: 'right' }] : []),
      ...(p.links?.length ? [{ key: 'select', label: 'Open Link' }] : []),
      'back',
    ],
    mount(stage) {
      stage.innerHTML = `
        <div class="layout layout--detail">
          <section class="panel viewer" data-anim>
            <header class="panel-head"><span>${esc(p.title)}</span><span class="viewer-count"></span></header>
            <figure class="media media--viewer"><img alt="${esc(p.title)} screenshot" decoding="async"></figure>
            ${
              images.length > 1
                ? `<div class="viewer-nav">
                    <button class="icon-btn" type="button" data-prev aria-label="Previous screenshot">${icons.chevL}</button>
                    <div class="dots">${images.map(() => '<i></i>').join('')}</div>
                    <button class="icon-btn" type="button" data-next aria-label="Next screenshot">${icons.chevR}</button>
                  </div>`
                : ''
            }
          </section>
          <section class="panel detail" data-anim>
            <div class="detail-body" data-scroll tabindex="-1">
              <p class="kicker">${esc(p.type)} · ${esc(p.year)}</p>
              <h2 class="detail-title">${esc(p.title)}</h2>
              <p class="detail-role">${esc(p.role)}</p>
              ${paragraphs(p.description)}
              ${p.highlights?.length ? `<h3 class="sub">Highlights</h3><ul class="checks">${p.highlights.map((h) => `<li>${icons.check}<span>${esc(h)}</span></li>`).join('')}</ul>` : ''}
              <h3 class="sub">Specs</h3>
              ${chips(p.tech)}
              ${
                p.links?.length
                  ? `<div class="links">${p.links
                      .map((l) => `<a class="btn" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ${icons.external}</a>`)
                      .join('')}</div>`
                  : ''
              }
            </div>
          </section>
        </div>`;
      img = stage.querySelector('.media--viewer img');
      count = stage.querySelector('.viewer-count');
      dots = [...stage.querySelectorAll('.dots i')];
      info = stage.querySelector('.detail-body');
      img.src = images[0];
      count.textContent = images.length > 1 ? `01 / ${pad2(images.length)}` : '';
      dots[0]?.classList.add('is-on');
      stage.querySelector('[data-prev]')?.addEventListener('click', () => show(shot - 1, -1));
      stage.querySelector('[data-next]')?.addEventListener('click', () => show(shot + 1, 1));
      dots.forEach((d, k) => d.addEventListener('click', () => show(k, k > shot ? 1 : -1)));
      nav = createNav([...stage.querySelectorAll('.links .btn')], {
        wrap: false,
        start: null,
        onFocus: (el, i, source) => source && ctx.info(`${el.textContent.trim()} · ${el.getAttribute('href')}`),
        onSelect: (el) => {
          ctx.sfx.confirm();
          openLink(el.getAttribute('href'));
        },
      });
      ctx.info(p.summary);
    },
    handle(action) {
      if (action === 'left' || action === 'right') {
        show(shot + (action === 'left' ? -1 : 1), action === 'left' ? -1 : 1);
        return true;
      }
      return scrollPanel(info, action) || nav.handle(action);
    },
  };
}

export function projectsScreen(ctx) {
  return ctx.param ? projectDetail(ctx) : projectList(ctx);
}
