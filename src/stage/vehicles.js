// Drives a rigged car (stage/car.js) along a route for one shot: speed and lane changes over
// time, slides, sparks and crash tumbles. Positions are worked out from the shot time, so a
// shot always replays the same way whatever the frame rate.
//
// Each frame runs in two steps so the sequence can keep cars apart in between:
//   pose(t)    - where the car should be (kept clear of walls and barriers)
//   animate()  - wheels, suspension, lamps and sparks for that final position
import * as THREE from 'three';
import { makeFrame } from './route.js';

const DEG = Math.PI / 180;
const GRAVITY = 9.81 * 1.6; // arcade gravity: crashes land quickly
const WALL_GAP = 0.12; // metres kept between a car's body and walls
const smooth = (x) => x * x * (3 - 2 * x);

// keys: a number, or [[t, value], ...]; eased between keys, held outside them.
export function sampleKeys(keys, t) {
  if (typeof keys === 'number') return keys;
  if (!keys || !keys.length) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      return v0 + (v1 - v0) * smooth((t - t0) / Math.max(1e-6, t1 - t0));
    }
  }
  return keys[keys.length - 1][1];
}

// Distance covered by time t for speed keys (linear between keys): exact piecewise integral.
function distance(v, t) {
  if (typeof v === 'number') return v * t;
  let s = 0;
  let prevT = 0;
  let prevV = v[0][1];
  for (const [kt, kv] of v) {
    if (kt <= 0) {
      prevV = kv;
      continue;
    }
    const end = Math.min(t, kt);
    if (end > prevT) {
      const vEnd = prevV + (kv - prevV) * ((end - prevT) / (kt - prevT));
      s += ((prevV + vEnd) / 2) * (end - prevT);
    }
    if (t <= kt) return s;
    prevT = kt;
    prevV = kv;
  }
  return s + prevV * (t - prevT);
}

// spec: { s, v, lat, yaw, crash: { t, vel: [right, up, fwd], spin: [pitch, yaw, roll] deg/s }, sparks: [[t0, t1, side]] }
export function createDriver(car, spec, route, ground, collider, fx) {
  const f = makeFrame();
  const f2 = makeFrame();
  const fa = makeFrame();
  const fb = makeFrame();
  const pos = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const push = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const half = car.size.z * 0.36;
  const track = car.size.x * 0.42;
  const hw = car.size.x / 2;
  const hl = car.size.z / 2;
  let lastT = null;
  let lastS = 0;
  let lastV = 0;
  let motion = { ds: 0, speed: 0, accel: 0, lat: 0, steer: 0 };
  let restart = true;
  let crashed = false;
  const stats = { wall: 0, wallLat: 0 };

  // Free-body state once the car crashes.
  const body = { active: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), t: 0, sparks: 0 };
  const q1 = new THREE.Quaternion();
  const wq = new THREE.Quaternion();
  const prevP = new THREE.Vector3();

  const sAt = (t) => (spec.s ?? 0) + distance(spec.v ?? 0, t);
  const latAt = (t) => sampleKeys(spec.lat ?? 0, t);

  function onRoad(t) {
    const s = sAt(t);
    const lat = latAt(t);
    route.frame(s, f);
    pos.copy(f.pos).addScaledVector(f.right, lat);
    // Heading follows the road plus the lane change and any slide angle.
    const dl = (latAt(t + 0.05) - latAt(t - 0.05)) / 0.1;
    const v = Math.max(1, (sAt(t + 0.05) - sAt(t - 0.05)) / 0.1);
    const heading = Math.atan2(f.fwd.x, f.fwd.z) - Math.atan2(dl, v) * 0.85 + sampleKeys(spec.yaw ?? 0, t) * DEG;
    settleOnRoad(heading, route.centreY(s));
    return { s, lat, heading };
  }

  // Ride height and tilt from the road under each axle and side.
  function settleOnRoad(heading, cy) {
    tmp.set(Math.sin(heading), 0, Math.cos(heading));
    const hF = ground.height(pos.x + tmp.x * half, pos.z + tmp.z * half, cy + 0.5) ?? cy;
    const hR = ground.height(pos.x - tmp.x * half, pos.z - tmp.z * half, cy + 0.5) ?? cy;
    const hL = ground.height(pos.x + tmp.z * track, pos.z - tmp.x * track, cy + 0.5) ?? cy;
    const hRt = ground.height(pos.x - tmp.z * track, pos.z + tmp.x * track, cy + 0.5) ?? cy;
    pos.y = (hF + hR + hL + hRt) / 4;
    euler.set(-Math.atan2(hF - hR, half * 2), heading, Math.atan2(hL - hRt, track * 2), 'YXZ');
  }

  // Rays from the car's centre to its corners and side midpoints, at bumper and window height:
  // anything steep in the way pushes the car back towards the road. Returns metres moved.
  const probes = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  function clearWalls(heading) {
    if (!collider) return 0;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const rx = -fz, rz = fx; // car's right
    let moved = 0;
    for (let iter = 0; iter < 3; iter++) {
      push.set(0, 0, 0);
      for (const h of [0.35, 0.85]) {
        const cy = pos.y + h;
        for (const [sx, sz] of probes) {
          const ox = rx * sx * (hw + WALL_GAP) + fx * sz * (hl + WALL_GAP);
          const oz = rz * sx * (hw + WALL_GAP) + fz * sz * (hl + WALL_GAP);
          const hit = collider.raycast(pos.x, cy, pos.z, pos.x + ox, cy, pos.z + oz, 3, 0.7);
          if (!hit) continue;
          // Horizontal normal facing the car.
          let nx = hit.nx, nz = hit.nz;
          const l = Math.hypot(nx, nz) || 1;
          nx /= l;
          nz /= l;
          if (nx * ox + nz * oz > 0) {
            nx = -nx;
            nz = -nz;
          }
          // How far the probe end is past the wall, measured along the wall's normal.
          const depth = (1 - hit.t) * Math.abs(nx * ox + nz * oz);
          // Add only what the push so far doesn't already cover (several probes often hit one wall).
          const have = push.x * nx + push.z * nz;
          if (have < depth) {
            push.x += nx * (depth - have);
            push.z += nz * (depth - have);
          }
        }
      }
      const m = Math.hypot(push.x, push.z);
      if (m < 0.005) break;
      pos.x += push.x;
      pos.z += push.z;
      moved += m;
    }
    return moved;
  }

  function startCrash() {
    const c = spec.crash;
    const { heading } = onRoad(c.t);
    clearWalls(heading);
    body.p.copy(pos);
    body.q.setFromEuler(euler);
    route.frame(sAt(c.t), f2);
    const v = (sAt(c.t + 0.02) - sAt(c.t - 0.02)) / 0.04;
    const [vr, vu, vf] = c.vel ?? [0, 4, 0];
    body.v.copy(f2.fwd).multiplyScalar(v + vf).addScaledVector(f2.right, vr);
    body.v.y = vu;
    const [sp, sy, sr] = c.spin ?? [0, 0, 0];
    body.w.set(sp * DEG, sy * DEG, sr * DEG);
    body.t = c.t;
    body.active = true;
  }

  function stepBody(dt) {
    prevP.copy(body.p);
    body.v.y -= GRAVITY * dt;
    body.p.addScaledVector(body.v, dt);
    // spin in the car's own axes
    wq.set(body.w.x * dt * 0.5, body.w.y * dt * 0.5, body.w.z * dt * 0.5, 0);
    q1.copy(body.q).multiply(wq);
    body.q.set(body.q.x + q1.x, body.q.y + q1.y, body.q.z + q1.z, body.q.w + q1.w).normalize();
    // Walls: bounce off, keeping the body's half-width away from them.
    if (collider) {
      tmp2.subVectors(body.p, prevP).setY(0);
      const len = tmp2.length();
      if (len > 1e-4) {
        tmp2.multiplyScalar((len + hw) / len);
        const hit = collider.raycast(prevP.x, prevP.y + 0.5, prevP.z, prevP.x + tmp2.x, prevP.y + 0.5, prevP.z + tmp2.z, 3, 0.7);
        if (hit) {
          let nx = hit.nx, nz = hit.nz;
          const l = Math.hypot(nx, nz) || 1;
          nx /= l;
          nz /= l;
          if (nx * tmp2.x + nz * tmp2.z > 0) {
            nx = -nx;
            nz = -nz;
          }
          const vn = body.v.x * nx + body.v.z * nz;
          if (vn < 0) {
            body.v.x -= 1.4 * vn * nx;
            body.v.z -= 1.4 * vn * nz;
            body.v.multiplyScalar(0.7);
            body.w.multiplyScalar(0.7);
            body.sparks = 0.15;
          }
          const back = hit.t * (len + hw) - hw;
          body.p.set(prevP.x + (tmp2.x / (len + hw)) * Math.max(0, back), body.p.y, prevP.z + (tmp2.z / (len + hw)) * Math.max(0, back));
        }
      }
    }
    const floor = (ground.height(body.p.x, body.p.z, body.p.y + 1, 3) ?? body.p.y - 10) + 0.35;
    if (body.p.y < floor) {
      body.p.y = floor;
      if (body.v.y < 0) body.v.y = -body.v.y * 0.32;
      body.v.x *= 0.86;
      body.v.z *= 0.86;
      body.w.multiplyScalar(0.8);
      body.sparks = 0.12;
    }
    body.sparks = Math.max(0, body.sparks - dt);
  }

  const sideOffset = (side) => {
    const L = car.size.z / 2;
    const W = car.size.x / 2;
    switch (side) {
      case 'left': return [W, 0.25, 0];
      case 'right': return [-W, 0.25, 0];
      case 'front': return [0, 0.25, L];
      case 'rear': return [0, 0.25, -L];
      case 'fl': return [W * 0.9, 0.3, L * 0.8];
      case 'fr': return [-W * 0.9, 0.3, L * 0.8];
      default: return [0, 0.05, 0];
    }
  };

  return {
    car,
    spec,
    stats,
    get crashed() {
      return crashed;
    },
    // Where the car is at shot time t (kept clear of walls).
    pose(t, dt) {
      restart = lastT == null || t < lastT - 1e-6 || t - lastT > 0.5;
      if (spec.crash && t >= spec.crash.t) {
        if (!body.active || restart) startCrash();
        crashed = true;
        const h = 1 / 120;
        while (body.t + h <= t) {
          stepBody(h);
          body.t += h;
        }
        car.root.position.copy(body.p);
        car.root.quaternion.copy(body.q);
        const sp = body.v.length();
        motion = { ds: sp * dt, speed: sp, accel: 0, lat: 0, steer: 0 };
        if (body.sparks > 0 && fx && dt > 0) fx.emit(body.p, body.v, 3, 0.5);
        stats.wall = 0;
        stats.wallLat = 0;
      } else {
        body.active = false;
        crashed = false;
        const { s, heading } = onRoad(t);
        const bx = pos.x, bz = pos.z;
        stats.wall = clearWalls(heading);
        stats.wallLat = (pos.x - bx) * f.right.x + (pos.z - bz) * f.right.z;
        if (stats.wall > 0) settleOnRoad(heading, route.centreY(s));
        car.root.position.copy(pos);
        car.root.quaternion.setFromEuler(euler);
        const v = (sAt(t + 0.02) - sAt(t - 0.02)) / 0.04;
        const accel = (v - lastV) / Math.max(dt, 1e-3);
        const k = route.curvature(s, fa, fb);
        motion = {
          ds: restart ? 0 : s - lastS,
          speed: v,
          accel: restart ? 0 : THREE.MathUtils.clamp(accel, -30, 30),
          lat: -v * v * k,
          steer: -Math.atan(2.6 * k) * 1.4 - sampleKeys(spec.yaw ?? 0, t) * DEG * 0.35,
        };
        lastS = s;
        lastV = v;
      }
      lastT = t;
    },
    // After the sequence has separated overlapping cars: re-check walls for a moved car.
    reclear() {
      if (crashed) return 0;
      pos.copy(car.root.position);
      const e = new THREE.Euler().setFromQuaternion(car.root.quaternion, 'YXZ');
      const m = clearWalls(e.y);
      if (m > 0) car.root.position.copy(pos);
      return m;
    },
    animate(t, dt, camera) {
      if (restart) car.settle();
      car.update(dt, t, motion, false, camera);
      // Sparks from scrapes.
      if (fx && spec.sparks && dt > 0 && !crashed) {
        for (const [t0, t1, side, rate = 1] of spec.sparks) {
          if (t < t0 || t > t1) continue;
          const [x, y, z] = sideOffset(side);
          tmp.set(x, y, z).applyQuaternion(car.root.quaternion).add(car.root.position);
          const vel = f.fwd.clone().multiplyScalar(motion.speed * 0.55);
          fx.emit(tmp, vel, Math.round(6 * rate), 1);
        }
      }
    },
    get s() {
      return sAt(lastT ?? 0);
    },
    sAt,
    latAt,
  };
}

// Keeps cars from passing through each other: footprints (oriented boxes on the ground) are
// tested pairwise and the later car in the list is moved out of the earlier one.
// Returns the largest overlap found (metres) before resolving.
export function separateCars(drivers, gap = 0.04) {
  let worst = 0;
  const boxes = drivers.map((d) => footprint(d.car));
  for (let j = 1; j < drivers.length; j++) {
    for (let i = 0; i < j; i++) {
      const a = boxes[i];
      const b = boxes[j];
      if (Math.abs(a.y - b.y) > 2.5) continue; // different levels (bridge above a road)
      const mtv = sat(a, b, gap);
      if (!mtv) continue;
      worst = Math.max(worst, mtv.depth);
      const r = drivers[j].car.root.position;
      r.x += mtv.x * mtv.depth;
      r.z += mtv.z * mtv.depth;
      boxes[j] = footprint(drivers[j].car);
      drivers[j].reclear();
      boxes[j] = footprint(drivers[j].car);
    }
  }
  return worst;
}

const euler2 = new THREE.Euler();
function footprint(car) {
  euler2.setFromQuaternion(car.root.quaternion, 'YXZ');
  const h = euler2.y;
  return {
    x: car.root.position.x,
    y: car.root.position.y,
    z: car.root.position.z,
    ax: [Math.sin(h), Math.cos(h)], // forward
    ay: [-Math.cos(h), Math.sin(h)], // right
    hl: car.size.z / 2,
    hw: car.size.x / 2,
  };
}

// Separating-axis test for two oriented rectangles; returns the push for b (unit direction + depth).
function sat(a, b, gap) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let best = null;
  for (const ax of [a.ax, a.ay, b.ax, b.ay]) {
    const pa = a.hl * Math.abs(ax[0] * a.ax[0] + ax[1] * a.ax[1]) + a.hw * Math.abs(ax[0] * a.ay[0] + ax[1] * a.ay[1]);
    const pb = b.hl * Math.abs(ax[0] * b.ax[0] + ax[1] * b.ax[1]) + b.hw * Math.abs(ax[0] * b.ay[0] + ax[1] * b.ay[1]);
    const d = dx * ax[0] + dz * ax[1];
    const overlap = pa + pb + gap - Math.abs(d);
    if (overlap <= 0) return null;
    if (!best || overlap < best.depth) best = { x: ax[0] * Math.sign(d || 1), z: ax[1] * Math.sign(d || 1), depth: overlap };
  }
  return best;
}
