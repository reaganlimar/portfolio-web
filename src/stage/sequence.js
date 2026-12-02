// Plays the scene list from config/sequence.js in order and loops it: swaps the map on each
// cut, places and drives the cars, runs the shot camera, and handles the cut itself (hard cut,
// flash, or a blurred hand-over). Maps load in the order they are needed; a scene whose map
// isn't ready yet is skipped for that pass rather than stalling the loop.
import * as THREE from 'three';
import { createRoute } from './route.js';
import { createDriver, sampleKeys, separateCars } from './vehicles.js';
import { createShotCamera } from './shotcam.js';

const REF_ASPECT = 16 / 9;

export function createSequence({ scene, camera, renderer, post, world, assets, fx, cfg, reduced, heroId }) {
  const scenes = cfg.scenes;
  const prepared = new Map(); // scene index -> { map, route }
  const failed = new Set();
  const envs = new Map(); // scene index -> env texture
  const shotCam = createShotCamera(camera);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.5, 1500, cubeRT);
  let hero = heroId;
  let index = -1;
  let t = 0;
  let clock = 0;
  let drivers = [];
  let onScreen = null;
  let boost = 0;
  let lastYaw = null;
  let overlap = 0;
  let cover = 0;
  let coverFresh = true;
  const tmp = new THREE.Vector3();
  const dir = new THREE.Vector3();

  const modelOf = (spec) => (spec.car === 'hero' ? hero : spec.car);

  async function prepare(i, onBytes) {
    if (prepared.has(i)) return prepared.get(i);
    const sc = scenes[i];
    const map = await assets.map(sc.map, onBytes);
    const counts = {};
    for (const spec of sc.cars) {
      const id = modelOf(spec);
      counts[id] = (counts[id] ?? -1) + 1;
      await assets.car(id, counts[id]);
    }
    const route = createRoute(sc.path, map.ground, sc.y);
    const p = { map, route };
    prepared.set(i, p);
    return p;
  }

  function captureEnv(i, p) {
    if (envs.has(i)) return envs.get(i);
    const sc = scenes[i];
    const at = p.route.point(sc.envAt ?? p.route.length * 0.5, 0, 1.4, new THREE.Vector3());
    const hidden = assets.allCars().filter((c) => c.root.visible);
    hidden.forEach((c) => (c.root.visible = false));
    cubeCam.position.copy(at);
    world.sky.mesh.position.copy(at);
    cubeCam.update(renderer, scene);
    hidden.forEach((c) => (c.root.visible = true));
    const env = pmrem.fromCubemap(cubeRT.texture).texture;
    envs.set(i, env);
    return env;
  }

  function enter(i) {
    const sc = scenes[i];
    const p = prepared.get(i);
    index = i;
    t = sc.start ?? 0;
    if (onScreen !== p.map.root) {
      if (onScreen) scene.remove(onScreen);
      scene.add(p.map.root);
      onScreen = p.map.root;
      world.setTrack(p.map.parts);
    }
    world.apply(sc.look);
    post.apply(sc.look.grade);
    for (const c of assets.allCars()) c.root.visible = false;
    world.update(clock, camera);
    const env = captureEnv(i, p);
    const counts = {};
    drivers = sc.cars.map((spec) => {
      const id = modelOf(spec);
      counts[id] = (counts[id] ?? -1) + 1;
      return { id, n: counts[id], spec };
    });
    // Pool instances are already created by prepare(); fetch them synchronously from the promise cache.
    drivers = drivers.map(({ id, n, spec }) => {
      const inst = poolGet(id, n);
      if (!inst.root.parent) scene.add(inst.root);
      inst.root.visible = true;
      inst.setEnvironment(env);
      return createDriver(inst, spec, p.route, p.map.ground, p.map.collider, fx);
    });
    // Cars not on screen in this scene stay hidden.
    const used = new Set(drivers.map((d) => d.car));
    for (const c of assets.allCars()) c.root.visible = used.has(c);
    shotCam.begin(sc.camera, { drivers, route: p.route, collider: p.map.collider, ground: p.map.ground });
    fx.clear();
    if (sc.transition !== 'blur') post.cut();
    post.state.flash = sc.transition === 'flash' ? 0.85 : 0;
    lastYaw = null;
    coverFresh = true;
  }

  // assets.car() resolves instantly for prepared scenes; keep a synchronous mirror of the pools.
  const pools = new Map();
  const poolGet = (id, n) => pools.get(`${id}#${n}`);
  async function syncPools(i) {
    const sc = scenes[i];
    const counts = {};
    for (const spec of sc.cars) {
      const id = modelOf(spec);
      counts[id] = (counts[id] ?? -1) + 1;
      pools.set(`${id}#${counts[id]}`, await assets.car(id, counts[id]));
    }
  }

  // A scene can play once its map, route and every car instance it uses are ready.
  function playable(i) {
    if (!prepared.has(i)) return false;
    const counts = {};
    return scenes[i].cars.every((spec) => {
      const id = modelOf(spec);
      counts[id] = (counts[id] ?? -1) + 1;
      return pools.has(`${id}#${counts[id]}`);
    });
  }

  function nextReady(from) {
    for (let k = 1; k <= scenes.length; k++) {
      const i = (from + k) % scenes.length;
      if (playable(i)) return i;
    }
    return from;
  }

  // Shots are framed for 16:9. Narrower screens (portrait phones) keep the same horizontal view
  // and simply see more sky and road, so the cars never fall off the sides.
  function horizontalFov(fov) {
    const k = Math.max(1, REF_ASPECT / camera.aspect);
    return Math.min(125, (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * k) * 180) / Math.PI);
  }

  return {
    get index() {
      return index;
    },
    get time() {
      return t;
    },
    get scene() {
      return scenes[index];
    },
    get route() {
      return prepared.get(index)?.route;
    },
    get drivers() {
      return drivers;
    },
    // Diagnostics for the lab: how much the guards had to correct this frame.
    get guards() {
      return { camera: { ...shotCam.stats }, cars: overlap, walls: Math.max(0, ...drivers.map((d) => d.stats.wall)) };
    },
    get ground() {
      return prepared.get(index)?.map.ground;
    },
    get collider() {
      return prepared.get(index)?.map.collider;
    },
    // Load the first scene (with progress), then everything else in the background.
    async load(onBytes) {
      await prepare(0, onBytes);
      await syncPools(0);
      // The rest in playing order; each scene becomes playable as soon as it is ready.
      (async () => {
        for (let k = 1; k < scenes.length; k++) {
          try {
            await prepare(k);
            await syncPools(k);
          } catch (err) {
            failed.add(k);
            console.warn(`[stage] scene ${scenes[k].id} unavailable:`, err);
          }
        }
      })();
    },
    start(i = 0) {
      enter(i);
    },
    // Jump straight to a scene and time (debug/inspection).
    seek(i, time = 0) {
      if (!playable(i)) return false;
      enter(i);
      t = time;
      return true;
    },
    update(dt) {
      if (index < 0) return;
      clock += dt;
      const sc = scenes[index];
      if (reduced) {
        // Reduced motion: hold a still from each scene for a few seconds, no blur.
        t = sc.still ?? (sc.start ?? 0) + sc.duration * 0.4;
        sc._held = (sc._held ?? 0) + dt;
        if (sc._held > 6) {
          sc._held = 0;
          enter(nextReady(index));
        }
      } else {
        t += dt;
        if (t >= sc.duration) {
          const over = t - sc.duration;
          const next = nextReady(index);
          enter(next);
          t += Math.min(over, 0.05);
        }
      }
      const cur = scenes[index];
      const step = reduced ? 0 : dt;
      for (const d of drivers) d.pose(t, step);
      overlap = separateCars(drivers);
      for (const d of drivers) d.animate(t, step, camera);
      shotCam.update(t, dt);
      camera.fov = horizontalFov(camera.fov);
      camera.updateProjectionMatrix();
      // Under a roof (tunnel, elevated deck): dim and warm the light, as the original's tunnels are.
      const col = prepared.get(index).map.collider;
      const cp = camera.position;
      const roof = col.raycast(cp.x, cp.y + 0.2, cp.z, cp.x, cp.y + 14, cp.z, 1);
      const want = roof ? 1 : 0;
      cover = coverFresh ? want : cover + (want - cover) * (1 - Math.exp(-dt / 0.22));
      coverFresh = false;
      world.setCover(cover * (cur.look.cover?.amount ?? 1));
      world.update(clock, camera);
      fx.update(reduced ? 0 : dt);

      // Motion blur: the shot's own amount plus extra while the view swings fast.
      camera.getWorldDirection(dir);
      const yaw = Math.atan2(dir.x, dir.z);
      let turn = 0;
      if (lastYaw != null && dt > 0) {
        let d = yaw - lastYaw;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        turn = Math.abs(d) / dt;
      }
      lastYaw = yaw;
      boost = Math.max(0, boost - dt * 1.4);
      post.state.blur = reduced ? 0 : Math.min(0.85, sampleKeys(cur.blur ?? 0.25, t) + THREE.MathUtils.smoothstep(turn, 0.6, 5) * 0.4 + boost * 0.3);
      post.state.flash = Math.max(0, post.state.flash - dt * 6);
      tmp.copy(camera.position);
    },
    boost(amount = 1) {
      boost = Math.max(boost, amount * 0.6);
    },
    // Change which model plays the hero car; it is loaded first, then used from the next cut.
    async setHero(id) {
      if (id === hero) return;
      await assets.carModel(id);
      hero = id;
      for (let i = 0; i < scenes.length; i++) if (prepared.has(i)) await syncPools(i);
    },
    get hero() {
      return hero;
    },
    dispose() {
      cubeRT.dispose();
      pmrem.dispose();
      envs.forEach((e) => e.dispose());
      if (onScreen) scene.remove(onScreen);
    },
  };
}
