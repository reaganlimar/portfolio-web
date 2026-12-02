// A driving line through a map: a smooth curve over [x, z] points (heights from the road surface),
// measured in metres along its length, with a forward/right frame at every point.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

// points: [[x, z], ...] in driving order. y: rough road height at the first point (picks the
// right level where roads cross over each other); later points follow on from the previous one.
export function createRoute(points, ground, y = null) {
  let hint = y;
  const pts = points.map(([x, z, py]) => {
    const h = py ?? ground.height(x, z, hint, hint == null ? 2.5 : 6) ?? hint ?? 0;
    hint = h;
    return new THREE.Vector3(x, h, z);
  });
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  curve.arcLengthDivisions = Math.max(200, Math.round(curve.getLength() / 2));
  curve.updateArcLengths();
  const length = curve.getLength();
  const tmp = new THREE.Vector3();

  // Road height along the centre line, sampled every metre (smooth, and continuous through tunnels).
  const step = 1;
  const profile = new Float32Array(Math.ceil(length / step) + 2);
  hint = pts[0].y;
  for (let i = 0; i < profile.length; i++) {
    curve.getPointAt(THREE.MathUtils.clamp((i * step) / length, 0, 1), tmp);
    const h = ground.height(tmp.x, tmp.z, hint + 0.5, 1.5);
    profile[i] = h ?? tmp.y;
    hint = profile[i];
  }

  const u = (s) => THREE.MathUtils.clamp(s / length, 0, 1);
  const centreY = (s) => {
    const f = THREE.MathUtils.clamp(s / step, 0, profile.length - 1.001);
    const i = Math.floor(f);
    return profile[i] + (profile[i + 1] - profile[i]) * (f - i);
  };

  return {
    length,
    centreY,
    // Frame at distance s (extrapolated in a straight line past either end).
    frame(s, out) {
      const ss = THREE.MathUtils.clamp(s, 0, length);
      curve.getPointAt(u(ss), out.pos);
      curve.getTangentAt(u(ss), out.fwd);
      out.fwd.y = 0;
      out.fwd.normalize();
      out.pos.addScaledVector(out.fwd, s - ss);
      out.pos.y = centreY(s);
      out.right.crossVectors(out.fwd, UP).normalize();
      return out;
    },
    // World point at (s, lateral offset, height above the road centre line).
    point(s, lat, h, out, f = makeFrame()) {
      this.frame(s, f);
      return out.copy(f.pos).addScaledVector(f.right, lat).setY(f.pos.y + h);
    },
    // Curvature (1/m, + = bending right) at s, from the heading change over a few metres.
    curvature(s, f1 = makeFrame(), f2 = makeFrame()) {
      this.frame(s - 2, f1);
      this.frame(s + 2, f2);
      const a1 = Math.atan2(f1.fwd.x, f1.fwd.z);
      const a2 = Math.atan2(f2.fwd.x, f2.fwd.z);
      let d = a2 - a1;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      return -d / 4;
    },
    points: pts,
  };
}

export const makeFrame = () => ({ pos: new THREE.Vector3(), fwd: new THREE.Vector3(), right: new THREE.Vector3() });
