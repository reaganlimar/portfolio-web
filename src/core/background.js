import { scenes, defaultScene } from '../config/scenes.js';

const COLOR_KEYS = ['skyTop', 'skyMid', 'skyLow', 'sun', 'haze', 'city', 'windows', 'road', 'lane', 'lamp', 'streak', 'spark', 'car', 'grade'];
const NUM_KEYS = ['sunX', 'sunY', 'gradeAmt'];
const BASE = 360;
const ROAD = 6.6;
const CAM_H = 1.5;
const LOOP = 240;
const RIVALS = [
  [220, 40, 34],
  [235, 235, 240],
  [255, 190, 20],
];

const hex = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function toPalette(s) {
  const p = {};
  COLOR_KEYS.forEach((k) => (p[k] = hex(s[k] || '#000000')));
  NUM_KEYS.forEach((k) => (p[k] = s[k] ?? 0));
  return p;
}

function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function makeBuildings(side, seed) {
  const r = rng(seed);
  const list = [];
  let z = 0;
  while (z < LOOP - 8) {
    const len = 7 + r() * 16;
    const tall = r() < 0.18;
    const h = (tall ? 28 : 8) + r() * (tall ? 40 : 20);
    const floors = Math.floor((h - 1.5) / 3.2);
    const cols = Math.floor(len / 2.4);
    const lit = [];
    for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) lit.push(r() < 0.42);
    list.push({ side, z, len, h, set: ROAD + 3 + r() * 3.5, depth: 5 + r() * 8, tone: 0.75 + r() * 0.45, floors, cols, lit });
    z += len + 1.5 + r() * 5;
  }
  return list;
}

function makeSkyline(seed) {
  const r = rng(seed);
  const list = [];
  let x = -0.3;
  while (x < 1.6) {
    const w = 0.015 + r() * 0.05;
    list.push({ x, w, h: 0.02 + Math.pow(r(), 2) * 0.16, spire: r() < 0.12 });
    x += w * (0.7 + r() * 0.5);
  }
  return list;
}

export function createBackground(canvas, mediaHost) {
  const out = canvas.getContext('2d', { alpha: false });
  const layer = () => {
    const c = document.createElement('canvas');
    return [c, c.getContext('2d')];
  };
  const [sc, g] = layer();
  const [acc, ga] = layer();
  const [red, gr] = layer();
  const [cyan, gc] = layer();
  const [bloom, gb] = layer();

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const buildings = [...makeBuildings(1, 7), ...makeBuildings(-1, 19)];
  const skyline = makeSkyline(3);
  const clouds = Array.from({ length: 6 }, (_, i) => ({ x: i / 6 + Math.random() * 0.1, y: 0.06 + Math.random() * 0.22, w: 0.25 + Math.random() * 0.3, h: 0.02 + Math.random() * 0.03 }));
  const streaks = Array.from({ length: 34 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random() * 300, v: 0.6 + Math.random() }));
  const sparks = [];
  const flares = [];

  let W = 480;
  let H = 360;
  let pal = toPalette(scenes[defaultScene]);
  let target = pal;
  let t = 0;
  let travel = 0;
  let boost = 0;
  let grind = 0;
  let nextGrind = 4;
  let last = 0;
  let frameAcc = 0;
  let mediaMode = false;
  let running = false;
  let currentMedia = null;
  const mediaCache = new Map();

  function resize() {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const aspect = cw && ch ? cw / ch : 4 / 3;
    if (aspect >= 1) {
      H = BASE;
      W = Math.round(BASE * aspect);
    } else {
      W = BASE;
      H = Math.round(BASE / aspect);
    }
    for (const c of [canvas, sc, acc, red, cyan]) {
      c.width = W;
      c.height = H;
    }
    bloom.width = Math.ceil(W / 4);
    bloom.height = Math.ceil(H / 4);
    ga.fillStyle = '#000';
    ga.fillRect(0, 0, W, H);
  }

  function lerpPalette(dt) {
    const k = 1 - Math.exp(-dt * 2.2);
    const next = {};
    COLOR_KEYS.forEach((key) => (next[key] = mix(pal[key], target[key], k)));
    NUM_KEYS.forEach((key) => (next[key] = pal[key] + (target[key] - pal[key]) * k));
    pal = next;
  }

  function quad(pts, fill) {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }

  function glow(x, y, r, color, a) {
    if (r < 0.5 || a <= 0.01) return;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, rgba(color, a));
    grd.addColorStop(0.35, rgba(color, a * 0.35));
    grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function render(dt) {
    const motion = reduced.matches ? 0.3 : 1;
    t += dt;
    boost = Math.max(0, boost - dt * 0.9);
    const speed = (1 + boost * 1.6) * motion;
    travel += dt * 34 * speed;

    if (!reduced.matches) {
      nextGrind -= dt;
      if (nextGrind <= 0 && grind <= 0) {
        grind = 1.8;
        nextGrind = 7 + Math.random() * 6;
      }
    }
    grind = Math.max(0, grind - dt);
    const grindAmt = grind > 0 ? Math.min(1, grind * 2, (1.8 - grind) * 3) : 0;

    const hor = H * 0.47;
    const F = H * 0.92 * (1 - boost * 0.1);
    const shake = (grindAmt * 1.4 + boost * 1.2) * motion;
    const vpX = W * 0.5 + Math.sin(t * 0.31) * W * 0.03 + (Math.random() - 0.5) * shake;
    const vpY = hor + (Math.random() - 0.5) * shake;
    const camX = Math.sin(t * 0.23) * 0.6;
    const P = (x, y, z) => [vpX + ((x - camX) * F) / z, vpY - ((y - CAM_H) * F) / z];
    const fog = (z) => clamp(Math.pow(z / 170, 0.75), 0, 1);

    g.save();
    g.globalCompositeOperation = 'source-over';
    g.translate(W / 2, H / 2);
    g.rotate(-0.11 + Math.sin(t * 0.37) * 0.025 * motion);
    g.scale(1.22, 1.22);
    g.translate(-W / 2, -H / 2);

    const sky = g.createLinearGradient(0, -H * 0.3, 0, vpY);
    sky.addColorStop(0, rgba(pal.skyTop));
    sky.addColorStop(0.6, rgba(pal.skyMid));
    sky.addColorStop(1, rgba(pal.skyLow));
    g.fillStyle = sky;
    g.fillRect(-W * 0.5, -H * 0.5, W * 2, vpY + H * 0.5 + 1);

    const sunX = pal.sunX * W;
    const sunY = Math.min(pal.sunY * H, vpY - 6);
    glow(sunX, sunY, H * 0.9, pal.sun, 0.55);
    glow(sunX, sunY, H * 0.12, [255, 255, 255], 0.9);

    clouds.forEach((c) => {
      const x = ((((c.x - t * 0.004) % 1.4) + 1.4) % 1.4) * W * 1.6 - W * 0.3;
      g.fillStyle = rgba(mix(pal.haze, pal.sun, 0.4), 0.16);
      g.beginPath();
      g.ellipse(x, c.y * H, c.w * W, c.h * H, 0, 0, Math.PI * 2);
      g.fill();
    });

    const far = mix(pal.city, pal.haze, 0.55);
    g.fillStyle = rgba(far);
    skyline.forEach((b) => {
      const x = (((b.x - t * 0.002) % 1.9) + 1.9) % 1.9;
      const px = x * W * 1.3 - W * 0.4;
      const ph = b.h * H;
      g.fillRect(px, vpY - ph, b.w * W + 0.5, ph + 1);
      if (b.spire) g.fillRect(px + b.w * W * 0.45, vpY - ph - H * 0.03, 1, H * 0.03);
    });
    g.fillStyle = rgba(mix(pal.haze, pal.sun, 0.3), 0.35);
    g.fillRect(-W * 0.5, vpY - H * 0.03, W * 2, H * 0.03);

    g.fillStyle = rgba(mix(pal.city, pal.road, 0.4));
    g.fillRect(-W * 0.5, vpY, W * 2, H * 1.5);

    const roadGrad = g.createLinearGradient(0, vpY, 0, H * 1.2);
    roadGrad.addColorStop(0, rgba(mix(pal.road, pal.haze, 0.75)));
    roadGrad.addColorStop(0.18, rgba(mix(pal.road, pal.haze, 0.25)));
    roadGrad.addColorStop(1, rgba(shade(pal.road, 0.8)));
    quad([P(-ROAD - 1.6, 0, 0.6), P(ROAD + 1.6, 0, 0.6), P(ROAD + 1.6, 0, 600), P(-ROAD - 1.6, 0, 600)], rgba(mix(pal.road, pal.lane, 0.18)));
    quad([P(-ROAD, 0, 0.6), P(ROAD, 0, 0.6), P(ROAD, 0, 600), P(-ROAD, 0, 600)], roadGrad);

    const patch = 7;
    for (let k = 0; k < 18; k++) {
      const z = k * patch - (travel % patch) + 0.8;
      if (k % 2) continue;
      quad([P(-ROAD, 0, z), P(ROAD, 0, z), P(ROAD, 0, z + patch * 0.5), P(-ROAD, 0, z + patch * 0.5)], rgba(pal.lane, 0.025 * (1 - fog(z))));
    }

    for (const lx of [-ROAD + 0.35, ROAD - 0.35]) {
      quad([P(lx - 0.1, 0, 0.6), P(lx + 0.1, 0, 0.6), P(lx + 0.1, 0, 400), P(lx - 0.1, 0, 400)], rgba(pal.lane, 0.75));
    }
    const period = 11;
    for (const lx of [-ROAD / 3, ROAD / 3]) {
      for (let k = 0; k < 14; k++) {
        const z = k * period - (travel % period) + 0.6;
        const z2 = z + 3.6;
        if (z2 < 0.6) continue;
        const a = 0.85 * (1 - fog(z));
        quad([P(lx - 0.09, 0, Math.max(z, 0.6)), P(lx + 0.09, 0, Math.max(z, 0.6)), P(lx + 0.09, 0, z2), P(lx - 0.09, 0, z2)], rgba(pal.lane, a));
      }
    }

    quad([P(ROAD + 0.3, 0, 0.6), P(ROAD + 0.3, 0, 500), P(ROAD + 0.3, 0.95, 500), P(ROAD + 0.3, 0.95, 0.6)], rgba(mix(shade(pal.lane, 0.55), pal.haze, 0.3)));
    quad([P(ROAD + 0.3, 0.85, 0.6), P(ROAD + 0.3, 0.85, 500), P(ROAD + 0.3, 0.95, 500), P(ROAD + 0.3, 0.95, 0.6)], rgba(pal.lane, 0.6));
    for (let k = 0; k < 30; k++) {
      const z = k * 4 - (travel % 4) + 0.8;
      if (z < 0.8) continue;
      const [x0, y0] = P(ROAD + 0.3, 0, z);
      const [, y1] = P(ROAD + 0.3, 0.95, z);
      g.fillStyle = rgba(shade(pal.road, 0.6), 0.5 * (1 - fog(z)));
      g.fillRect(x0, y1, Math.max(0.5, 18 / z), y0 - y1);
    }

    const visible = buildings
      .map((b) => ({ b, z: ((((b.z - travel) % LOOP) + LOOP) % LOOP) + 0.5 }))
      .sort((a, b) => b.z - a.z);
    for (const { b, z } of visible) {
      const z1 = Math.max(z, 0.7);
      const z2 = z + b.len;
      if (z2 <= 0.7) continue;
      const f = fog(z1);
      const x = b.side * b.set;
      const xo = b.side * (b.set + b.depth);
      const base = shade(pal.city, b.tone);
      quad([P(x, 0, z1), P(x, 0, z2), P(x, b.h, z2), P(x, b.h, z1)], rgba(mix(base, pal.haze, f * 0.85)));
      quad([P(x, 0, z1), P(xo, 0, z1), P(xo, b.h, z1), P(x, b.h, z1)], rgba(mix(shade(base, 0.7), pal.haze, f * 0.85)));
      if (f > 0.92) continue;
      g.fillStyle = rgba(pal.windows, 0.85 * (1 - f));
      for (let fl = 0; fl < b.floors; fl++) {
        const y0 = 1.6 + fl * 3.2;
        const y1 = y0 + 1.5;
        for (let c = 0; c < b.cols; c++) {
          if (!b.lit[fl * b.cols + c]) continue;
          const za = z + 0.6 + c * 2.4;
          const zb = za + 1.4;
          if (za < 0.8) continue;
          const p1 = P(x, y0, za);
          const p2 = P(x, y0, zb);
          const p3 = P(x, y1, zb);
          const p4 = P(x, y1, za);
          g.beginPath();
          g.moveTo(p1[0], p1[1]);
          g.lineTo(p2[0], p2[1]);
          g.lineTo(p3[0], p3[1]);
          g.lineTo(p4[0], p4[1]);
          g.fill();
        }
      }
    }

    const lampGap = 26;
    for (let k = 9; k >= 0; k--) {
      const z = k * lampGap - (travel % lampGap) + 2;
      if (z < 1) continue;
      const f = fog(z);
      for (const side of [-1, 1]) {
        const [px, py] = P(side * (ROAD + 1.2), 0, z);
        const [, ty] = P(side * (ROAD + 1.2), 8, z);
        const [hx, hy] = P(side * (ROAD - 1.4), 8, z);
        g.strokeStyle = rgba(mix(shade(pal.city, 0.6), pal.haze, f * 0.8));
        g.lineWidth = Math.max(0.6, 2.2 / z * 6);
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px, ty);
        g.lineTo(hx, hy);
        g.stroke();
        g.globalCompositeOperation = 'lighter';
        glow(hx, hy + 1, Math.min(80, (F * 2.2) / z), pal.lamp, 0.6 * (1 - f * 0.7));
        g.globalCompositeOperation = 'source-over';
      }
    }

    const hero = {
      x: grindAmt > 0 ? 2.3 + (ROAD - 1.3 - 2.3) * grindAmt : 2.3 + Math.sin(t * 0.5) * 0.55,
      z: 7.2 + Math.sin(t * 0.33) * 1.1 - boost * 1.5,
    };
    const cars = [
      { x: -0.2 + Math.sin(t * 0.19) * 0.4, z: 46 + Math.sin(t * 0.21) * 6, color: RIVALS[1] },
      { x: -2.3 + Math.sin(t * 0.41) * 0.9, z: 17 + Math.sin(t * 0.27) * 3.5, color: RIVALS[Math.floor(t / 40) % RIVALS.length] },
      { x: hero.x, z: hero.z, color: pal.car, hero: true },
    ].sort((a, b) => b.z - a.z);
    for (const car of cars) drawCar(car, P, fog, camX, F);

    if (grindAmt > 0.3) {
      const [sx, sy] = P(hero.x + 0.98, 0.45, hero.z + 0.4);
      const n = Math.floor(9 * grindAmt * motion);
      for (let i = 0; i < n; i++) {
        const a = -Math.PI * (0.05 + Math.random() * 0.55);
        const s = 120 + Math.random() * 260;
        sparks.push({ x: sx, y: sy, vx: Math.cos(a) * s * 0.6 + 60, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.5 });
      }
    }
    if (Math.random() < 0.08 * motion) {
      const [sx, sy] = P(hero.x + (Math.random() - 0.5) * 1.2, 0.08, hero.z + 0.2);
      for (let i = 0; i < 5; i++) sparks.push({ x: sx, y: sy, vx: (Math.random() - 0.5) * 140, vy: -40 - Math.random() * 90, life: 0.2 + Math.random() * 0.25 });
    }

    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      s.vy += 520 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      g.strokeStyle = rgba(pal.spark, Math.min(1, s.life * 3));
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(s.x, s.y);
      g.lineTo(s.x - s.vx * 0.035, s.y - s.vy * 0.035);
      g.stroke();
      g.fillStyle = rgba([255, 250, 220], Math.min(1, s.life * 3));
      g.fillRect(s.x - 0.6, s.y - 0.6, 1.2, 1.2);
    }

    const maxR = Math.hypot(W, H) * 0.75;
    streaks.forEach((s) => {
      s.r += (s.r * 1.6 + 40) * dt * s.v * speed;
      if (s.r > maxR) {
        s.r = 20 + Math.random() * 60;
        s.a = Math.random() * Math.PI * 2;
      }
      const len = s.r * (0.12 + boost * 0.4);
      const dx = Math.cos(s.a);
      const dy = Math.sin(s.a);
      g.strokeStyle = rgba(pal.streak, Math.min(0.4, (s.r / maxR) * 0.5) * (0.5 + boost));
      g.lineWidth = 0.6 + (s.r / maxR) * 1.6;
      g.beginPath();
      g.moveTo(vpX + dx * s.r, vpY + dy * s.r);
      g.lineTo(vpX + dx * (s.r + len), vpY + dy * (s.r + len));
      g.stroke();
    });

    if (Math.random() < (0.05 + boost * 0.4) * motion) flares.push({ a: -0.15 + Math.random() * 0.75, r: 30, v: 1 + Math.random(), w: 1.5 + Math.random() * 2.5 });
    for (let i = flares.length - 1; i >= 0; i--) {
      const s = flares[i];
      s.r += (s.r * 2.4 + 80) * dt * s.v * speed;
      if (s.r > maxR * 1.2) {
        flares.splice(i, 1);
        continue;
      }
      const dx = Math.cos(s.a);
      const dy = Math.sin(s.a);
      const len = s.r * 0.6;
      const grd = g.createLinearGradient(vpX + dx * s.r, vpY + dy * s.r, vpX + dx * (s.r + len), vpY + dy * (s.r + len));
      grd.addColorStop(0, rgba(pal.spark, 0));
      grd.addColorStop(0.7, rgba(pal.spark, 0.55));
      grd.addColorStop(1, rgba([255, 255, 230], 0.8));
      g.strokeStyle = grd;
      g.lineWidth = s.w;
      g.beginPath();
      g.moveTo(vpX + dx * s.r, vpY + dy * s.r);
      g.lineTo(vpX + dx * (s.r + len), vpY + dy * (s.r + len));
      g.stroke();
    }

    const cx = W / 2;
    const cy = H / 2;
    [0.35, 0.6, 0.85, 1.25].forEach((k, i) => {
      const fx = sunX + (cx - sunX) * k * 2;
      const fy = sunY + (cy - sunY) * k * 2;
      glow(fx, fy, H * (0.04 + i * 0.025), pal.sun, 0.12);
    });
    g.restore();

    g.globalCompositeOperation = 'overlay';
    g.fillStyle = rgba(pal.grade, Math.min(1, pal.gradeAmt * 1.4));
    g.fillRect(0, 0, W, H);
    if (boost > 0) {
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = rgba([255, 255, 255], boost * 0.18);
      g.fillRect(0, 0, W, H);
    }
    g.globalCompositeOperation = 'source-over';

    gb.globalCompositeOperation = 'source-over';
    gb.drawImage(sc, 0, 0, bloom.width, bloom.height);
    g.globalCompositeOperation = 'screen';
    g.globalAlpha = 0.24;
    g.drawImage(bloom, 0, 0, W, H);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';

    ga.globalAlpha = reduced.matches ? 1 : 0.62;
    ga.drawImage(sc, 0, 0);
    ga.globalAlpha = 1;

    for (const [ctx2d, color] of [
      [gr, '#ff0000'],
      [gc, '#00ffff'],
    ]) {
      ctx2d.globalCompositeOperation = 'source-over';
      ctx2d.drawImage(acc, 0, 0);
      ctx2d.globalCompositeOperation = 'multiply';
      ctx2d.fillStyle = color;
      ctx2d.fillRect(0, 0, W, H);
    }
    out.globalCompositeOperation = 'source-over';
    out.drawImage(cyan, 0.8, 0);
    out.globalCompositeOperation = 'lighter';
    out.drawImage(red, -1.2, 0);
    out.globalCompositeOperation = 'source-over';
  }

  function drawCar(car, P, fog, camX, F) {
    const { x, z } = car;
    if (z < 2) return;
    const f = fog(z);
    const body = mix(car.color, pal.haze, f * 0.8);
    const s = F / z;
    const bob = Math.sin(t * 23 + z) * 0.012;
    const side = x > camX ? -1 : 1;
    const sx = x + side * 0.95;

    const [shx, shy] = P(x, 0, z + 2);
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.beginPath();
    g.ellipse(shx, shy, s * 1.35, s * 0.32, 0, 0, Math.PI * 2);
    g.fill();

    for (const wx of [-0.78, 0.78]) {
      const a = P(x + wx - 0.17, 0, z + 0.7);
      const b = P(x + wx + 0.17, 0.36, z + 0.7);
      g.fillStyle = rgba(mix([12, 12, 14], pal.haze, f * 0.7));
      g.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]);
    }

    const y0 = 0.24 + bob;
    const y1 = 0.92 + bob;
    quad([P(sx, y0, z), P(sx, y0, z + 4.4), P(sx, y1 - 0.04, z + 4.2), P(sx, y1, z + 0.15)], rgba(shade(body, 0.62)));
    quad([P(x - 0.93, y1, z + 0.15), P(x + 0.93, y1, z + 0.15), P(x + 0.88, y1 - 0.06, z + 4.2), P(x - 0.88, y1 - 0.06, z + 4.2)], rgba(shade(body, 1.15)));
    const glass = rgba(mix([14, 20, 32], pal.haze, f * 0.6));
    quad([P(x + side * 0.7, y1, z + 0.55), P(x + side * 0.7, y1, z + 3.1), P(x + side * 0.56, 1.32 + bob, z + 2.4), P(x + side * 0.56, 1.32 + bob, z + 1.05)], glass);
    quad([P(x - 0.56, 1.32 + bob, z + 1.05), P(x + 0.56, 1.32 + bob, z + 1.05), P(x + 0.56, 1.32 + bob, z + 2.4), P(x - 0.56, 1.32 + bob, z + 2.4)], rgba(shade(body, 1.05)));
    quad([P(x - 0.7, y1, z + 0.25), P(x + 0.7, y1, z + 0.25), P(x + 0.56, 1.32 + bob, z + 1.05), P(x - 0.56, 1.32 + bob, z + 1.05)], glass);
    quad([P(x - 0.45, y1 + 0.04, z + 0.3), P(x - 0.25, y1 + 0.04, z + 0.3), P(x - 0.14, 1.28 + bob, z + 1.0), P(x - 0.3, 1.28 + bob, z + 1.0)], rgba([255, 255, 255], 0.12 * (1 - f)));

    const rear = g.createLinearGradient(0, P(x, y1, z)[1], 0, P(x, y0, z)[1]);
    rear.addColorStop(0, rgba(shade(body, 1.25)));
    rear.addColorStop(0.45, rgba(body));
    rear.addColorStop(1, rgba(shade(body, 0.55)));
    quad([P(x - 0.95, y0, z), P(x + 0.95, y0, z), P(x + 0.98, 0.68 + bob, z), P(x + 0.93, y1, z), P(x - 0.93, y1, z), P(x - 0.98, 0.68 + bob, z)], rear);
    quad([P(x - 0.82, y0, z - 0.02), P(x + 0.82, y0, z - 0.02), P(x + 0.8, 0.38 + bob, z - 0.02), P(x - 0.8, 0.38 + bob, z - 0.02)], rgba(mix([18, 18, 22], pal.haze, f * 0.7)));
    quad([P(x - 0.98, 1.0 + bob, z + 0.05), P(x + 0.98, 1.0 + bob, z + 0.05), P(x + 0.98, 1.07 + bob, z + 0.05), P(x - 0.98, 1.07 + bob, z + 0.05)], rgba(shade(body, 0.5)));
    quad([P(x - 0.2, 0.42 + bob, z - 0.01), P(x + 0.2, 0.42 + bob, z - 0.01), P(x + 0.2, 0.52 + bob, z - 0.01), P(x - 0.2, 0.52 + bob, z - 0.01)], rgba(mix([230, 230, 220], pal.haze, f)));

    const tail = [255, 40, 26];
    for (const d of [-1, 1]) {
      quad([P(x + d * 0.52, 0.7 + bob, z - 0.01), P(x + d * 0.92, 0.7 + bob, z - 0.01), P(x + d * 0.9, 0.82 + bob, z - 0.01), P(x + d * 0.54, 0.82 + bob, z - 0.01)], rgba(mix(tail, [255, 200, 190], 0.25)));
      const [gx, gy] = P(x + d * 0.72, 0.76 + bob, z);
      g.globalCompositeOperation = 'lighter';
      glow(gx, gy, Math.min(70, s * 0.9), tail, 0.55 * (1 - f * 0.6));
      if (car.hero && boost > 0.05) {
        const [ex, ey] = P(x + d * 0.42, 0.3 + bob, z - 0.05);
        glow(ex, ey, s * (0.25 + Math.random() * 0.2) * (1 + boost), [255, 150, 40], 0.9 * boost);
      }
      g.globalCompositeOperation = 'source-over';
    }
    const hl = P(x - 0.9, y1, z);
    const hr = P(x + 0.9, y1, z);
    g.strokeStyle = rgba([255, 255, 255], 0.35 * (1 - f));
    g.lineWidth = Math.max(0.5, s * 0.03);
    g.beginPath();
    g.moveTo(hl[0], hl[1]);
    g.lineTo(hr[0], hr[1]);
    g.stroke();
  }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    frameAcc += dt;
    if (frameAcc < 1 / 31) return;
    const step = Math.min(frameAcc, 0.1);
    frameAcc = 0;
    lerpPalette(step);
    if (!mediaMode) render(step);
  }

  function mediaFor(s) {
    const src = s.video || s.image;
    if (mediaCache.has(src)) return mediaCache.get(src);
    let el;
    if (s.video) {
      el = document.createElement('video');
      Object.assign(el, { src: s.video, muted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto' });
      el.setAttribute('muted', '');
      if (s.poster) el.poster = s.poster;
    } else {
      el = document.createElement('img');
      el.src = s.image;
      el.alt = '';
      el.decoding = 'async';
    }
    el.className = 'bg-media-item';
    mediaHost.append(el);
    mediaCache.set(src, el);
    return el;
  }

  function setScene(name) {
    const s = scenes[name] || scenes[defaultScene];
    const nextMedia = s.video || s.image ? mediaFor(s) : null;
    if (currentMedia && currentMedia !== nextMedia) {
      currentMedia.classList.remove('is-on');
      if (currentMedia.pause) currentMedia.pause();
    }
    currentMedia = nextMedia;
    mediaMode = !!nextMedia;
    canvas.classList.toggle('is-hidden', mediaMode);
    if (nextMedia) {
      nextMedia.classList.add('is-on');
      if (nextMedia.play) nextMedia.play().catch(() => {});
    } else {
      target = toPalette(s);
    }
  }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // Paused while the 3D backdrop covers this canvas.
  let paused = false;
  const resume = () => {
    if (running || paused || document.hidden) return;
    running = true;
    last = 0;
    requestAnimationFrame(frame);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) running = false;
    else resume();
  });

  return {
    start() {
      running = true;
      requestAnimationFrame(frame);
    },
    setScene,
    boost(amount = 1) {
      boost = Math.max(boost, amount);
    },
    pause() {
      paused = true;
      running = false;
    },
    resume() {
      paused = false;
      resume();
    },
  };
}
