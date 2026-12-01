// The page background. The 2D canvas renderer runs straight away; the 3D track and car
// (src/stage) load in the background and cross-fade in once ready. If 3D can't run on this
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
    ready(text) {
      btn.classList.remove('is-loading');
      btn.disabled = false;
      label.textContent = text;
    },
    busy(text) {
      btn.classList.add('is-loading');
      btn.disabled = true;
      btn.style.setProperty('--p', '1');
      label.textContent = text;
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

  const hasMedia = (name) => !!(scenes[name]?.video || scenes[name]?.image);

  function fallBack(err) {
    if (err) console.warn('[backdrop] 3D unavailable, using the 2D background:', err.message || err);
    stageCanvas.classList.remove('is-on');
    document.documentElement.classList.remove('has-stage');
    flat.resume();
    stage?.dispose();
    stage = null;
  }

  async function boot3d() {
    if (query === 'off' || !stageCanvas) return;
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
    stageCanvas.classList.add('is-on');
    document.documentElement.classList.add('has-stage');
    setTimeout(() => stage && flat.pause(), 1300);
    setupCarButton(status);
  }

  function setupCarButton(status) {
    const show = () => {
      const car = stage?.car;
      if (!car) return status.remove();
      status.ready(car.label);
      const credit = stage.cars.find((c) => c.id === car.id)?.credit;
      status.btn.title = `Change car${credit ? ` · ${credit.title} by ${credit.author.replace(/\s*\(.*\)/, '')}, ${credit.license.replace(/\s*\(.*\)/, '')}` : ''}`;
    };
    show();
    if (stage.cars.length < 2) {
      status.btn.disabled = true;
      return;
    }
    status.btn.addEventListener('click', async () => {
      if (!stage) return;
      const list = stage.cars;
      const i = list.findIndex((c) => c.id === stage.car?.id);
      const next = list[(i + 1) % list.length];
      status.busy(next.label);
      try {
        await stage.setCar(next.id);
      } catch (err) {
        console.warn('[backdrop] could not load car', next.id, err);
      }
      show();
    });
  }

  return {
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
