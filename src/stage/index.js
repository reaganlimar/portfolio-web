// 3D backdrop: the Downtown track with a hero car, a cinematic intro and per-section camera shots.
// Loaded lazily by core/backdrop.js; exposes the same setScene/boost calls as the 2D background.
import * as THREE from 'three';
import { gsap } from 'gsap';
import { stage as cfg } from '../config/stage.js';
import { defaultScene } from '../config/scenes.js';
import { loadManifest, loadModel, progressGroup } from './loader.js';
import { createEnvironment } from './environment.js';
import { createCar } from './car.js';
import { createCameraRig } from './camera.js';
import { createPost } from './post.js';
import { createPalette } from './palette.js';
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

export async function createStage({ canvas, scene: initialScene = defaultScene, mode: initialMode = 'title', quality, onProgress = () => {}, onFail = () => {} }) {
  const tierIndex = pickTier(quality);
  if (tierIndex < 0) throw new Error('3D backdrop disabled for this device');
  const tier = { ...TIERS[tierIndex] };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- assets: the track and one car, in parallel; other cars only when asked for ----
  const manifest = await loadManifest(cfg.manifest);
  const mapEntry = manifest.maps.find((m) => m.id === cfg.map) || manifest.maps[0];
  if (!mapEntry) throw new Error('manifest lists no map');
  const findCar = (id) => manifest.cars.find((c) => c.id === id);
  const params = new URLSearchParams(location.search);
  let carEntry = findCar(params.get('car')) || findCar(store.get('stage.car')) || findCar(cfg.car) || manifest.cars[0];
  const progress = progressGroup([mapEntry, carEntry].filter(Boolean), onProgress);
  const [mapGltf, carGltf] = await Promise.all([
    loadModel(mapEntry, progress(mapEntry)),
    carEntry
      ? loadModel(carEntry, progress(carEntry)).catch((err) => {
          console.warn('[stage] car failed to load, showing the track only:', err);
          return null;
        })
      : null,
  ]);

  // ---- renderer ----
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = tier.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.3, 3200);
  const env = createEnvironment({ scene, gltf: mapGltf, tier, mark: cfg.mark, fog: cfg.fog, groundRadius: cfg.groundRadius });
  const palette = createPalette(initialScene);
  palette.snap();
  let post = createPost(renderer, scene, camera, tier);

  // ---- car placement along its lane ----
  const heading = cfg.mark.heading;
  const forward = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
  const carState = { position: new THREE.Vector3(cfg.mark.x, env.groundY, cfg.mark.z), heading };
  // Road height along the lane, sampled once (1 m steps) so the car follows bumps without per-frame raycasts.
  const profile = [];
  const reach = cfg.drive.distance + 8;
  for (let s = -reach; s <= 8; s += 1) profile.push(env.ground.height(cfg.mark.x + forward.x * s, cfg.mark.z + forward.z * s, env.groundY));
  const heightAt = (s) => {
    const f = THREE.MathUtils.clamp(s + reach, 0, profile.length - 1.001);
    const i = Math.floor(f);
    return profile[i] + (profile[i + 1] - profile[i]) * (f - i);
  };

  let car = null;
  const attachCar = (gltf, entry) => {
    const next = createCar(gltf, entry, { unitScale: cfg.unitScale, tier, overrides: cfg.carLights[entry.id] });
    scene.add(next.root);
    return next;
  };
  if (carGltf) car = attachCar(carGltf, carEntry);

  const drive = { s: 0 };
  function placeCar(s) {
    const half = car ? car.size.z * 0.36 : 1.4;
    const yF = heightAt(s + half);
    const yR = heightAt(s - half);
    carState.position.set(cfg.mark.x + forward.x * s, (yF + yR) / 2, cfg.mark.z + forward.z * s);
    if (!car) return;
    car.root.position.copy(carState.position);
    car.root.rotation.set(0, heading, 0);
    car.root.rotateX(-Math.atan2(yF - yR, half * 2));
  }

  function playDrive(delay) {
    const { distance, brake, speed } = cfg.drive;
    const cruise = distance - brake;
    gsap.killTweensOf(drive);
    drive.s = -distance;
    const tl = gsap.timeline({ delay });
    tl.to(drive, { s: -brake, duration: cruise / speed, ease: 'none' });
    tl.to(drive, { s: 0, duration: (2 * brake) / speed, ease: 'power2.out' });
    return delay + cruise / speed + (2 * brake) / speed;
  }

  // ---- reflections: a one-off cube capture of the street around the mark ----
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cubeRT = new THREE.WebGLCubeRenderTarget(tier.cube, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.5, 1500, cubeRT);
  let envRT = null;
  let captureDue = true;
  function captureReflections() {
    captureDue = false;
    if (!car) return;
    cubeCam.position.set(cfg.mark.x, env.groundY + 1.3, cfg.mark.z);
    car.root.visible = false;
    env.setCaptureMode(true);
    env.sky.mesh.position.copy(cubeCam.position);
    cubeCam.update(renderer, scene);
    env.setCaptureMode(false);
    car.root.visible = true;
    const next = pmrem.fromCubemap(cubeRT.texture);
    car.setEnvironment(next.texture);
    envRT?.dispose();
    envRT = next;
  }

  const rig = createCameraRig({ camera, cfg, reduced });
  env.setViewYaw(rig.heroYaw(carState));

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
    env.setPixelScale(rh * 1.4);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // Step quality down if frames run long: resolution first, then shadows, then bloom.
  const governor = createGovernor(() => {
    if (resScale > 0.62) {
      resScale -= 0.12;
      resize();
    } else if (renderer.shadowMap.enabled) {
      renderer.shadowMap.enabled = false;
      scene.traverse((o) => o.material && (o.material.needsUpdate = true));
    } else if (tier.bloom) {
      post.dispose();
      tier.bloom = false;
      post = createPost(renderer, scene, camera, tier);
      resize();
    }
  });

  // ---- loop ----
  let mode = initialMode;
  let sceneName = initialScene;
  let shot = cfg.sceneShots[sceneName] || 'hero';
  let running = false;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let t = 0;
  let boost = 0;
  let lastS = 0;
  let speed = 0;
  let accel = 0;
  let firstFrame = null;
  const firstFramePromise = new Promise((r) => (firstFrame = r));

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    acc += dt;
    const fps = mode === 'title' || rig.introRunning ? 60 : 30;
    if (acc < 1 / fps - 0.002) return;
    const step = Math.min(acc, 0.1);
    acc = 0;
    t += step;

    palette.update(step);
    const p = palette.current;
    env.apply(p);
    boost = Math.max(0, boost - step * 1.5);
    post.apply(p, boost);
    if (captureDue && palette.settled()) captureReflections();

    const ds = drive.s - lastS;
    lastS = drive.s;
    const v = ds / step;
    accel += ((v - speed) / step - accel) * Math.min(1, step * 8);
    speed = v;
    placeCar(drive.s);
    if (car) {
      car.setNight(p.night);
    }
    rig.update(t, carState);
    if (car) car.update(step, t, { ds, speed, accel }, Math.abs(speed) < 0.05, camera);
    env.update(step, t, camera);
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
  if (import.meta.env.DEV) window.__stage = { THREE, gsap, scene, camera, renderer, carState, drive, palette, rig, env, tier, get car() { return car; } };

  // Compile shaders up front so the first visible frames don't stutter.
  placeCar(0);
  rig.update(0, carState);
  renderer.compile(scene, camera);

  return {
    tier: tier.name,
    cars: manifest.cars,
    credits: [mapEntry, ...manifest.cars].map((e) => e.credit),
    get car() {
      return car ? { id: car.id, label: car.label } : null;
    },
    firstFrame: firstFramePromise,

    // intro: play the full opening sequence (title screen); otherwise start parked on the scene's shot.
    start({ intro = mode === 'title' } = {}) {
      if (intro && !reduced) {
        const arrive = playDrive(cfg.drive.start);
        lastS = drive.s;
        rig.playIntro(arrive);
      } else {
        drive.s = 0;
        lastS = 0;
        rig.goTo(shot, 0);
      }
      run();
    },

    setScene(name) {
      if (name === sceneName) return;
      sceneName = name;
      palette.set(name);
      captureDue = true;
      const next = cfg.sceneShots[name] || 'hero';
      if (next !== shot || !rig.introRunning) {
        shot = next;
        // Leaving the title mid-intro: let the car finish parking, but cut the camera to the new shot.
        if (!(rig.introRunning && next === 'hero')) rig.goTo(next);
      }
    },

    setMode(m) {
      mode = m;
    },

    boost(amount = 1) {
      boost = Math.max(boost, amount * 0.6);
      rig.punch(amount);
      car?.rev(amount);
    },

    async setCar(id) {
      const entry = findCar(id);
      if (!entry || entry.id === car?.id) return car;
      const gltf = await loadModel(entry);
      const next = attachCar(gltf, entry);
      if (envRT) next.setEnvironment(envRT.texture);
      if (car) {
        scene.remove(car.root);
        car.dispose();
      }
      car = next;
      carEntry = entry;
      car.land();
      placeCar(drive.s);
      store.set('stage.car', entry.id);
      return car;
    },

    dispose() {
      halt();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      gsap.killTweensOf(drive);
      rig.dispose();
      car?.dispose();
      env.dispose();
      scene.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          for (const v of Object.values(o.material)) if (v && v.isTexture) v.dispose();
          o.material.dispose();
        }
      });
      envRT?.dispose();
      cubeRT.dispose();
      pmrem.dispose();
      post.dispose();
      renderer.dispose();
    },
  };
}
