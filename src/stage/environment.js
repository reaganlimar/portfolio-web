// Track materials, sky, sun and fog. Each scene in config/sequence.js brings its own lighting
// (its "look"), applied when the sequence cuts to it.
import * as THREE from 'three';

// ---------- track ----------

// The tracks carry the game's own pre-baked lighting as vertex colours, stored PS2-style at half
// range (0x80 = full brightness, so they read 0..0.5 here). Those meshes are drawn unlit with the
// colours doubled in the PS2's gamma space, as the console did; this is what gives tunnels,
// underpasses and building shadows their original shading. Meshes without baked colours fall
// back to simple Lambert lighting from the scene's sun and sky.
const PS2_GAMMA = 2.2;
const prelit = new WeakSet();
function expandPrelight(geometry) {
  if (prelit.has(geometry)) return;
  prelit.add(geometry);
  const c = geometry.attributes.color;
  const n = c.count;
  for (let i = 0; i < n; i++) {
    c.setXYZ(i, Math.min(2, (2 * c.getX(i)) ** PS2_GAMMA), Math.min(2, (2 * c.getY(i)) ** PS2_GAMMA), Math.min(2, (2 * c.getZ(i)) ** PS2_GAMMA));
  }
  c.needsUpdate = true;
}

export function prepareTrack(root, tier) {
  const backdrop = [];
  const water = [];
  const signs = [];
  const baked = [];
  const swapped = new Map();
  const disposed = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.updateMatrix();
    o.matrixAutoUpdate = false;
    const src = o.material;
    const group = src.userData.group || 'unit';
    const hasColors = !!o.geometry.attributes.color;
    // A material can be shared by meshes with and without baked colours: keep one copy of each.
    const key = `${src.uuid}:${hasColors}`;
    let mat = swapped.get(key);
    if (!mat) {
      if (src.map) {
        src.map.anisotropy = tier.aniso;
        src.map.needsUpdate = true;
      }
      const common = { map: src.map, color: src.color, side: src.side, alphaTest: src.alphaTest, transparent: src.transparent, opacity: src.opacity, vertexColors: hasColors };
      if (group === 'backdrop') {
        // Distant skyline/hills: unlit and tinted towards the haze by hand, so it stays a silhouette past the fog.
        mat = new THREE.MeshBasicMaterial({ ...common, fog: false });
        backdrop.push(mat);
      } else if (group === 'shade') {
        // Baked shadow decals (see scripts/optimize-assets.mjs): soft dark patches laid on the road.
        mat = new THREE.MeshBasicMaterial({ map: src.map, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      } else if (hasColors) {
        mat = new THREE.MeshBasicMaterial({ ...common, color: 0xffffff });
        // Surfaces whose texture is missing from the rip would glare plain white: show them as concrete grey.
        mat.userData.shade = src.map ? 1 : 0.5;
        baked.push(mat);
        if (group === 'water') water.push(mat);
      } else {
        mat = new THREE.MeshLambertMaterial(common);
        if (group === 'water') water.push(mat);
        if (group === 'chevron') signs.push(mat);
      }
      mat.name = src.name;
      mat.userData.group = group;
      swapped.set(key, mat);
      disposed.add(src);
    }
    if (hasColors && group !== 'backdrop' && group !== 'shade') expandPrelight(o.geometry);
    o.material = mat;
    o.receiveShadow = tier.shadows && group !== 'backdrop';
    if (group === 'backdrop') o.renderOrder = -1;
  });
  disposed.forEach((m) => m.dispose());
  return { backdrop, water, signs, baked };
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

// ---------- world ----------

const DEG = Math.PI / 180;

export function createWorld(scene) {
  const sky = createSky();
  scene.add(sky.mesh);
  scene.fog = new THREE.Fog(0x9fb4c8, 120, 900);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  scene.add(hemi, sun, sun.target);

  const sunDir = new THREE.Vector3(0, 0.5, 1).normalize();
  const fogColor = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);
  let parts = { backdrop: [], water: [], signs: [], baked: [] };
  let backdropMix = 0.5;
  // Daylight values from the scene's look, and what they become under a roof (tunnels, decks).
  const base = { sky: new THREE.Color(), ground: new THREE.Color(), hemi: 1, sun: 1 };
  const under = { sky: new THREE.Color(), ground: new THREE.Color(), hemi: 1, sun: 0.15 };

  return {
    sky,
    sun,
    sunDir,
    // The prepared track now on screen (see prepareTrack).
    setTrack(p) {
      parts = p || { backdrop: [], water: [], signs: [], baked: [] };
      for (const m of parts.backdrop) m.color.copy(white).lerp(fogColor, backdropMix);
    },
    // look: { sky: [top, mid, low], sun: [azimuth deg (0 = +z, 90 = +x), elevation deg], sunColor, sunIntensity,
    //         hemi: [skyColor, groundColor, intensity], fog: [color, near, far], clouds, backdrop }
    apply(look) {
      const [az, el] = look.sun;
      sunDir.set(Math.sin(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), Math.cos(az * DEG) * Math.cos(el * DEG));
      const u = sky.uniforms;
      u.top.value.set(look.sky[0]);
      u.mid.value.set(look.sky[1]);
      u.low.value.set(look.sky[2]);
      u.sun.value.set(look.sunColor);
      u.haze.value.set(look.fog[0]);
      u.sunDir.value.copy(sunDir);
      u.night.value = 0;
      u.clouds.value = look.clouds ?? 1;
      fogColor.set(look.fog[0]);
      scene.fog.color.copy(fogColor);
      scene.fog.near = look.fog[1];
      scene.fog.far = look.fog[2];
      hemi.color.set(look.hemi[0]);
      hemi.groundColor.set(look.hemi[1]);
      hemi.intensity = look.hemi[2];
      sun.color.set(look.sunColor);
      sun.intensity = look.sunIntensity;
      base.sky.copy(hemi.color);
      base.ground.copy(hemi.groundColor);
      base.hemi = hemi.intensity;
      base.sun = sun.intensity;
      const c = look.cover ?? {};
      under.sky.set(c.sky ?? '#c08a58');
      under.ground.set(c.ground ?? '#3a2c22');
      under.hemi = base.hemi * (c.hemi ?? 0.5);
      under.sun = base.sun * (c.sun ?? 0.12);
      backdropMix = look.backdrop ?? 0.45;
      for (const m of parts.backdrop) m.color.copy(white).lerp(fogColor, backdropMix);
      for (const m of parts.signs) m.emissiveIntensity = 0;
      // Overall level of the baked track lighting for this scene (1 = as the game stored it).
      for (const m of parts.baked) m.color.setScalar((look.baked ?? 1) * (m.userData.shade ?? 1));
    },
    // k: 0 = open sky, 1 = fully under a roof.
    setCover(k) {
      hemi.color.copy(base.sky).lerp(under.sky, k);
      hemi.groundColor.copy(base.ground).lerp(under.ground, k);
      hemi.intensity = base.hemi + (under.hemi - base.hemi) * k;
      sun.intensity = base.sun + (under.sun - base.sun) * k;
    },
    update(t, camera) {
      sky.mesh.position.copy(camera.position);
      sky.uniforms.time.value = t;
      sun.target.position.copy(camera.position);
      sun.position.copy(camera.position).addScaledVector(sunDir, 200);
      for (const m of parts.water) if (m.map) m.map.offset.set((t * 0.004) % 1, (t * 0.011) % 1);
    },
    dispose() {
      sky.mesh.geometry.dispose();
      sky.mesh.material.dispose();
    },
  };
}
