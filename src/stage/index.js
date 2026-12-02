// 3D backdrop: the Burnout 3: Takedown main-menu loop, rebuilt scene by scene from the six
// downloaded tracks and the downloaded cars (see config/sequence.js for the shot list).
// Loaded lazily by core/backdrop.js; exposes the same calls as the 2D background.
import * as THREE from 'three';
import { stage as stageCfg } from '../config/stage.js';
import { sequence as cfg } from '../config/sequence.js';
import { loadManifest, progressGroup } from './loader.js';
import { createWorld } from './environment.js';
import { createPost } from './post.js';
import { createAssets } from './assets.js';
import { createSparks } from './fx.js';
import { createSequence } from './sequence.js';
import { TIERS, createGovernor, pickTier } from './quality.js';

const store = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
};

export async function createStage({ canvas, mode: initialMode = 'title', quality, onProgress = () => {}, onFail = () => {} }) {
  const tierIndex = pickTier(quality);
  if (tierIndex < 0) throw new Error('3D backdrop disabled for this device');
  const tier = { ...TIERS[tierIndex] };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const manifest = await loadManifest(cfg.manifest);
  const findCar = (id) => manifest.cars.find((c) => c.id === id);
  const params = new URLSearchParams(location.search);
  const heroId = (findCar(params.get('car')) || findCar(store.get('stage.car')) || findCar(cfg.hero) || manifest.cars[0]).id;

  // ---- renderer ----
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.15, 3000);
  const world = createWorld(scene);
  const fx = createSparks(scene);
  let post = createPost(renderer, scene, camera, tier);
  const assets = createAssets({ manifest, tier, unitScale: stageCfg.unitScale, carLights: stageCfg.carLights });
  const player = createSequence({ scene, camera, renderer, post, world, assets, fx, cfg, reduced, heroId });

  // ---- first scene (with progress), the rest streams in while it plays ----
  const first = cfg.scenes[0];
  const firstFiles = [assets.mapEntry(first.map), ...new Set(first.cars.map((c) => (c.car === 'hero' ? heroId : c.car)))].map((e) => (typeof e === 'string' ? findCar(e) : e)).filter(Boolean);
  const progress = progressGroup(firstFiles, onProgress);
  await Promise.all(firstFiles.filter((e) => e !== firstFiles[0]).map((e) => assets.carModel(e.id, progress(e))));
  await player.load(progress(firstFiles[0]));

  // ---- sizing ----
  let resScale = 1;
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const targetH = Math.min(h * Math.min(window.devicePixelRatio || 1, 2), tier.height * resScale);
    const k = targetH / h;
    const rw = Math.max(2, Math.round(w * k));
    const rh = Math.max(2, Math.round(h * k));
    renderer.setSize(rw, rh, false);
    post.setSize(rw, rh);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // Step quality down if frames run long: resolution first, then the post chain.
  const governor = createGovernor(() => {
    if (resScale > 0.62) {
      resScale -= 0.12;
      resize();
    } else if (tier.bloom) {
      post.dispose();
      tier.bloom = false;
      post = createPost(renderer, scene, camera, tier);
      player.setPost?.(post);
      resize();
    }
  });

  // ---- loop ----
  let mode = initialMode;
  let running = false;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let firstFrame = null;
  const firstFramePromise = new Promise((r) => (firstFrame = r));

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    acc += dt;
    const fps = mode === 'title' ? 60 : 30;
    if (acc < 1 / fps - 0.002) return;
    const step = Math.min(acc, 0.1);
    acc = 0;
    player.update(step);
    post.render();
    if (firstFrame) {
      firstFrame();
      firstFrame = null;
    }
    governor.sample(step, 1 / fps);
  }

  function run() {
    if (running || document.hidden) return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(frame);
  }
  function halt() {
    running = false;
    cancelAnimationFrame(raf);
  }
  const onVisibility = () => (document.hidden ? halt() : run());
  document.addEventListener('visibilitychange', onVisibility);

  const onLost = (e) => {
    e.preventDefault();
    halt();
    onFail(new Error('WebGL context lost'));
  };
  canvas.addEventListener('webglcontextlost', onLost);

  // Dev-only handle for inspecting the scene from the console.
  if (import.meta.env.DEV) window.__stage = { THREE, scene, camera, renderer, player, assets, world, tier, get post() { return post; }, halt, run, render: () => post.render() };

  player.start(0);
  player.update(0);
  renderer.compile(scene, camera);

  const heroEntry = () => findCar(player.hero);
  return {
    tier: tier.name,
    cars: manifest.cars,
    credits: [...manifest.maps, ...manifest.cars].map((e) => e.credit),
    get car() {
      const e = heroEntry();
      return e ? { id: e.id, label: e.label } : null;
    },
    firstFrame: firstFramePromise,
    start() {
      run();
    },
    // Section colour schemes belong to the 2D background; the 3D loop keeps the game's own lighting.
    setScene() {},
    setMode(m) {
      mode = m;
    },
    boost(amount = 1) {
      player.boost(amount);
    },
    async setCar(id) {
      const entry = findCar(id);
      if (!entry) return null;
      await player.setHero(entry.id);
      store.set('stage.car', entry.id);
      return { id: entry.id, label: entry.label };
    },
    dispose() {
      halt();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      player.dispose();
      fx.dispose();
      world.dispose();
      assets.dispose();
      post.dispose();
      renderer.dispose();
    },
  };
}
