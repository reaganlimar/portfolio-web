import { createNav } from '../core/nav.js';
import { imagesFor } from '../ui/art.js';
import { icons, pad } from '../ui/icons.js';
import { chips, esc, openLink, pad2, paragraphs, scrollPanel, swapIn } from './util.js';

// Project tiles, filtered by category tabs like the Creative Work page.
function projectList(ctx) {
  const list = ctx.data;
  const tabs = ['All', 'Data', 'Web', 'Creative'];
  const st = ctx.state;
  st.tab ??= 0;
  st.index ??= 0;
  let nav;
  let grid;
  let tabEls;
  let filtered = [];

  const open = (i) => {
    ctx.sfx.select();
    ctx.bg.boost(0.6);
    ctx.go(`${ctx.item.id}/${filtered[i].slug}`);
  };

  function renderGrid(start = 0) {
    filtered = st.tab === 0 ? list : list.filter((p) => p.category === tabs[st.tab]);
    tabEls.forEach((t, i) => {
      t.classList.toggle('is-active', i === st.tab);
      t.setAttribute('aria-selected', String(i === st.tab));
    });
    grid.innerHTML = filtered
      .map(
        (p) =>
          `<a class="thumb thumb--project" href="#/${ctx.item.id}/${esc(p.slug)}" role="option"><span class="thumb-art"><img src="${esc(imagesFor(p, 480, 270)[0])}" alt="" decoding="async"></span><span class="thumb-cap"><b>${esc(p.title)}</b><small>${esc(p.summary)}</small></span></a>`,
      )
      .join('');
    if (!filtered.length) ctx.info(`No ${tabs[st.tab]} projects yet.`);
    nav = createNav([...grid.querySelectorAll('.thumb')], {
      axis: 'grid',
      start: Math.min(start, filtered.length - 1),
      onFocus: (el, i) => {
        st.index = i;
        const p = filtered[i];
        ctx.info(`${p.title} · ${p.type} · ${p.year}. ${p.summary}`);
      },
      onSelect: (el, i) => open(i),
    });
  }

  function setTab(i) {
    st.tab = (i + tabs.length) % tabs.length;
    ctx.sfx.tab();
    renderGrid(0);
    swapIn(grid);
  }

  return {
    heading: ctx.item.heading,
    scene: ctx.item.scene,
    hints: ['change', { key: 'select', label: 'Details' }, { key: 'tabs', label: 'Category' }, 'back'],
    mount(stage) {
      stage.innerHTML = `
        <div class="gallery">
          <div class="tabs" role="tablist" data-anim>
            <button class="tab-key" type="button" data-tab="-1" aria-label="Previous category">${pad.shoulder('L1')}</button>
            ${tabs.map((t, i) => `<button class="tab" type="button" role="tab" data-index="${i}">${esc(t)}</button>`).join('')}
            <button class="tab-key" type="button" data-tab="1" aria-label="Next category">${pad.shoulder('R1')}</button>
          </div>
          <div class="grid grid--projects" data-scroll role="listbox" aria-label="Projects" data-anim></div>
        </div>`;
      grid = stage.querySelector('.grid');
      tabEls = [...stage.querySelectorAll('.tab')];
      tabEls.forEach((t, i) => t.addEventListener('click', () => i !== st.tab && setTab(i)));
      stage.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => setTab(st.tab + Number(b.dataset.tab))));
      renderGrid(st.index);
    },
    handle(action) {
      if (action === 'prev' || action === 'next') {
        setTab(st.tab + (action === 'next' ? 1 : -1));
        return true;
      }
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
  let ro;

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
            <div class="project-specs">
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
          <section class="panel detail" data-anim>
            <div class="detail-body" data-scroll tabindex="-1">
              <p class="kicker">${esc(p.type)} · ${esc(p.year)}</p>
              <h2 class="detail-title">${esc(p.title)}</h2>
              <p class="detail-role">${esc(p.role)}</p>
              ${paragraphs(p.description)}
              ${p.funFact ? `<button class="funfact" type="button" aria-expanded="false"><span class="funfact-head">${icons.bulb}<span>Fun fact</span></span><span class="funfact-body"><span>${esc(p.funFact)}</span></span></button>` : ''}
              ${p.highlights?.length ? `<h3 class="sub">Highlights</h3><ul class="checks">${p.highlights.map((h) => `<li>${icons.check}<span>${esc(h)}</span></li>`).join('')}</ul>` : ''}
            </div>
          </section>
        </div>`;
      img = stage.querySelector('.media--viewer img');
      count = stage.querySelector('.viewer-count');
      dots = [...stage.querySelectorAll('.dots i')];
      info = stage.querySelector('.detail-body');
      const fact = stage.querySelector('.funfact');
      fact?.addEventListener('click', () => {
        const open = fact.classList.toggle('is-open');
        fact.setAttribute('aria-expanded', String(open));
        ctx.sfx.tab();
      });
      // Specs and links sit under the screenshot. On phones that panel is too short, so they follow the text.
      const viewer = stage.querySelector('.viewer');
      const specs = stage.querySelector('.project-specs');
      const place = () => {
        const target = getComputedStyle(viewer).maxHeight === 'none' ? viewer : info;
        if (specs.parentElement !== target) target.append(specs);
      };
      place();
      ro = new ResizeObserver(place);
      ro.observe(stage);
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
    unmount() {
      ro?.disconnect();
    },
  };
}

export function projectsScreen(ctx) {
  return ctx.param ? projectDetail(ctx) : projectList(ctx);
}
