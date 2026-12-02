// Collision queries against a map's solid geometry, so the camera never ends up inside or behind
// scenery and cars never drive into walls. Triangles are bucketed into a 2D grid (x/z); rays walk
// the grid cell by cell, so a query only tests the few hundred triangles near it.
const CELL = 4;
const MAX_CELLS = 4096; // skip only absurdly large triangles (they are distant ground sheets)
const key = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);

export function createCollider(root) {
  const pos = [];
  const flags = []; // 1 = solid, 2 = cut-out (foliage cards, fences)
  root.updateMatrixWorld(true);
  const v = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  root.traverse((o) => {
    const group = o.isMesh && o.material.userData.group;
    if (!group || group === 'backdrop' || group === 'shade' || group === 'reflection') return;
    const cut = o.material.alphaTest > 0 || o.material.transparent;
    const p = o.geometry.attributes.position;
    const idx = o.geometry.index;
    const count = idx ? idx.count : p.count;
    const e = o.matrixWorld.elements;
    for (let i = 0; i < count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const j = idx ? idx.getX(i + k) : i + k;
        const x = p.getX(j);
        const y = p.getY(j);
        const z = p.getZ(j);
        v[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
        v[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        v[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      pos.push(...v);
      flags.push(group === 'water' ? 4 : cut ? 2 : 1);
    }
  });
  const P = new Float32Array(pos);
  const F = new Uint8Array(flags);
  const n = F.length;
  const grid = new Map();
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const x0 = Math.floor(Math.min(P[o], P[o + 3], P[o + 6]) / CELL);
    const x1 = Math.floor(Math.max(P[o], P[o + 3], P[o + 6]) / CELL);
    const z0 = Math.floor(Math.min(P[o + 2], P[o + 5], P[o + 8]) / CELL);
    const z1 = Math.floor(Math.max(P[o + 2], P[o + 5], P[o + 8]) / CELL);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > MAX_CELLS) continue;
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = key(ix, iz);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(t);
      }
    }
  }
  const stamp = new Uint32Array(n);
  let query = 0;

  // Segment a->b against triangle t (double-sided). Returns the fraction along the segment, or -1.
  function hitTri(t, ax, ay, az, dx, dy, dz) {
    const o = t * 9;
    const e1x = P[o + 3] - P[o], e1y = P[o + 4] - P[o + 1], e1z = P[o + 5] - P[o + 2];
    const e2x = P[o + 6] - P[o], e2y = P[o + 7] - P[o + 1], e2z = P[o + 8] - P[o + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-9) return -1;
    const inv = 1 / det;
    const tx = ax - P[o], ty = ay - P[o + 1], tz = az - P[o + 2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) return -1;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const w = (dx * qx + dy * qy + dz * qz) * inv;
    if (w < 0 || u + w > 1) return -1;
    const f = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return f >= 0 && f <= 1 ? f : -1;
  }

  function normalOf(t, out) {
    const o = t * 9;
    const e1x = P[o + 3] - P[o], e1y = P[o + 4] - P[o + 1], e1z = P[o + 5] - P[o + 2];
    const e2x = P[o + 6] - P[o], e2y = P[o + 7] - P[o + 1], e2z = P[o + 8] - P[o + 2];
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const l = Math.hypot(nx, ny, nz) || 1;
    out.nx = nx / l;
    out.ny = ny / l;
    out.nz = nz / l;
    return out;
  }

  // Visit grid cells along the segment's x/z footprint (2D DDA), calling fn(list) for each.
  function walk(ax, az, bx, bz, fn) {
    let ix = Math.floor(ax / CELL);
    let iz = Math.floor(az / CELL);
    const jx = Math.floor(bx / CELL);
    const jz = Math.floor(bz / CELL);
    const dx = bx - ax;
    const dz = bz - az;
    const sx = Math.sign(dx);
    const sz = Math.sign(dz);
    const tdx = sx ? Math.abs(CELL / dx) : Infinity;
    const tdz = sz ? Math.abs(CELL / dz) : Infinity;
    let tmx = sx ? (sx > 0 ? (ix + 1) * CELL - ax : ax - ix * CELL) / Math.abs(dx) : Infinity;
    let tmz = sz ? (sz > 0 ? (iz + 1) * CELL - az : az - iz * CELL) / Math.abs(dz) : Infinity;
    for (let guard = 0; guard < 4000; guard++) {
      const list = grid.get(key(ix, iz));
      if (list) fn(list);
      if (ix === jx && iz === jz) break;
      if (tmx < tmz) {
        tmx += tdx;
        ix += sx;
      } else {
        tmz += tdz;
        iz += sz;
      }
    }
  }

  const hit = { t: 1, tri: -1, nx: 0, ny: 0, nz: 0 };

  return {
    triangles: n,
    // Nearest hit on the segment a->b. mask: 1 solid, 2 cut-outs, 4 water (bit flags).
    // walls: only surfaces that are steeper than this (|normal.y| below it); 1 = everything.
    // Returns { t (0..1), nx, ny, nz } (shared object) or null.
    raycast(ax, ay, az, bx, by, bz, mask = 1, walls = 1) {
      query++;
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      let best = 2;
      let bestTri = -1;
      walk(ax, az, bx, bz, (list) => {
        for (const t of list) {
          if (stamp[t] === query || !(F[t] & mask)) continue;
          stamp[t] = query;
          const f = hitTri(t, ax, ay, az, dx, dy, dz);
          if (f < 0 || f >= best) continue;
          if (walls < 1 && Math.abs(normalOf(t, hit).ny) >= walls) continue;
          best = f;
          bestTri = t;
        }
      });
      if (bestTri < 0) return null;
      normalOf(bestTri, hit);
      hit.t = best;
      hit.tri = bestTri;
      return hit;
    },
    // Closest point on any triangle within r of (x, y, z): { d, x, y, z } or null.
    nearest(x, y, z, r, mask = 3) {
      query++;
      let best = r;
      let bx = 0, by = 0, bz = 0;
      const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
      const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iz = z0; iz <= z1; iz++) {
          const list = grid.get(key(ix, iz));
          if (!list) continue;
          for (const t of list) {
            if (stamp[t] === query || !(F[t] & mask)) continue;
            stamp[t] = query;
            const c = closest(P, t * 9, x, y, z);
            const d = Math.hypot(c[0] - x, c[1] - y, c[2] - z);
            if (d < best) {
              best = d;
              bx = c[0];
              by = c[1];
              bz = c[2];
            }
          }
        }
      }
      return best < r ? { d: best, x: bx, y: by, z: bz } : null;
    },
  };
}

// Closest point on triangle (at offset o in P) to p (Ericson, Real-Time Collision Detection 5.1.5).
const out = [0, 0, 0];
function closest(P, o, px, py, pz) {
  const ax = P[o], ay = P[o + 1], az = P[o + 2];
  const bx = P[o + 3], by = P[o + 4], bz = P[o + 5];
  const cx = P[o + 6], cy = P[o + 7], cz = P[o + 8];
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return set(ax, ay, az);
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return set(bx, by, bz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return set(ax + abx * v, ay + aby * v, az + abz * v);
  }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return set(cx, cy, cz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return set(ax + acx * w, ay + acy * w, az + acz * w);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return set(bx + (cx - bx) * w, by + (cy - by) * w, bz + (cz - bz) * w);
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return set(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}
function set(x, y, z) {
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}
