import { icons } from '../ui/icons.js';
import { logo3d } from '../ui/logos.js';
import { esc, openLink, swapIn } from './util.js';

const STAT_MAX = 3;

export function contactScreen(ctx) {
  const c = ctx.data;
  const st = ctx.state;
  const list = c.channels;
  const n = list.length;
  let root;
  let cars = [];
  let index = Math.min(st.index ?? 0, n - 1);
  let wheelAcc = 0;
  let wheelLock = 0;
  let downX = null;
  let swiped = false;

  const offset = (i) => {
    let k = i - index;
    if (k > n / 2) k -= n;
    if (k < -n / 2) k += n;
    return k;
  };

  function render(dir = 0) {
    cars.forEach((el, i) => {
      const k = offset(i);
      el.style.setProperty('--k', k);
      el.classList.toggle('is-current', k === 0);
      el.classList.toggle('is-side', Math.abs(k) === 1);
      el.classList.toggle('is-hidden', Math.abs(k) > 1);
      el.setAttribute('aria-selected', String(k === 0));
    });
    const ch = list[index];
    const info = root.querySelector('.garage-name');
    info.innerHTML = `
      <h2 class="garage-title">${esc(ch.label)}</h2>
      <p class="garage-value">${esc(ch.value)}</p>
      <p class="garage-rec">${icons.check}<span>Recommended for ${esc(ch.tagline)}</span></p>
      <a class="btn btn--primary garage-go" href="${esc(ch.url)}" target="_blank" rel="noopener">${ch.copy ? icons.copy : icons.external}<span>${esc(ch.action)}</span></a>`;
    info.querySelector('.garage-go').addEventListener('click', (e) => {
      e.preventDefault();
      connect();
    });
    const stats = root.querySelector('.garage-stats');
    stats.innerHTML = ch.stats
      .map(
        (s) =>
          `<div><dt>${esc(s.label)}</dt><dd aria-label="${s.value} of ${STAT_MAX}">${Array.from({ length: STAT_MAX }, (_, i) => `<i${i < s.value ? ' class="on"' : ''}></i>`).join('')}</dd></div>`,
      )
      .join('');
    root.querySelectorAll('.garage-dots i').forEach((d, i) => d.classList.toggle('on', i === index));
    if (dir) {
      swapIn(info, dir);
      swapIn(stats, dir);
    }
    ctx.info(`${ch.label} · ${ch.value}${ch.copy ? ' · Select to copy and open your mail app' : ''}`);
  }

  function go(step) {
    if (!step) return;
    index = (index + step + n) % n;
    st.index = index;
    ctx.sfx.move();
    render(Math.sign(step));
  }

  async function connect() {
    const ch = list[index];
    if (ch.copy) {
      try {
        await navigator.clipboard.writeText(ch.value);
        ctx.toast(`${ch.label} copied to clipboard`);
      } catch {}
    }
    ctx.sfx.confirm();
    openLink(ch.url);
  }

  return {
    heading: ctx.item.heading,
    scene: ctx.item.scene,
    hints: [{ key: 'change', label: 'Switch' }, { key: 'select', label: 'Connect' }, 'back'],
    mount(stage) {
      stage.innerHTML = `
        <section class="panel garage" data-anim>
          <header class="garage-top">
            <p class="kicker">Select channel</p>
            <p class="garage-status"><span class="status"><i></i>${esc(c.status)}</span><span>Open to ${esc(c.availability.join(' · '))}</span></p>
          </header>
          <div class="garage-stage" role="listbox" aria-label="Contact channels">
            <div class="garage-floor" aria-hidden="true"></div>
            ${list
              .map(
                (ch) =>
                  `<div class="garage-car" role="option" aria-label="${esc(ch.label)}">${logo3d(ch.icon)}<span class="garage-shadow" aria-hidden="true"></span></div>`,
              )
              .join('')}
            <button class="garage-arrow garage-arrow--prev" type="button" aria-label="Previous channel">${icons.chevL}</button>
            <button class="garage-arrow garage-arrow--next" type="button" aria-label="Next channel">${icons.chevR}</button>
          </div>
          <footer class="garage-info">
            <div class="garage-name"></div>
            <div class="garage-dots" aria-hidden="true">${list.map(() => '<i></i>').join('')}</div>
            <dl class="garage-stats"></dl>
          </footer>
        </section>`;
      root = stage.querySelector('.garage');
      cars = [...root.querySelectorAll('.garage-car')];
      cars.forEach((el, i) =>
        el.addEventListener('click', () => {
          if (swiped) return;
          const k = offset(i);
          if (k === 0) connect();
          else go(k);
        }),
      );
      root.querySelector('.garage-arrow--prev').addEventListener('click', () => go(-1));
      root.querySelector('.garage-arrow--next').addEventListener('click', () => go(1));
      root.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const now = performance.now();
          if (now < wheelLock) return;
          wheelAcc += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
          if (Math.abs(wheelAcc) < 40) return;
          go(Math.sign(wheelAcc));
          wheelAcc = 0;
          wheelLock = now + 420;
        },
        { passive: false },
      );
      root.addEventListener('pointerdown', (e) => {
        downX = e.clientX;
        swiped = false;
      });
      root.addEventListener('pointerup', (e) => {
        if (downX === null) return;
        const dx = e.clientX - downX;
        downX = null;
        if (Math.abs(dx) > 40) {
          swiped = true;
          go(dx < 0 ? 1 : -1);
        }
      });
      render();
    },
    handle(action) {
      if (action === 'left' || action === 'up' || action === 'prev') go(-1);
      else if (action === 'right' || action === 'down' || action === 'next') go(1);
      else if (action === 'select') connect();
      else return false;
      return true;
    },
  };
}
