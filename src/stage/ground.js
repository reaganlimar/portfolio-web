// Road-surface height lookup for a whole map: upward-facing triangles bucketed into a grid,
// so cars can follow the road (including bridges and tunnels) without per-frame raycasts.
import * as THREE from 'three';

const CELL = 6;
const key = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);

export function createGround(root) {
  const tris = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const group = o.isMesh && o.material.userData.group;
    if (group !== 'unit' && group !== 'chevron') return;
    const p = o.geometry.attributes.position;
    const idx = o.geometry.index;
    const count = idx ? idx.count : p.count;
    const m = o.matrixWorld;
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(m);
      b.fromBufferAttribute(p, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(m);
      c.fromBufferAttribute(p, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(m);
      e1.subVectors(b, a);
      e2.subVectors(c, a);
      const ny = e1.z * e2.x - e1.x * e2.z;
      const len = e1.cross(e2).length();
      if (len < 1e-6 || Math.abs(ny) / len < 0.55) continue;
      tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  });
  const data = new Float32Array(tris);
  const grid = new Map();
  const n = data.length / 9;
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const x0 = Math.floor(Math.min(data[o], data[o + 3], data[o + 6]) / CELL);
    const x1 = Math.floor(Math.max(data[o], data[o + 3], data[o + 6]) / CELL);
    const z0 = Math.floor(Math.min(data[o + 2], data[o + 5], data[o + 8]) / CELL);
    const z1 = Math.floor(Math.max(data[o + 2], data[o + 5], data[o + 8]) / CELL);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 400) continue; // huge terrain sheets: skip, the road is modelled separately
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = key(ix, iz);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(o);
      }
    }
  }

  return {
    // Height of the surface under (x, z) closest to `hint` (prefers surfaces at or below hint + up).
    // Without a hint, the topmost surface. Returns null when there is nothing there.
    height(x, z, hint = null, up = 2.5) {
      const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (!list) return null;
      let best = null;
      let bestScore = Infinity;
      for (const o of list) {
        const ax = data[o], az = data[o + 2];
        const bx = data[o + 3], bz = data[o + 5];
        const cx = data[o + 6], cz = data[o + 8];
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-9) continue;
        const w1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const w2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        const w3 = 1 - w1 - w2;
        if (w1 < -1e-4 || w2 < -1e-4 || w3 < -1e-4) continue;
        const y = w1 * data[o + 1] + w2 * data[o + 4] + w3 * data[o + 7];
        let score;
        if (hint == null) score = -y;
        else if (y > hint + up) continue;
        else score = Math.abs(y - hint);
        if (score < bestScore) {
          bestScore = score;
          best = y;
        }
      }
      return best;
    },
    triangles: n,
  };
}
