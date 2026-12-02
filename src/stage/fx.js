// Sparks: short glowing streaks thrown off scraping and crashing cars, as in the reference.
// One fixed pool, drawn as a single line batch.
import * as THREE from 'three';

export function createSparks(scene, max = 360) {
  const pos = new Float32Array(max * 6);
  const col = new Float32Array(max * 6);
  const p = new Float32Array(max * 3);
  const v = new Float32Array(max * 3);
  const life = new Float32Array(max);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.renderOrder = 5;
  scene.add(lines);
  let next = 0;

  return {
    // Throw n sparks from point `at`, carried along with velocity `vel` (m/s) plus random spray.
    emit(at, vel, n = 6, spread = 1) {
      for (let k = 0; k < n; k++) {
        const i = next;
        next = (next + 1) % max;
        p[i * 3] = at.x;
        p[i * 3 + 1] = at.y;
        p[i * 3 + 2] = at.z;
        v[i * 3] = vel.x + (Math.random() - 0.5) * 9 * spread;
        v[i * 3 + 1] = vel.y * 0.3 + Math.random() * 5 * spread;
        v[i * 3 + 2] = vel.z + (Math.random() - 0.5) * 9 * spread;
        life[i] = 0.25 + Math.random() * 0.3;
      }
    },
    update(dt) {
      for (let i = 0; i < max; i++) {
        const o = i * 6;
        if (life[i] <= 0) {
          col[o] = col[o + 1] = col[o + 2] = col[o + 3] = col[o + 4] = col[o + 5] = 0;
          continue;
        }
        life[i] -= dt;
        v[i * 3 + 1] -= 14 * dt;
        p[i * 3] += v[i * 3] * dt;
        p[i * 3 + 1] += v[i * 3 + 1] * dt;
        p[i * 3 + 2] += v[i * 3 + 2] * dt;
        const k = Math.max(0, life[i]) / 0.55;
        pos[o] = p[i * 3];
        pos[o + 1] = p[i * 3 + 1];
        pos[o + 2] = p[i * 3 + 2];
        // tail: where it was ~1/30 s ago
        pos[o + 3] = p[i * 3] - v[i * 3] * 0.035;
        pos[o + 4] = p[i * 3 + 1] - v[i * 3 + 1] * 0.035;
        pos[o + 5] = p[i * 3 + 2] - v[i * 3 + 2] * 0.035;
        col[o] = 1.6 * k;
        col[o + 1] = 1.25 * k;
        col[o + 2] = 0.45 * k;
        col[o + 3] = 0.9 * k;
        col[o + 4] = 0.35 * k;
        col[o + 5] = 0.05 * k;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
    clear() {
      life.fill(0);
    },
    dispose() {
      scene.remove(lines);
      geo.dispose();
      mat.dispose();
    },
  };
}
