import { createNav } from '../core/nav.js';
import { imagesFor } from '../ui/art.js';
import { icons, pad } from '../ui/icons.js';
import { esc, pad2, swapIn } from './util.js';

export function galleryScreen(ctx) {
  const { categories, items } = ctx.data;
  const tabs = ['All', ...categories];
  const st = ctx.state;
  st.tab ??= 0;
  st.index ??= 0;
  let nav;
  let grid;
  let tabEls;
  let box;
  let filtered = [];
  let open = false;
  let shot = 0;

  const gridHints = ['change', { key: 'select', label: 'View' }, { key: 'tabs', label: 'Category' }, 'back'];
  const boxHints = [{ key: 'change', label: 'Browse', action: 'right' }, { key: 'back', label: 'Close' }];

  function renderGrid(start = 0) {
    filtered = st.tab === 0 ? items : items.filter((it) => it.category === tabs[st.tab]);
    tabEls.forEach((t, i) => {
      t.classList.toggle('is-active', i === st.tab);
      t.setAttribute('aria-selected', String(i === st.tab));
    });
    grid.innerHTML = filtered
      .map(
        (it) =>
          `<div class="thumb" role="option" tabindex="0"><img src="${esc(imagesFor(it, 480, 360)[0])}" alt="${esc(it.title)}" decoding="async"><span class="thumb-cap"><b>${esc(it.title)}</b></span></div>`,
      )
      .join('');
    nav = createNav([...grid.querySelectorAll('.thumb')], {
      axis: 'grid',
      start,
      onFocus: (el, i) => {
        st.index = i;
        const it = filtered[i];
        ctx.info(`${it.title} · ${it.category} · ${it.year}. ${it.description}`);
      },
      onSelect: (el, i) => openBox(i),
    });
  }

  function setTab(i) {
    st.tab = (i + tabs.length) % tabs.length;
    ctx.sfx.tab();
    renderGrid(0);
    swapIn(grid);
  }

  function renderBox(dir = 1) {
    const it = filtered[shot];
    box.querySelector('img').src = imagesFor(it, 960, 720)[0];
    box.querySelector('img').alt = it.title;
    box.querySelector('.kicker').textContent = `${it.category} · ${it.year}`;
    box.querySelector('.detail-title').textContent = it.title;
    box.querySelector('.lede').textContent = it.description;
    box.querySelector('.viewer-count').textContent = `${pad2(shot + 1)} / ${pad2(filtered.length)}`;
    ctx.info(`${it.title} · ${it.description}`);
    swapIn(box.querySelector('.media'), dir);
  }

  function openBox(i) {
    open = true;
    shot = i;
    ctx.sfx.select();
    box.hidden = false;
    renderBox();
    ctx.setHints(boxHints);
    box.querySelector('[data-close]').focus({ preventScroll: true });
    box.animate([{ opacity: 0, transform: 'scale(1.04, 0.02)' }, { opacity: 1, transform: 'scale(1, 1)' }], { duration: 220, easing: 'steps(5, end)' });
  }

  function closeBox() {
    open = false;
    box.hidden = true;
    ctx.sfx.back();
    ctx.setHints(gridHints);
    nav.current?.focus({ preventScroll: true });
    const it = filtered[nav.index];
    if (it) ctx.info(`${it.title} · ${it.category} · ${it.year}. ${it.description}`);
  }

  function step(d) {
    if (filtered.length < 2) return;
    shot = (shot + d + filtered.length) % filtered.length;
    ctx.sfx.tab();
    nav.focus(shot, { silent: true });
    renderBox(d);
  }

  return {
    heading: ctx.item.heading,
    scene: ctx.item.scene,
    hints: gridHints,
    mount(stage) {
      stage.innerHTML = `
        <div class="gallery">
          <div class="tabs" role="tablist" data-anim>
            <button class="tab-key" type="button" data-tab="-1" aria-label="Previous category">${pad.shoulder('L1')}</button>
            ${tabs.map((t, i) => `<button class="tab" type="button" role="tab" data-index="${i}">${esc(t)}</button>`).join('')}
            <button class="tab-key" type="button" data-tab="1" aria-label="Next category">${pad.shoulder('R1')}</button>
          </div>
          <div class="grid" data-scroll role="listbox" aria-label="Creative work" data-anim></div>
          <div class="lightbox" hidden>
            <figure class="media media--box"><img alt=""></figure>
            <div class="panel lightbox-info">
              <p class="kicker"></p>
              <h2 class="detail-title"></h2>
              <p class="lede"></p>
              <div class="viewer-nav">
                <button class="icon-btn" type="button" data-step="-1" aria-label="Previous">${icons.chevL}</button>
                <span class="viewer-count"></span>
                <button class="icon-btn" type="button" data-step="1" aria-label="Next">${icons.chevR}</button>
              </div>
              <button class="btn" type="button" data-close>${pad.circle}<span>Close</span></button>
            </div>
          </div>
        </div>`;
      grid = stage.querySelector('.grid');
      box = stage.querySelector('.lightbox');
      tabEls = [...stage.querySelectorAll('.tab')];
      tabEls.forEach((t, i) => t.addEventListener('click', () => i !== st.tab && setTab(i)));
      stage.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => setTab(st.tab + Number(b.dataset.tab))));
      box.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => step(Number(b.dataset.step))));
      box.querySelector('[data-close]').addEventListener('click', closeBox);
      box.querySelector('.media').addEventListener('click', () => step(1));
      renderGrid(st.index);
    },
    handle(action) {
      if (open) {
        if (action === 'left' || action === 'up') step(-1);
        else if (action === 'right' || action === 'down') step(1);
        else if (action === 'back' || action === 'select') closeBox();
        return true;
      }
      if (action === 'prev' || action === 'next') {
        setTab(st.tab + (action === 'next' ? 1 : -1));
        return true;
      }
      return nav.handle(action);
    },
  };
}
