// Hero car: fits any of the downloaded car models to real-world size, rigs its wheels and
// suspension, and adds head/brake lights.
import * as THREE from 'three';

const TARGET_LENGTH = 4.4;

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 64, 6, 32, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.85)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.5)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.setTransform(1, 0, 0, 2, 0, -64);
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 128);
  return new THREE.CanvasTexture(c);
}

const boxOf = (objects, into = new THREE.Box3()) => {
  into.makeEmpty();
  const b = new THREE.Box3();
  for (const o of objects) {
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    into.union(b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
  }
  return into;
};

const label = (o) => {
  let s = '';
  for (let n = o; n; n = n.parent) s += ` ${n.name}`;
  return s;
};

// Wheels are found by name first; if a model doesn't name them, by shape: round in side view,
// thin across, near ground level and towards a corner of the car.
function findWheels(meshes, carBox) {
  const named = meshes.filter((m) => /wheel|tyre|tire|rim/i.test(label(m)));
  if (named.length >= 4) return named;
  const size = carBox.getSize(new THREE.Vector3());
  const b = new THREE.Box3();
  const s = new THREE.Vector3();
  const c = new THREE.Vector3();
  return meshes.filter((m) => {
    boxOf([m], b);
    b.getSize(s);
    b.getCenter(c);
    const round = Math.abs(s.y - s.z) < 0.25 * Math.max(s.y, s.z);
    const thin = s.x < s.y * 0.9;
    const low = b.min.y < carBox.min.y + size.y * 0.08 && s.y < size.y * 0.75 && s.y > size.y * 0.25;
    const corner = Math.abs(c.z - (carBox.min.z + carBox.max.z) / 2) > size.z * 0.22;
    return round && thin && low && corner;
  });
}

// Caps how bright a lit car surface can get, so sun glints read as highlights instead of
// flooding the bloom pass.
function capHighlights(mat, limit) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight = min(outgoingLight, vec3(${limit.toFixed(2)}));\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `cap${limit}`;
}

function spring(state, target, dt, stiffness, damping) {
  state.v += (target - state.x) * stiffness * dt;
  state.v *= Math.exp(-damping * dt);
  state.x += state.v * dt;
  return state.x;
}

// width: if given, the car is scaled so its body is this wide (used to fill the lane).
// beams: real head/brake lights (costly per light); off, the lamps are glow sprites only.
export function createCar(gltf, entry, { unitScale, tier, width, overrides = {}, beams: realBeams = true }) {
  const model = gltf.scene;
  const fit = new THREE.Group();
  fit.add(model);
  const root = new THREE.Group();
  root.name = `car:${entry.id}`;
  root.add(fit);

  // 1. Fit: real-world length, long axis along +Z, wheels on y = 0, centred.
  root.updateMatrixWorld(true);
  const meshes = [];
  model.traverse((o) => o.isMesh && meshes.push(o));
  const isBlur = (m) => /moving|blur/i.test(label(m));
  const solid = meshes.filter((m) => !isBlur(m));
  const box = boxOf(solid);
  const size = box.getSize(new THREE.Vector3());
  const length = Math.max(size.x, size.z);
  const plausible = length * unitScale > 2.8 && length * unitScale < 7;
  fit.scale.setScalar(plausible ? unitScale : TARGET_LENGTH / length);
  if (size.x > size.z) fit.rotation.y = Math.PI / 2;
  if (overrides.forward === '-z') fit.rotation.y += Math.PI;
  root.updateMatrixWorld(true);
  boxOf(solid, box);
  if (width) {
    fit.scale.multiplyScalar(width / (box.max.x - box.min.x));
    root.updateMatrixWorld(true);
    boxOf(solid, box);
  }
  const center = box.getCenter(new THREE.Vector3());
  fit.position.set(-center.x, -box.min.y, -center.z);
  root.updateMatrixWorld(true);
  boxOf(solid, box);
  box.getSize(size);

  // 2. Rig: wheels grouped per corner on their own pivots; everything else rides on the chassis.
  const chassis = new THREE.Group();
  chassis.name = 'chassis';
  const wheelsGroup = new THREE.Group();
  root.add(chassis, wheelsGroup);
  const wheelMeshes = findWheels(meshes, box);
  const corners = new Map();
  const tmpBox = new THREE.Box3();
  const c = new THREE.Vector3();
  for (const m of wheelMeshes) {
    boxOf([m], tmpBox).getCenter(c);
    const key = `${Math.sign(c.x)}${Math.sign(c.z)}`;
    if (!corners.has(key)) corners.set(key, []);
    corners.get(key).push(m);
  }
  const wheels = [];
  for (const list of corners.values()) {
    const still = list.filter((m) => !isBlur(m));
    boxOf(still.length ? still : list, tmpBox);
    // steer (yaw, front wheels only) -> pivot (spin)
    const steer = new THREE.Group();
    tmpBox.getCenter(steer.position);
    const pivot = new THREE.Group();
    steer.add(pivot);
    const radius = Math.max(0.15, (tmpBox.max.y - tmpBox.min.y) / 2);
    wheelsGroup.add(steer);
    steer.updateMatrixWorld(true);
    for (const m of list) pivot.attach(m);
    wheels.push({ steer, pivot, radius, front: steer.position.z > 0, still, blur: list.filter(isBlur) });
  }
  const rigged = wheels.length >= 2;
  const axle = rigged ? wheels.reduce((a, w) => a + w.steer.position.y, 0) / wheels.length : size.y * 0.3;
  chassis.position.set(0, axle, 0);
  chassis.updateMatrixWorld(true);
  for (const m of meshes) if (!wheelMeshes.includes(m)) chassis.attach(m);
  for (const m of meshes) if (isBlur(m) && !wheelMeshes.includes(m)) m.visible = false;
  for (const w of wheels) w.blur.forEach((m) => (m.visible = false));
  root.remove(fit);

  // 3. Materials: keep the model's textures; give paint and glass reflections.
  const glassMats = [];
  const paintMats = [];
  const tyreMats = new Map();
  for (const m of meshes) {
    m.castShadow = tier.shadows;
    let mat = m.material;
    if (!mat.isMeshStandardMaterial) continue;
    if (wheelMeshes.includes(m)) {
      // Wheels share the body's texture atlas; give them their own, less glossy copy.
      if (!tyreMats.has(mat)) tyreMats.set(mat, Object.assign(mat.clone(), { roughness: 0.6 }));
      m.material = tyreMats.get(mat);
      continue;
    }
    if (mat.transparent) {
      mat.roughness = 0.24;
      mat.metalness = 0.3;
      mat.opacity = Math.max(mat.opacity, 0.62);
      mat.depthWrite = false;
      capHighlights(mat, 1.1);
      glassMats.push(mat);
    } else {
      // Glossy, but not a perfect mirror: the PS2-era env maps were soft.
      // (A low sun behind the car otherwise makes a blinding specular glint on near-mirror paint.)
      if (mat.roughness < 0.5) mat.roughness = Math.max(mat.roughness, 0.34);
      capHighlights(mat, 1.1);
      paintMats.push(mat);
    }
  }

  // 4. Lights. Each lamp is given as [x, y] fractions of the car's width (from the centre line)
  // and height (from the road), calibrated per car in config/stage.js. The depth is found by
  // casting a ray onto the body there, so the glow sits on the lamp's actual surface.
  const L = size.z;
  const W = size.x;
  const H = size.y;
  const k = L / 4.4;
  const lights = { head: [0.3, 0.48], tail: [0.36, 0.58], ...overrides };
  root.updateMatrixWorld(true);
  const body = meshes.filter((m) => !wheelMeshes.includes(m) && !isBlur(m));
  const ray = new THREE.Raycaster();
  const lamp = ([fx, fy], side, dir) => {
    const x = side * fx * W;
    const y = fy * H;
    ray.set(new THREE.Vector3(x, y, dir * (L + 5)), new THREE.Vector3(0, 0, -dir));
    const hit = ray.intersectObjects(body, false)[0];
    const z = hit ? hit.point.z : dir > 0 ? box.max.z : box.min.z;
    return new THREE.Vector3(x, y - axle, z + dir * 0.05 * k);
  };
  const glow = glowTexture();
  const sprite = (color) => new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  const headGlow = [];
  const tailGlow = [];
  const beams = [];
  for (const side of [-1, 1]) {
    const headAt = lamp(lights.head, side, 1);
    const h = sprite(0xfff4dc);
    h.position.copy(headAt);
    chassis.add(h);
    headGlow.push(h);
    if (realBeams) {
      const spot = new THREE.SpotLight(0xfff1d6, 0, 46 * k, 0.5, 0.65, 1.4);
      spot.position.copy(headAt);
      spot.target.position.set(headAt.x * 1.4, -axle, headAt.z + 18 * k);
      chassis.add(spot, spot.target);
      beams.push(spot);
    }
    const t = sprite(0xff2a14);
    t.position.copy(lamp(lights.tail, side, -1));
    chassis.add(t);
    tailGlow.push(t);
  }
  const brakeLight = realBeams ? new THREE.PointLight(0xff2010, 0, 6 * k, 2) : new THREE.Object3D();
  brakeLight.position.set(0, tailGlow[0].position.y, box.min.z - 0.6 * k);
  chassis.add(brakeLight);

  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.35, L * 1.2),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  blob.renderOrder = 1;
  root.add(blob);

  // 5. Motion state.
  const eye = new THREE.Vector3();
  const view = new THREE.Vector3();
  const pitch = { x: 0, v: 0 };
  const roll = { x: 0, v: 0 };
  const heave = { x: 0, v: 0 };
  const lean = { x: 0, v: 0 };
  let brake = 0;
  let rev = 0;
  let nextRev = 4 + Math.random() * 4;
  let headOn = 1;
  let flash = 0;

  return {
    id: entry.id,
    label: entry.label,
    root,
    size: size.clone(),
    rigged,
    setEnvironment(env) {
      for (const m of paintMats) {
        m.envMap = env;
        m.envMapIntensity = 0.95;
        m.needsUpdate = true;
      }
      for (const m of glassMats) {
        m.envMap = env;
        m.envMapIntensity = 1.4;
        m.needsUpdate = true;
      }
      for (const m of tyreMats.values()) {
        m.envMap = env;
        m.envMapIntensity = 0.35;
        m.needsUpdate = true;
      }
    },
    // Night factor 0..1 from the palette: lights matter more after dark.
    setNight(n) {
      headOn = 0.55 + n * 0.45;
      for (const b of beams) b.intensity = THREE.MathUtils.lerp(6, 34, n);
    },
    rev(amount = 1) {
      rev = Math.max(rev, amount);
      flash = Math.max(flash, amount);
    },
    // Swapped-in cars drop onto their springs.
    land() {
      heave.x = 0.3;
      heave.v = 0;
      rev = Math.max(rev, 0.8);
    },
    // Snap the springs to rest (used when a car is re-placed for a new shot).
    settle() {
      for (const s of [pitch, roll, heave, lean]) s.x = s.v = 0;
      brake = 0;
    },
    // motion: { ds: metres travelled this frame, speed m/s, accel m/s^2,
    //           lat: sideways acceleration m/s^2 (+ = pushed to the car's right), steer: front wheel angle (rad) }
    update(dt, t, motion, idle, camera) {
      const { ds = 0, speed = 0, accel = 0, lat = 0, steer = 0 } = motion;
      for (const w of wheels) {
        w.pivot.rotation.x += ds / w.radius;
        if (w.front) w.steer.rotation.y = steer;
      }
      // Body roll: the car leans away from the turn.
      spring(lean, THREE.MathUtils.clamp(lat * 0.0045, -0.07, 0.07), dt, 60, 6);
      const fast = Math.abs(speed) > 9;
      for (const w of wheels) {
        if (!w.blur.length) continue;
        w.blur.forEach((m) => (m.visible = fast));
        w.still.forEach((m) => (m.visible = !fast));
      }

      // Weight transfer: nose dips under braking, squats under throttle; slight bounce on settle.
      const braking = accel < -0.6 && speed > 0.2;
      brake += ((braking ? 1 : 0) - brake) * (1 - Math.exp(-dt * (braking ? 14 : 2.5)));
      spring(pitch, THREE.MathUtils.clamp(-accel * 0.0085, -0.055, 0.055), dt, 70, 5.5);
      // Idle: engine shake, a slow breathing roll and the occasional throttle blip.
      if (idle) {
        nextRev -= dt;
        if (nextRev <= 0) {
          rev = Math.max(rev, 0.6 + Math.random() * 0.5);
          nextRev = 6 + Math.random() * 7;
        }
      }
      rev = Math.max(0, rev - dt * 1.6);
      spring(roll, rev * 0.018, dt, 90, 7);
      spring(heave, -Math.abs(pitch.x) * 0.35, dt, 80, 6);
      const shake = idle ? (0.0009 + rev * 0.0022) * Math.sin(t * 2 * Math.PI * 23) : 0;
      chassis.rotation.x = pitch.x;
      chassis.rotation.z = roll.x + lean.x + (idle ? Math.sin(t * 1.3) * 0.0015 : 0);
      chassis.position.y = axle + heave.x + shake;

      flash = Math.max(0, flash - dt * 2.2);
      // Lamps only glow towards the side they face: headlights forwards, tail lights backwards.
      root.updateMatrixWorld(true);
      eye.copy(camera.position);
      chassis.worldToLocal(eye);
      const facing = (s, dir) => THREE.MathUtils.smoothstep(dir * view.subVectors(eye, s.position).normalize().z, -0.05, 0.6);
      const tailLevel = 0.32 + brake * 0.9;
      for (const s of tailGlow) {
        s.material.opacity = Math.min(1, tailLevel) * facing(s, -1);
        s.scale.setScalar((0.34 + brake * 0.26) * k);
      }
      for (const s of headGlow) {
        s.material.opacity = Math.min(1, headOn + flash * 0.6) * facing(s, 1);
        s.scale.setScalar((0.5 + flash * 0.7) * k);
      }
      brakeLight.intensity = brake * 5;
    },
    dispose() {
      glow.dispose();
      blob.material.map.dispose();
      blob.material.dispose();
      blob.geometry.dispose();
      for (const s of [...headGlow, ...tailGlow]) s.material.dispose();
      root.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          for (const v of Object.values(o.material)) if (v && v.isTexture && v !== o.material.envMap) v.dispose();
          o.material.dispose();
        }
      });
    },
  };
}
