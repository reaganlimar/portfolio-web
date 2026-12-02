// Map and car caches for the sequence. Every file is fetched once; maps are prepared once and
// kept (only the one on screen is in the scene); car models are cloned into a small pool per
// model so a scene can use the same model twice.
import { loadModel } from './loader.js';
import { prepareTrack } from './environment.js';
import { createGround } from './ground.js';
import { createCollider } from './collide.js';
import { createCar } from './car.js';

const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 400 }) : setTimeout(r, 30)));

export function createAssets({ manifest, tier, unitScale, carLights }) {
  const mapEntry = (id) => manifest.maps.find((m) => m.id === id);
  const carEntry = (id) => manifest.cars.find((c) => c.id === id);
  const maps = new Map();
  const gltfs = new Map();
  const pools = new Map();

  function map(id, onBytes) {
    if (!maps.has(id)) {
      const entry = mapEntry(id);
      if (!entry) return Promise.reject(new Error(`no map ${id} in manifest`));
      maps.set(
        id,
        loadModel(entry, onBytes).then(async (gltf) => {
          const root = gltf.scene;
          root.name = `map:${id}`;
          const parts = prepareTrack(root, tier);
          await idle();
          const ground = createGround(root);
          await idle();
          const collider = createCollider(root);
          return { id, entry, root, parts, ground, collider };
        }),
      );
      maps.get(id).catch(() => maps.delete(id));
    }
    return maps.get(id);
  }

  function carModel(id, onBytes) {
    if (!gltfs.has(id)) {
      const entry = carEntry(id);
      if (!entry) return Promise.reject(new Error(`no car ${id} in manifest`));
      gltfs.set(id, loadModel(entry, onBytes));
      gltfs.get(id).catch(() => gltfs.delete(id));
    }
    return gltfs.get(id);
  }

  // The n-th instance of a car model (created on first use, then reused).
  async function car(id, n = 0) {
    const gltf = await carModel(id);
    let pool = pools.get(id);
    if (!pool) pools.set(id, (pool = []));
    while (pool.length <= n) {
      const entry = carEntry(id);
      const inst = createCar({ scene: gltf.scene.clone(true) }, entry, { unitScale, tier, overrides: carLights[id], beams: false });
      inst.root.visible = false;
      pool.push(inst);
    }
    return pool[n];
  }

  return {
    map,
    carModel,
    car,
    mapEntry,
    carEntry,
    allCars() {
      return [...pools.values()].flat();
    },
    dispose() {
      for (const inst of this.allCars()) inst.dispose();
      maps.forEach((p) =>
        p.then(({ root }) => {
          root.traverse((o) => {
            if (!o.isMesh) return;
            o.geometry.dispose();
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
              m.dispose();
            }
          });
        }).catch(() => {}),
      );
    },
  };
}
