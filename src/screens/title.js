import { owner } from '../content/portfolio.js';
import { logoMarkup } from '../ui/logo.js';
import { esc } from './util.js';

const AUTO_START_MS = 250;

export function titleScreen(ctx) {
  let root;
  let started = false;
  let autoTimer = 0;

  const start = () => {
    if (started) return;
    started = true;
    clearTimeout(autoTimer);
    ctx.sfx.start();
    ctx.bg.boost(1.4);
    root.classList.add('is-starting');
    setTimeout(() => ctx.crt.glitch(1.2), 480);
    setTimeout(() => ctx.go('menu'), 620);
  };

  return {
    mode: 'title',
    heading: '',
    hints: [],
    anyKey: true,
    // Starts by itself 0.25 s after the screen is on, so visitors land on the menu without a click.
    armAutoStart() {
      clearTimeout(autoTimer);
      autoTimer = setTimeout(start, AUTO_START_MS);
    },
    unmount() {
      clearTimeout(autoTimer);
    },
    mount(stage) {
      stage.innerHTML = `
        <div class="title-screen">
          <div class="title-band title-band--top">
            <p class="title-credit">${esc(owner.credit)}<span>${esc(owner.creditSub)}</span></p>
          </div>
          <div class="title-logo">${logoMarkup()}</div>
          <button class="title-start" type="button">Press START button to continue</button>
          <div class="title-band title-band--bottom">
            <div>
              <p class="title-copy">${esc(owner.copyright)}</p>
              <p class="title-models">${esc(owner.modelCredit.text)} <a href="${esc(owner.modelCredit.href)}" target="_blank" rel="noopener">${esc(owner.modelCredit.author)}</a> · ${esc(owner.modelCredit.license)}</p>
            </div>
          </div>
        </div>`;
      root = stage.firstElementChild;
      root.addEventListener('click', start);
      root.querySelector('.title-models a').addEventListener('click', (e) => e.stopPropagation());
      root.querySelector('.title-start').focus({ preventScroll: true });
      // On first load main.js arms this once the picture has powered on; later visits start now.
      if (document.documentElement.dataset.booted) this.armAutoStart();
    },
    handle(action) {
      if (action === 'select') start();
      return true;
    },
    logoRect() {
      return root?.querySelector('.title-logo .logo')?.getBoundingClientRect();
    },
  };
}
