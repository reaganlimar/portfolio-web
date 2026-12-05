// The page background. The 2D canvas renderer runs straight away; the 3D menu loop
// (src/stage) loads in the background and cross-fades in once ready. If 3D can't run on this
// device, or anything fails, the 2D background simply stays.
import { defaultScene, scenes } from '../config/scenes.js';
import { icons } from '../ui/icons.js';
import { createBackground } from './background.js';

const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 300));

function createStatus(host) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sys-btn stage-btn is-loading';
  btn.disabled = true;
  btn.innerHTML = `${icons.car}<span class="stage-btn__label">Loading 3D</span><i class="stage-btn__bar" aria-hidden="true"></i>`;
  btn.setAttribute('aria-live', 'polite');
  host.append(btn);
  const label = btn.querySelector('.stage-btn__label');
  return {
    btn,
    progress(f) {
      const pct = Math.round(f * 100);
      btn.style.setProperty('--p', f.toFixed(3));
      label.textContent = `Loading 3D ${pct}%`;
    },
    remove() {
      btn.remove();
    },
  };
}

export function createBackdrop({ flatCanvas, mediaHost, stageCanvas, statusHost }) {
  const flat = createBackground(flatCanvas, mediaHost);
  const query = new URLSearchParams(location.search).get('stage');
  let stage = null;
  let scene = defaultScene;
  let mode = 'title';
  let started = false;
  // Settles when the background is final: the 3D loop playing on screen (the rest of its maps
  // keep loading behind it), or the 2D background if 3D can't run here. The boot screen waits on this.
  let markReady;
  const ready = new Promise((r) => (markReady = r));

  const hasMedia = (name) => !!(scenes[name]?.video || scenes[name]?.image);

  function fallBack(err) {
    if (err) console.warn('[backdrop] 3D unavailable, using the 2D background:', err.message || err);
    stageCanvas.classList.remove('is-on');
    document.documentElement.classList.remove('has-stage');
    flat.resume();
    stage?.dispose();
    stage = null;
    markReady();
  }

  async function boot3d() {
    if (query === 'off' || !stageCanvas) return markReady();
    const status = createStatus(statusHost);
    try {
      const { createStage } = await import('../stage/index.js');
      stage = await createStage({
        canvas: stageCanvas,
        scene,
        mode,
        quality: query,
        onProgress: status.progress,
        onFail: (err) => {
          status.remove();
          fallBack(err);
        },
      });
    } catch (err) {
      status.remove();
      fallBack(err);
      return;
    }
    stage.start({ intro: mode === 'title' });
    await stage.firstFrame;
    // Behind the boot screen there is nothing to cross-fade from: show the 3D straight away.
    const covered = document.documentElement.classList.contains('is-booting');
    if (covered) stageCanvas.style.transition = 'none';
    stageCanvas.classList.add('is-on');
    document.documentElement.classList.add('has-stage');
    if (covered) requestAnimationFrame(() => stageCanvas.style.removeProperty('transition'));
    setTimeout(() => stage && flat.pause(), covered ? 100 : 1300);
    status.remove();
    markReady();
  }

  return {
    ready,
    start() {
      flat.start();
      if (!started) {
        started = true;
        idle(boot3d);
      }
    },
    setScene(name) {
      scene = name;
      flat.setScene(name);
      if (!stage) return;
      stageCanvas.classList.toggle('is-on', !hasMedia(name));
      stage.setScene(name);
    },
    setMode(m) {
      mode = m;
      stage?.setMode(m);
    },
    boost(amount = 1) {
      flat.boost(amount);
      stage?.boost(amount);
    },
  };
}
