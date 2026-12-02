// Camera for one shot. Keyframes give where the camera is and what it aims at, either relative
// to a car (mode 'car': [right, up, forward] metres in the car's heading frame) or along the
// route (mode 'path': [ahead, lateral, height], measured from a reference car's distance
// along the route, or from the route start when there is no reference car).
// Keys are joined with a Catmull-Rom spline, so aggressive moves stay aggressive but never pop.
import * as THREE from 'three';
import { makeFrame } from './route.js';

const DEG = Math.PI / 180;

// Hermite/Catmull-Rom through keyed values (numbers or arrays) at non-uniform times.
function spline(keys, field, t, fallback) {
  const ks = keys.filter((k) => k[field] !== undefined);
  if (!ks.length) return fallback;
  if (ks.length === 1 || t <= ks[0].t) return ks[0][field];
  if (t >= ks[ks.length - 1].t) return ks[ks.length - 1][field];
  let i = 1;
  while (ks[i].t < t) i++;
  const k0 = ks[Math.max(0, i - 2)];
  const k1 = ks[i - 1];
  const k2 = ks[i];
  const k3 = ks[Math.min(ks.length - 1, i + 1)];
  const dt = k2.t - k1.t;
  const u = (t - k1.t) / dt;
  const u2 = u * u;
  const u3 = u2 * u;
  const one = (a0, a1, a2, a3) => {
    const m1 = k1 === k0 ? 0 : ((a2 - a0) / (k2.t - k0.t)) * dt;
    const m2 = k3 === k2 ? 0 : ((a3 - a1) / (k3.t - k1.t)) * dt;
    return (2 * u3 - 3 * u2 + 1) * a1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * a2 + (u3 - u2) * m2;
  };
  const v1 = k1[field];
  if (Array.isArray(v1)) return v1.map((_, j) => one(k0[field][j], v1[j], k2[field][j], k3[field][j]));
  return one(k0[field], v1, k2[field], k3[field]);
}

export function createShotCamera(camera) {
  let spec = null;
  let drivers = [];
  let route = null;
  let fresh = true;
  const f = makeFrame();
  const pos = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const lagged = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  // Point at [right, up, forward] in a car's heading frame (pitch/roll ignored, so tumbling cars don't spin the camera).
  function carPoint(driver, [x, y, z], out) {
    const r = driver.car.root;
    const e = new THREE.Euler().setFromQuaternion(r.quaternion, 'YXZ');
    fwd.set(Math.sin(e.y), 0, Math.cos(e.y));
    right.set(-fwd.z, 0, fwd.x);
    return out.copy(r.position).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(fwd, z);
  }

  function pathPoint(t, [ds, lat, h], out) {
    const s0 = spec.ref != null && drivers[spec.ref] ? drivers[spec.ref].sAt(t) : 0;
    return route.point(s0 + ds, lat, h, out, f);
  }

  // ---- collision guard: the camera never sits inside or behind scenery, or inside a car ----
  const CLEAR = 0.4; // metres kept between the lens and any surface (near plane is 0.15)
  const CAR_GAP = 0.35; // metres kept outside a car's body box
  let collider = null;
  let ground = null;
  let pull = 1;
  const anchor = new THREE.Vector3();
  const local = new THREE.Vector3();
  const d = new THREE.Vector3();
  const stats = { pull: 0, push: 0, floor: 0, car: 0 };

  function anchorFor(t, at) {
    if (spec.mode === 'car') return carPoint(drivers[spec.car ?? 0], [0, 0.7, 0], anchor);
    if (spec.free) return null;
    // The nearest car within 12 m (the camera is framing it), else the road centre beside the camera.
    let best = 12;
    let found = null;
    for (const dr of drivers) {
      const p = dr.car.root.position;
      const dist = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (dist < best) {
        best = dist;
        found = dr;
      }
    }
    if (found) return anchor.copy(found.car.root.position).setY(found.car.root.position.y + 0.7);
    return pathPoint(t, [at[0], spec.anchorLat ?? 0, Math.max(0.8, at[2])], anchor);
  }

  function pushFromSurfaces(iterations) {
    let moved = 0;
    for (let i = 0; i < iterations; i++) {
      const n = collider.nearest(pos.x, pos.y, pos.z, CLEAR, 3);
      if (!n) break;
      d.set(pos.x - n.x, pos.y - n.y, pos.z - n.z);
      let len = d.length();
      if (len < 1e-4) {
        d.subVectors(anchor, pos);
        len = d.length() || 1;
      }
      d.multiplyScalar((CLEAR - n.d + 0.01) / len);
      pos.add(d);
      moved += d.length();
    }
    return moved;
  }

  function pushFromCars() {
    let moved = 0;
    for (const dr of drivers) {
      const root = dr.car.root;
      const s = dr.car.size;
      local.copy(pos);
      root.worldToLocal(local);
      const hx = s.x / 2 + CAR_GAP;
      const hz = s.z / 2 + CAR_GAP;
      const top = s.y + CAR_GAP;
      if (Math.abs(local.x) >= hx || Math.abs(local.z) >= hz || local.y >= top || local.y < -0.5) continue;
      // Leave by the nearest side (never downwards, into the road).
      const exits = [[hx - local.x, 'x', hx], [local.x + hx, 'x', -hx], [hz - local.z, 'z', hz], [local.z + hz, 'z', -hz], [top - local.y, 'y', top]];
      exits.sort((a, b) => a[0] - b[0]);
      const [amount, axis, value] = exits[0];
      local[axis] = value;
      root.localToWorld(local);
      pos.copy(local);
      moved += amount;
    }
    return moved;
  }

  function guard(t, dt, at) {
    stats.pull = stats.push = stats.floor = stats.car = 0;
    if (!collider) return;
    const a = anchorFor(t, at);
    if (a) {
      // Line of sight from the subject: pull the camera in front of anything solid in between.
      const len = a.distanceTo(pos);
      const hit = len > 0.05 ? collider.raycast(a.x, a.y, a.z, pos.x, pos.y, pos.z, 1) : null;
      const want = hit ? Math.max(0, hit.t - CLEAR / len) : 1;
      // Snap in at once, ease back out, so passing poles don't make the camera jitter.
      pull = fresh || want < pull ? want : pull + (want - pull) * (1 - Math.exp(-dt / 0.3));
      if (pull < 1) {
        stats.pull = (1 - pull) * len;
        pos.lerpVectors(a, pos, pull);
      }
    } else anchor.copy(pos);
    stats.push = pushFromSurfaces(3);
    const g = ground ? ground.height(pos.x, pos.z, pos.y, 0.5) : null;
    if (g != null && pos.y < g + 0.22) {
      stats.floor = g + 0.22 - pos.y;
      pos.y = g + 0.22;
    }
    stats.car = pushFromCars();
    if (stats.car > 0) stats.push += pushFromSurfaces(2);
  }

  return {
    stats,
    begin(shotCamera, ctx) {
      spec = shotCamera;
      drivers = ctx.drivers;
      route = ctx.route;
      collider = ctx.collider ?? null;
      ground = ctx.ground ?? null;
      fresh = true;
      pull = 1;
    },
    update(t, dt) {
      if (!spec) return;
      const keys = spec.keys;
      const at = spline(keys, 'at', t, [0, 0, 2]);
      const look = spline(keys, 'look', t, [10, 0, 1]);
      const roll = spline(keys, 'roll', t, 0);
      const fov = spline(keys, 'fov', t, 50);

      if (spec.mode === 'car') carPoint(drivers[spec.car ?? 0], at, pos);
      else pathPoint(t, at, pos);
      if (spec.lookCar != null) carPoint(drivers[spec.lookCar], look, aim);
      else if (spec.mode === 'car' && spec.lookPath !== true) carPoint(drivers[spec.car ?? 0], look, aim);
      else pathPoint(t, look, aim);

      // Operator lag on the aim: whip pans that trail fast cars a little.
      if (fresh || !spec.lag) lagged.copy(aim);
      else lagged.lerp(aim, 1 - Math.exp(-dt / spec.lag));

      // Hand-held shake.
      const sh = spec.shake ?? 0;
      if (sh) {
        pos.x += sh * (Math.sin(t * 37.1) * 0.6 + Math.sin(t * 23.3 + 1.7) * 0.4);
        pos.y += sh * (Math.sin(t * 41.7 + 0.3) * 0.6 + Math.sin(t * 19.1 + 2.1) * 0.4);
      }
      guard(t, dt, at);
      fresh = false;
      camera.position.copy(pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(lagged);
      camera.rotateZ(roll * DEG + (sh ? Math.sin(t * 29.3) * sh * 0.06 : 0));
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    },
    // How fast the view is turning (rad/s), used to drive the motion blur.
    spline,
  };
}

export { spline };
