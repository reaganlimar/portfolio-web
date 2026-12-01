// Track, sky, fog, lighting and ambient effects.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

// ---------- track ----------

// Swaps the exported PBR materials for Lambert (cheaper, closer to PS2 vertex lighting)
// while keeping the original textures and colours.
function prepareTrack(root, tier) {
  const backdrop = [];
  const water = [];
  const signs = [];
  const swapped = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.updateMatrix();
    o.matrixAutoUpdate = false;
    const src = o.material;
    const group = src.userData.group || 'unit';
    let mat = swapped.get(src);
    if (!mat) {
      if (src.map) {
        src.map.anisotropy = tier.aniso;
        src.map.needsUpdate = true;
      }
      const common = { map: src.map, color: src.color, side: src.side, alphaTest: src.alphaTest, transparent: src.transparent, opacity: src.opacity, vertexColors: !!o.geometry.attributes.color };
      if (group === 'backdrop') {
        // Distant skyline/hills: unlit and tinted towards the haze by hand, so it stays a silhouette past the fog.
        mat = new THREE.MeshBasicMaterial({ ...common, fog: false });
        backdrop.push(mat);
      } else if (group === 'shade') {
        // Baked shadow decals (see scripts/optimize-assets.mjs): soft dark patches laid on the road.
        mat = new THREE.MeshBasicMaterial({ map: src.map, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      } else {
        mat = new THREE.MeshLambertMaterial(common);
        if (group === 'water') water.push(mat);
        if (group === 'chevron') signs.push(mat);
      }
      mat.name = src.name;
      mat.userData.group = group;
      swapped.set(src, mat);
      src.dispose();
    }
    o.material = mat;
    o.receiveShadow = tier.shadows && group !== 'backdrop';
    if (group === 'backdrop') o.renderOrder = -1;
  });
  return { backdrop, water, signs };
}

// Upward-facing triangles near the mark, used only to sit the car on the road surface.
function buildGround(root, center, radius) {
  const pos = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const r2 = radius * radius;
  root.traverse((o) => {
    if (!o.isMesh || o.material.userData.group !== 'unit') return;
    const g = o.geometry;
    const p = g.attributes.position;
    const idx = g.index;
    const count = idx ? idx.count : p.count;
    const m = o.matrixWorld;
    for (let i = 0; i < count; i += 3) {
      const ia = idx ? idx.getX(i) : i;
      const ib = idx ? idx.getX(i + 1) : i + 1;
      const ic = idx ? idx.getX(i + 2) : i + 2;
      a.fromBufferAttribute(p, ia).applyMatrix4(m);
      if ((a.x - center.x) ** 2 + (a.z - center.z) ** 2 > r2) continue;
      b.fromBufferAttribute(p, ib).applyMatrix4(m);
      c.fromBufferAttribute(p, ic).applyMatrix4(m);
      n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
      if (Math.abs(n.y) < 0.6) continue;
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const from = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);
  return {
    // Height of the road under (x, z). With `near`, only surfaces just below it count (so bridges
    // and signs overhead are ignored); without it, the topmost surface. Null when nothing is there.
    height(x, z, near) {
      const local = near != null;
      from.set(x, local ? near + 2.5 : 1e4, z);
      ray.set(from, down);
      ray.far = local ? 12 : Infinity;
      const hit = ray.intersectObject(mesh, false)[0];
      return hit ? hit.point.y : local ? near : null;
    },
    dispose() {
      geo.dispose();
      mesh.material.dispose();
    },
  };
}

// ---------- sky ----------

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const skyFrag = /* glsl */ `
uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sun; uniform vec3 haze;
uniform vec3 sunDir; uniform float time; uniform float night; uniform float clouds;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(low, mid, smoothstep(-0.02, 0.22, h));
  col = mix(col, top, smoothstep(0.22, 0.75, h));
  col = mix(col, haze * 0.55, smoothstep(0.0, -0.25, h));
  float s = max(dot(d, sunDir), 0.0);
  col += sun * (pow(s, 900.0) * 2.4 * (1.0 - night * 0.6) + pow(s, 24.0) * 0.45 + pow(s, 4.0) * 0.12);
  if (h > 0.0) {
    vec2 uv = d.xz / (h + 0.16);
    float n = fbm(uv * 0.85 + vec2(time * 0.006, time * 0.0025));
    float c = smoothstep(0.5, 0.86, n) * smoothstep(0.02, 0.3, h) * clouds;
    vec3 cc = mix(mix(haze, mid, 0.35), sun, 0.25 + pow(s, 3.0) * 0.6) * mix(1.0, 0.35, night);
    col = mix(col, cc, c * 0.7);
    float star = step(0.9965, hash(floor(uv * 90.0))) * smoothstep(0.1, 0.4, h) * night * (1.0 - c);
    col += vec3(star) * 0.9;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function createSky() {
  const uniforms = {
    top: { value: new THREE.Color() },
    mid: { value: new THREE.Color() },
    low: { value: new THREE.Color() },
    sun: { value: new THREE.Color() },
    haze: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 0.2, 1).normalize() },
    time: { value: 0 },
    night: { value: 0 },
    clouds: { value: 1 },
  };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.ShaderMaterial({ uniforms, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false }),
  );
  mesh.scale.setScalar(2000);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  return { mesh, uniforms };
}

// ---------- dust ----------

const dustVert = /* glsl */ `
attribute vec3 seed;
uniform float time; uniform vec3 center; uniform vec3 box; uniform float size; uniform float scale;
varying float vFade;
void main() {
  vec3 p = seed * box + vec3(0.6, 0.04, 0.25) * time;
  p += vec3(sin(time * 0.31 + seed.y * 21.0), 0.4 * sin(time * 0.23 + seed.x * 17.0), cos(time * 0.27 + seed.z * 13.0)) * 0.7;
  p = mod(p, box) - box * 0.5 + center;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float z = -mv.z;
  gl_PointSize = size * scale * (0.5 + seed.x) / max(z, 0.5);
  vFade = smoothstep(0.6, 3.0, z) * (1.0 - smoothstep(18.0, 34.0, z)) * (0.55 + 0.45 * sin(time * 1.7 + seed.z * 40.0));
}`;

const dustFrag = /* glsl */ `
uniform vec3 color; uniform float opacity;
varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d) * opacity * vFade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(color * a, a);
  #include <colorspace_fragment>
}`;

function createDust(count, center) {
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
  const uniforms = {
    time: { value: 0 },
    center: { value: center.clone() },
    box: { value: new THREE.Vector3(46, 9, 46) },
    size: { value: 0.09 },
    scale: { value: 600 },
    color: { value: new THREE.Color() },
    opacity: { value: 0.5 },
  };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({ uniforms, vertexShader: dustVert, fragmentShader: dustFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true }),
  );
  points.frustumCulled = false;
  return { points, uniforms };
}

// ---------- environment ----------

export function createEnvironment({ scene, gltf, tier, mark, fog, groundRadius }) {
  const track = gltf.scene;
  track.name = 'track';
  const parts = prepareTrack(track, tier);
  scene.add(track);
  track.updateMatrixWorld(true);

  const center = new THREE.Vector3(mark.x, 0, mark.z);
  const ground = buildGround(track, center, groundRadius);
  // No road under the mark (bad config): fall back to the track's lowest point rather than failing.
  center.y = ground.height(mark.x, mark.z) ?? new THREE.Box3().setFromObject(track).min.y;

  scene.fog = new THREE.Fog(0x000000, fog.near, fog.far);

  const sky = createSky();
  scene.add(sky.mesh);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 1);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.target.position.copy(center);
  scene.add(sun, sun.target);
  if (tier.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const c = sun.shadow.camera;
    c.left = c.bottom = -7;
    c.right = c.top = 7;
    c.near = 1;
    c.far = 140;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
  }

  const dust = tier.dust ? createDust(tier.dust, center.clone().add(new THREE.Vector3(0, 3, 0))) : null;
  if (dust) scene.add(dust.points);

  const sunDir = new THREE.Vector3();
  const tmp = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);
  let viewYaw = 0;

  return {
    track,
    ground,
    groundY: center.y,
    center,
    sky,
    sun,
    dust,
    // Direction the hero camera faces; the palette's sun position is placed relative to it.
    setViewYaw(yaw) {
      viewYaw = yaw;
    },
    apply(p) {
      // Sun: palette sunX/sunY were screen positions for the 2D background; map them around the hero view.
      const az = viewYaw + (p.sunX - 0.5) * 1.5;
      const el = THREE.MathUtils.clamp((0.46 - p.sunY) * 1.25, 0.07, 0.5);
      sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
      const u = sky.uniforms;
      u.top.value.copy(p.skyTop);
      u.mid.value.copy(p.skyMid);
      u.low.value.copy(p.skyLow);
      u.sun.value.copy(p.sun);
      u.haze.value.copy(p.haze);
      u.sunDir.value.copy(sunDir);
      u.night.value = p.night;

      const fogColor = tmp.copy(p.skyLow).lerp(p.haze, 0.45);
      scene.fog.color.copy(fogColor);
      scene.fog.near = fog.near * (1 - p.night * 0.4);
      scene.fog.far = fog.far * (1 - p.night * 0.25);

      hemi.color.copy(p.skyMid).lerp(white, 0.35);
      hemi.groundColor.copy(p.city).lerp(p.road, 0.5);
      hemi.intensity = THREE.MathUtils.lerp(1.6, 0.7, p.night);

      sun.color.copy(p.sun).lerp(white, 0.2);
      sun.intensity = THREE.MathUtils.lerp(1.9, 0.3, p.night);
      sun.position.copy(center).addScaledVector(sunDir, 70);

      for (const m of parts.backdrop) m.color.copy(white).lerp(fogColor, 0.55 + p.night * 0.15);
      for (const m of parts.signs) {
        m.emissive.copy(p.lamp);
        m.emissiveIntensity = p.night * 0.22;
      }

      if (dust) {
        dust.uniforms.color.value.copy(p.lamp).lerp(p.haze, 0.4);
        dust.uniforms.opacity.value = THREE.MathUtils.lerp(0.35, 0.6, p.night);
      }
    },
    update(dt, t, camera) {
      sky.mesh.position.copy(camera.position);
      sky.uniforms.time.value = t;
      for (const m of parts.water) if (m.map) m.map.offset.set((t * 0.004) % 1, (t * 0.011) % 1);
      if (dust) dust.uniforms.time.value = t;
    },
    setPixelScale(px) {
      if (dust) dust.uniforms.scale.value = px;
    },
    // Hide things that should not show up in the car's reflection capture.
    setCaptureMode(on) {
      if (dust) dust.points.visible = !on;
    },
    dispose() {
      ground.dispose();
      sky.mesh.geometry.dispose();
      sky.mesh.material.dispose();
      if (dust) {
        dust.points.geometry.dispose();
        dust.points.material.dispose();
      }
    },
  };
}

export { UP };
