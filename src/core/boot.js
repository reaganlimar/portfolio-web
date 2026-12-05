// Boot screen, in the manner of a PS2 start-up: black, then the production logo fades in out
// of a soft bloom, and away again once the 3D background is playing — about 1.5 s in all when
// the background is ready, longer only while it is still loading.
//
// It never traps a visitor: it gives up waiting after `maxWait`, and any key or click skips it.
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createBoot(el) {
  const logo = el.querySelector('.boot__logo');
  const glow = el.querySelector('.boot__glow');
  const born = performance.now();
  document.documentElement.classList.add('is-booting');
  let skipRequested = false;
  let onSkip = () => {};
  const skipped = new Promise((r) => (onSkip = r));

  // While the boot screen is up, keys and clicks only skip it (they must not reach the title
  // screen underneath, where any key means Start).
  const swallow = (e) => {
    if (e.type === 'keydown' && (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Tab')) return;
    e.stopImmediatePropagation();
    if (e.cancelable && e.type !== 'pointerdown') e.preventDefault();
    if (!skipRequested && performance.now() - born > 400) {
      skipRequested = true;
      onSkip();
    }
  };
  const events = ['keydown', 'pointerdown', 'click'];
  events.forEach((t) => window.addEventListener(t, swallow, true));

  function enter() {
    if (reduced.matches) return logo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, fill: 'forwards' }).finished;
    // The logo condenses out of a bright haze, then settles; a blurred copy behind it blooms and dims.
    glow.animate(
      [
        { opacity: 0, transform: 'scale(0.96)' },
        { opacity: 0.9, transform: 'scale(1.02)', offset: 0.4 },
        { opacity: 0.32, transform: 'scale(1)' },
      ],
      { duration: 850, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'forwards' },
    );
    return logo.animate(
      [
        { opacity: 0, filter: 'blur(10px) brightness(2.4)', transform: 'scale(1.04)' },
        { opacity: 1, filter: 'blur(2px) brightness(1.6)', transform: 'scale(1.012)', offset: 0.5 },
        { opacity: 1, filter: 'blur(0px) brightness(1)', transform: 'scale(1)' },
      ],
      { duration: 650, easing: 'cubic-bezier(.25,.6,.3,1)', fill: 'forwards' },
    ).finished;
  }

  // Only seen if the background is still loading: a slow pulse of the glow.
  function breathe() {
    if (reduced.matches) return null;
    return glow.animate([{ opacity: 0.32 }, { opacity: 0.46 }, { opacity: 0.32 }], { duration: 2400, easing: 'ease-in-out', iterations: Infinity });
  }

  async function leave(quick) {
    const t = reduced.matches ? 200 : quick ? 250 : 400;
    glow.getAnimations().forEach((a) => a.cancel());
    glow.animate([{ opacity: reduced.matches ? 0 : 0.32 }, { opacity: 0 }], { duration: t * 0.8, fill: 'forwards' });
    document.documentElement.classList.remove('is-booting');
    const out = logo.animate(
      reduced.matches
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [
            { opacity: 1, filter: 'blur(0px) brightness(1)', transform: 'scale(1)' },
            { opacity: 0, filter: 'blur(6px) brightness(1.8)', transform: 'scale(0.992)' },
          ],
      { duration: t, easing: 'cubic-bezier(.5,0,.75,.4)', fill: 'forwards' },
    );
    // The black starts lifting while the logo is still fading.
    await wait(t * 0.4);
    await Promise.all([out.finished, el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: t, easing: 'ease-out', fill: 'forwards' }).finished]);
  }

  return {
    // ready: settles when the background is playing. Resolves once the boot screen is gone.
    async run(ready, { maxWait = 5000, minHold = 500 } = {}) {
      // Let the logo image decode first so it never pops in half-drawn.
      await Promise.race([logo.decode?.().catch(() => {}), wait(600)]);
      const intro = enter();
      const breath = Promise.race([intro, skipped]).then(() => breathe());
      // Hold the logo at least briefly, and wait for the background, but never for too long.
      const shown = intro.then(() => wait(reduced.matches ? 150 : minHold));
      const gaveUp = wait(Math.max(0, maxWait - (performance.now() - born)));
      await Promise.race([Promise.all([shown, Promise.race([ready, gaveUp])]), skipped]);
      (await breath)?.cancel();
      await leave(skipRequested);
      events.forEach((t) => window.removeEventListener(t, swallow, true));
      el.remove();
    },
  };
}
