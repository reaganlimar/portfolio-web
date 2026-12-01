// Turns the existing per-section colour scenes (config/scenes.js) into 3D lighting values,
// so the 3D backdrop follows the same palette changes the 2D background did.
import { Color, MathUtils } from 'three';
import { defaultScene, scenes } from '../config/scenes.js';

const COLORS = ['skyTop', 'skyMid', 'skyLow', 'sun', 'haze', 'city', 'windows', 'road', 'lamp', 'spark', 'grade'];
const NUMS = ['sunX', 'sunY', 'gradeAmt'];

function from(name) {
  const s = scenes[name] || scenes[defaultScene];
  const p = {};
  COLORS.forEach((k) => (p[k] = new Color(s[k] || '#000000')));
  NUMS.forEach((k) => (p[k] = s[k] ?? 0));
  // 0 = daylight, 1 = full night, judged from how bright the mid sky is.
  const lum = p.skyMid.r * 0.2126 + p.skyMid.g * 0.7152 + p.skyMid.b * 0.0722;
  p.night = 1 - MathUtils.smoothstep(lum, 0.03, 0.22);
  return p;
}

export function createPalette(initial) {
  const current = from(initial);
  let target = from(initial);
  return {
    current,
    set(name) {
      target = from(name);
    },
    snap() {
      COLORS.forEach((k) => current[k].copy(target[k]));
      NUMS.concat('night').forEach((k) => (current[k] = target[k]));
    },
    update(dt) {
      const k = 1 - Math.exp(-dt * 2.2);
      COLORS.forEach((key) => current[key].lerp(target[key], k));
      NUMS.concat('night').forEach((key) => (current[key] += (target[key] - current[key]) * k));
    },
    settled() {
      const a = current.skyMid;
      const b = target.skyMid;
      return Math.abs(current.night - target.night) + Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 0.004;
    },
  };
}
